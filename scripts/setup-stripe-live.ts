import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import Stripe from 'stripe';
import { bodyCreditPlans } from '../config/body-credit-packs';

const credentialsPath = path.resolve('.env.stripe.local');
const env = dotenv.parse(fs.readFileSync(credentialsPath));
const accountId = 'acct_1Ugca3GelOOAaEaP';
const endpointUrl = 'https://aibodyeditor.net/api/payment/webhook/stripe';
const events: Stripe.WebhookEndpointCreateParams.EnabledEvent[] = [
  'checkout.session.completed', 'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed', 'checkout.session.expired',
];

function save(values: Record<string, string>) {
  Object.assign(env, values);
  fs.writeFileSync(credentialsPath, '# AI Body Editor live Stripe configuration. Git ignored.\n' +
    Object.entries(env).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join('\n') + '\n');
}

async function main() {
  if (!/^[sr]k_live_/.test(env.STRIPE_SECRET_KEY || '')) throw new Error('A live Stripe secret/restricted key is required');
  const stripe = new Stripe(env.STRIPE_SECRET_KEY, { maxNetworkRetries: 2 });
  const account = await stripe.accounts.retrieve();
  if (account.id !== accountId) throw new Error('The Stripe key belongs to a different account');
  console.log(JSON.stringify({ account: account.id, chargesEnabled: account.charges_enabled, payoutsEnabled: account.payouts_enabled, country: account.country }));
  if (!account.charges_enabled) throw new Error('Stripe account is not enabled for live charges');
  if (!process.argv.includes('--apply')) return;

  for (const plan of Object.values(bodyCreditPlans)) {
    const lookupKey = `aibodyeditor_${plan.id}_${plan.amount * 100}_${plan.credits}_usd`;
    let price = (await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 })).data[0];
    if (!price) {
      const products = await stripe.products.list({ active: true, limit: 100 });
      let product = products.data.find(item => item.metadata.app === 'aibodyeditor' && item.metadata.planId === plan.id);
      if (!product) product = await stripe.products.create({
        name: `AI Body Editor — ${plan.i18n.en.name}`, description: plan.i18n.en.description,
        metadata: { app: 'aibodyeditor', planId: plan.id, credits: String(plan.credits) },
      }, { idempotencyKey: `aibodyeditor:product:${plan.id}` });
      price = await stripe.prices.create({
        product: product.id, currency: 'usd', unit_amount: plan.amount * 100, lookup_key: lookupKey,
        metadata: { app: 'aibodyeditor', planId: plan.id, credits: String(plan.credits) },
      }, { idempotencyKey: `aibodyeditor:price:${lookupKey}` });
    }
    if (!price.livemode || price.unit_amount !== plan.amount * 100 || price.currency !== 'usd' || price.type !== 'one_time') {
      throw new Error(`Unexpected Stripe price for ${plan.id}`);
    }
    save({ [plan.id === 'bodyStarter' ? 'STRIPE_PRICE_BODY_STARTER' : 'STRIPE_PRICE_BODY_PRO']: price.id });
    console.log(JSON.stringify({ plan: plan.id, price: price.id, amount: price.unit_amount, currency: price.currency, live: price.livemode }));
  }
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
