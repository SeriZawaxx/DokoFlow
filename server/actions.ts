import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { deleteBlob, blobUrl, putBlob } from "./blobs";
import { getDb } from "./db";
import * as schema from "./schema";

// Local defineAction: validates the request with the same Zod schemas the
// original app used, then runs the handler. The Netlify Function dispatches
// { action, args } POSTs to these.
function defineAction<R extends z.ZodType, S extends z.ZodType>(def: {
  description: string;
  request: R;
  response: S;
  handler: (args: z.infer<R>) => Promise<z.infer<S>>;
}) {
  return async (raw: z.infer<R>): Promise<z.infer<S>> =>
    def.handler(def.request.parse(raw) as z.infer<R>);
}

// ---------- output shapes ----------
const productOut = z.object({
  id: z.number(), name: z.string(), description: z.string(), price: z.number(),
  compareAt: z.number().nullable(), stock: z.number(), category: z.string(),
  status: z.enum(["active", "draft", "archived"]), emoji: z.string(), hue: z.number(), sold: z.number(),
  imageUrl: z.string().nullable(),
});
const orderItem = z.object({ productId: z.number(), name: z.string(), price: z.number(), qty: z.number(), emoji: z.string() });
const orderOut = z.object({
  id: z.number(), code: z.string(), customer: z.string(), phone: z.string(), address: z.string(),
  city: z.string(), channel: z.string(), payment: z.enum(["COD", "eSewa", "Khalti", "QR"]),
  status: z.enum(["new", "confirmed", "packed", "shipped", "delivered", "cancelled"]),
  items: z.array(orderItem), subtotal: z.number(), deliveryFee: z.number(), total: z.number(),
  note: z.string(), createdAt: z.string(),
});
const messageOut = z.object({ id: z.number(), sender: z.enum(["customer", "ai", "human"]), text: z.string(), createdAt: z.string() });
const conversationOut = z.object({
  id: z.number(), customer: z.string(), channel: z.enum(["Facebook", "Instagram", "WhatsApp", "TikTok"]),
  unread: z.number(), aiEnabled: z.boolean(), intent: z.string(), updatedAt: z.string(),
  live: z.boolean(),
  messages: z.array(messageOut), suggestedReply: z.string(),
});
const aiSettings = z.object({
  businessDescription: z.string(), tone: z.string(), languages: z.array(z.string()),
  deliveryRules: z.string(), codRules: z.string(), escalationRules: z.string(),
  greeting: z.string(), aiAutoReply: z.boolean(),
});
const storeSettings = z.object({
  productName: z.string(), storeName: z.string(), tagline: z.string(), phone: z.string(),
  email: z.string(), address: z.string(), brandColor: z.string(),
  deliveryInside: z.number(), deliveryOutside: z.number(), freeDeliveryAbove: z.number(),
  esewaId: z.string(), khaltiId: z.string(), notifyNewOrder: z.boolean(),
  notifyLowStock: z.boolean(), notifyDailySummary: z.boolean(),
});
const integrationOut = z.object({ id: z.string(), name: z.string(), kind: z.string(), status: z.enum(["demo", "setup", "connected_demo"]), detail: z.string() });
const sellerOut = z.object({
  id: z.number(), name: z.string(), email: z.string(), storeName: z.string(), storeSlug: z.string(),
  plan: z.enum(["free", "grow", "scale"]), isDemo: z.boolean(),
  createdAt: z.string(), lastLoginAt: z.string().nullable(),
});
type SellerRow = typeof schema.sellers.$inferSelect;
const toSellerOut = (s: SellerRow): z.infer<typeof sellerOut> => ({
  id: s.id, name: s.name, email: s.email, storeName: s.storeName, storeSlug: s.storeSlug,
  plan: s.plan, isDemo: s.isDemo !== 0,
  createdAt: s.createdAt.toISOString(), lastLoginAt: s.lastLoginAt ? s.lastLoginAt.toISOString() : null,
});

const sessionTokenField = z.string().min(10).max(200);
const emailField = z.string().trim().toLowerCase().max(160)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address.");
const passwordField = z.string().min(8, "Password must be at least 8 characters.").max(128);

// ---------- defaults per seller ----------
function defaultAi(storeName: string): z.infer<typeof aiSettings> {
  return {
    businessDescription: `${storeName} sells quality products and delivers all over Nepal with cash on delivery.`,
    tone: "Friendly & helpful",
    languages: ["English", "Nepali", "Romanized Nepali"],
    deliveryRules: "Inside Kathmandu Valley: Rs. 100, delivered in 1–2 days. Outside valley: Rs. 200, 3–5 days. Free delivery on orders above Rs. 3,000.",
    codRules: "Cash on delivery available nationwide. For orders above Rs. 10,000 we ask for Rs. 500 advance via eSewa/Khalti.",
    escalationRules: "Hand over to a human for refunds, damaged items, bulk/wholesale orders, or when the customer asks for a person.",
    greeting: `Namaste! 🙏 ${storeName} ma swagat chha. Ke sahayog garna sakchhu?`,
    aiAutoReply: true,
  };
}
const DEMO_AI: z.infer<typeof aiSettings> = {
  ...defaultAi("Himalayan Threads"),
  businessDescription: "Himalayan Threads sells everyday clothing and accessories made for Nepali weather — hoodies, tees, kurtis and bags. We deliver all over Nepal with cash on delivery.",
};
function defaultStore(storeName: string, email: string): z.infer<typeof storeSettings> {
  return {
    productName: "DokoFlow", storeName, tagline: "", phone: "", email, address: "",
    brandColor: "#0E9F6E", deliveryInside: 100, deliveryOutside: 200, freeDeliveryAbove: 3000,
    esewaId: "", khaltiId: "", notifyNewOrder: true, notifyLowStock: true, notifyDailySummary: false,
  };
}
const DEMO_STORE: z.infer<typeof storeSettings> = {
  ...defaultStore("Himalayan Threads", "hello@himalayanthreads.example"),
  tagline: "Everyday fashion, delivered anywhere in Nepal",
  phone: "98XXXXXXXX", address: "Thamel, Kathmandu", esewaId: "98XXXXXXXX", khaltiId: "98XXXXXXXX",
};
const DEFAULT_INTEGRATIONS: z.infer<typeof integrationOut>[] = [
  { id: "facebook", name: "Facebook Page", kind: "Channel", status: "connected_demo", detail: "Demo inbox connected — live Page connection needs Meta app review." },
  { id: "instagram", name: "Instagram", kind: "Channel", status: "connected_demo", detail: "Demo DMs flowing in — live connection needs a Business account + Meta approval." },
  { id: "whatsapp", name: "WhatsApp Business", kind: "Channel", status: "setup", detail: "Needs WhatsApp Business Platform number and template approval." },
  { id: "tiktok", name: "TikTok Shop / DMs", kind: "Channel", status: "demo", detail: "Demo conversations shown. Live TikTok messaging depends on regional API access." },
  { id: "esewa", name: "eSewa", kind: "Payment", status: "setup", detail: "Add your merchant ID in Settings. Live checkout needs eSewa merchant onboarding." },
  { id: "khalti", name: "Khalti", kind: "Payment", status: "setup", detail: "Add your Khalti merchant ID. Live checkout needs Khalti merchant onboarding." },
  { id: "courier", name: "Courier partner", kind: "Delivery", status: "demo", detail: "Demo dispatch labels. Connect Pathao / Nepal Can Move / local courier later." },
];
const freshIntegrations = (): z.infer<typeof integrationOut>[] =>
  DEFAULT_INTEGRATIONS.map((i) => i.status === "connected_demo" ? { ...i, status: "setup" as const } : i);

// ---------- password & session crypto (Web Crypto) ----------
const enc = new TextEncoder();
function b64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const PBKDF2_ITERATIONS = 120_000;
async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt.buffer as ArrayBuffer, iterations }, key, 256);
  return new Uint8Array(bits);
}
async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${b64(salt)}$${b64(hash)}`;
}
async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 1_000 || iterations > 2_000_000) return false;
  let salt: Uint8Array, expected: Uint8Array;
  try { salt = unb64(parts[2]!); expected = unb64(parts[3]!); } catch { return false; }
  const actual = await pbkdf2(password, salt, iterations);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i]! ^ expected[i]!;
  return diff === 0;
}
async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const SESSION_DAYS = 30;
async function createSession(sellerId: number): Promise<string> {
  const token = b64(crypto.getRandomValues(new Uint8Array(32))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  const db = (await getDb());
  await db.insert(schema.sessions).values({
    tokenHash: await sha256Hex(token), sellerId,
    expiresAt: new Date(Date.now() + SESSION_DAYS * 24 * 3600_000),
  });
  await db.update(schema.sellers).set({ lastLoginAt: new Date() }).where(eq(schema.sellers.id, sellerId));
  return token;
}
async function sellerForToken(token: string): Promise<SellerRow | null> {
  const db = (await getDb());
  const tokenHash = await sha256Hex(token);
  const [session] = await db.select().from(schema.sessions).where(eq(schema.sessions.tokenHash, tokenHash));
  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now()) {
    await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, tokenHash));
    return null;
  }
  const [seller] = await db.select().from(schema.sellers).where(eq(schema.sellers.id, session.sellerId));
  return seller ?? null;
}
async function requireSeller(token: string): Promise<SellerRow> {
  const seller = await sellerForToken(token);
  if (!seller) throw new Error("Your session has expired. Please log in again.");
  return seller;
}

// ---------- per-seller settings ----------
async function getSetting<T>(sellerId: number, key: string, fallback: T): Promise<T> {
  const db = (await getDb());
  const [row] = await db.select().from(schema.sellerSettings)
    .where(and(eq(schema.sellerSettings.sellerId, sellerId), eq(schema.sellerSettings.key, key)));
  if (!row) return fallback;
  try { return { ...fallback, ...(JSON.parse(row.value) as object) } as T; } catch { return fallback; }
}
async function setSetting(sellerId: number, key: string, value: unknown) {
  const db = (await getDb());
  const v = JSON.stringify(value);
  const [existing] = await db.select().from(schema.sellerSettings)
    .where(and(eq(schema.sellerSettings.sellerId, sellerId), eq(schema.sellerSettings.key, key)));
  if (existing) {
    await db.update(schema.sellerSettings).set({ value: v })
      .where(and(eq(schema.sellerSettings.sellerId, sellerId), eq(schema.sellerSettings.key, key)));
  } else {
    await db.insert(schema.sellerSettings).values({ sellerId, key, value: v });
  }
}
async function initSellerSettings(seller: SellerRow, demo: boolean) {
  await setSetting(seller.id, "ai", demo ? DEMO_AI : defaultAi(seller.storeName));
  await setSetting(seller.id, "store", demo ? DEMO_STORE : defaultStore(seller.storeName, seller.email));
  await setSetting(seller.id, "integrations", { list: demo ? DEFAULT_INTEGRATIONS : freshIntegrations() });
}
function slugify(name: string): string {
  const slug = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  return slug || "store";
}
async function uniqueSlug(base: string): Promise<string> {
  const db = (await getDb());
  let candidate = base;
  for (let n = 2; ; n++) {
    const [taken] = await db.select({ id: schema.sellers.id }).from(schema.sellers)
      .where(eq(schema.sellers.storeSlug, candidate));
    if (!taken) return candidate;
    candidate = `${base}-${n}`;
  }
}

// ---------- demo workspace (preserves the original prototype data) ----------
const DEMO_PRODUCTS = [
  { name: "CloudSoft Hoodie — Sage", description: "Brushed fleece hoodie, perfect for Kathmandu mornings. Sizes S–XXL.", price: 1899, compareAt: 2499, stock: 42, category: "Clothing", emoji: "🧥", hue: 155, sold: 318 },
  { name: "Everyday Cotton Tee — White", description: "220 GSM combed cotton tee. Pre-shrunk, regular fit.", price: 799, compareAt: 999, stock: 120, category: "Clothing", emoji: "👕", hue: 200, sold: 542 },
  { name: "Festive Kurti Set — Maroon", description: "Rayon kurti with palazzo and dupatta. Sizes M–XXL.", price: 2299, compareAt: 2999, stock: 18, category: "Clothing", emoji: "👗", hue: 340, sold: 204 },
  { name: "Trail Backpack 25L", description: "Water-resistant daypack with laptop sleeve, fits 15.6 inch.", price: 1749, compareAt: null, stock: 35, category: "Bags", emoji: "🎒", hue: 28, sold: 156 },
  { name: "Handloom Dhaka Cap", description: "Traditional Dhaka weave cap, adjustable strap.", price: 549, compareAt: 699, stock: 8, category: "Accessories", emoji: "🧢", hue: 45, sold: 289 },
  { name: "Monsoon Rain Jacket", description: "Packable waterproof jacket with sealed seams.", price: 1599, compareAt: 1999, stock: 0, category: "Clothing", emoji: "🌧️", hue: 215, sold: 431 },
  { name: "Wool Blend Shawl — Cream", description: "Soft winter shawl, 200 × 70 cm.", price: 1249, compareAt: null, stock: 26, category: "Accessories", emoji: "🧣", hue: 35, sold: 97 },
  { name: "Canvas Tote — Kathmandu Print", description: "Heavy canvas tote with city skyline print.", price: 649, compareAt: 849, stock: 64, category: "Bags", emoji: "👜", hue: 160, sold: 173 },
];

async function seedDemoData(sellerId: number) {
  const db = (await getDb());
  const now = Date.now();
  const inserted: { id: number }[] = [];
  for (const p of DEMO_PRODUCTS) {
    const [row] = await db.insert(schema.products)
      .values({ ...p, sellerId, status: "active" as const, createdAt: new Date(now) })
      .returning({ id: schema.products.id });
    if (row) inserted.push(row);
  }
  const pid = (i: number) => inserted[i]?.id ?? 1;
  const item = (i: number, qty: number) => {
    const p = DEMO_PRODUCTS[i]!;
    return { productId: pid(i), name: p.name, price: p.price, qty, emoji: p.emoji };
  };
  const demoOrders = [
    { customer: "Priya Shrestha", phone: "9841XXXXXX", address: "Baneshwor, near Everest Hotel", city: "Kathmandu", channel: "Instagram", payment: "COD" as const, status: "new" as const, items: [item(0, 1), item(4, 1)], fee: 100, hours: 2, note: "Size L hoodie please" },
    { customer: "Rohan Tamang", phone: "9851XXXXXX", address: "Lakeside, Baidam", city: "Pokhara", channel: "Facebook", payment: "eSewa" as const, status: "confirmed" as const, items: [item(3, 1)], fee: 200, hours: 5, note: "" },
    { customer: "Anisha Gurung", phone: "9803XXXXXX", address: "Patan Dhoka", city: "Lalitpur", channel: "WhatsApp", payment: "COD" as const, status: "packed" as const, items: [item(2, 1)], fee: 100, hours: 9, note: "Gift wrap if possible" },
    { customer: "Bibek Karki", phone: "9818XXXXXX", address: "Traffic Chowk", city: "Butwal", channel: "TikTok", payment: "Khalti" as const, status: "shipped" as const, items: [item(1, 2), item(7, 1)], fee: 0, hours: 26, note: "" },
    { customer: "Sarina Maharjan", phone: "9860XXXXXX", address: "Bhaktapur Durbar area", city: "Bhaktapur", channel: "Storefront", payment: "COD" as const, status: "delivered" as const, items: [item(6, 1), item(4, 2)], fee: 100, hours: 50, note: "" },
    { customer: "Deepak Yadav", phone: "9804XXXXXX", address: "Main Road, Biratnagar", city: "Biratnagar", channel: "Facebook", payment: "COD" as const, status: "delivered" as const, items: [item(0, 2)], fee: 0, hours: 74, note: "Call before delivery" },
    { customer: "Kriti Basnet", phone: "9849XXXXXX", address: "Kalanki", city: "Kathmandu", channel: "Instagram", payment: "QR" as const, status: "confirmed" as const, items: [item(7, 1), item(1, 1)], fee: 100, hours: 30, note: "" },
  ];
  let n = 1042;
  for (const o of demoOrders) {
    const subtotal = o.items.reduce((s, i) => s + i.price * i.qty, 0);
    await db.insert(schema.orders).values({
      sellerId, code: `DF-${n++}`, customer: o.customer, phone: o.phone, address: o.address, city: o.city,
      channel: o.channel, payment: o.payment, status: o.status, items: JSON.stringify(o.items),
      subtotal, deliveryFee: o.fee, total: subtotal + o.fee, note: o.note,
      createdAt: new Date(now - o.hours * 3600_000),
    });
  }
  const convos: { customer: string; channel: "Facebook" | "Instagram" | "WhatsApp" | "TikTok"; unread: number; intent: string; mins: number; msgs: [("customer" | "ai" | "human"), string][] }[] = [
    { customer: "Priya Shrestha", channel: "Instagram", unread: 1, intent: "Order placed", mins: 18, msgs: [
      ["customer", "Hoodie ko price kati ho? Size L chha?"],
      ["ai", "Namaste Priya ji! 🙏 CloudSoft Hoodie Rs. 1,899 ho (pahile Rs. 2,499). Size L stock ma chha. Order garne ho bhane naam, phone ra address pathaunuhos, COD available chha."],
      ["customer", "Huncha, order garnus. Baneshwor delivery."],
      ["ai", "Dhanyabad! Order DF-1042 confirm bhayo ✅ Total Rs. 2,548 (delivery Rs. 100 sahit). 1–2 din ma pugcha, paisa delivery ma dinu hola."],
    ] },
    { customer: "Sagar Thapa", channel: "Facebook", unread: 2, intent: "Price enquiry", mins: 42, msgs: [
      ["customer", "Backpack ko price ra delivery charge kati parchha Pokhara samma?"],
      ["ai", "Namaste! Trail Backpack 25L ko price Rs. 1,749 ho. Pokhara delivery Rs. 200, 3–5 din lagcha. COD pani milcha hai."],
      ["customer", "Discount chha ki chhaina? 2 ota liney ho."],
    ] },
    { customer: "Anisha Gurung", channel: "WhatsApp", unread: 0, intent: "Delivery update", mins: 130, msgs: [
      ["customer", "Mero kurti order kahile pugcha?"],
      ["ai", "Namaste Anisha ji, tapai ko order DF-1044 pack bhaisakyo 📦 Bholi bihan samma Patan pugcha. Courier le call garcha hai."],
      ["customer", "Thank you so much!"],
    ] },
    { customer: "Bibek Karki", channel: "TikTok", unread: 1, intent: "Payment question", mins: 190, msgs: [
      ["customer", "eSewa bata pay garna milcha?"],
      ["ai", "Milcha hajur! eSewa, Khalti, QR ra Cash on Delivery sabai available chha. Kun product order garne ho?"],
      ["customer", "Tee 2 ota ra tote 1 ota. Butwal delivery."],
    ] },
    { customer: "Mina Rai", channel: "Instagram", unread: 1, intent: "Size question", mins: 320, msgs: [
      ["customer", "Kurti set ma XXL size chha?"],
    ] },
    { customer: "Arjun KC", channel: "Facebook", unread: 0, intent: "Wholesale", mins: 1500, msgs: [
      ["customer", "Dhaka cap wholesale ma 100 ota chahiyo, rate kati parchha?"],
      ["human", "Namaste Arjun ji, wholesale rate ko lagi ma tapai lai bholi call garchhu hai. — Himalayan Threads team"],
    ] },
  ];
  for (const c of convos) {
    const [row] = await db.insert(schema.conversations).values({
      sellerId, customer: c.customer, channel: c.channel, unread: c.unread,
      aiEnabled: c.customer === "Arjun KC" ? 0 : 1,
      intent: c.intent, updatedAt: new Date(now - c.mins * 60_000),
    }).returning({ id: schema.conversations.id });
    if (!row) continue;
    let t = now - c.mins * 60_000 - c.msgs.length * 120_000;
    for (const [sender, text] of c.msgs) {
      t += 120_000;
      await db.insert(schema.messages).values({ conversationId: row.id, sender, text, createdAt: new Date(t) });
    }
  }
}

/**
 * The original single-workspace prototype data becomes the demo seller's
 * workspace: pre-account rows (seller_id NULL) and legacy kv settings are
 * claimed once, so nothing the user already had is lost.
 */
async function ensureDemoSeller(): Promise<SellerRow> {
  const db = (await getDb());
  const [existing] = await db.select().from(schema.sellers).where(eq(schema.sellers.isDemo, 1));
  if (existing) return existing;

  let plan: SellerRow["plan"] = "grow";
  const legacy = await db.select().from(schema.kv);
  const legacyPlan = legacy.find((r) => r.key === "plan");
  if (legacyPlan) {
    try {
      const p = (JSON.parse(legacyPlan.value) as { plan?: string }).plan;
      if (p === "free" || p === "grow" || p === "scale") plan = p;
    } catch { /* keep default */ }
  }
  const slug = await uniqueSlug("himalayan-threads");
  let email = "demo@dokoflow.example";
  const [emailTaken] = await db.select({ id: schema.sellers.id }).from(schema.sellers)
    .where(eq(schema.sellers.email, email));
  if (emailTaken) email = `demo-${slug}@dokoflow.example`;
  const [demo] = await db.insert(schema.sellers).values({
    name: "Demo Seller", email,
    passwordHash: "demo-account-no-password-login",
    storeName: "Himalayan Threads", storeSlug: slug, plan, isDemo: 1,
  }).returning();
  if (!demo) throw new Error("Could not create the demo account.");

  // Claim pre-account rows and settings.
  const claimed = await db.update(schema.products).set({ sellerId: demo.id })
    .where(isNull(schema.products.sellerId)).returning({ id: schema.products.id });
  await db.update(schema.orders).set({ sellerId: demo.id }).where(isNull(schema.orders.sellerId));
  await db.update(schema.conversations).set({ sellerId: demo.id }).where(isNull(schema.conversations.sellerId));
  await initSellerSettings(demo, true);
  for (const row of legacy) {
    if (row.key === "ai" || row.key === "store" || row.key === "integrations") {
      try { await setSetting(demo.id, row.key, JSON.parse(row.value)); } catch { /* keep default */ }
    }
  }
  if (claimed.length === 0) await seedDemoData(demo.id);
  return demo;
}

async function productOutRows(rows: (typeof schema.products.$inferSelect)[]) {
  return Promise.all(rows.map(async (p) => ({
    id: p.id, name: p.name, description: p.description, price: p.price,
    compareAt: p.compareAt ?? null, stock: p.stock, category: p.category,
    status: p.status, emoji: p.emoji, hue: p.hue, sold: p.sold,
    imageUrl: p.imageBlobKey ? blobUrl(p.imageBlobKey) : null,
  })));
}

function suggestReply(lastCustomer: string, products: z.infer<typeof productOut>[]): string {
  const q = lastCustomer.toLowerCase();
  const hit = products.find((p) => p.name.toLowerCase().split("—")[0]!.trim().split(" ").some((w) => w.length > 3 && q.includes(w.toLowerCase())));
  if (q.includes("discount") || q.includes("chhut")) return "Hajur, 2 ota wa bhanda badhi order ma delivery free garidinchu hai 😊 Order confirm garum? Naam, phone ra address pathaunuhos.";
  if (q.includes("size") || q.includes("xxl") || q.includes("xl")) return hit ? `Namaste! ${hit.name} ma tyo size stock ma chha hai. Price Rs. ${hit.price.toLocaleString("en-IN")} ho, COD available chha. Order garne ho?` : "Namaste! Tyo size stock ma chha hai. Order garna naam, phone ra address pathaunuhos, COD available chha 🙏";
  if (q.includes("delivery") || q.includes("pugcha") || q.includes("kahile")) return "Delivery Kathmandu Valley bhitra 1–2 din (Rs. 100), bahira 3–5 din (Rs. 200) lagcha. Rs. 3,000 mathi ko order ma delivery free hai 🚚";
  if (hit) return `Namaste! ${hit.name} ko price Rs. ${hit.price.toLocaleString("en-IN")} ho. Stock ma ${hit.stock} ota chha. COD, eSewa, Khalti sabai milcha — order garum?`;
  return "Namaste! 🙏 Dhanyabad message garnu bhayeko ma. Kun product ko barema bujhna chahanu huncha? Price, size ra delivery sabai ma sahayog garchhu.";
}


// ---------- Meta (Facebook Page + Instagram) via Graph API ----------
// Sellers connect with a Meta Page Access Token. The token is validated and
// used transiently per request and is NEVER stored server-side (only a
// SHA-256 fingerprint is kept, to notice token changes). The seller's
// browser keeps the token so sync/send can present it again.
const connectionOut = z.object({
  provider: z.enum(["facebook", "instagram"]),
  externalId: z.string(), externalName: z.string(), username: z.string(),
  pageId: z.string(), status: z.string(),
  connectedAt: z.string(), lastSyncAt: z.string().nullable(),
});
type ConnectionRow = typeof schema.channelConnections.$inferSelect;
const toConnectionOut = (c: ConnectionRow): z.infer<typeof connectionOut> => ({
  provider: c.provider, externalId: c.externalId, externalName: c.externalName,
  username: c.username, pageId: c.pageId, status: c.status,
  connectedAt: c.connectedAt.toISOString(),
  lastSyncAt: c.lastSyncAt ? c.lastSyncAt.toISOString() : null,
});
const metaTokenField = z.string().trim().min(20, "That token looks too short — paste the full Page Access Token.").max(1000);
const GRAPH = "https://graph.facebook.com/v23.0";

interface GraphError { error?: { message?: string; type?: string; code?: number } }
async function graph<T>(path: string, token: string, init?: { method: string; body: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${GRAPH}${path}`, {
      method: init?.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init ? { "Content-Type": "application/json" } : {}),
      },
      body: init ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Error("Could not reach Meta just now. Check your connection and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as T & GraphError;
  if (!res.ok || data.error) {
    const msg = data.error?.message ?? `Meta returned HTTP ${res.status}.`;
    if (data.error?.type === "OAuthException" || data.error?.code === 190) {
      throw new Error(`Meta rejected that access token (${msg}). It may be expired or missing permissions — generate a fresh Page Access Token and try again.`);
    }
    throw new Error(`Meta error: ${msg}`);
  }
  return data;
}
function requireRealSeller(seller: SellerRow) {
  if (seller.isDemo !== 0) {
    throw new Error("Create your own seller account to connect Facebook and Instagram — the demo store cannot hold real channel connections.");
  }
}
async function upsertConnection(sellerId: number, values: {
  provider: "facebook" | "instagram"; externalId: string; externalName: string;
  username: string; pageId: string; tokenFingerprint: string;
}): Promise<ConnectionRow> {
  const db = (await getDb());
  const [existing] = await db.select().from(schema.channelConnections)
    .where(and(eq(schema.channelConnections.sellerId, sellerId), eq(schema.channelConnections.provider, values.provider)));
  if (existing) {
    const [row] = await db.update(schema.channelConnections)
      .set({ ...values, status: "connected", connectedAt: new Date() })
      .where(eq(schema.channelConnections.id, existing.id)).returning();
    return row ?? existing;
  }
  const [row] = await db.insert(schema.channelConnections)
    .values({ sellerId, ...values, status: "connected" }).returning();
  if (!row) throw new Error("Could not save the connection.");
  return row;
}

const authResponse = z.object({ sessionToken: z.string(), seller: sellerOut });

export const Actions = {
  register: defineAction({
    description: "Creates a new DokoFlow seller account with its own store and returns a session.",
    request: z.object({
      name: z.string().trim().min(1, "Enter your name.").max(80),
      email: emailField,
      password: passwordField,
      storeName: z.string().trim().min(1, "Enter your store name.").max(80),
      plan: z.enum(["free", "grow", "scale"]).default("free"),
    }),
    response: authResponse,
    async handler(args) {
      await ensureDemoSeller();
      const db = (await getDb());
      const [taken] = await db.select({ id: schema.sellers.id }).from(schema.sellers)
        .where(eq(schema.sellers.email, args.email));
      if (taken) throw new Error("An account with this email already exists. Try logging in instead.");
      const slug = await uniqueSlug(slugify(args.storeName));
      const [seller] = await db.insert(schema.sellers).values({
        name: args.name, email: args.email,
        passwordHash: await hashPassword(args.password),
        storeName: args.storeName, storeSlug: slug, plan: args.plan, isDemo: 0,
      }).returning();
      if (!seller) throw new Error("Could not create your account. Please try again.");
      await initSellerSettings(seller, false);
      const sessionToken = await createSession(seller.id);
      return { sessionToken, seller: toSellerOut(seller) };
    },
  }),

  login: defineAction({
    description: "Logs a seller in with email and password and returns a session.",
    request: z.object({ email: emailField, password: z.string().min(1).max(128) }),
    response: authResponse,
    async handler(args) {
      await ensureDemoSeller();
      const db = (await getDb());
      const [seller] = await db.select().from(schema.sellers).where(eq(schema.sellers.email, args.email));
      if (seller?.lockedUntil && seller.lockedUntil.getTime() > Date.now()) {
        const mins = Math.max(1, Math.ceil((seller.lockedUntil.getTime() - Date.now()) / 60000));
        throw new Error(`Too many failed attempts. Try again in ${mins} minute${mins === 1 ? "" : "s"}.`);
      }
      // Verify against a dummy hash when the email is unknown so timing
      // does not reveal whether an account exists.
      const dummy = `pbkdf2$${PBKDF2_ITERATIONS}$${b64(new Uint8Array(16))}$${b64(new Uint8Array(32))}`;
      const ok = await verifyPassword(args.password, seller?.passwordHash ?? dummy);
      if (!seller || !ok) {
        if (seller) {
          const failed = seller.failedLogins + 1;
          if (failed >= 5) {
            await db.update(schema.sellers)
              .set({ failedLogins: 0, lockedUntil: new Date(Date.now() + 15 * 60_000) })
              .where(eq(schema.sellers.id, seller.id));
            throw new Error("Too many failed attempts. This account is locked for 15 minutes.");
          }
          await db.update(schema.sellers).set({ failedLogins: failed }).where(eq(schema.sellers.id, seller.id));
        }
        throw new Error("Email or password is incorrect.");
      }
      await db.update(schema.sellers).set({ failedLogins: 0, lockedUntil: null })
        .where(eq(schema.sellers.id, seller.id));
      const sessionToken = await createSession(seller.id);
      return { sessionToken, seller: toSellerOut(seller) };
    },
  }),

  demoLogin: defineAction({
    description: "Opens a private per-visitor copy of the DokoFlow demo store (Himalayan Threads) without a password.",
    request: z.object({}),
    response: authResponse,
    async handler(ctx) {
      // The canonical demo seller holds the original prototype data and is
      // never handed out as a session. Each demo visitor gets an isolated
      // clone (is_demo = 2) so nobody can read or change another visitor's
      // demo workspace, orders or replies.
      await ensureDemoSeller();
      const db = (await getDb());
      // Best-effort cleanup of week-old demo clones.
      const cutoff = new Date(Date.now() - 7 * 24 * 3600_000);
      const stale = (await db.select().from(schema.sellers).where(eq(schema.sellers.isDemo, 2)))
        .filter((row) => row.createdAt.getTime() < cutoff.getTime());
      for (const old of stale) {
        const convs = await db.select({ id: schema.conversations.id }).from(schema.conversations)
          .where(eq(schema.conversations.sellerId, old.id));
        for (const c of convs) {
          await db.delete(schema.messages).where(eq(schema.messages.conversationId, c.id));
        }
        await db.delete(schema.conversations).where(eq(schema.conversations.sellerId, old.id));
        await db.delete(schema.orders).where(eq(schema.orders.sellerId, old.id));
        await db.delete(schema.products).where(eq(schema.products.sellerId, old.id));
        await db.delete(schema.sellerSettings).where(eq(schema.sellerSettings.sellerId, old.id));
        await db.delete(schema.sessions).where(eq(schema.sessions.sellerId, old.id));
        await db.delete(schema.sellers).where(eq(schema.sellers.id, old.id));
      }
      const suffix = [...crypto.getRandomValues(new Uint8Array(4))]
        .map((b) => b.toString(16).padStart(2, "0")).join("");
      const [clone] = await db.insert(schema.sellers).values({
        name: "Demo Seller", email: `demo-${suffix}@dokoflow.example`,
        passwordHash: "demo-account-no-password-login",
        storeName: "Himalayan Threads",
        storeSlug: await uniqueSlug(`himalayan-threads-${suffix}`),
        plan: "grow", isDemo: 2,
      }).returning();
      if (!clone) throw new Error("Could not open the demo account.");
      await initSellerSettings(clone, true);
      await seedDemoData(clone.id);
      const sessionToken = await createSession(clone.id);
      return { sessionToken, seller: toSellerOut(clone) };
    },
  }),

  logout: defineAction({
    description: "Ends the current seller session.",
    request: z.object({ sessionToken: sessionTokenField }),
    response: z.object({ ok: z.boolean() }),
    async handler(args) {
      const db = (await getDb());
      await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, await sha256Hex(args.sessionToken)));
      return { ok: true };
    },
  }),

  me: defineAction({
    description: "Returns the seller for a session token, or null if signed out or expired.",
    request: z.object({ sessionToken: sessionTokenField }),
    response: z.object({ seller: sellerOut.nullable() }),
    async handler(args) {
      const seller = await sellerForToken(args.sessionToken);
      return { seller: seller ? toSellerOut(seller) : null };
    },
  }),

  updateProfile: defineAction({
    description: "Updates the signed-in seller's display name.",
    request: z.object({
      sessionToken: sessionTokenField,
      name: z.string().trim().min(1, "Enter your name.").max(80),
    }),
    response: z.object({ seller: sellerOut }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      const db = (await getDb());
      const [updated] = await db.update(schema.sellers).set({ name: args.name })
        .where(eq(schema.sellers.id, seller.id)).returning();
      return { seller: toSellerOut(updated ?? seller) };
    },
  }),

  changePassword: defineAction({
    description: "Changes the signed-in seller's password and signs out other sessions.",
    request: z.object({
      sessionToken: sessionTokenField,
      currentPassword: z.string().min(1).max(128),
      newPassword: passwordField,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      if (seller.isDemo !== 0) {
        throw new Error("The demo account has no password. Create your own seller account to set one.");
      }
      if (!(await verifyPassword(args.currentPassword, seller.passwordHash))) {
        throw new Error("Current password is incorrect.");
      }
      const db = (await getDb());
      await db.update(schema.sellers)
        .set({ passwordHash: await hashPassword(args.newPassword), failedLogins: 0, lockedUntil: null })
        .where(eq(schema.sellers.id, seller.id));
      const keepHash = await sha256Hex(args.sessionToken);
      const others = await db.select().from(schema.sessions).where(eq(schema.sessions.sellerId, seller.id));
      for (const s of others) {
        if (s.tokenHash !== keepHash) {
          await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, s.tokenHash));
        }
      }
      return { ok: true };
    },
  }),

  getState: defineAction({
    description: "Returns the signed-in seller's workspace: profile, products, orders, conversations, settings, plan and integrations.",
    request: z.object({ sessionToken: sessionTokenField }),
    response: z.object({
      seller: sellerOut,
      products: z.array(productOut), orders: z.array(orderOut), conversations: z.array(conversationOut),
      ai: aiSettings, store: storeSettings, plan: z.enum(["free", "grow", "scale"]),
      integrations: z.array(integrationOut),
      connections: z.array(connectionOut),
    }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      const db = (await getDb());
      const productRows = await db.select().from(schema.products)
        .where(eq(schema.products.sellerId, seller.id)).orderBy(desc(schema.products.sold));
      const products = await productOutRows(productRows);
      const orderRows = await db.select().from(schema.orders)
        .where(eq(schema.orders.sellerId, seller.id)).orderBy(desc(schema.orders.createdAt));
      const convRows = await db.select().from(schema.conversations)
        .where(eq(schema.conversations.sellerId, seller.id)).orderBy(desc(schema.conversations.updatedAt));
      const convIds = new Set(convRows.map((c) => c.id));
      const msgRows = (await db.select().from(schema.messages).orderBy(asc(schema.messages.createdAt)))
        .filter((m) => convIds.has(m.conversationId));
      const ai = await getSetting(seller.id, "ai", seller.isDemo === 1 ? DEMO_AI : defaultAi(seller.storeName));
      const store = await getSetting(seller.id, "store",
        seller.isDemo === 1 ? DEMO_STORE : defaultStore(seller.storeName, seller.email));
      const intKv = await getSetting(seller.id, "integrations",
        { list: seller.isDemo === 1 ? DEFAULT_INTEGRATIONS : freshIntegrations() });
      return {
        seller: toSellerOut(seller),
        products,
        orders: orderRows.map((o) => ({
          id: o.id, code: o.code, customer: o.customer, phone: o.phone, address: o.address,
          city: o.city, channel: o.channel, payment: o.payment, status: o.status,
          items: JSON.parse(o.items) as z.infer<typeof orderItem>[],
          subtotal: o.subtotal, deliveryFee: o.deliveryFee, total: o.total,
          note: o.note, createdAt: o.createdAt.toISOString(),
        })),
        conversations: convRows.map((c) => {
          const msgs = msgRows.filter((m) => m.conversationId === c.id)
            .map((m) => ({ id: m.id, sender: m.sender, text: m.text, createdAt: m.createdAt.toISOString() }));
          const lastCustomer = [...msgs].reverse().find((m) => m.sender === "customer")?.text ?? "";
          return {
            id: c.id, customer: c.customer, channel: c.channel, unread: c.unread,
            aiEnabled: c.aiEnabled === 1, intent: c.intent, updatedAt: c.updatedAt.toISOString(),
            live: !!c.externalKey,
            messages: msgs, suggestedReply: suggestReply(lastCustomer, products),
          };
        }),
        ai, store, plan: seller.plan, integrations: intKv.list,
        connections: (await db.select().from(schema.channelConnections)
          .where(eq(schema.channelConnections.sellerId, seller.id))).map(toConnectionOut),
      };
    },
  }),

  getStorefront: defineAction({
    description: "Public storefront for a seller slug: store profile and active products, no login needed.",
    request: z.object({ slug: z.string().trim().min(1).max(80) }),
    response: z.object({
      storeName: z.string(), storeSlug: z.string(), isDemo: z.boolean(),
      // Public projection only: never expose the seller's login email,
      // phone, address or eSewa/Khalti IDs on the unauthenticated storefront.
      store: z.object({
        tagline: z.string(), deliveryInside: z.number(),
        deliveryOutside: z.number(), freeDeliveryAbove: z.number(),
      }),
      products: z.array(productOut),
    }),
    async handler(args) {
      await ensureDemoSeller();
      const db = (await getDb());
      const [seller] = await db.select().from(schema.sellers)
        .where(eq(schema.sellers.storeSlug, args.slug.toLowerCase()));
      if (!seller) throw new Error("This storefront could not be found.");
      const rows = await db.select().from(schema.products)
        .where(and(eq(schema.products.sellerId, seller.id), eq(schema.products.status, "active")))
        .orderBy(desc(schema.products.sold));
      const store = await getSetting(seller.id, "store",
        seller.isDemo === 1 ? DEMO_STORE : defaultStore(seller.storeName, seller.email));
      return {
        storeName: seller.storeName, storeSlug: seller.storeSlug, isDemo: seller.isDemo === 1,
        store: {
          tagline: store.tagline, deliveryInside: store.deliveryInside,
          deliveryOutside: store.deliveryOutside, freeDeliveryAbove: store.freeDeliveryAbove,
        },
        products: await productOutRows(rows),
      };
    },
  }),

  upsertProduct: defineAction({
    description: "Creates or updates a product in the signed-in seller's catalog.",
    request: z.object({
      sessionToken: sessionTokenField,
      id: z.number().nullable(), name: z.string().trim().min(1).max(120),
      description: z.string().max(500), price: z.number().int().min(0).max(10_000_000),
      compareAt: z.number().int().min(0).nullable(), stock: z.number().int().min(0).max(100000),
      category: z.string().trim().min(1).max(60), status: z.enum(["active", "draft", "archived"]),
      emoji: z.string().max(8),
    }),
    response: z.object({ id: z.number() }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      const db = (await getDb());
      const values = { name: args.name, description: args.description, price: args.price, compareAt: args.compareAt, stock: args.stock, category: args.category, status: args.status, emoji: args.emoji || "🛍️" };
      let id = args.id;
      if (id) {
        const updated = await db.update(schema.products).set(values)
          .where(and(eq(schema.products.id, id), eq(schema.products.sellerId, seller.id)))
          .returning({ id: schema.products.id });
        if (updated.length === 0) throw new Error("That product does not belong to your store.");
      } else {
        const [row] = await db.insert(schema.products)
          .values({ ...values, sellerId: seller.id, hue: 140 + Math.floor(Math.random() * 80), sold: 0 })
          .returning({ id: schema.products.id });
        id = row?.id ?? 0;
      }
      return { id };
    },
  }),

  deleteProduct: defineAction({
    description: "Deletes a product from the signed-in seller's catalog.",
    request: z.object({ sessionToken: sessionTokenField, id: z.number() }),
    response: z.object({ ok: z.boolean() }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      const db = (await getDb());
      const [product] = await db.select().from(schema.products)
        .where(and(eq(schema.products.id, args.id), eq(schema.products.sellerId, seller.id)));
      await db.delete(schema.products)
        .where(and(eq(schema.products.id, args.id), eq(schema.products.sellerId, seller.id)));
      if (product?.imageBlobKey) await deleteBlob(product.imageBlobKey).catch(() => undefined);
      return { ok: true };
    },
  }),

  uploadProductImage: defineAction({
    description: "Uploads or replaces the picture for one of the signed-in seller's products (JPEG, PNG or WebP, stored in the artifact's blob storage).",
    request: z.object({
      sessionToken: sessionTokenField,
      productId: z.number(),
      image: z.object({
        dataBase64: z.string().min(100).max(6_000_000),
        mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
      }),
    }),
    response: z.object({ ok: z.boolean(), imageUrl: z.string() }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      const db = (await getDb());
      const [product] = await db.select().from(schema.products)
        .where(and(eq(schema.products.id, args.productId), eq(schema.products.sellerId, seller.id)));
      if (!product) throw new Error("That product does not belong to your store.");
      let bytes: Uint8Array;
      try { bytes = unb64(args.image.dataBase64); } catch { throw new Error("That picture could not be read. Try a JPEG, PNG or WebP image."); }
      if (bytes.length < 100 || bytes.length > 4_500_000) {
        throw new Error("Picture must be between a few KB and about 4.5 MB. It is resized automatically in the app, so try a smaller photo.");
      }
      const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
      const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
      const isWebp = bytes.length > 12 && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF"
        && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP";
      const matches = (args.image.mimeType === "image/jpeg" && isJpeg)
        || (args.image.mimeType === "image/png" && isPng)
        || (args.image.mimeType === "image/webp" && isWebp);
      if (!matches) throw new Error("That file is not a valid JPEG, PNG or WebP picture.");
      const ext = args.image.mimeType === "image/png" ? "png" : args.image.mimeType === "image/webp" ? "webp" : "jpg";
      const suffix = [...crypto.getRandomValues(new Uint8Array(6))]
        .map((b) => b.toString(16).padStart(2, "0")).join("");
      const key = `products/${seller.id}/${product.id}/${suffix}.${ext}`;
      await putBlob(key, bytes, args.image.mimeType);
      const oldKey = product.imageBlobKey;
      await db.update(schema.products).set({ imageBlobKey: key }).where(eq(schema.products.id, product.id));
      if (oldKey && oldKey !== key) await deleteBlob(oldKey).catch(() => undefined);
      return { ok: true, imageUrl: blobUrl(key) };
    },
  }),

  removeProductImage: defineAction({
    description: "Removes the picture from one of the signed-in seller's products.",
    request: z.object({ sessionToken: sessionTokenField, productId: z.number() }),
    response: z.object({ ok: z.boolean() }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      const db = (await getDb());
      const [product] = await db.select().from(schema.products)
        .where(and(eq(schema.products.id, args.productId), eq(schema.products.sellerId, seller.id)));
      if (!product) throw new Error("That product does not belong to your store.");
      await db.update(schema.products).set({ imageBlobKey: null }).where(eq(schema.products.id, product.id));
      if (product.imageBlobKey) await deleteBlob(product.imageBlobKey).catch(() => undefined);
      return { ok: true };
    },
  }),

  updateOrderStatus: defineAction({
    description: "Updates the fulfilment status of one of the signed-in seller's orders.",
    request: z.object({
      sessionToken: sessionTokenField, id: z.number(),
      status: z.enum(["new", "confirmed", "packed", "shipped", "delivered", "cancelled"]),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      const updated = await (await getDb()).update(schema.orders).set({ status: args.status })
        .where(and(eq(schema.orders.id, args.id), eq(schema.orders.sellerId, seller.id)))
        .returning({ id: schema.orders.id });
      if (updated.length === 0) throw new Error("That order does not belong to your store.");
      return { ok: true };
    },
  }),

  createOrder: defineAction({
    description: "Places a public storefront checkout order for the seller identified by store slug (demo payment) and decrements stock.",
    request: z.object({
      storeSlug: z.string().trim().min(1).max(80),
      customer: z.string().trim().min(1).max(80), phone: z.string().trim().min(7).max(20),
      address: z.string().trim().min(3).max(200), city: z.string().trim().min(1).max(60),
      zone: z.enum(["inside", "outside"]), payment: z.enum(["COD", "eSewa", "Khalti", "QR"]),
      items: z.array(z.object({ productId: z.number(), qty: z.number().int().min(1).max(99) })).min(1),
      note: z.string().max(300),
    }),
    response: z.object({ code: z.string(), total: z.number(), deliveryFee: z.number() }),
    async handler(args) {
      await ensureDemoSeller();
      const db = (await getDb());
      const [seller] = await db.select().from(schema.sellers)
        .where(eq(schema.sellers.storeSlug, args.storeSlug.toLowerCase()));
      if (!seller) throw new Error("This storefront could not be found.");
      const store = await getSetting(seller.id, "store",
        seller.isDemo === 1 ? DEMO_STORE : defaultStore(seller.storeName, seller.email));
      const all = await db.select().from(schema.products)
        .where(and(eq(schema.products.sellerId, seller.id), eq(schema.products.status, "active")));
      const items: z.infer<typeof orderItem>[] = [];
      for (const it of args.items) {
        const p = all.find((x) => x.id === it.productId);
        if (!p) throw new Error("A product in your cart is no longer available.");
        if (p.stock < it.qty) throw new Error(`Only ${p.stock} left of ${p.name}.`);
        items.push({ productId: p.id, name: p.name, price: p.price, qty: it.qty, emoji: p.emoji });
      }
      const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
      const deliveryFee = subtotal >= store.freeDeliveryAbove ? 0 : args.zone === "inside" ? store.deliveryInside : store.deliveryOutside;
      const sellerOrders = await db.select({ code: schema.orders.code }).from(schema.orders)
        .where(eq(schema.orders.sellerId, seller.id));
      const maxCode = sellerOrders.reduce((m, o) => {
        const n = Number(o.code.replace(/\D/g, ""));
        return Number.isFinite(n) ? Math.max(m, n) : m;
      }, 1000);
      const code = `DF-${maxCode + 1}`;
      // Demo storefronts never store a visitor's personal details.
      const isDemoStore = seller.isDemo !== 0;
      await db.insert(schema.orders).values({
        sellerId: seller.id, code,
        customer: isDemoStore ? "Demo customer" : args.customer,
        phone: isDemoStore ? "98XXXXXXXX" : args.phone,
        address: isDemoStore ? "Demo address" : args.address,
        city: args.city, channel: "Storefront", payment: args.payment, status: "new",
        items: JSON.stringify(items), subtotal, deliveryFee, total: subtotal + deliveryFee,
        note: isDemoStore ? "" : args.note,
      });
      for (const it of items) {
        const p = all.find((x) => x.id === it.productId)!;
        await db.update(schema.products).set({ stock: p.stock - it.qty, sold: p.sold + it.qty })
          .where(eq(schema.products.id, p.id));
      }
      return { code, total: subtotal + deliveryFee, deliveryFee };
    },
  }),

  sendReply: defineAction({
    description: "Sends a human reply — live via Meta for connected Facebook/Instagram conversations when the Page token is presented, otherwise saved locally — and marks the conversation read.",
    request: z.object({
      sessionToken: sessionTokenField, conversationId: z.number(),
      text: z.string().trim().min(1).max(2000),
      pageAccessToken: z.string().trim().max(1000).optional(),
    }),
    response: z.object({ ok: z.boolean(), sentLive: z.boolean() }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      const db = (await getDb());
      const [conv] = await db.select().from(schema.conversations)
        .where(and(eq(schema.conversations.id, args.conversationId), eq(schema.conversations.sellerId, seller.id)));
      if (!conv) throw new Error("That conversation does not belong to your store.");
      let sentLive = false;
      let externalId: string | null = null;
      if (conv.externalKey && conv.externalUserId) {
        if (!args.pageAccessToken || args.pageAccessToken.length < 20) {
          throw new Error("This is a live Facebook/Instagram conversation. Paste your Page Access Token in Integrations (it stays in your browser) so DokoFlow can send the reply.");
        }
        requireRealSeller(seller);
        const sent = await graph<{ message_id?: string }>("/me/messages", args.pageAccessToken, {
          method: "POST",
          body: {
            recipient: { id: conv.externalUserId },
            messaging_type: "RESPONSE",
            message: { text: args.text },
          },
        });
        sentLive = true;
        externalId = sent.message_id ?? null;
      }
      await db.insert(schema.messages).values({
        conversationId: args.conversationId, externalId, sender: "human", text: args.text,
      });
      await db.update(schema.conversations).set({ unread: 0, updatedAt: new Date() })
        .where(eq(schema.conversations.id, args.conversationId));
      return { ok: true, sentLive };
    },
  }),

  setTakeover: defineAction({
    description: "Toggles AI auto-reply vs human takeover for one of the signed-in seller's conversations.",
    request: z.object({ sessionToken: sessionTokenField, conversationId: z.number(), aiEnabled: z.boolean() }),
    response: z.object({ ok: z.boolean() }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      const updated = await (await getDb()).update(schema.conversations)
        .set({ aiEnabled: args.aiEnabled ? 1 : 0, unread: 0 })
        .where(and(eq(schema.conversations.id, args.conversationId), eq(schema.conversations.sellerId, seller.id)))
        .returning({ id: schema.conversations.id });
      if (updated.length === 0) throw new Error("That conversation does not belong to your store.");
      return { ok: true };
    },
  }),

  markRead: defineAction({
    description: "Marks one of the signed-in seller's conversations as read.",
    request: z.object({ sessionToken: sessionTokenField, conversationId: z.number() }),
    response: z.object({ ok: z.boolean() }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      await (await getDb()).update(schema.conversations).set({ unread: 0 })
        .where(and(eq(schema.conversations.id, args.conversationId), eq(schema.conversations.sellerId, seller.id)));
      return { ok: true };
    },
  }),

  saveAiSettings: defineAction({
    description: "Saves the signed-in seller's AI assistant settings.",
    request: z.object({ sessionToken: sessionTokenField, settings: aiSettings }),
    response: z.object({ ok: z.boolean() }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      await setSetting(seller.id, "ai", args.settings);
      return { ok: true };
    },
  }),

  saveStoreSettings: defineAction({
    description: "Saves the signed-in seller's store profile, delivery, payment and notification settings.",
    request: z.object({ sessionToken: sessionTokenField, settings: storeSettings }),
    response: z.object({ ok: z.boolean() }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      await setSetting(seller.id, "store", args.settings);
      if (args.settings.storeName.trim() && args.settings.storeName.trim() !== seller.storeName) {
        await (await getDb()).update(schema.sellers)
          .set({ storeName: args.settings.storeName.trim() })
          .where(eq(schema.sellers.id, seller.id));
      }
      return { ok: true };
    },
  }),

  setPlan: defineAction({
    description: "Changes the signed-in seller's subscription plan (demo billing, no charge).",
    request: z.object({ sessionToken: sessionTokenField, plan: z.enum(["free", "grow", "scale"]) }),
    response: z.object({ ok: z.boolean() }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      await (await getDb()).update(schema.sellers).set({ plan: args.plan })
        .where(eq(schema.sellers.id, seller.id));
      return { ok: true };
    },
  }),


  connectMeta: defineAction({
    description: "Validates a Meta Page Access Token with the Graph API and connects the seller's Facebook Page and its linked Instagram account. The token itself is not stored.",
    request: z.object({ sessionToken: sessionTokenField, pageAccessToken: metaTokenField }),
    response: z.object({
      connections: z.array(connectionOut),
      instagramLinked: z.boolean(),
      pageName: z.string(),
    }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      requireRealSeller(seller);
      const token = args.pageAccessToken;
      const me = await graph<{
        id: string; name?: string; category?: string; username?: string;
        instagram_business_account?: { id: string; username?: string; name?: string };
      }>("/me?fields=id,name,category,username,instagram_business_account{id,username,name}", token);
      if (!me.id) throw new Error("Meta did not return a Page for that token.");
      if (!me.category) {
        throw new Error("That looks like a user access token, not a Page Access Token. In Graph API Explorer, use “Get Page Access Token” and choose your Facebook Page, then paste that token.");
      }
      const fingerprint = (await sha256Hex(token)).slice(0, 16);
      const pageName = me.name ?? "Facebook Page";
      const connections: ConnectionRow[] = [];
      connections.push(await upsertConnection(seller.id, {
        provider: "facebook", externalId: me.id, externalName: pageName,
        username: me.username ?? "", pageId: me.id, tokenFingerprint: fingerprint,
      }));
      const ig = me.instagram_business_account;
      if (ig?.id) {
        connections.push(await upsertConnection(seller.id, {
          provider: "instagram", externalId: ig.id,
          externalName: ig.name ?? ig.username ?? "Instagram",
          username: ig.username ?? "", pageId: me.id, tokenFingerprint: fingerprint,
        }));
      } else {
        // No linked IG account: clear any stale Instagram connection.
        await (await getDb()).delete(schema.channelConnections)
          .where(and(eq(schema.channelConnections.sellerId, seller.id), eq(schema.channelConnections.provider, "instagram")));
      }
      return { connections: connections.map(toConnectionOut), instagramLinked: !!ig?.id, pageName };
    },
  }),

  disconnectMeta: defineAction({
    description: "Disconnects the seller's Facebook Page (and its Instagram) or just Instagram from DokoFlow.",
    request: z.object({
      sessionToken: sessionTokenField,
      provider: z.enum(["facebook", "instagram"]),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      const db = (await getDb());
      if (args.provider === "facebook") {
        await db.delete(schema.channelConnections).where(eq(schema.channelConnections.sellerId, seller.id));
      } else {
        await db.delete(schema.channelConnections)
          .where(and(eq(schema.channelConnections.sellerId, seller.id), eq(schema.channelConnections.provider, "instagram")));
      }
      return { ok: true };
    },
  }),

  syncMetaInbox: defineAction({
    description: "Pulls recent Facebook Messenger and Instagram DM conversations into the seller's DokoFlow inbox using their Page Access Token (not stored).",
    request: z.object({ sessionToken: sessionTokenField, pageAccessToken: metaTokenField }),
    response: z.object({
      facebookConversations: z.number(), instagramConversations: z.number(),
      newMessages: z.number(), instagramSkipped: z.boolean(),
    }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      requireRealSeller(seller);
      const db = (await getDb());
      const conns = await db.select().from(schema.channelConnections)
        .where(eq(schema.channelConnections.sellerId, seller.id));
      const fb = conns.find((c) => c.provider === "facebook");
      if (!fb) throw new Error("Connect your Facebook Page first, then sync the inbox.");
      const ig = conns.find((c) => c.provider === "instagram");
      const token = args.pageAccessToken;
      // Make sure the presented token really belongs to the connected Page.
      const me = await graph<{ id: string }>("/me?fields=id", token);
      if (me.id !== fb.externalId) {
        throw new Error("That token belongs to a different Facebook Page than the one connected. Reconnect with this Page's token, or paste the connected Page's token.");
      }

      interface GraphMessage { id: string; message?: string; from?: { id: string; name?: string }; created_time?: string }
      interface GraphConversation {
        id: string; updated_time?: string;
        participants?: { data?: { id: string; name?: string }[] };
        messages?: { data?: GraphMessage[] };
      }
      let newMessages = 0;
      const syncPlatform = async (platform: "messenger" | "instagram"): Promise<number> => {
        const channel = platform === "messenger" ? "Facebook" as const : "Instagram" as const;
        const ownIds = new Set([fb.externalId, ig?.externalId ?? ""]);
        const fields = "id,updated_time,participants,messages.limit(25){id,message,from,created_time}";
        const res = await graph<{ data?: GraphConversation[] }>(
          `/${fb.externalId}/conversations?platform=${platform}&limit=25&fields=${encodeURIComponent(fields)}`, token);
        const list = res.data ?? [];
        for (const gc of list) {
          const externalKey = `${platform}:${gc.id}`;
          const other = (gc.participants?.data ?? []).find((pt) => !ownIds.has(pt.id));
          const customerName = other?.name ?? (platform === "messenger" ? "Facebook customer" : "Instagram customer");
          const msgs = [...(gc.messages?.data ?? [])].reverse(); // oldest first
          const [existing] = await db.select().from(schema.conversations)
            .where(and(eq(schema.conversations.sellerId, seller.id), eq(schema.conversations.externalKey, externalKey)));
          let convId: number;
          let unread = existing?.unread ?? 0;
          if (existing) {
            convId = existing.id;
          } else {
            const [row] = await db.insert(schema.conversations).values({
              sellerId: seller.id, externalKey, externalUserId: other?.id ?? null,
              customer: customerName, channel, unread: 0, aiEnabled: 1,
              intent: platform === "messenger" ? "Messenger" : "Instagram DM",
              updatedAt: gc.updated_time ? new Date(gc.updated_time) : new Date(),
            }).returning({ id: schema.conversations.id });
            if (!row) continue;
            convId = row.id;
          }
          const known = new Set(
            (await db.select({ externalId: schema.messages.externalId }).from(schema.messages)
              .where(eq(schema.messages.conversationId, convId)))
              .map((m) => m.externalId).filter(Boolean),
          );
          for (const gm of msgs) {
            if (known.has(gm.id)) continue;
            const fromOwn = !!gm.from?.id && ownIds.has(gm.from.id);
            await db.insert(schema.messages).values({
              conversationId: convId, externalId: gm.id,
              sender: fromOwn ? "human" : "customer",
              text: gm.message?.trim() ? gm.message : "[Media / attachment]",
              createdAt: gm.created_time ? new Date(gm.created_time) : new Date(),
            });
            newMessages++;
            if (!fromOwn) unread++;
          }
          await db.update(schema.conversations).set({
            customer: customerName,
            externalUserId: other?.id ?? existing?.externalUserId ?? null,
            unread,
            updatedAt: gc.updated_time ? new Date(gc.updated_time) : new Date(),
          }).where(eq(schema.conversations.id, convId));
        }
        return list.length;
      };

      const facebookConversations = await syncPlatform("messenger");
      let instagramConversations = 0;
      let instagramSkipped = !ig;
      if (ig) {
        try {
          instagramConversations = await syncPlatform("instagram");
        } catch {
          // IG messaging permissions are commonly the missing piece; keep the
          // Facebook sync result and report Instagram as skipped.
          instagramSkipped = true;
        }
      }
      await db.update(schema.channelConnections).set({ lastSyncAt: new Date() })
        .where(eq(schema.channelConnections.sellerId, seller.id));
      return { facebookConversations, instagramConversations, newMessages, instagramSkipped };
    },
  }),

  toggleIntegration: defineAction({
    description: "Toggles one of the signed-in seller's integrations between setup and connected-demo state.",
    request: z.object({ sessionToken: sessionTokenField, id: z.string() }),
    response: z.object({ ok: z.boolean() }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      const cur = await getSetting(seller.id, "integrations",
        { list: seller.isDemo === 1 ? DEFAULT_INTEGRATIONS : freshIntegrations() });
      const list = cur.list.map((i) => i.id === args.id
        ? { ...i, status: (i.status === "connected_demo" ? "setup" : "connected_demo") as z.infer<typeof integrationOut>["status"] }
        : i);
      await setSetting(seller.id, "integrations", { list });
      return { ok: true };
    },
  }),

  testChat: defineAction({
    description: "Answers a test message as the signed-in seller's AI assistant, grounded in their catalog and saved rules.",
    request: z.object({ sessionToken: sessionTokenField, message: z.string().trim().min(1).max(1000) }),
    response: z.object({ reply: z.string() }),
    async handler(args) {
      const seller = await requireSeller(args.sessionToken);
      const db = (await getDb());
      const rows = await db.select().from(schema.products)
        .where(and(eq(schema.products.sellerId, seller.id), eq(schema.products.status, "active")));
      const products = rows.map((p) => ({ ...p, compareAt: p.compareAt ?? null }));
      const ai = await getSetting(seller.id, "ai",
        seller.isDemo === 1 ? DEMO_AI : defaultAi(seller.storeName));
      const store = await getSetting(seller.id, "store",
        seller.isDemo === 1 ? DEMO_STORE : defaultStore(seller.storeName, seller.email));
      const q = args.message.toLowerCase();
      const hit = products.find((p) => p.name.toLowerCase().split("—")[0]!.trim().split(" ").some((w) => w.length > 3 && q.includes(w.toLowerCase())));
      let reply: string;
      if (/refund|damaged|return|complaint|human|manchhe|person/.test(q)) {
        reply = `Sorry for the trouble 🙏 Ma yo case hamro team lai hand over gardai chhu — ${ai.escalationRules} Ek chhin parkhanuhos hai, human agent chadai reply garcha.`;
      } else if (/order|kinne|buy|chahiyo/.test(q) && hit) {
        reply = `Huncha hajur! ${hit.name} — Rs. ${hit.price.toLocaleString("en-IN")}. Order confirm garna tapai ko naam, phone number ra delivery address pathaunuhos. ${ai.codRules}`;
      } else if (/delivery|charge|pugcha|kathmandu|pokhara|bahira/.test(q)) {
        reply = `${ai.deliveryRules} Kun product order garne sochnu bhayeko chha?`;
      } else if (/cod|cash|esewa|khalti|qr|payment|pay/.test(q)) {
        reply = `Payment options: Cash on Delivery, eSewa, Khalti ra QR sabai milcha 💳 ${ai.codRules}`;
      } else if (hit) {
        reply = `Namaste! ${hit.name} ko price Rs. ${hit.price.toLocaleString("en-IN")}${hit.compareAt ? ` (pahile Rs. ${hit.compareAt.toLocaleString("en-IN")})` : ""} ho. ${hit.description} Stock ma ${hit.stock} ota chha. Order garum?`;
      } else if (/price|kati|rate/.test(q)) {
        const list = products.slice(0, 4).map((p) => `• ${p.name}: Rs. ${p.price.toLocaleString("en-IN")}`).join("\n");
        reply = products.length
          ? `Namaste! Hamro popular products:\n${list}\nKun chai man paryo? Detail pathauchhu hai 😊`
          : `Namaste! ${store.storeName} ko catalog ahile update hudai chha. Ke khojnu bhayeko ho, bhannuhos hai — ma sahayog garchhu 🙏`;
      } else if (/namaste|hello|hi|hey/.test(q)) {
        reply = ai.greeting;
      } else {
        reply = `Namaste! ${store.storeName} bata ma AI assistant 🙏 ${ai.businessDescription} Price, size, delivery wa order ko barema sodhnuhos hai.`;
      }
      return { reply };
    },
  }),
};

export type Actions = typeof Actions;
