import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

describe('Mini database purchase limit', () => {
  it('permits one active Mini order per account, while expired orders and other packs remain independent', () => {
    const db = new DatabaseSync(':memory:');
    try {
      db.exec('CREATE TABLE "order" (id TEXT PRIMARY KEY, user_id TEXT, plan_id TEXT, status TEXT)');
      db.exec(readFileSync('libs/database/migrations/body-mini-once.sql', 'utf8'));
      const insert = db.prepare('INSERT INTO "order" VALUES (?, ?, ?, ?)');
      insert.run('first', 'u1', 'bodyMini', 'pending');
      expect(() => insert.run('second-tab', 'u1', 'bodyMini', 'pending')).toThrow();
      db.exec("UPDATE \"order\" SET status='canceled' WHERE id='first'");
      insert.run('second', 'u1', 'bodyMini', 'pending');
      db.exec("UPDATE \"order\" SET status='paid' WHERE id='second'");
      expect(() => insert.run('second-purchase', 'u1', 'bodyMini', 'pending')).toThrow();
      db.exec("UPDATE \"order\" SET status='refunded' WHERE id='second'");
      expect(() => insert.run('after-refund', 'u1', 'bodyMini', 'pending')).toThrow();
      insert.run('other-user', 'u2', 'bodyMini', 'pending');
      insert.run('pro1', 'u1', 'bodyPro', 'paid');
      insert.run('pro2', 'u1', 'bodyPro', 'pending');
    } finally { db.close(); }
  });
});
