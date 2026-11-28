import type Stripe from 'stripe';
import { parseOrderMetadata } from './fulfillment';

export interface StripeOrder {
  id: string;
  userId: string;
  planId: string;
  provider: string;
  providerOrderId: string | null;
  amount: string;
  currency: string;
  status: string;
  metadata: unknown;
}

/** Compare against the immutable local purchase, never browser-supplied pricing. */
export function assertStripeOrder(session: Stripe.Checkout.Session, order: StripeOrder): void {
  if (
    order.provider !== 'stripe' ||
    session.metadata?.orderId !== order.id ||
    session.metadata?.userId !== order.userId ||
    session.metadata?.planId !== order.planId ||
    (order.providerOrderId !== null && session.id !== order.providerOrderId) ||
    session.currency?.toUpperCase() !== order.currency.toUpperCase() ||
    session.amount_total !== Math.round(Number(order.amount) * 100)
  ) {
    throw new Error('Stripe session does not match the local order');
  }
}

export function purchasedCredits(order: StripeOrder, fallback?: number): number {
  const snapshot = parseOrderMetadata(order.metadata).credits;
  const credits = snapshot === undefined ? fallback : snapshot;
  if (typeof credits !== 'number' || !Number.isSafeInteger(credits) || credits <= 0) {
    throw new Error('Missing credit purchase snapshot');
  }
  return credits;
}

export function isStripePaid(session: Pick<Stripe.Checkout.Session, 'payment_status'>): boolean {
  return session.payment_status === 'paid';
}
