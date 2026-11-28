import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import dotenv from 'dotenv';

const root = process.cwd();
const appDir = path.join(root, 'apps/tanstack-app');
const values = dotenv.parse(fs.readFileSync(path.join(root, '.env.google.local')));
const clientId = values.GOOGLE_CLIENT_ID?.trim();
const clientSecret = values.GOOGLE_CLIENT_SECRET?.trim();
if (!/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(clientId || '') ||
    !clientSecret || clientSecret.length < 16 || /\s/.test(clientSecret)) {
  throw new Error('Fill GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.google.local');
}
if (process.argv.includes('--check')) {
  console.log('Google OAuth credential fields are present; values were not printed.');
} else {
  const build = JSON.parse(fs.readFileSync(path.join(appDir, 'dist/server/wrangler.json'), 'utf8'));
  if (build.name !== 'aibodyeditor' || build.account_id !== 'c686d583b6d595875de1b8b73462fe42' ||
      build.vars.BETTER_AUTH_URL !== 'https://aibodyeditor.net') throw new Error('Unexpected deployment target');
  const file = path.join(root, '.tmp/google-worker-secrets.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret }), { mode: 0o600 });
  try {
    const result = spawnSync(process.execPath, [
      path.join(appDir, 'node_modules/wrangler/bin/wrangler.js'), 'deploy',
      '--secrets-file', file, '--message', 'Enable Google login and preserve safe return destinations',
    ], { cwd: appDir, stdio: 'inherit', env: process.env });
    process.exitCode = result.status ?? 1;
  } finally {
    fs.unlinkSync(file);
  }
}
