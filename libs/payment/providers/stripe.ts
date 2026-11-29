import Stripe from 'stripe';
import { config } from '@config';
import { 
  PaymentProvider, 
  PaymentParams, 
  PaymentResult, 
  WebhookVerification,
  PaymentPlan
} from '../types';
import { db } from '@libs/database';
import { 
  subscription as userSubscription, 
  subscriptionStatus, 
  paymentTypes 
} from '@libs/database/schema/subscription';
import { and, eq } from 'drizzle-orm';
import { order, orderStatus } from '@libs/database/schema/order';
import { user } from '@libs/database/schema/user';
import { randomUUID } from 'crypto';
import { utcNow } from '@libs/database/utils/utc';
import { getPlanById } from '@libs/pricing';
import { claimOrderPaid, ensureCreditsForOrder, shouldFulfillNewEntitlements, parseOrderMetadata } from '../fulfillment';
import { assertStripeOrder, isStripePaid, purchasedCredits } from '../stripe-checkout';
import { createStripeClient } from '../stripe-client';

export class StripeProvider implements PaymentProvider {
  public stripe: Stripe;

  constructor() {
    this.stripe = createStripeClient();
  }

  async createPayment(params: PaymentParams): Promise<PaymentResult> {
    const plan = params.plan || config.payment.plans[params.planId as keyof typeof config.payment.plans] as PaymentPlan;
    if (!plan) {
      throw new Error(`Plan not found: ${params.planId}`);
    }
    if (!plan.stripePriceId?.startsWith('price_')) throw new Error('Stripe price is not configured');
    const price = await this.stripe.prices.retrieve(plan.stripePriceId);
    if (!price.active || price.unit_amount !== Math.round(plan.amount * 100) ||
        price.currency.toUpperCase() !== plan.currency.toUpperCase() ||
        (price.type === 'recurring') !== (plan.duration.type === 'recurring')) {
      throw new Error('Stripe price does not match the configured offer');
    }
    
    if (plan.duration.type === 'recurring') {
      return this.createSubscription(params, plan);
    } else {
      // Both 'one_time' and 'credits' use the same payment mode
      return this.createOneTimePayment(params, plan);
    }
  }

  private async createSubscription(params: PaymentParams, plan: PaymentPlan): Promise<PaymentResult> {
    // 1. 获取或创建客户
    const customer = await this.getOrCreateCustomer(params.userId);

    // 2. 创建 Checkout Session
    const session = await this.stripe.checkout.sessions.create({
      customer: customer.id,
      line_items: [{
        price: plan.stripePriceId!,
        quantity: 1,
      }],
      mode: 'subscription',
      integration_identifier: 'aibodyeditor-checkout-kmrfqvaz',
      success_url: `${config.app.payment.successUrl}?session_id={CHECKOUT_SESSION_ID}&provider=stripe`,
      cancel_url: config.app.payment.cancelUrl,
      metadata: {
        orderId: params.orderId,
        userId: params.userId,
        planId: params.planId
      }
    }, { idempotencyKey: `checkout:${params.orderId}` });

    return {
      paymentUrl: session.url || '',
      providerOrderId: session.id,
      metadata: {
        customerId: customer.id,
        sessionId: session.id
      }
    };
  }

  private async createOneTimePayment(params: PaymentParams, plan: PaymentPlan): Promise<PaymentResult> {
    const customer = await this.getOrCreateCustomer(params.userId);
    const session = await this.stripe.checkout.sessions.create({
      customer: customer.id,
      line_items: [{
        price: plan.stripePriceId!,
        quantity: 1,
      }],
      mode: 'payment',
      adaptive_pricing: { enabled: false },
      integration_identifier: 'aibodyeditor-checkout-kmrfqvaz',
      expires_at: params.checkoutExpiresAt ?? Math.floor(Date.now() / 1000) + 2 * 60 * 60,
      payment_intent_data: { metadata: { orderId: params.orderId, userId: params.userId, planId: params.planId } },
      success_url: `${config.app.payment.successUrl}?session_id={CHECKOUT_SESSION_ID}&provider=stripe`,
      cancel_url: config.app.payment.cancelUrl,
      metadata: {
        orderId: params.orderId,
        userId: params.userId,
        planId: params.planId
      }
    }, { idempotencyKey: `checkout:${params.orderId}` });

    return {
      paymentUrl: session.url || '',
      providerOrderId: session.id,
      metadata: {
        sessionId: session.id
      }
    };
  }

  async handleWebhook(payload: any, signature: string): Promise<WebhookVerification> {
    let event: Stripe.Event;
    try {
      event = await this.stripe.webhooks.constructEventAsync(
        payload,
        signature,
        config.payment.providers.stripe.webhookSecret
      );
    } catch {
      return { success: false };
    }
      switch (event.type) {
        case 'checkout.session.completed':
        case 'checkout.session.async_payment_succeeded': {
          const session = event.data.object as Stripe.Checkout.Session;
          if (!isStripePaid(session)) return { success: true };
          if (session.mode === 'subscription') {
            return this.handleSubscriptionCreated(session);
          } else {
            return this.handleOneTimePayment(session);
          }
        }

        case 'checkout.session.async_payment_failed':
        case 'checkout.session.expired': {
          const session = event.data.object as Stripe.Checkout.Session;
          const local = await this.findCheckoutOrder(session);
          await db.update(order).set({
            status: event.type === 'checkout.session.expired' ? orderStatus.CANCELED : orderStatus.FAILED,
            updatedAt: new Date(),
          }).where(and(eq(order.id, local.id), eq(order.status, orderStatus.PENDING)));
          return { success: true, orderId: local.id };
        }

        case 'customer.subscription.updated': {
          // 处理订阅更新事件（包括计划变更、续订等）
          const subscription = event.data.object as Stripe.Subscription;
          return this.handleSubscriptionUpdated(subscription);
        }

        case 'customer.subscription.deleted': {
          const subscription = event.data.object as Stripe.Subscription;
          return this.handleSubscriptionDeleted(subscription);
        }
      }

      return { success: true };
  }

  private async findCheckoutOrder(session: Stripe.Checkout.Session) {
    if (!session.metadata?.orderId) throw new Error('Missing Stripe order metadata');
    const local = await db.query.order.findFirst({ where: eq(order.id, session.metadata.orderId) });
    if (!local) throw new Error('Stripe order not found');
    assertStripeOrder(session, local);
    return local;
  }

  private async handleSubscriptionCreated(session: Stripe.Checkout.Session): Promise<WebhookVerification> {
    if (!session.subscription || !session.metadata?.orderId) return { success: false };
    await this.findCheckoutOrder(session);

    const subscription = await this.stripe.subscriptions.retrieve(session.subscription as string, {
      expand: ['latest_invoice']
    });    
    // 使用 Stripe 的订阅周期（Unix时间戳转UTC）
    const subscriptionItem = subscription.items.data[0];
    const periodStart = new Date(subscriptionItem.current_period_start * 1000);
    const periodEnd = new Date(subscriptionItem.current_period_end * 1000);
    
    console.log(`Stripe subscription created - Period: ${periodStart.toISOString()} to ${periodEnd.toISOString()}`);

    const orderId = session.metadata.orderId;
    const claim = await claimOrderPaid({
      orderId,
      metadata: { sessionId: session.id },
    });
    if (claim.status === 'not_found') {
      return { success: false };
    }
    if (claim.status === 'ignored') {
      return { success: true, orderId };
    }

    if (shouldFulfillNewEntitlements(claim)) {
      await db.insert(userSubscription).values({
        id: randomUUID(),
        userId: session.metadata.userId,
        planId: session.metadata.planId,
        status: subscriptionStatus.ACTIVE,
        paymentType: paymentTypes.RECURRING,
        stripeCustomerId: session.customer as string,
        stripeSubscriptionId: subscription.id,
        periodStart: periodStart,
        periodEnd: periodEnd,
        cancelAtPeriodEnd: false,
        metadata: JSON.stringify({
          sessionId: session.id
        })
      });
    }

    return { success: true, orderId };
  }

  private async handleOneTimePayment(session: Stripe.Checkout.Session): Promise<WebhookVerification> {
    if (!session.metadata?.orderId) return { success: false };
    const local = await this.findCheckoutOrder(session);

    const now = utcNow();
    const orderId = session.metadata.orderId;
    const plan = (await getPlanById(session.metadata.planId) || config.payment.plans[session.metadata.planId as keyof typeof config.payment.plans]) as PaymentPlan;

    const claim = await claimOrderPaid({
      orderId,
      providerOrderId: session.id,
      metadata: { sessionId: session.id, paymentIntentId: session.payment_intent },
    });
    if (claim.status === 'not_found') {
      return { success: false };
    }
    if (claim.status === 'ignored') {
      return { success: true, orderId };
    }

    if (plan?.duration.type === 'credits' || parseOrderMetadata(local.metadata).credits !== undefined) {
      const credits = purchasedCredits(local, plan?.credits);

      await ensureCreditsForOrder({
        orderId,
        userId: local.userId,
        credits,
        provider: 'stripe',
        planId: local.planId,
        metadata: { sessionId: session.id },
      });

      return { success: true, orderId };
    }
    
    // Handle regular one-time subscription payment
    const periodEnd = new Date(now);
    const months = plan.duration.months ?? 1;
    
    if (months >= 9999) {
      // Lifetime subscription: set to 100 years
      periodEnd.setFullYear(periodEnd.getFullYear() + 100);
    } else {
      // Regular subscription: add months
      periodEnd.setMonth(periodEnd.getMonth() + months);
    }
    
    console.log(`Stripe one-time payment - Period: ${now.toISOString()} to ${periodEnd.toISOString()}`);

    if (shouldFulfillNewEntitlements(claim)) {
      await db.insert(userSubscription).values({
        id: randomUUID(),
        userId: session.metadata.userId,
        planId: session.metadata.planId,
        status: subscriptionStatus.ACTIVE,
        paymentType: paymentTypes.ONE_TIME,
        stripeCustomerId: session.customer as string,
        periodStart: now,
        periodEnd: periodEnd,
        cancelAtPeriodEnd: true,
        metadata: JSON.stringify({
          sessionId: session.id,
          isLifetime: months >= 9999
        })
      });
    }

    return { success: true, orderId };
  }

  private async handleSubscriptionUpdated(stripeSubscription: Stripe.Subscription): Promise<WebhookVerification> {
    // 获取 Stripe 客户 ID
    const stripeCustomerId = stripeSubscription.customer as string;
    
    // 通过 Stripe 客户 ID 查找订阅记录，而不是通过 subscription ID
    const existingSubscription = await db.query.subscription.findFirst({
      where: eq(userSubscription.stripeCustomerId, stripeCustomerId)
    });
    console.log(existingSubscription, 'existingSubscription')
    if (!existingSubscription) {
      console.error(`找不到对应的订阅记录，Stripe 客户 ID: ${stripeCustomerId}`);
      return { success: false };
    }

    // 使用 Stripe 的订阅周期（Unix时间戳转UTC）
    const subscriptionItem = stripeSubscription.items.data[0];
    const periodStart = new Date(subscriptionItem.current_period_start * 1000);
    const periodEnd = new Date(subscriptionItem.current_period_end * 1000);
    
    console.log(`Stripe subscription updated - Period: ${periodStart.toISOString()} to ${periodEnd.toISOString()}`);
    
    // 获取 price ID，用于确定当前计划
    const priceId = subscriptionItem.price.id;
    
    // 查找对应的计划 ID
    let newPlanId = existingSubscription.planId; // 默认保持原计划
    
    
    // 遍历所有计划，查找匹配当前 price ID 的计划
    for (const [planId, planDetails] of Object.entries(config.payment.plans)) {
      if (planDetails.provider === 'stripe' && planDetails.stripePriceId === priceId) {
        newPlanId = planId;
        break;
      }
    }

    console.log(newPlanId, 'newPlanId')
    // 更新订阅记录
    await db.update(userSubscription)
      .set({
        status: this.mapStripeStatus(stripeSubscription.status),
        planId: newPlanId, // 更新计划 ID
        stripeSubscriptionId: stripeSubscription.id, // 更新为新的订阅 ID
        periodStart: periodStart,
        periodEnd: periodEnd,
        cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end,
        updatedAt: new Date()
      })
      .where(eq(userSubscription.stripeCustomerId, stripeCustomerId));

    return { success: true };
  }

  private async handleSubscriptionDeleted(stripeSubscription: Stripe.Subscription): Promise<WebhookVerification> {
    await db.update(userSubscription)
      .set({
        status: subscriptionStatus.CANCELED,
        updatedAt: new Date()
      })
      .where(eq(userSubscription.stripeSubscriptionId, stripeSubscription.id));

    return { success: true };
  }

  private mapStripeStatus(status: string): string {
    switch (status) {
      case 'active':
        return subscriptionStatus.ACTIVE;        // 活跃订阅
      case 'canceled':
        return subscriptionStatus.CANCELED;      // 用户主动取消
      case 'past_due':
        return subscriptionStatus.EXPIRED;       // 付款逾期 → 统一为过期
      case 'unpaid':
        return subscriptionStatus.EXPIRED;       // 付款失败 → 统一为过期
      case 'trialing':
        return subscriptionStatus.TRIALING;      // 试用期
      case 'incomplete_expired':
        return subscriptionStatus.EXPIRED;       // 不完整订阅过期
      default:
        return subscriptionStatus.ACTIVE;
    }
  }

  private async getOrCreateCustomer(userId: string): Promise<Stripe.Customer> {
    // 1. 先从数据库中查找用户
    const userRecord = await db.query.user.findFirst({
      where: eq(user.id, userId)
    });

    if (!userRecord) {
      throw new Error('User not found');
    }

    // 2. 如果用户已有 Stripe Customer ID，直接返回
    if (userRecord.stripeCustomerId) {
      try {
        const customer = await this.stripe.customers.retrieve(userRecord.stripeCustomerId);
        if (!customer.deleted) {
          return customer as Stripe.Customer;
        }
        // 如果客户已被删除，继续创建新客户
      } catch (error) {
        if (!(error instanceof Stripe.errors.StripeInvalidRequestError) || error.code !== 'resource_missing') throw error;
      }
    }

    // 3. 创建新的 Stripe Customer
    const customer = await this.stripe.customers.create({
      email: userRecord.email,
      name: userRecord.name || undefined,
      phone: userRecord.phoneNumber || undefined,
      metadata: {
        userId: userId
      }
    }, { idempotencyKey: `customer:${userId}:${userRecord.stripeCustomerId || 'initial'}` });

    // 4. 更新用户记录
    await db.update(user)
      .set({ 
        stripeCustomerId: customer.id,
        updatedAt: new Date()
      })
      .where(eq(user.id, userId));

    return customer;
  }

  /**
   * 创建 Stripe 客户门户会话
   * @param customerId Stripe 客户 ID
   * @param returnUrl 完成后返回的 URL
   * @returns 门户会话对象，包含重定向 URL
   */
  async createCustomerPortal(customerId: string, returnUrl: string) {
    const portalSession = await this.stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl,
    });
    
    return portalSession;
  }

  /**
   * 关闭订单 (目前Stripe不支持)
   * @param orderId 订单ID
   * @returns 是否成功关闭
   */
  async closeOrder(orderId: string): Promise<boolean> {
    console.warn('Stripe does not support canceling orders via API. This is a no-op.');
    return false;
  }
}
