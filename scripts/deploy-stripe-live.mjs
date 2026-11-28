import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import dotenv from 'dotenv';

// Upload only the Stripe runtime secrets; retain all existing Worker secrets.
const root = process.cwd();
const appDir = path.join(root, 'apps/tanstack-app');
const build = JSON.parse(fs.readFileSync(path.join(appDir, 'dist/server/wrangler.json'), 'utf8'));
if (build.name !== 'aibodyeditor' || build.account_id !== 'c686d583b6d595875de1b8b73462fe42') throw new Error('Unexpected deployment target');
const env = dotenv.parse(fs.readFileSync(path.join(root, '.env.stripe.local')));
if (!/^[sr]k_live_/.test(env.STRIPE_SECRET_KEY || '') || !env.STRIPE_WEBHOOK_SECRET?.startsWith('whsec_')) throw new Error('Live Stripe configuration is incomplete');
const file = path.join(root, '.tmp/stripe-worker-secrets.json');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify({ STRIPE_SECRET_KEY: env.STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET: env.STRIPE_WEBHOOK_SECRET }), { mode: 0o600 });
try {
  const result = spawnSync(process.execPath, [
    path.join(appDir, 'node_modules/wrangler/bin/wrangler.js'), 'deploy',
    '--secrets-file', file, '--message', 'Enable live Stripe credit packs with signed idempotent fulfillment',
  ], { cwd: appDir, stdio: 'inherit', env: process.env });
  process.exitCode = result.status ?? 1;
} finally {
  fs.unlinkSync(file);
}
