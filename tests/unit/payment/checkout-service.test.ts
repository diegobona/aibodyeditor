import { beforeEach, describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({ order: vi.fn(), user: vi.fn(), plan: vi.fn(), insert: vi.fn(), update: vi.fn(), create: vi.fn(), retrieve: vi.fn(), ledger: vi.fn() }));
vi.mock('@config', () => ({ config: { credits: { publicOffer: { packs: [{ planId: 'bodyStarter' }, { planId: 'bodyPro' }] } }, payment: { providers: { stripe: { webhookSecret: 'whsec_fixture' } } } } }));
vi.mock('@libs/database', () => ({ db: { query: { order: { findFirst: mock.order }, user: { findFirst: mock.user } }, insert: () => ({ values: mock.insert }), update: () => ({ set: () => ({ where: mock.update }) }) } }));
vi.mock('@libs/database/schema/order', () => ({ order: { id: 'id', providerOrderId: 'session', userId: 'user', provider: 'provider' }, orderStatus: { PENDING: 'pending', PAID: 'paid', FAILED: 'failed', REFUNDED: 'refunded' } }));
vi.mock('@libs/database/schema/user', () => ({ user: { id: 'user', referralCode: 'referral' } }));
vi.mock('drizzle-orm', () => ({ eq: (a: unknown, b: unknown) => [a, b], and: (...args: unknown[]) => args }));
vi.mock('@libs/pricing', () => ({ getPurchasablePlanById: mock.plan }));
vi.mock('@libs/payment/providers/stripe', () => ({ StripeProvider: class { createPayment = mock.create } }));
vi.mock('@libs/payment/stripe-client', () => ({ createStripeClient: () => ({ checkout: { sessions: { retrieve: mock.retrieve } } }) }));
vi.mock('@libs/credits', () => ({ creditService: { hasPurchaseForOrder: mock.ledger } }));
import { initiateStripeCheckout, verifyStripeCheckout } from '@libs/payment/checkout-service';

const local = { id: 'o1', userId: 'u1', planId: 'bodyStarter', provider: 'stripe', providerOrderId: 'cs_live_123', amount: '5', currency: 'USD', status: 'paid', metadata: { credits: 100 } };
const session = { id: 'cs_live_123', currency: 'usd', amount_total: 500, payment_status: 'paid', metadata: { orderId: 'o1', userId: 'u1', planId: 'bodyStarter' } };
describe('Stripe purchase service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mock.order.mockResolvedValue(local); mock.user.mockResolvedValue({ id: 'u1' });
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
});
