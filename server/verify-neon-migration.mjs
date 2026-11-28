import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createDatabase } from './db.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SQLITE_PATH = path.join(__dirname, 'poonthalir.db');

const TABLES = [
  { name: 'admin_users', pk: 'id' },
  { name: 'revoked_tokens', pk: 'token_hash' },
  { name: 'store_settings', pk: 'id' },
  { name: 'categories', pk: 'id' },
  { name: 'suppliers', pk: 'id' },
  { name: 'monthly_campaigns', pk: 'id' },
  { name: 'pickup_slots', pk: 'id' },
  { name: 'store_holidays', pk: 'id' },
  { name: 'products', pk: 'id' },
  { name: 'product_variants', pk: 'id' },
  { name: 'promotions', pk: 'id' },
  { name: 'customer_orders', pk: 'id' },
  { name: 'order_items', pk: 'id' },
  { name: 'promotion_redemptions', pk: 'id' },
  { name: 'pickup_bookings', pk: 'id' },
  { name: 'purchase_entries', pk: 'id' },
  { name: 'stock_movements', pk: 'id' },
  { name: 'product_activity_logs', pk: 'id' },
  { name: 'loyalty_accounts', pk: 'id' },
  { name: 'loyalty_transactions', pk: 'id' },
  { name: 'product_reviews', pk: 'id' },
  { name: 'customer_feedback', pk: 'id' },
  { name: 'stock_alerts', pk: 'id' },
  { name: 'order_status_history', pk: 'id' },
  { name: 'whatsapp_notifications', pk: 'id' },
  { name: 'user', pk: 'id' },
  { name: 'session', pk: 'id' },
  { name: 'account', pk: 'id' },
  { name: 'verification', pk: 'id' },
  { name: 'schema_migrations', pk: 'id' },
];

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('Error: DATABASE_URL is not set in environment or .env');
    process.exit(1);
  }

  const sqlite = new DatabaseSync(SQLITE_PATH, { readOnly: true });
  const pgDb = createDatabase({ databaseUrl });

  try {
    await pgDb.healthCheck();
    let mismatches = 0;

    console.log('=== 1. Table Count & Primary-Key Set Comparison ===');
    for (const { name: table, pk } of TABLES) {
      const sqliteIds = new Set(
        sqlite.prepare(`SELECT "${pk}" AS pk FROM "${table}"`).all().map((r) => String(r.pk))
      );
      let pgIds;
      try {
        pgIds = new Set(
          (await pgDb.all(`SELECT "${pk}" AS pk FROM "${table}"`)).map((r) => String(r.pk))
        );
      } catch {
        pgIds = null;
      }

      if (!pgIds) {
        mismatches += 1;
        console.log(`${table.padEnd(26)} SQLite=${sqliteIds.size} Neon=MISSING_TABLE MISMATCH`);
        continue;
      }

      const missingInNeon = [...sqliteIds].filter((id) => !pgIds.has(id));
      const ok = missingInNeon.length === 0 && pgIds.size >= sqliteIds.size;
      if (!ok) mismatches += 1;
      console.log(
        `${table.padEnd(26)} SQLite=${String(sqliteIds.size).padEnd(5)} Neon=${String(pgIds.size).padEnd(5)} MissingIDs=${missingInNeon.length} ${ok ? 'OK' : 'MISMATCH'}`
      );
    }

    console.log('\n=== 2. Critical Record Content Spot-Checks ===');
    const checks = [
      {
        label: 'store_settings.store_name',
        sql: 'SELECT store_name AS val FROM store_settings WHERE id = 1',
      },
      {
        label: 'admin_users (username, email, role)',
        sql: "SELECT COALESCE(username, '') || '|' || email || '|' || role AS val FROM admin_users ORDER BY id",
        multi: true,
      },
      {
        label: 'categories.slugs',
        sql: 'SELECT slug AS val FROM categories ORDER BY slug',
        multi: true,
      },
      {
        label: 'pickup_slots.labels',
        sql: 'SELECT label AS val FROM pickup_slots ORDER BY display_order, label',
        multi: true,
      },
      {
        label: 'promotions.codes',
        sql: "SELECT COALESCE(code, title) AS val FROM promotions ORDER BY id",
        multi: true,
      },
    ];

    for (const c of checks) {
      const sVal = c.multi
        ? sqlite.prepare(c.sql).all().map((r) => r.val).join(', ')
        : sqlite.prepare(c.sql).get()?.val;
      const pVal = c.multi
        ? (await pgDb.all(c.sql)).map((r) => r.val).join(', ')
        : (await pgDb.get(c.sql))?.val;
      const match = sVal === pVal;
      if (!match) mismatches += 1;
      console.log(`- ${c.label}: ${match ? 'MATCH' : `MISMATCH (SQLite="${sVal}" vs Neon="${pVal}")`}`);
    }

    if (mismatches > 0) {
      console.error(`\nVerification finished with ${mismatches} mismatch(es).`);
      process.exitCode = 1;
    } else {
      console.log('\nALL_PK_SETS_COUNTS_AND_CONTENTS_VERIFIED');
    }
  } finally {
    sqlite.close();
    await pgDb.close();
  }
}

main().catch((err) => {
  console.error('Verification failed:', err?.message || err);
  process.exit(1);
});
