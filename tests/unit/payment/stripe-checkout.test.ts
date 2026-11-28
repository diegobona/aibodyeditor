import { describe, expect, it } from 'vitest';
import type Stripe from 'stripe';
import { assertStripeOrder, isStripePaid, purchasedCredits, type StripeOrder } from '@libs/payment/stripe-checkout';

const order: StripeOrder = { id: 'o1', userId: 'u1', planId: 'bodyStarter', provider: 'stripe', providerOrderId: 'cs_live_123', amount: '5', currency: 'USD', status: 'pending', metadata: { credits: 100 } };
const session = { id: 'cs_live_123', currency: 'usd', amount_total: 500, payment_status: 'paid', metadata: { orderId: 'o1', userId: 'u1', planId: 'bodyStarter' } } as Stripe.Checkout.Session;

describe('Stripe order correlation', () => {
  it('accepts an exact order and a webhook racing the session ID write', () => {
    expect(() => assertStripeOrder(session, order)).not.toThrow();
    expect(() => assertStripeOrder(session, { ...order, providerOrderId: null })).not.toThrow();
  });
  it.each([
    { provider: 'paypal' }, { userId: 'other' }, { planId: 'other' }, { id: 'other' },
    { providerOrderId: 'cs_live_other' }, { currency: 'EUR' }, { amount: '15' },
  ])('rejects a different local purchase: %j', change => {
    expect(() => assertStripeOrder(session, { ...order, ...change })).toThrow();
  });
  it('uses the purchased credits even if the plan later changes', () => {
    expect(purchasedCredits(order, 400)).toBe(100);
    expect(purchasedCredits({ ...order, metadata: '{"credits":100}' }, 400)).toBe(100);
  });
  it.each([0, -1, 1.2, '100', null])('rejects invalid credit snapshots: %j', credits => {
    expect(() => purchasedCredits({ ...order, metadata: { credits } }, 400)).toThrow();
  });
  it('only treats paid sessions as settled', () => {
    expect(isStripePaid({ payment_status: 'paid' })).toBe(true);
    expect(isStripePaid({ payment_status: 'unpaid' })).toBe(false);
    expect(isStripePaid({ payment_status: 'no_payment_required' })).toBe(false);
  });
});
