import { config } from '@config';
import { db } from '@libs/database';
import { order, orderStatus } from '@libs/database/schema/order';
import { user } from '@libs/database/schema/user';
import { and, eq, inArray } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { getPurchasablePlanById } from '@libs/pricing';
import { StripeProvider } from './providers/stripe';
import { createStripeClient } from './stripe-client';
import { assertStripeOrder, isStripePaid } from './stripe-checkout';
import { creditService } from '@libs/credits';
import { parseOrderMetadata } from './fulfillment';
import type { PaymentPlan } from './types';

export class CheckoutError extends Error {
  constructor(public code: string, public status: number) { super(code); }
}

const miniReservation = (userId: string) => and(eq(order.userId, userId), eq(order.planId, 'bodyMini'),
  inArray(order.status, [orderStatus.PENDING, orderStatus.PAID, orderStatus.REFUNDED]));

export async function getMiniPurchaseStatus(userId: string) {
  const existing = await db.query.order.findFirst({ where: and(eq(order.userId, userId), eq(order.planId, 'bodyMini'),
    inArray(order.status, [orderStatus.PAID, orderStatus.REFUNDED])) });
  return { miniPurchased: Boolean(existing) };
}

async function resumeMiniCheckout(local: typeof order.$inferSelect, plan: PaymentPlan) {
  if (local.status !== orderStatus.PENDING) throw new CheckoutError('OFFER_ALREADY_USED', 409);
  if (local.providerOrderId) {
    const session = await createStripeClient().checkout.sessions.retrieve(local.providerOrderId);
    assertStripeOrder(session, local);
    if (isStripePaid(session)) throw new CheckoutError('OFFER_ALREADY_USED', 409);
    if (session.status === 'complete') throw new CheckoutError('CHECKOUT_PROCESSING', 409);
    if (session.status === 'expired') {
      await db.update(order).set({ status: orderStatus.CANCELED, updatedAt: new Date() })
        .where(and(eq(order.id, local.id), eq(order.status, orderStatus.PENDING)));
      return null;
    }
    if (session.status !== 'open' || !session.url) throw new CheckoutError('PAYMENTS_UNAVAILABLE', 503);
    return { paymentUrl: session.url, providerOrderId: session.id };
  }
  const metadata = parseOrderMetadata(local.metadata);
  // An uncertain creation reuses its saved order, price, deadline and Stripe idempotency key.
  // Never unlock a reservation merely because a local timeout elapsed: payment may have completed.
  if (typeof metadata.checkoutExpiresAt !== 'number' || typeof metadata.stripePriceId !== 'string') {
    throw new CheckoutError('CHECKOUT_PROCESSING', 409);
  }
  const result = await new StripeProvider().createPayment({ orderId: local.id, userId: local.userId, planId: 'bodyMini',
    checkoutExpiresAt: metadata.checkoutExpiresAt,
    plan: { ...plan, amount: Number(local.amount), currency: local.currency,
      credits: Number(metadata.credits), stripePriceId: metadata.stripePriceId } });
  await db.update(order).set({ providerOrderId: result.providerOrderId, updatedAt: new Date() }).where(eq(order.id, local.id));
  return result;
}

export async function initiateStripeCheckout(userId: string, planId: unknown, provider: unknown) {
  if (typeof planId !== 'string' || (provider !== undefined && provider !== 'stripe')) {
    throw new CheckoutError('INVALID_PLAN', 400);
  }
  // Template subscriptions and demo providers are never purchasable on this product.
  if (!config.credits.publicOffer.packs.some(pack => pack.planId === planId)) {
    throw new CheckoutError('INVALID_PLAN', 400);
  }
  const plan = await getPurchasablePlanById(planId);
  if (!plan || plan.provider !== 'stripe' || plan.duration.type !== 'credits' || !('credits' in plan) || !plan.credits) {
    throw new CheckoutError('INVALID_PLAN', 400);
  }
  if (!plan.stripePriceId || !config.payment.providers.stripe.webhookSecret) {
    throw new CheckoutError('PAYMENTS_UNAVAILABLE', 503);
  }
  if (planId === 'bodyMini') {
    const existing = await db.query.order.findFirst({ where: miniReservation(userId) });
    if (existing) {
      const resumed = await resumeMiniCheckout(existing, plan);
      if (resumed) return resumed;
    }
  }
  const orderId = nanoid();
  const metadata: Record<string, string | number> = { credits: plan.credits };
  const purchaser = await db.query.user.findFirst({ where: eq(user.id, userId) });
  if (purchaser?.referredByCode) {
    const referrer = await db.query.user.findFirst({ where: eq(user.referralCode, purchaser.referredByCode) });
    if (referrer && referrer.id !== userId) {
      metadata.referralCode = purchaser.referredByCode;
      metadata.referrerId = referrer.id;
    }
  }
  if (planId === 'bodyMini') {
    metadata.checkoutExpiresAt = Math.floor(Date.now() / 1000) + 2 * 60 * 60;
    metadata.stripePriceId = plan.stripePriceId;
  }
  const values = {
    id: orderId, userId, planId, amount: plan.amount.toString(), currency: plan.currency,
    status: orderStatus.PENDING, provider: 'stripe', metadata,
    createdAt: new Date(), updatedAt: new Date(),
  };
  if (planId === 'bodyMini') {
    const reserved = await db.insert(order).values(values).onConflictDoNothing().returning();
    const local = reserved[0] ?? await db.query.order.findFirst({ where: miniReservation(userId) });
    if (!local) throw new CheckoutError('CHECKOUT_PROCESSING', 409);
    const resumed = await resumeMiniCheckout(local, plan);
    if (!resumed) throw new CheckoutError('CHECKOUT_PROCESSING', 409);
    return resumed;
  }
  await db.insert(order).values(values);
  const result = await new StripeProvider().createPayment({ orderId, userId, planId, plan });
  // Do not overwrite callback metadata if Stripe delivered a webhook meanwhile.
  await db.update(order).set({ providerOrderId: result.providerOrderId, updatedAt: new Date() })
    .where(eq(order.id, orderId));
  return result;
}

export async function verifyStripeCheckout(userId: string, sessionId: string | null) {
  if (!sessionId || !/^cs_(test_|live_)?[A-Za-z0-9]+$/.test(sessionId)) throw new CheckoutError('INVALID_SESSION', 400);
  const local = await db.query.order.findFirst({
    where: and(eq(order.providerOrderId, sessionId), eq(order.userId, userId), eq(order.provider, 'stripe')),
  });
  if (!local) throw new CheckoutError('ORDER_NOT_FOUND', 404);
  if (local.status === orderStatus.REFUNDED) return { success: false, status: 'refunded' as const };
  const session = await createStripeClient().checkout.sessions.retrieve(sessionId);
  assertStripeOrder(session, local);
  if (local.status === orderStatus.FAILED || session.status === 'expired') {
    return { success: false, status: 'failed' as const };
  }
  const fulfilled = isStripePaid(session) && local.status === orderStatus.PAID && await creditService.hasPurchaseForOrder(local.id);
  return { success: fulfilled, status: fulfilled ? 'fulfilled' as const : 'processing' as const };
}
