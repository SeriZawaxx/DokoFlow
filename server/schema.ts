import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const kv = sqliteTable("kv", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const sellers = sqliteTable("sellers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  storeName: text("store_name").notNull(),
  storeSlug: text("store_slug").notNull().unique(),
  plan: text("plan", { enum: ["free", "grow", "scale"] }).notNull().default("free"),
  isDemo: integer("is_demo").notNull().default(0),
  failedLogins: integer("failed_logins").notNull().default(0),
  lockedUntil: integer("locked_until", { mode: "timestamp_ms" }),
  lastLoginAt: integer("last_login_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const sessions = sqliteTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  sellerId: integer("seller_id").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const sellerSettings = sqliteTable("seller_settings", {
  sellerId: integer("seller_id").notNull(),
  key: text("key").notNull(),
  value: text("value").notNull(),
}, (t) => [primaryKey({ columns: [t.sellerId, t.key] })]);

export const products = sqliteTable("products", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sellerId: integer("seller_id"),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  price: integer("price").notNull(),
  compareAt: integer("compare_at"),
  stock: integer("stock").notNull().default(0),
  category: text("category").notNull().default("General"),
  status: text("status", { enum: ["active", "draft", "archived"] }).notNull().default("active"),
  emoji: text("emoji").notNull().default("🛍️"),
  imageBlobKey: text("image_blob_key"),
  hue: integer("hue").notNull().default(160),
  sold: integer("sold").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const orders = sqliteTable("orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sellerId: integer("seller_id"),
  code: text("code").notNull(),
  customer: text("customer").notNull(),
  phone: text("phone").notNull(),
  address: text("address").notNull(),
  city: text("city").notNull(),
  channel: text("channel").notNull().default("Storefront"),
  payment: text("payment", { enum: ["COD", "eSewa", "Khalti", "QR"] }).notNull().default("COD"),
  status: text("status", { enum: ["new", "confirmed", "packed", "shipped", "delivered", "cancelled"] }).notNull().default("new"),
  items: text("items").notNull().default("[]"),
  subtotal: integer("subtotal").notNull(),
  deliveryFee: integer("delivery_fee").notNull().default(0),
  total: integer("total").notNull(),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const channelConnections = sqliteTable("channel_connections", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sellerId: integer("seller_id").notNull(),
  provider: text("provider", { enum: ["facebook", "instagram"] }).notNull(),
  externalId: text("external_id").notNull(),
  externalName: text("external_name").notNull().default(""),
  username: text("username").notNull().default(""),
  pageId: text("page_id").notNull().default(""),
  // SHA-256 fingerprint only — the Meta access token itself is never stored
  // server-side; it stays in the seller's browser and is sent per request.
  tokenFingerprint: text("token_fingerprint").notNull().default(""),
  status: text("status").notNull().default("connected"),
  connectedAt: integer("connected_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  lastSyncAt: integer("last_sync_at", { mode: "timestamp_ms" }),
});

export const conversations = sqliteTable("conversations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sellerId: integer("seller_id"),
  externalKey: text("external_key"),
  externalUserId: text("external_user_id"),
  customer: text("customer").notNull(),
  channel: text("channel", { enum: ["Facebook", "Instagram", "WhatsApp", "TikTok"] }).notNull(),
  unread: integer("unread").notNull().default(0),
  aiEnabled: integer("ai_enabled").notNull().default(1),
  intent: text("intent").notNull().default("General"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const messages = sqliteTable("messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  conversationId: integer("conversation_id").notNull(),
  externalId: text("external_id"),
  sender: text("sender", { enum: ["customer", "ai", "human"] }).notNull(),
  text: text("text").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
