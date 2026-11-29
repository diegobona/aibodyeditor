import { beforeEach, describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({ order: vi.fn(), user: vi.fn(), plan: vi.fn(), insert: vi.fn(), reserve: vi.fn(), update: vi.fn(), create: vi.fn(), retrieve: vi.fn(), ledger: vi.fn() }));
vi.mock('@config', async () => ({ config: { credits: (await import('../../../config/credits')).creditsConfig, payment: { providers: { stripe: { webhookSecret: 'whsec_fixture' } } } } }));
vi.mock('@libs/database', () => ({ db: { query: { order: { findFirst: mock.order }, user: { findFirst: mock.user } }, insert: () => ({ values: (values: unknown) => {
  mock.insert(values); return { onConflictDoNothing: () => ({ returning: () => mock.reserve(values) }) };
} }), update: () => ({ set: () => ({ where: mock.update }) }) } }));
vi.mock('@libs/database/schema/order', () => ({ order: { id: 'id', providerOrderId: 'session', userId: 'user', provider: 'provider', planId: 'plan', status: 'status' }, orderStatus: { PENDING: 'pending', PAID: 'paid', FAILED: 'failed', REFUNDED: 'refunded', CANCELED: 'canceled' } }));
vi.mock('@libs/database/schema/user', () => ({ user: { id: 'user', referralCode: 'referral' } }));
vi.mock('drizzle-orm', () => ({ eq: (a: unknown, b: unknown) => [a, b], and: (...args: unknown[]) => args, inArray: (a: unknown, b: unknown) => [a, b] }));
vi.mock('@libs/pricing', () => ({ getPurchasablePlanById: mock.plan }));
vi.mock('@libs/payment/providers/stripe', () => ({ StripeProvider: class { createPayment = mock.create } }));
vi.mock('@libs/payment/stripe-client', () => ({ createStripeClient: () => ({ checkout: { sessions: { retrieve: mock.retrieve } } }) }));
vi.mock('@libs/credits', () => ({ creditService: { hasPurchaseForOrder: mock.ledger } }));
import { initiateStripeCheckout, verifyStripeCheckout, getMiniPurchaseStatus } from '@libs/payment/checkout-service';
import { bodyCreditPlans } from '../../../config/body-credit-packs';

const local = { id: 'o1', userId: 'u1', planId: 'bodyStarter', provider: 'stripe', providerOrderId: 'cs_live_123', amount: '5', currency: 'USD', status: 'paid', metadata: { credits: 100 } };
const session = { id: 'cs_live_123', currency: 'usd', amount_total: 500, payment_status: 'paid', metadata: { orderId: 'o1', userId: 'u1', planId: 'bodyStarter' } };
describe('Stripe purchase service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mock.order.mockImplementation(({ where }) => JSON.stringify(where).includes('bodyMini') ? null : local);
    mock.reserve.mockImplementation(values => Promise.resolve([{ ...values, providerOrderId: null }]));
    mock.user.mockResolvedValue({ id: 'u1' });
    mock.plan.mockResolvedValue({ id: 'bodyStarter', provider: 'stripe', amount: 5, currency: 'USD', duration: { type: 'credits' }, credits: 100, stripePriceId: 'price_123' });
    mock.retrieve.mockResolvedValue(session); mock.ledger.mockResolvedValue(true);
    mock.create.mockResolvedValue({ paymentUrl: 'https://checkout.stripe.com/c/pay/fixture', providerOrderId: 'cs_live_123' });
  });
  it.each([['monthly', 'stripe'], ['bodyStarter', 'paypal'], [123, 'stripe']])('rejects template plans and provider overrides (%s)', async (plan, provider) => {
    await expect(initiateStripeCheckout('u1', plan, provider)).rejects.toMatchObject({ code: 'INVALID_PLAN', status: 400 });
    expect(mock.insert).not.toHaveBeenCalled();
  });
  it('saves the server-side price and credit snapshot before opening Checkout', async () => {
    await initiateStripeCheckout('u1', 'bodyStarter', 'stripe');
    expect(mock.insert).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1', amount: '5', currency: 'USD', metadata: { credits: 100 } }));
    expect(mock.insert.mock.invocationCallOrder[0]).toBeLessThan(mock.create.mock.invocationCallOrder[0]);
  });
  it.each(Object.values(bodyCreditPlans))('snapshots the configured $id price and credits through the shared whitelist', async plan => {
    mock.plan.mockResolvedValue({ ...plan, stripePriceId: 'price_fixture_current' });
    await initiateStripeCheckout('u1', plan.id, 'stripe');
    expect(mock.insert).toHaveBeenCalledWith(expect.objectContaining({ planId: plan.id, amount: String(plan.amount), currency: 'USD', metadata: expect.objectContaining({ credits: plan.credits }) }));
    expect(mock.create).toHaveBeenCalledWith(expect.objectContaining({ planId: plan.id, plan: expect.objectContaining({ stripePriceId: 'price_fixture_current' }) }));
    expect(mock.insert.mock.invocationCallOrder[0]).toBeLessThan(mock.create.mock.invocationCallOrder[0]);
  });
  it.each(Object.values(bodyCreditPlans))('does not create an order or session while the $id Price ID is empty', async plan => {
    mock.plan.mockResolvedValue({ ...plan, stripePriceId: '' });
    await expect(initiateStripeCheckout('u1', plan.id, 'stripe')).rejects.toMatchObject({ code: 'PAYMENTS_UNAVAILABLE', status: 503 });
    expect(mock.insert).not.toHaveBeenCalled();
    expect(mock.create).not.toHaveBeenCalled();
  });
  it('queries the signed-in owner and never reveals an unowned session', async () => {
    mock.order.mockResolvedValue(null);
    await expect(verifyStripeCheckout('attacker', 'cs_live_123')).rejects.toMatchObject({ status: 404 });
    expect(mock.order).toHaveBeenCalledWith({ where: [['session', 'cs_live_123'], ['user', 'attacker'], ['provider', 'stripe']] });
    expect(mock.retrieve).not.toHaveBeenCalled();
  });
  it('does not claim success when the order is paid but credit fulfillment failed', async () => {
    mock.ledger.mockResolvedValue(false);
    expect(await verifyStripeCheckout('u1', 'cs_live_123')).toEqual({ success: false, status: 'processing' });
  });
  it('never grants credits from the verification endpoint', async () => {
    expect(await verifyStripeCheckout('u1', 'cs_live_123')).toEqual({ success: true, status: 'fulfilled' });
    expect(mock.insert).not.toHaveBeenCalled(); expect(mock.update).not.toHaveBeenCalled();
  });
  it('reports unpaid sessions as processing', async () => {
    mock.retrieve.mockResolvedValue({ ...session, payment_status: 'unpaid' });
    expect(await verifyStripeCheckout('u1', 'cs_live_123')).toEqual({ success: false, status: 'processing' });
    expect(mock.ledger).not.toHaveBeenCalled();
  });
  it('does not report a refunded order as fulfilled', async () => {
    mock.order.mockResolvedValue({ ...local, status: 'refunded' });
    expect(await verifyStripeCheckout('u1', 'cs_live_123')).toEqual({ success: false, status: 'refunded' });
    expect(mock.retrieve).not.toHaveBeenCalled();
  });

  it.each(['paid', 'refunded'])('prevents a second Mini purchase after %s, without creating Checkout', async status => {
    mock.plan.mockResolvedValue({ ...bodyCreditPlans.bodyMini, stripePriceId: 'price_mini' });
    mock.order.mockResolvedValue({ ...local, planId: 'bodyMini', status });
    await expect(initiateStripeCheckout('u1', 'bodyMini', 'stripe')).rejects.toMatchObject({ code: 'OFFER_ALREADY_USED', status: 409 });
    expect(mock.insert).not.toHaveBeenCalled(); expect(mock.create).not.toHaveBeenCalled();
    expect(await getMiniPurchaseStatus('u1')).toEqual({ miniPurchased: true });
  });

  it('resumes the same open Mini session instead of creating another', async () => {
    mock.plan.mockResolvedValue({ ...bodyCreditPlans.bodyMini, stripePriceId: 'price_mini' });
    mock.order.mockResolvedValue({ ...local, planId: 'bodyMini', status: 'pending', amount: '0.99' });
    mock.retrieve.mockResolvedValue({ ...session, amount_total: 99, payment_status: 'unpaid', status: 'open', url: 'https://checkout.stripe.com/c/pay/existing', metadata: { ...session.metadata, planId: 'bodyMini' } });
    expect(await initiateStripeCheckout('u1', 'bodyMini', 'stripe')).toMatchObject({ providerOrderId: 'cs_live_123' });
    expect(mock.insert).not.toHaveBeenCalled(); expect(mock.create).not.toHaveBeenCalled();
  });

  it('blocks paid Mini sessions even before their webhook updates the local order', async () => {
    mock.plan.mockResolvedValue({ ...bodyCreditPlans.bodyMini, stripePriceId: 'price_mini' });
    mock.order.mockResolvedValue({ ...local, planId: 'bodyMini', status: 'pending', amount: '0.99' });
    mock.retrieve.mockResolvedValue({ ...session, amount_total: 99, status: 'complete', metadata: { ...session.metadata, planId: 'bodyMini' } });
    await expect(initiateStripeCheckout('u1', 'bodyMini', 'stripe')).rejects.toMatchObject({ code: 'OFFER_ALREADY_USED' });
    expect(mock.create).not.toHaveBeenCalled();
  });

  it('allows a fresh Mini reservation only after Stripe confirms the old session expired', async () => {
    mock.plan.mockResolvedValue({ ...bodyCreditPlans.bodyMini, stripePriceId: 'price_mini' });
    mock.order.mockResolvedValue({ ...local, planId: 'bodyMini', status: 'pending', amount: '0.99' });
    mock.retrieve.mockResolvedValue({ ...session, amount_total: 99, payment_status: 'unpaid', status: 'expired', metadata: { ...session.metadata, planId: 'bodyMini' } });
    await initiateStripeCheckout('u1', 'bodyMini', 'stripe');
    expect(mock.update).toHaveBeenCalled(); expect(mock.insert).toHaveBeenCalledTimes(1); expect(mock.create).toHaveBeenCalledTimes(1);
  });

  it('reuses the winning reservation when another window inserts concurrently', async () => {
    mock.plan.mockResolvedValue({ ...bodyCreditPlans.bodyMini, stripePriceId: 'price_mini' });
    const winner = { ...local, id: 'winner', planId: 'bodyMini', providerOrderId: null, status: 'pending', amount: '0.99', metadata: { credits: 50, stripePriceId: 'price_mini', checkoutExpiresAt: 2000000000 } };
    mock.order.mockResolvedValueOnce(null).mockResolvedValue(winner);
    mock.reserve.mockResolvedValue([]);
    await initiateStripeCheckout('u1', 'bodyMini', 'stripe');
    await initiateStripeCheckout('u1', 'bodyMini', 'stripe');
    for (const [request] of mock.create.mock.calls) expect(request).toMatchObject({ orderId: 'winner', checkoutExpiresAt: 2000000000 });
    expect(mock.insert).toHaveBeenCalledTimes(1);
  });
});
