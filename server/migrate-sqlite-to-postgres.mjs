import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createDatabase } from './db.mjs';
import { initSchema } from './initDb.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SQLITE_PATH = path.join(__dirname, 'poonthalir.db');

const TABLES_IN_ORDER = [
  'admin_users',
  'revoked_tokens',
  'store_settings',
  'categories',
  'suppliers',
  'monthly_campaigns',
  'pickup_slots',
  'store_holidays',
  'products',
  'product_variants',
  'promotions',
  'customer_orders',
  'order_items',
  'promotion_redemptions',
  'pickup_bookings',
  'purchase_entries',
  'stock_movements',
  'product_activity_logs',
  'loyalty_accounts',
  'loyalty_transactions',
  'product_reviews',
  'customer_feedback',
  'stock_alerts',
  'order_status_history',
  'whatsapp_notifications',
  'user',
  'session',
  'account',
  'verification',
  'upi_payment_accounts',
  'upi_payment_attempts',
  'cashfree_payments',
  'cashfree_webhook_events',
  'payu_payments',
  'payu_webhook_events',
  'whatsapp_senders',
  'whatsapp_notification_settings',
  'whatsapp_templates',
  'whatsapp_webhook_events',
  'whatsapp_audit_logs',
];

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('Error: DATABASE_URL is not set in environment or .env');
    process.exit(1);
  }

  const sqlite = new DatabaseSync(SQLITE_PATH);
  const pgDb = createDatabase({ databaseUrl });

  try {
    console.log('1. Initializing PostgreSQL schema on Neon...');
    await initSchema(pgDb);

    // 1b. Fix any pre-existing column type mismatches (idempotent ALTER TABLE)
    console.log('1b. Applying column type fixes on Neon (idempotent)...');
    const expiresAtType = await pgDb.get(
      `SELECT data_type FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'revoked_tokens' AND column_name = 'expires_at'`
    );
    if (expiresAtType && expiresAtType.data_type === 'integer') {
      console.log('    Altering revoked_tokens.expires_at: integer -> bigint');
      await pgDb.exec(`ALTER TABLE revoked_tokens ALTER COLUMN expires_at TYPE BIGINT`);
    } else {
      console.log(`    revoked_tokens.expires_at is already ${expiresAtType?.data_type ?? 'unknown'} — no change needed`);
    }

    console.log('2. Migrating rows from SQLite to Neon PostgreSQL inside a single atomic transaction...');
    await pgDb.transaction(async (tx) => {
      for (const table of TABLES_IN_ORDER) {
        const exists = sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table);
        if (!exists) {
          console.log(`   - ${table}: not present in SQLite (skipped)`);
          continue;
        }
        const rows = sqlite.prepare(`SELECT * FROM "${table}"`).all();
        if (rows.length === 0) {
          console.log(`   - ${table}: 0 rows (skipped)`);
          continue;
        }

        const cols = Object.keys(rows[0]);
        const colList = cols.map((c) => `"${c}"`).join(', ');
        const placeholders = cols.map(() => '?').join(', ');
        const sql = `INSERT INTO "${table}" (${colList}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;

        let inserted = 0;
        for (const row of rows) {
          const vals = cols.map((c) => row[c]);
          const res = await tx.run(sql, ...vals);
          inserted += res.rowCount || 0;
        }

        console.log(`   - ${table}: ${rows.length} source rows -> ${inserted} inserted`);
      }

      await tx.run(
        'INSERT INTO schema_migrations (id) VALUES (?) ON CONFLICT DO NOTHING',
        '002_sqlite_data_migration'
      );
    });
    console.log('Migration complete!');
  } finally {
    sqlite.close();
    await pgDb.close();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});

