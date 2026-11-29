import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import Stripe from 'stripe';
import { bodyCreditPlans, bodyCreditPriceEnvNames } from '../config/body-credit-packs';

const credentialsPath = path.resolve('.env.stripe.local');
const env = dotenv.parse(fs.readFileSync(credentialsPath));
const accountId = 'acct_1Ugca3GelOOAaEaP';
const endpointUrl = 'https://aibodyeditor.net/api/payment/webhook/stripe';
const events: Stripe.WebhookEndpointCreateParams.EnabledEvent[] = [
  'checkout.session.completed', 'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed', 'checkout.session.expired',
];
type BodyPlan = (typeof bodyCreditPlans)[keyof typeof bodyCreditPlans];
const plans = Object.values(bodyCreditPlans);

function offerKey(plan: BodyPlan) {
  return `aibodyeditor_${plan.id}_${Math.round(plan.amount * 100)}_${plan.credits}_usd`;
}

function productDetails(plan: BodyPlan) {
  return {
    name: `AI Body Editor — ${plan.i18n.en.name}`,
    description: `${plan.i18n.en.description}. ${plan.i18n.en.features.join('. ')}.`,
    metadata: {
      app: 'aibodyeditor', planId: plan.id, credits: String(plan.credits),
      offerKey: offerKey(plan), expires: 'never',
    },
  };
}

async function verifyPrice(stripe: Stripe, price: Stripe.Price, plan: BodyPlan) {
  if (!price.active || !price.livemode || price.unit_amount !== Math.round(plan.amount * 100) ||
      price.currency !== 'usd' || price.type !== 'one_time' || price.lookup_key !== offerKey(plan) ||
      price.metadata.app !== 'aibodyeditor' || price.metadata.planId !== plan.id ||
      price.metadata.credits !== String(plan.credits) || price.metadata.offerKey !== offerKey(plan)) {
    throw new Error(`Unexpected Stripe price for ${plan.id}`);
  }
  const productId = typeof price.product === 'string' ? price.product : price.product.id;
  const product = await stripe.products.retrieve(productId);
  const expected = productDetails(plan);
  if (product.deleted || !product.active || !product.livemode || product.name !== expected.name ||
      product.description !== expected.description || product.metadata.app !== expected.metadata.app ||
      product.metadata.planId !== plan.id || product.metadata.credits !== String(plan.credits) ||
      product.metadata.offerKey !== offerKey(plan) || product.metadata.expires !== 'never') {
    throw new Error(`Unexpected Stripe product for ${plan.id}`);
  }
  return product;
}

async function provisionPrices(stripe: Stripe) {
  const savedPrices: Record<string, string> = {};
  for (const plan of plans) {
    const lookupKey = offerKey(plan);
    // An inactive matching offer is a deliberate state; fail rather than duplicate it.
    let price = (await stripe.prices.list({ lookup_keys: [lookupKey], limit: 1 })).data[0];
    if (!price) {
      let product: Stripe.Product | undefined;
      for await (const candidate of stripe.products.list({ active: true, limit: 100 })) {
        if (candidate.metadata.app === 'aibodyeditor' && candidate.metadata.planId === plan.id &&
            candidate.metadata.credits === String(plan.credits) && candidate.metadata.offerKey === lookupKey) {
          product = candidate;
          break;
        }
      }
      // Version the product too: old Checkout pages retain their original credit description.
      if (!product) product = await stripe.products.create(productDetails(plan), {
        idempotencyKey: `aibodyeditor:product:${lookupKey}`,
      });
      price = await stripe.prices.create({
        product: product.id, currency: 'usd', unit_amount: Math.round(plan.amount * 100), lookup_key: lookupKey,
        metadata: productDetails(plan).metadata,
      }, { idempotencyKey: `aibodyeditor:price:${lookupKey}` });
    }
    const product = await verifyPrice(stripe, price, plan);
    if (!product.default_price) await stripe.products.update(product.id, { default_price: price.id });
    else if ((typeof product.default_price === 'string' ? product.default_price : product.default_price.id) !== price.id) {
      throw new Error(`Unexpected default price for ${plan.id}`);
    }
    savedPrices[bodyCreditPriceEnvNames[plan.id]] = price.id;
    console.log(JSON.stringify({ plan: plan.id, product: product.id, price: price.id,
      amount: price.unit_amount, credits: plan.credits, currency: price.currency, live: price.livemode }));
  }
  // Only switch the local IDs once every new offer has been fully validated.
  save(savedPrices);
}

/** Run only after the new website build is deployed. Never deletes transaction history. */
async function retirePreviousPrices(stripe: Stripe) {
  const current = new Map<string, { price: Stripe.Price; product: Stripe.Product }>();
  for (const plan of plans) {
    const priceId = env[bodyCreditPriceEnvNames[plan.id]];
    if (!priceId) throw new Error(`Missing current Stripe price for ${plan.id}`);
    const price = await stripe.prices.retrieve(priceId);
    const product = await verifyPrice(stripe, price, plan);
    current.set(plan.id, { price, product });
  }
  const currentProductIds = new Set([...current.values()].map(item => item.product.id));
  const previous: Array<{ product: Stripe.Product; prices: Stripe.Price[] }> = [];
  // Complete all scope checks before archiving anything.
  for await (const product of stripe.products.list({ active: true, limit: 100 })) {
    const replacement = current.get(product.metadata.planId);
    if (product.metadata.app !== 'aibodyeditor' || !replacement || currentProductIds.has(product.id)) continue;
    if (!product.livemode || product.created > replacement.price.created) {
      throw new Error(`Unexpected additional product for ${product.metadata.planId}`);
    }
    const prices: Stripe.Price[] = [];
    for await (const price of stripe.prices.list({ product: product.id, active: true, limit: 100 })) {
      if (!price.livemode || price.type !== 'one_time' || price.currency !== 'usd' ||
          price.metadata.app !== 'aibodyeditor' || price.metadata.planId !== product.metadata.planId ||
          price.created > replacement.price.created) {
        throw new Error(`Unrecognized active price on previous product ${product.id}`);
      }
      prices.push(price);
    }
    previous.push({ product, prices });
  }
  for (const { product, prices } of previous) {
    // Stripe does not allow archiving a product's default Price. Retire the
    // product itself and keep that immutable Price for historical orders.
    await stripe.products.update(product.id, { active: false });
    console.log(JSON.stringify({ archivedProduct: product.id, plan: product.metadata.planId }));
    const defaultPriceId = typeof product.default_price === 'string'
      ? product.default_price : product.default_price?.id;
    for (const price of prices) {
      if (price.id === defaultPriceId) {
        console.log(JSON.stringify({ retainedDefaultPrice: price.id, archivedProduct: product.id }));
        continue;
      }
      await stripe.prices.update(price.id, { active: false });
      console.log(JSON.stringify({ archivedPrice: price.id, plan: price.metadata.planId }));
    }
  }
}

function save(values: Record<string, string>) {
  Object.assign(env, values);
  fs.writeFileSync(credentialsPath, '# AI Body Editor live Stripe configuration. Git ignored.\n' +
    Object.entries(env).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join('\n') + '\n');
}

async function main() {
  if (!/^[sr]k_live_/.test(env.STRIPE_SECRET_KEY || '')) throw new Error('A live Stripe secret/restricted key is required');
  const stripe = new Stripe(env.STRIPE_SECRET_KEY, { maxNetworkRetries: 2 });
  const account = await stripe.accounts.retrieve(null);
  if (account.id !== accountId) throw new Error('The Stripe key belongs to a different account');
  console.log(JSON.stringify({ account: account.id, chargesEnabled: account.charges_enabled, payoutsEnabled: account.payouts_enabled, country: account.country }));
  if (!account.charges_enabled) throw new Error('Stripe account is not enabled for live charges');
  if (!process.argv.includes('--apply')) return;
  if (process.argv.includes('--retire-previous')) {
    if (process.argv.includes('--prices-only')) throw new Error('Retirement must run separately after deployment');
    await retirePreviousPrices(stripe);
    return;
  }
  await provisionPrices(stripe);
  if (process.argv.includes('--prices-only')) return;
  const endpoints = await stripe.webhookEndpoints.list({ limit: 100 });
  let endpoint = endpoints.data.find(item => item.url === endpointUrl);
  if (endpoint) {
    if (!env.STRIPE_WEBHOOK_SECRET) throw new Error('Webhook already exists; copy its signing secret into STRIPE_WEBHOOK_SECRET');
    endpoint = await stripe.webhookEndpoints.update(endpoint.id, { enabled_events: events, disabled: false });
  } else {
    endpoint = await stripe.webhookEndpoints.create({
      url: endpointUrl, enabled_events: events, api_version: '2026-11-18.endive',
      description: 'AI Body Editor live credit purchase fulfillment',
      metadata: { app: 'aibodyeditor' },
    }, { idempotencyKey: 'aibodyeditor:webhook:live:v1' });
    if (!endpoint.secret) throw new Error('Stripe did not return a webhook signing secret');
    save({ STRIPE_WEBHOOK_SECRET: endpoint.secret });
  }
  save({ STRIPE_WEBHOOK_ENDPOINT_ID: endpoint.id });
  console.log(JSON.stringify({ webhook: endpoint.id, url: endpoint.url, status: endpoint.status, events: endpoint.enabled_events }));
}

main().catch(error => {
  // Never print the SDK request, headers, credentials, or payload.
  console.error(error instanceof Stripe.errors.StripeError ? `Stripe setup failed: ${error.type} (${error.code || error.statusCode || 'request failed'})` : error.message);
  process.exitCode = 1;
});
