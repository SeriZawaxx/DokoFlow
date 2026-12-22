import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

// DokoFlow on Netlify stores its data in a Turso (libSQL/SQLite) database —
// the same SQLite schema as the original app. Set these in Netlify:
//   TURSO_DATABASE_URL  e.g. libsql://dokoflow-yourname.turso.io
//   TURSO_AUTH_TOKEN    database auth token from Turso
// Tables are created automatically on first request.

const DDL = [
  `CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sellers (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
    store_name TEXT NOT NULL, store_slug TEXT NOT NULL UNIQUE,
    plan TEXT NOT NULL DEFAULT 'free', is_demo INTEGER NOT NULL DEFAULT 0,
    failed_logins INTEGER NOT NULL DEFAULT 0, locked_until INTEGER,
    last_login_at INTEGER, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, seller_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS sessions_seller_idx ON sessions (seller_id)`,
  `CREATE TABLE IF NOT EXISTS seller_settings (
    seller_id INTEGER NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL,
    PRIMARY KEY (seller_id, key))`,
  `CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT, seller_id INTEGER,
    name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    price INTEGER NOT NULL, compare_at INTEGER,
    stock INTEGER NOT NULL DEFAULT 0, category TEXT NOT NULL DEFAULT 'General',
    status TEXT NOT NULL DEFAULT 'active', emoji TEXT NOT NULL DEFAULT '🛍️',
    image_blob_key TEXT, hue INTEGER NOT NULL DEFAULT 160,
    sold INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS products_seller_idx ON products (seller_id)`,
  `CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT, seller_id INTEGER,
    code TEXT NOT NULL, customer TEXT NOT NULL, phone TEXT NOT NULL,
    address TEXT NOT NULL, city TEXT NOT NULL,
    channel TEXT NOT NULL DEFAULT 'Storefront', payment TEXT NOT NULL DEFAULT 'COD',
    status TEXT NOT NULL DEFAULT 'new', items TEXT NOT NULL DEFAULT '[]',
    subtotal INTEGER NOT NULL, delivery_fee INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS orders_seller_idx ON orders (seller_id)`,
  `CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT, seller_id INTEGER,
    external_key TEXT, external_user_id TEXT,
    customer TEXT NOT NULL, channel TEXT NOT NULL,
    unread INTEGER NOT NULL DEFAULT 0, ai_enabled INTEGER NOT NULL DEFAULT 1,
    intent TEXT NOT NULL DEFAULT 'General', updated_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS conversations_seller_idx ON conversations (seller_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS conversations_external_idx ON conversations (seller_id, external_key)`,
  `CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id INTEGER NOT NULL,
    external_id TEXT, sender TEXT NOT NULL, text TEXT NOT NULL,
    created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS messages_external_idx ON messages (external_id)`,
  `CREATE TABLE IF NOT EXISTS channel_connections (
    id INTEGER PRIMARY KEY AUTOINCREMENT, seller_id INTEGER NOT NULL,
    provider TEXT NOT NULL, external_id TEXT NOT NULL,
    external_name TEXT NOT NULL DEFAULT '', username TEXT NOT NULL DEFAULT '',
    page_id TEXT NOT NULL DEFAULT '', token_fingerprint TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'connected',
    connected_at INTEGER NOT NULL, last_sync_at INTEGER,
    UNIQUE (seller_id, provider))`,
];

let dbPromise: ReturnType<typeof init> | null = null;

async function init() {
  const url = process.env.TURSO_DATABASE_URL;
  const authToken = process.env.TURSO_AUTH_TOKEN;
  if (!url) {
    throw new Error(
      "Database not configured: set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Netlify environment variables (see README).",
    );
  }
  const db = drizzle(createClient({ url, authToken }), { schema });
  for (const stmt of DDL) await db.run(sql.raw(stmt));
  return db;
}

export function getDb() {
  if (!dbPromise) dbPromise = init();
  return dbPromise;
}
