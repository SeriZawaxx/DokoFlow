import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

// DokoFlow on Netlify stores its data in Supabase (Postgres). Set this in
// Netlify environment variables:
//   SUPABASE_DATABASE_URL  the "Transaction pooler" connection string from
//                          Supabase (Project -> Connect), with your database
//                          password filled in. It is server-only — never put
//                          it in frontend code or commit it to Git.
// Tables are created automatically on first request (or run
// supabase-schema.sql in the Supabase SQL editor yourself).

const DDL = [
  `CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sellers (
    id SERIAL PRIMARY KEY, name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
    store_name TEXT NOT NULL, store_slug TEXT NOT NULL UNIQUE,
    plan TEXT NOT NULL DEFAULT 'free', is_demo INTEGER NOT NULL DEFAULT 0,
    failed_logins INTEGER NOT NULL DEFAULT 0, locked_until TIMESTAMPTZ,
    last_login_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, seller_id INTEGER NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS sessions_seller_idx ON sessions (seller_id)`,
  `CREATE TABLE IF NOT EXISTS seller_settings (
    seller_id INTEGER NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL,
    PRIMARY KEY (seller_id, key))`,
  `CREATE TABLE IF NOT EXISTS products (
    id SERIAL PRIMARY KEY, seller_id INTEGER,
    name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    price INTEGER NOT NULL, compare_at INTEGER,
    stock INTEGER NOT NULL DEFAULT 0, category TEXT NOT NULL DEFAULT 'General',
    status TEXT NOT NULL DEFAULT 'active', emoji TEXT NOT NULL DEFAULT '🛍️',
    image_blob_key TEXT, hue INTEGER NOT NULL DEFAULT 160,
    sold INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS products_seller_idx ON products (seller_id)`,
  `CREATE TABLE IF NOT EXISTS orders (
    id SERIAL PRIMARY KEY, seller_id INTEGER,
    code TEXT NOT NULL, customer TEXT NOT NULL, phone TEXT NOT NULL,
    address TEXT NOT NULL, city TEXT NOT NULL,
    channel TEXT NOT NULL DEFAULT 'Storefront', payment TEXT NOT NULL DEFAULT 'COD',
    status TEXT NOT NULL DEFAULT 'new', items TEXT NOT NULL DEFAULT '[]',
    subtotal INTEGER NOT NULL, delivery_fee INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS orders_seller_idx ON orders (seller_id)`,
  `CREATE TABLE IF NOT EXISTS conversations (
    id SERIAL PRIMARY KEY, seller_id INTEGER,
    external_key TEXT, external_user_id TEXT,
    customer TEXT NOT NULL, channel TEXT NOT NULL,
    unread INTEGER NOT NULL DEFAULT 0, ai_enabled INTEGER NOT NULL DEFAULT 1,
    intent TEXT NOT NULL DEFAULT 'General',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS conversations_seller_idx ON conversations (seller_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS conversations_external_idx ON conversations (seller_id, external_key)`,
  `CREATE TABLE IF NOT EXISTS messages (
    id SERIAL PRIMARY KEY, conversation_id INTEGER NOT NULL,
    external_id TEXT, sender TEXT NOT NULL, text TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS messages_external_idx ON messages (external_id)`,
  `CREATE TABLE IF NOT EXISTS channel_connections (
    id SERIAL PRIMARY KEY, seller_id INTEGER NOT NULL,
    provider TEXT NOT NULL, external_id TEXT NOT NULL,
    external_name TEXT NOT NULL DEFAULT '', username TEXT NOT NULL DEFAULT '',
    page_id TEXT NOT NULL DEFAULT '', token_fingerprint TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'connected',
    connected_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_sync_at TIMESTAMPTZ,
    UNIQUE (seller_id, provider))`,
];

let dbPromise: ReturnType<typeof init> | null = null;

async function init() {
  const url = process.env.SUPABASE_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "Database not configured: set SUPABASE_DATABASE_URL in Netlify environment variables (see README).",
    );
  }
  // prepare: false is required for Supabase's transaction pooler (PgBouncer).
  const client = postgres(url, {
    prepare: false,
    max: 1,
    ssl: url.includes("sslmode=disable") ? false : "require",
  });
  const db = drizzle(client, { schema });
  for (const stmt of DDL) await db.execute(sql.raw(stmt));
  return db;
}

export function getDb() {
  if (!dbPromise) dbPromise = init();
  return dbPromise;
}
