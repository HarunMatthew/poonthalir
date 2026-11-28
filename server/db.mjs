import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

const { Pool, types } = pg;

// Keep numeric, bigint, date, and timestamp values consistent with SQLite JS types
types.setTypeParser(20, (val) => (val === null ? null : parseInt(val, 10)));
types.setTypeParser(1700, (val) => (val === null ? null : parseFloat(val)));
types.setTypeParser(1082, (val) => val);
types.setTypeParser(1114, (val) => val);
types.setTypeParser(1184, (val) => val);

function normalizeParams(args) {
  if (args.length === 1 && Array.isArray(args[0])) return args[0];
  return args;
}

export function convertPlaceholders(sql) {
  let out = '';
  let idx = 1;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (ch === "'" && !inDouble) {
      out += ch;
      if (inSingle && next === "'") {
        out += next;
        i += 1;
      } else {
        inSingle = !inSingle;
      }
      continue;
    }

    if (ch === '"' && !inSingle) {
      out += ch;
      inDouble = !inDouble;
      continue;
    }

    if (ch === '?' && !inSingle && !inDouble) {
      out += `$${idx}`;
      idx += 1;
      continue;
    }

    out += ch;
  }

  return out;
}

export function preparePgSql(sql) {
  let converted = sql.replace(/datetime\('now'\)/gi, "TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')");
  converted = convertPlaceholders(converted);
  return converted;
}

export function createDatabase({ dbPath, databaseUrl = process.env.DATABASE_URL } = {}) {
  const isPostgres = process.env.USE_LOCAL_SQLITE !== '1' && Boolean(databaseUrl && databaseUrl.trim());

  if (isPostgres) {
    const cleanUrl = databaseUrl.trim();
    const useSsl = !/localhost|127\.0\.0\.1/i.test(cleanUrl);
    const pool = new Pool({
      connectionString: cleanUrl,
      max: Number(process.env.PG_POOL_MAX || 10),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 30000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    });

    pool.on('error', (err) => {
      console.error('[Neon PG Pool Error]', err?.message || err);
    });

    const wrapExecutor = (executor) => ({
      mode: 'postgres',
      isPostgres: true,
      async get(sql, ...args) {
        const params = normalizeParams(args);
        const res = await executor.query(preparePgSql(sql), params);
        return res.rows[0];
      },
      async all(sql, ...args) {
        const params = normalizeParams(args);
        const res = await executor.query(preparePgSql(sql), params);
        return res.rows;
      },
      async run(sql, ...args) {
        const params = normalizeParams(args);
        const res = await executor.query(preparePgSql(sql), params);
        return { changes: res.rowCount ?? 0, rowCount: res.rowCount ?? 0 };
      },
      async exec(sql) {
        await executor.query(sql);
      },
    });

    const base = wrapExecutor(pool);

    return {
      ...base,
      pool,
      async transaction(fn) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const tx = wrapExecutor(client);
          const result = await fn(tx);
          await client.query('COMMIT');
          return result;
        } catch (err) {
          try {
            await client.query('ROLLBACK');
          } catch (rollbackErr) {
            console.error('[PG Rollback Error]', rollbackErr?.message || rollbackErr);
          }
          throw err;
        } finally {
          client.release();
        }
      },
      async healthCheck() {
        await pool.query('SELECT 1 AS ok');
        return { ok: true, mode: 'neon-postgres' };
      },
      async close() {
        await pool.end();
      },
    };
  }

  // Local SQLite fallback for offline/local development
  if (!dbPath) {
    throw new Error('dbPath is required when DATABASE_URL is not configured.');
  }
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const sqlite = new DatabaseSync(dbPath);
  sqlite.exec('PRAGMA foreign_keys = ON;');

  const sqliteApi = {
    mode: 'sqlite',
    isPostgres: false,
    sqlite,
    async get(sql, ...args) {
      const params = normalizeParams(args);
      return sqlite.prepare(sql).get(...params);
    },
    async all(sql, ...args) {
      const params = normalizeParams(args);
      return sqlite.prepare(sql).all(...params);
    },
    async run(sql, ...args) {
      const params = normalizeParams(args);
      const info = sqlite.prepare(sql).run(...params);
      return { changes: Number(info?.changes || 0), rowCount: Number(info?.changes || 0) };
    },
    async exec(sql) {
      sqlite.exec(sql);
    },
    async transaction(fn) {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(sqliteApi);
        sqlite.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          sqlite.exec('ROLLBACK');
        } catch {
          // ignore rollback failure if already rolled back
        }
        throw err;
      }
    },
    async healthCheck() {
      sqlite.prepare('SELECT 1 AS ok').get();
      return { ok: true, mode: 'local-sqlite' };
    },
    async close() {
      sqlite.close();
    },
  };

  return sqliteApi;
}

