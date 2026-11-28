import fs from 'node:fs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import dotenv from 'dotenv';
import Stripe from 'stripe';
import pg from 'pg';
import { chromium } from '@playwright/test';

// Real live Checkout + real expiry callbacks. Never enters a payment method or charges money.
const origin = 'https://aibodyeditor.net';
const local = dotenv.parse(fs.readFileSync('.env.stripe.local'));
const database = dotenv.parse(fs.readFileSync('.env'));
assert.match(local.STRIPE_SECRET_KEY || '', /^[sr]k_live_/);
const stripe = new Stripe(local.STRIPE_SECRET_KEY, { maxNetworkRetries: 1 });
const account = await stripe.accounts.retrieve();
assert.equal(account.id, 'acct_1Ugca3GelOOAaEaP');
assert.equal(account.charges_enabled, true);
const client = new pg.Client({ connectionString: database.DATABASE_URL, connectionTimeoutMillis: 15000 });
await client.connect();
const email = `e2e-stripe-live-${randomUUID()}@example.com`;
const password = `E2e!${randomUUID()}Aa9`;
const report = { createdAt: new Date().toISOString(), account: account.id, checks: [], sessions: [], cleanedUp: false };
let browser;
let page;
let cookie = '';
let userId;
let customerId;
function check(name, condition) { assert.ok(condition, name); report.checks.push(name); }
async function api(path, body, authenticated = true, requestOrigin = origin) {
  const response = await fetch(`${origin}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', Origin: requestOrigin, ...(authenticated && cookie ? { Cookie: cookie } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(30000),
  });
  const text = await response.text();
  let data; try { data = JSON.parse(text); } catch { data = {}; }
  return { response, data };
}
try {
  const signup = await api('/api/auth/sign-up/email', { name: 'Stripe integration smoke test', email, password });
  check('Production sign-up succeeds', signup.response.ok && !!signup.data.user?.id);
  userId = signup.data.user.id;
  report.userId = userId;
  cookie = signup.response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  check('Session cookie issued', !!cookie);
  const before = (await client.query('SELECT credit_balance FROM "user" WHERE id = $1 AND email = $2', [userId, email])).rows[0];
  check('Dedicated test user exists', !!before);
  const denied = await api('/api/payment/initiate', { planId: 'bodyStarter', provider: 'stripe' }, false);
  check('Anonymous checkout rejected', denied.response.status === 401);
  const template = await api('/api/payment/initiate', { planId: 'monthly', provider: 'stripe' });
  check('Non-public plan rejected', template.response.status === 400);
  const foreignOrigin = await api('/api/payment/initiate', { planId: 'bodyStarter', provider: 'stripe' }, true, 'https://example.com');
  check('Foreign origin rejected', foreignOrigin.response.status === 403);
  browser = await chromium.launch({ channel: 'msedge' });
  page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 900 } });

  for (const pack of [{ id: 'bodyStarter', cents: 499, credits: 200 }, { id: 'bodyPro', cents: 999, credits: 1000 }, { id: 'bodyUltimate', cents: 2999, credits: 4000 }]) {
    const result = await api('/api/payment/initiate', { planId: pack.id, provider: 'stripe' });
    check(`${pack.id}: production checkout created (HTTP ${result.response.status})`, result.response.ok && !!result.data.providerOrderId);
    const session = await stripe.checkout.sessions.retrieve(result.data.providerOrderId);
    const item = { plan: pack.id, sessionId: session.id, orderId: session.metadata.orderId, amount: session.amount_total, currency: session.currency, expired: false };
    report.sessions.push(item);
    customerId = typeof session.customer === 'string' ? session.customer : session.customer?.id;
    check(`${pack.id}: live USD total matches`, session.livemode && session.amount_total === pack.cents && session.currency === 'usd');
    check(`${pack.id}: hosted Checkout URL`, new URL(result.data.paymentUrl).hostname === 'checkout.stripe.com');
    check(`${pack.id}: return URLs`, session.success_url.startsWith(`${origin}/payment-success?`) && session.cancel_url.startsWith(`${origin}/payment-cancel`));
    check(`${pack.id}: user and plan match`, session.metadata.userId === userId && session.metadata.planId === pack.id);
    const saved = (await client.query('SELECT status, metadata FROM "order" WHERE id = $1 AND user_id = $2', [item.orderId, userId])).rows[0];
    check(`${pack.id}: credits snapshot`, saved?.status === 'pending' && saved.metadata.credits === pack.credits);
    const verify = await api(`/api/payment/verify/stripe?session_id=${session.id}`);
    check(`${pack.id}: unpaid stays processing`, verify.response.ok && verify.data.status === 'processing' && verify.data.success === false);
    const anonymous = await api(`/api/payment/verify/stripe?session_id=${session.id}`, undefined, false);
    check(`${pack.id}: verification requires authentication`, anonymous.response.status === 401);
    await page.goto(result.data.paymentUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.getByText(new RegExp(`\\$${(pack.cents / 100).toFixed(2).replace('.', '\\.')}`)).first().waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: /^Pay|^支付|^付款/ }).first().waitFor({ state: 'visible', timeout: 20000 });
    check(`${pack.id}: real hosted Checkout renders in Edge`, new URL(page.url()).hostname === 'checkout.stripe.com');
    fs.mkdirSync('test-results/stripe', { recursive: true });
    await page.screenshot({ path: `test-results/stripe/checkout-${pack.id}.png`, fullPage: true, animations: 'disabled' });
    await stripe.checkout.sessions.expire(session.id);
    item.expired = true;
    console.log(JSON.stringify({ plan: pack.id, live: true, amount: session.amount_total, currency: session.currency, expired: true }));
  }

  // Observe delivery by Stripe, without forging any production webhook.
  let orders = [];
  for (let attempt = 0; attempt < 15; attempt++) {
    orders = (await client.query('SELECT id, status FROM "order" WHERE user_id = $1', [userId])).rows;
    if (orders.length === 2 && orders.every(item => item.status === 'canceled')) break;
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
  check('Real Stripe expiry callbacks canceled both orders', orders.length === 2 && orders.every(item => item.status === 'canceled'));
  const after = (await client.query('SELECT credit_balance FROM "user" WHERE id = $1', [userId])).rows[0];
  const ledger = (await client.query('SELECT count(*)::int AS count FROM credit_transaction WHERE user_id = $1 AND type = $2', [userId, 'purchase'])).rows[0];
  check('Unpaid sessions granted no credits', String(before.credit_balance) === String(after.credit_balance) && ledger.count === 0);
  const invalidSignature = await fetch(`${origin}/api/payment/webhook/stripe`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': 'invalid' }, body: '{}', signal: AbortSignal.timeout(15000),
  });
  check('Production webhook rejects invalid signature', invalidSignature.status === 400);
  if (customerId) {
    const customer = await stripe.customers.retrieve(customerId);
    assert.ok(!customer.deleted && customer.email === email, 'Cleanup must target the generated customer');
    await stripe.customers.del(customerId);
  }
  const removed = await client.query('DELETE FROM "user" WHERE id = $1 AND email = $2 RETURNING id', [userId, email]);
  check('Only the generated test user was cleaned up', removed.rowCount === 1);
  report.cleanedUp = true;
} catch (error) {
  // Do not dump Stripe errors, headers, cookies, or credentials.
  report.error = error instanceof assert.AssertionError ? error.message : (error.code || error.name);
  if (page) {
    fs.mkdirSync('test-results/stripe', { recursive: true });
    await page.screenshot({ path: 'test-results/stripe/checkout-diagnostic.png', fullPage: true });
    report.visibleButtons = await page.getByRole('button').allTextContents();
  }
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  for (const item of report.sessions.filter(item => !item.expired)) {
    try { await stripe.checkout.sessions.expire(item.sessionId); item.expired = true; } catch { /* retain for inspection */ }
  }
  await client.end();
  fs.mkdirSync('test-results/stripe', { recursive: true });
  fs.writeFileSync('test-results/stripe/live-smoke.json', JSON.stringify(report, null, 2));
  fs.writeFileSync(`test-results/stripe/live-smoke-${report.createdAt.replace(/[:.]/g, '-')}.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
