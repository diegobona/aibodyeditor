import { config } from '@config';
import { db } from '@libs/database';
import { order, orderStatus } from '@libs/database/schema/order';
import { user } from '@libs/database/schema/user';
import { and, eq } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { getPurchasablePlanById } from '@libs/pricing';
import { StripeProvider } from './providers/stripe';
import { createStripeClient } from './stripe-client';
import { assertStripeOrder, isStripePaid } from './stripe-checkout';
import { creditService } from '@libs/credits';

export class CheckoutError extends Error {
  constructor(public code: string, public status: number) { super(code); }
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
  await db.insert(order).values({
    id: orderId, userId, planId, amount: plan.amount.toString(), currency: plan.currency,
    status: orderStatus.PENDING, provider: 'stripe', metadata,
    createdAt: new Date(), updatedAt: new Date(),
  });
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
