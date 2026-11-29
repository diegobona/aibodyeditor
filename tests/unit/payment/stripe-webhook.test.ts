import { beforeEach, describe, expect, it, vi } from 'vitest';
import Stripe from 'stripe';

const mock = vi.hoisted(() => ({ find: vi.fn(), mark: vi.fn(), credits: vi.fn(), update: vi.fn(), where: vi.fn(), price: vi.fn() }));
vi.mock('@config', () => ({ config: { app: { payment: { successUrl: 'https://aibodyeditor.net/payment-success', cancelUrl: 'https://aibodyeditor.net/payment-cancel' } }, payment: { providers: { stripe: { secretKey: 'sk_test_fixture', webhookSecret: 'whsec_fixture' } }, plans: {} } } }));
vi.mock('@libs/database', () => ({ db: { query: { order: { findFirst: mock.find } }, update: () => ({ set: mock.update }) } }));
vi.mock('@libs/database/schema/subscription', () => ({ subscription: {}, subscriptionStatus: {}, paymentTypes: {} }));
vi.mock('@libs/database/schema/user', () => ({ user: {} }));
vi.mock('@libs/database/schema/order', () => ({ order: { id: 'id', status: 'status' }, orderStatus: { PENDING: 'pending', FAILED: 'failed', CANCELED: 'canceled' } }));
vi.mock('drizzle-orm', () => ({ eq: (a: unknown, b: unknown) => [a, b], and: (...args: unknown[]) => args }));
vi.mock('@libs/pricing', async () => {
  const { bodyCreditPlans } = await import('../../../config/body-credit-packs');
  return { getPlanById: async (id: keyof typeof bodyCreditPlans) => bodyCreditPlans[id] };
});
vi.mock('@libs/payment/fulfillment', async importOriginal => ({ ...await importOriginal<Record<string, unknown>>(), claimOrderPaid: mock.mark, ensureCreditsForOrder: mock.credits }));
import { StripeProvider } from '@libs/payment/providers/stripe';

const local = { id: 'o1', userId: 'u1', planId: 'bodyStarter', provider: 'stripe', providerOrderId: 'cs_test_123', amount: '5', currency: 'USD', status: 'pending', metadata: { credits: 100 } };
const session = { id: 'cs_test_123', mode: 'payment', currency: 'usd', amount_total: 500, payment_status: 'paid', metadata: { orderId: 'o1', userId: 'u1', planId: 'bodyStarter' } };
const signing = new Stripe('sk_test_fixture');
function signed(type: string, change = {}) {
  const body = JSON.stringify({ id: 'evt_fixture', type, data: { object: { ...session, ...change } } });
  return [body, signing.webhooks.generateTestHeaderString({ payload: body, secret: 'whsec_fixture' })] as const;
}

describe('Stripe signed fulfillment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mock.find.mockResolvedValue(local);
    mock.mark.mockResolvedValue({ status: 'claimed', order: local });
    mock.credits.mockResolvedValue('granted');
    mock.update.mockReturnValue({ where: mock.where });
  });
  it.each(['checkout.session.completed', 'checkout.session.async_payment_succeeded'])('fulfills %s using the order snapshot', async type => {
    expect(await new StripeProvider().handleWebhook(...signed(type))).toEqual({ success: true, orderId: 'o1' });
    expect(mock.credits).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1', credits: 100, orderId: 'o1' }));
  });
  it.each(['checkout.session.completed', 'checkout.session.async_payment_succeeded'])('fulfills a mini purchase from its saved 50-credit snapshot on %s', async type => {
    const mini = { ...local, planId: 'bodyMini', amount: '0.99', metadata: { credits: 50 } };
    mock.find.mockResolvedValue(mini);
    mock.mark.mockResolvedValue({ status: 'claimed', order: mini });
    const signedMini = signed(type, { amount_total: 99, metadata: { ...session.metadata, planId: 'bodyMini' } });
    expect(await new StripeProvider().handleWebhook(...signedMini)).toEqual({ success: true, orderId: 'o1' });
    expect(mock.credits).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1', credits: 50, orderId: 'o1', planId: 'bodyMini' }));
  });
  it.each([['bodyStarter', 4.99, 500], ['bodyPro', 9.99, 1500], ['bodyUltimate', 19.99, 4000]] as const)(
    'preserves the previous %s purchased credits after the current plan is reduced', async (planId, amount, credits) => {
      const previous = { ...local, planId, amount: String(amount), metadata: { credits } };
      mock.find.mockResolvedValue(previous);
      mock.mark.mockResolvedValue({ status: 'claimed', order: previous });
      const previousEvent = signed('checkout.session.completed', { amount_total: Math.round(amount * 100), metadata: { ...session.metadata, planId } });
      expect(await new StripeProvider().handleWebhook(...previousEvent)).toEqual({ success: true, orderId: 'o1' });
      expect(mock.credits).toHaveBeenCalledWith(expect.objectContaining({ credits, planId, orderId: 'o1' }));
    });
  it('does not grant on unpaid completion', async () => {
    expect(await new StripeProvider().handleWebhook(...signed('checkout.session.completed', { payment_status: 'unpaid' }))).toEqual({ success: true });
    expect(mock.mark).not.toHaveBeenCalled();
    expect(mock.credits).not.toHaveBeenCalled();
  });
  it('rejects forged signatures before reading or mutating orders', async () => {
    const [body] = signed('checkout.session.completed');
    expect(await new StripeProvider().handleWebhook(body, 'bad-signature')).toEqual({ success: false });
    expect(mock.find).not.toHaveBeenCalled();
  });
  it('rejects a mismatched session before marking paid', async () => {
    await expect(new StripeProvider().handleWebhook(...signed('checkout.session.completed', { amount_total: 100 }))).rejects.toThrow();
    expect(mock.mark).not.toHaveBeenCalled();
  });
  it('retries credit delivery even when the paid claim was already recorded', async () => {
    mock.mark.mockResolvedValue({ status: 'already_paid', order: local });
    mock.credits.mockRejectedValueOnce(new Error('Database temporarily unavailable')).mockResolvedValueOnce('granted');
    const provider = new StripeProvider();
    await expect(provider.handleWebhook(...signed('checkout.session.completed'))).rejects.toThrow();
    expect(await provider.handleWebhook(...signed('checkout.session.completed'))).toEqual({ success: true, orderId: 'o1' });
    expect(mock.credits).toHaveBeenCalledTimes(2);
  });
  it('never regrants a refunded order', async () => {
    mock.mark.mockResolvedValue({ status: 'ignored', order: { ...local, status: 'refunded' } });
    await new StripeProvider().handleWebhook(...signed('checkout.session.completed'));
    expect(mock.credits).not.toHaveBeenCalled();
  });
  it.each(['checkout.session.async_payment_failed', 'checkout.session.expired'])('only changes pending orders for %s', async type => {
    await new StripeProvider().handleWebhook(...signed(type));
    expect(mock.where).toHaveBeenCalledWith([['id', 'o1'], ['status', 'pending']]);
    expect(mock.credits).not.toHaveBeenCalled();
  });
});
