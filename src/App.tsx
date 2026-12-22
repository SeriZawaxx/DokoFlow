import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
LayoutDashboard, Inbox, Bot, Package, ShoppingBag, Store, Plug, CreditCard, Settings,
MessageCircle, Send, Sparkles, Truck, Wallet, TrendingUp, ArrowRight, Check,
Search, Plus, Pencil, Trash2, X, ChevronDown, Star, ShieldCheck, Zap, Globe, Phone,
Minus, BadgeCheck, CircleAlert, Hand, RotateCcw, LogOut, Eye, EyeOff, Lock, Mail, User, ImagePlus, Download, Sun, Moon, Monitor,
} from "lucide-react";
import type { Actions } from "../server/actions";
import { api, type ApiResponse } from "./api";
import logoUrl from "./assets/logo";
import netlifyExportUrl from "./assets/dokoflow-netlify.zip";

// Netlify build: form limits are enforced by the server schemas; this stub
// keeps the shared UI code unchanged.
const FIELDS: any = new Proxy({}, { get: () => new Proxy({}, { get: () => ({}) }) });

type State = ApiResponse<typeof api, "getState">;
type Product = State["products"][number];
type Order = State["orders"][number];
type Conversation = State["conversations"][number];
type ShopData = ApiResponse<typeof api, "getStorefront">;
const DEMO_SLUG = "himalayan-threads";
const SESSION_KEY = "dokoflow.session";
const THEME_KEY = "dokoflow.theme";
type ThemePref = "system" | "light" | "dark";
function loadThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch { return "system"; }
}
function systemTheme(): "light" | "dark" {
  try { return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; }
  catch { return "light"; }
}
function ThemeToggle({ theme, onToggle }: { theme: "light" | "dark"; onToggle: () => void }) {
  const dark = theme === "dark";
  return (
    <button type="button" className="btn-ghost shrink-0 px-3 py-2"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={dark}
      title={dark ? "Light mode" : "Dark mode"}
      onClick={onToggle}>
      {dark ? <Sun size={17} /> : <Moon size={17} />}
      <span className="hidden text-sm font-bold min-[430px]:inline">{dark ? "Light" : "Dark"}</span>
    </button>
  );
}
// The Meta Page Access Token never leaves the seller's browser except to be
// presented to DokoFlow's server per request (which does not store it).
const metaTokenKey = (sellerId: number) => `dokoflow.metaToken.${sellerId}`;
function loadMetaToken(sellerId: number): string {
  try { return localStorage.getItem(metaTokenKey(sellerId)) ?? ""; } catch { return ""; }
}
function saveMetaToken(sellerId: number, value: string) {
  try {
    if (value) localStorage.setItem(metaTokenKey(sellerId), value);
    else localStorage.removeItem(metaTokenKey(sellerId));
  } catch { /* token simply won't persist on this device */ }
}
type Section = "overview" | "inbox" | "ai" | "products" | "orders" | "storefront" | "integrations" | "billing" | "settings";

const rs = (n: number) => `Rs. ${n.toLocaleString("en-IN")}`;
function timeAgo(iso: string) {
  const mins = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins}m ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}
const CHANNEL_STYLE: Record<string, { bg: string; fg: string; short: string }> = {
  Facebook: { bg: "#dbeafe", fg: "#1d4ed8", short: "f" },
  Instagram: { bg: "#fce7f3", fg: "#be185d", short: "◎" },
  WhatsApp: { bg: "#dcfce7", fg: "#15803d", short: "✆" },
  TikTok: { bg: "#e5e7eb", fg: "#111827", short: "♪" },
  Storefront: { bg: "#eafbf3", fg: "#0e9f6e", short: "🛍" },
};
function ChannelBadge({ channel }: { channel: string }) {
  const s = CHANNEL_STYLE[channel] ?? CHANNEL_STYLE.Storefront!;
  return <span className="badge" style={{ background: s.bg, color: s.fg }}>{s.short} {channel}</span>;
}
const STATUS_LABEL: Record<string, string> = { new: "New", confirmed: "Confirmed", packed: "Packed", shipped: "Shipped", delivered: "Delivered", cancelled: "Cancelled" };
function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, [string, string]> = {
    new: ["var(--amber-bg)", "var(--amber)"], confirmed: ["#dbeafe", "#1d4ed8"],
    packed: ["#ede9fe", "#6d28d9"], shipped: ["#ffedd5", "#c2410c"],
    delivered: ["var(--surface2)", "var(--accent)"], cancelled: ["var(--red-bg)", "var(--red)"],
  };
  const [bg, fg] = colors[status] ?? colors.new!;
  return <span className="badge" style={{ background: bg, color: fg }}>{STATUS_LABEL[status] ?? status}</span>;
}
function Logo({ size = 40, name = "DokoFlow", hideNameOnMobile = false }: { size?: number; name?: string; hideNameOnMobile?: boolean }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-2.5">
      <img src={logoUrl} alt={`${name} logo`} width={size} height={size} className="rounded-xl object-cover shadow-sm" style={{ width: size, height: size }} />
      <span className={`font-extrabold tracking-tight ${hideNameOnMobile ? "hidden min-[430px]:inline" : ""}`} style={{ fontSize: size * 0.52 }}>{name}</span>
    </span>
  );
}
function ProductVisual({ p, height = 120 }: { p: Product; height?: number }) {
  if (p.imageUrl) {
    return (
      <div className="overflow-hidden rounded-t-2xl" style={{ height }}>
        <img src={p.imageUrl} alt={p.name} className="h-full w-full object-cover" loading="lazy" />
      </div>
    );
  }
  return (
    <div className="flex items-center justify-center rounded-t-2xl" style={{ height, background: `linear-gradient(140deg, hsl(${p.hue} 75% 88%), hsl(${p.hue} 65% 72%))` }} aria-hidden>
      <span style={{ fontSize: height * 0.42 }}>{p.emoji}</span>
    </div>
  );
}

// Resize a picked photo in the browser (max 1200px, JPEG) so uploads stay
// small and fast on mobile data.
async function fileToProductImage(file: File): Promise<{ dataBase64: string; mimeType: "image/jpeg"; previewUrl: string }> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file (JPG, PNG or WebP).");
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("That picture could not be opened. Try a JPG, PNG or WebP photo.");
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx2d = canvas.getContext("2d");
  if (!ctx2d) throw new Error("Picture processing is not available in this browser.");
  ctx2d.fillStyle = "#ffffff";
  ctx2d.fillRect(0, 0, width, height);
  ctx2d.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("That picture could not be processed. Try another photo.");
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("That picture could not be read."));
    reader.readAsDataURL(blob);
  });
  return { dataBase64: dataUrl.split(",")[1] ?? "", mimeType: "image/jpeg", previewUrl: dataUrl };
}
function Empty({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <div className="card flex flex-col items-center gap-2 px-6 py-12 text-center">
      <span style={{ color: "var(--accent)" }}>{icon}</span>
      <p className="font-bold">{title}</p>
      <p className="max-w-sm text-sm" style={{ color: "var(--dim)" }}>{body}</p>
    </div>
  );
}

const PLANS = [
  { id: "free", name: "Free", price: 0, blurb: "Start selling from chat", features: ["1 storefront", "50 products", "100 AI replies / month", "COD orders", "Basic analytics"] },
  { id: "grow", name: "Grow", price: 999, blurb: "For growing social sellers", features: ["Everything in Free", "Unlimited products", "2,000 AI replies / month", "Facebook + Instagram + WhatsApp inbox", "eSewa & Khalti checkout", "Delivery zones & courier labels"], popular: true },
  { id: "scale", name: "Scale", price: 2499, blurb: "For teams & high volume", features: ["Everything in Grow", "Unlimited AI replies", "5 team seats & human takeover", "TikTok channel", "Advanced analytics & exports", "Priority support"] },
] as const;

function Landing({ onLogin, onRegister, onDemo, onStorefront, demoPending, theme, onToggleTheme }: { onLogin: () => void; onRegister: (plan: "free" | "grow" | "scale") => void; onDemo: () => void; onStorefront: () => void; demoPending: boolean; theme: "light" | "dark"; onToggleTheme: () => void }) {
  const [faq, setFaq] = useState(0);
  const faqs = [
    ["Do I get my own seller account?", "Yes. Create a seller account with your email and password and you get your own store, catalog, orders, inbox and AI settings — separate from every other seller. You can also explore a private copy of the demo store first, no signup needed."],
    ["Does DokoFlow work in Nepali?", "Yes. The AI assistant replies in English, Nepali (Devanagari) and Romanized Nepali — the way your customers actually type, like “price kati ho?” or “delivery charge kati parchha?”."],
    ["Which channels does it support?", "Facebook Page Messenger and Instagram DMs connect live today: paste a Meta Page Access Token in Integrations and DokoFlow syncs your real conversations into the unified inbox and sends replies as your Page. WhatsApp and TikTok are still demo in this MVP."],
    ["How do customers pay?", "Cash on delivery, eSewa, Khalti and QR payments at checkout. In this MVP, payments are simulated — live checkout needs merchant onboarding with each provider."],
    ["Can I take over from the AI?", "Anytime. Flip human takeover on any conversation and the AI stops replying while you chat. It can also escalate refunds, damage claims and wholesale enquiries to you automatically."],
    ["What does it cost?", "Start free. Grow is Rs. 999/month and Scale is Rs. 2,499/month — no commission on your sales."],
  ];
  const features = [
    { icon: <Bot size={22} />, title: "AI that sells in Nepali", body: "Answers price, size, stock and delivery questions from your catalog — in English, Nepali and Romanized Nepali, 24/7." },
    { icon: <Inbox size={22} />, title: "One inbox, every channel", body: "Facebook, Instagram, WhatsApp and TikTok messages in a single queue, with AI-suggested replies and one-tap human takeover." },
    { icon: <Store size={22} />, title: "Instant online storefront", body: "Share one link in your bio. Customers browse, add to cart and check out with COD, eSewa, Khalti or QR." },
    { icon: <Truck size={22} />, title: "Delivery, sorted", body: "Inside/outside Kathmandu Valley charges, free-delivery thresholds and order statuses from new to delivered." },
    { icon: <Wallet size={22} />, title: "Local payments", body: "Built for Nepal: cash on delivery first, plus eSewa, Khalti and QR for customers who prefer to prepay." },
    { icon: <TrendingUp size={22} />, title: "Know your numbers", body: "Revenue, orders, conversations and conversion — see which products and channels actually make you money." },
  ];
  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
      <header className="flex items-center justify-between gap-3 py-5">
        <Logo size={44} hideNameOnMobile />
        <nav className="hidden items-center gap-6 text-sm font-semibold sm:flex" style={{ color: "var(--dim)" }}>
          <a href="#features">Features</a><a href="#how">How it works</a><a href="#pricing">Pricing</a><a href="#faq">FAQ</a>
        </nav>
        <span className="flex shrink-0 items-center gap-2">
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
          <button type="button" className="btn-ghost whitespace-nowrap px-3.5" onClick={onLogin}>Log in</button>
          <button type="button" className="btn-primary whitespace-nowrap px-3.5" onClick={() => onRegister("free")}>Get started <ArrowRight size={16} className="hidden min-[430px]:inline" /></button>
        </span>
      </header>

      <section className="grid items-center gap-10 py-10 lg:grid-cols-2 lg:py-16">
        <div>
          <span className="badge" style={{ background: "var(--surface2)", color: "var(--accent)" }}>🇳🇵 Built for social sellers in Nepal</span>
          <h1 className="mt-4 text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            Your chat inbox, <span style={{ color: "var(--accent)" }}>turned into a shop</span> that sells while you sleep.
          </h1>
          <p className="mt-4 max-w-lg text-lg" style={{ color: "var(--dim)" }}>
            DokoFlow answers customers on Facebook, Instagram, WhatsApp and TikTok, takes COD and eSewa orders, and keeps your products, delivery and payments in one place.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <button type="button" className="btn-primary px-6 py-3 text-base" onClick={() => onRegister("free")}>Create free seller account <ArrowRight size={18} /></button>
            <button type="button" className="btn-ghost px-6 py-3 text-base" disabled={demoPending} onClick={onDemo}><Sparkles size={18} /> {demoPending ? "Opening demo…" : "Explore demo dashboard"}</button>
            <button type="button" className="px-2 py-3 text-base font-bold underline underline-offset-4" style={{ color: "var(--accent)" }} onClick={onStorefront}>View demo storefront</button>
          </div>
          <div className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold" style={{ color: "var(--dim)" }}>
            <span className="inline-flex items-center gap-1.5"><Check size={16} style={{ color: "var(--accent)" }} /> No commission on sales</span>
            <span className="inline-flex items-center gap-1.5"><Check size={16} style={{ color: "var(--accent)" }} /> COD + eSewa + Khalti</span>
            <span className="inline-flex items-center gap-1.5"><Check size={16} style={{ color: "var(--accent)" }} /> Your own seller account & store</span>
          </div>
        </div>
        <div className="card relative overflow-hidden p-5 shadow-xl" aria-label="Demo: a customer chat becoming an order">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-full font-bold text-white" style={{ background: "linear-gradient(135deg,#ec4899,#8b5cf6)" }}>P</span>
              <div><p className="text-sm font-bold leading-tight">Priya Shrestha</p><p className="text-xs" style={{ color: "var(--dim)" }}>Instagram · just now</p></div>
            </div>
            <span className="badge" style={{ background: "var(--surface2)", color: "var(--accent)" }}><Sparkles size={12} className="mr-1 inline" />AI replying</span>
          </div>
          <div className="mt-5 space-y-3 text-sm">
            <p className="max-w-[85%] rounded-2xl rounded-bl-md px-4 py-2.5" style={{ background: "var(--surface2)" }}>Hoodie ko price kati ho? Size L chha? 🙏</p>
            <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-md px-4 py-2.5 text-white" style={{ background: "linear-gradient(135deg,var(--accent2),var(--accent))" }}>
              Namaste Priya ji! CloudSoft Hoodie Rs. 1,899 ho, size L stock ma chha. COD available chha — order garum?
            </p>
            <p className="max-w-[85%] rounded-2xl rounded-bl-md px-4 py-2.5" style={{ background: "var(--surface2)" }}>Huncha, order garnus. Baneshwor delivery.</p>
          </div>
          <div className="mt-5 flex items-center justify-between rounded-2xl border border-dashed px-4 py-3" style={{ borderColor: "var(--accent)", background: "var(--surface2)" }}>
            <div className="flex items-center gap-2.5">
              <BadgeCheck size={22} style={{ color: "var(--accent)" }} />
              <div><p className="text-sm font-extrabold leading-tight">Order DF-1042 confirmed</p><p className="text-xs" style={{ color: "var(--dim)" }}>Hoodie + Dhaka Cap · COD · Baneshwor</p></div>
            </div>
            <p className="font-extrabold" style={{ color: "var(--accent)" }}>Rs. 2,548</p>
          </div>
          <p className="mt-3 text-center text-xs" style={{ color: "var(--dim)" }}>Demo conversation shown — connect your own Facebook Page + Instagram in Integrations to see real chats here.</p>
        </div>
      </section>

      <section id="features" className="py-10">
        <h2 className="text-3xl font-extrabold tracking-tight">Everything a social seller needs</h2>
        <p className="mt-2 max-w-xl" style={{ color: "var(--dim)" }}>Stop screenshotting orders from chat. DokoFlow runs the shop behind your page.</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <article key={f.title} className="card p-5">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl" style={{ background: "var(--surface2)", color: "var(--accent)" }}>{f.icon}</span>
              <h3 className="mt-3 font-bold">{f.title}</h3>
              <p className="mt-1 text-sm" style={{ color: "var(--dim)" }}>{f.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="how" className="py-10">
        <h2 className="text-3xl font-extrabold tracking-tight">How it works</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            ["1", "Add your products", "Name, price in NPR, stock and photos. Your storefront link is ready to share in your bio and posts."],
            ["2", "Connect your channels", "Link Facebook, Instagram and WhatsApp. The AI learns your catalog, delivery charges and COD rules."],
            ["3", "Orders roll in", "Customers chat or check out; you confirm, pack and ship from one dashboard. Jump in anytime with human takeover."],
          ].map(([n, t, b]) => (
            <article key={n} className="card p-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-full font-extrabold text-white" style={{ background: "linear-gradient(135deg,var(--accent2),var(--accent))" }}>{n}</span>
              <h3 className="mt-3 font-bold">{t}</h3><p className="mt-1 text-sm" style={{ color: "var(--dim)" }}>{b}</p>
            </article>
          ))}
        </div>
        <div className="card mt-4 flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center">
          <img src={logoUrl} alt="DokoFlow logo" className="h-14 w-14 rounded-2xl object-cover" />
          <div className="flex-1">
            <p className="font-bold">“Pahile din bhari message reply gardai bitthyo. Ahile AI le price ra delivery bujhauchha, ma packing ma dhyan dinchu.”</p>
            <p className="mt-1 text-sm" style={{ color: "var(--dim)" }}>Demo seller story — Himalayan Threads, Kathmandu <Star size={13} className="inline" style={{ color: "#f59e0b" }} /> 4.9</p>
          </div>
          <button type="button" className="btn-primary" disabled={demoPending} onClick={onDemo}>See it in action</button>
        </div>
      </section>

      <section id="pricing" className="py-10">
        <h2 className="text-3xl font-extrabold tracking-tight">Pricing in NPR, no surprises</h2>
        <p className="mt-2" style={{ color: "var(--dim)" }}>No commission on your sales, ever. Cancel anytime.</p>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {PLANS.map((p) => (
            <article key={p.id} className="card relative p-6" style={"popular" in p && p.popular ? { borderColor: "var(--accent)", borderWidth: 2 } : undefined}>
              {"popular" in p && p.popular && <span className="badge absolute -top-3 left-5 text-white" style={{ background: "var(--accent)" }}>Most popular</span>}
              <h3 className="font-extrabold">{p.name}</h3>
              <p className="text-sm" style={{ color: "var(--dim)" }}>{p.blurb}</p>
              <p className="mt-4"><span className="text-3xl font-extrabold">{p.price === 0 ? "Free" : rs(p.price)}</span>{p.price > 0 && <span style={{ color: "var(--dim)" }}> / month</span>}</p>
              <ul className="mt-4 space-y-2 text-sm">
                {p.features.map((f) => <li key={f} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />{f}</li>)}
              </ul>
              <button type="button" className={"popular" in p && p.popular ? "btn-primary mt-6 w-full" : "btn-ghost mt-6 w-full"} onClick={() => onRegister(p.id)}>
                {p.price === 0 ? "Create free account" : `Create account on ${p.name}`}
              </button>
            </article>
          ))}
        </div>
      </section>

      <section id="faq" className="py-10">
        <h2 className="text-3xl font-extrabold tracking-tight">Frequently asked questions</h2>
        <div className="mt-6 space-y-3">
          {faqs.map(([q, a], i) => (
            <div key={q} className="card overflow-hidden">
              <button type="button" className="flex w-full items-center justify-between px-5 py-4 text-left font-bold" aria-expanded={faq === i} onClick={() => setFaq(faq === i ? -1 : i)}>
                {q}<ChevronDown size={18} style={{ transform: faq === i ? "rotate(180deg)" : undefined, color: "var(--dim)" }} />
              </button>
              {faq === i && <p className="px-5 pb-5 text-sm" style={{ color: "var(--dim)" }}>{a}</p>}
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-3xl p-8 text-center text-white" style={{ background: "linear-gradient(135deg,var(--accent2),var(--accent))" }}>
        <img src={logoUrl} alt="DokoFlow logo" className="mx-auto h-16 w-16 rounded-2xl object-cover shadow-lg" />
        <h2 className="mt-4 text-3xl font-extrabold">Ready to sell from every chat?</h2>
        <p className="mx-auto mt-2 max-w-md text-white/85">Create your seller account in a minute — or explore the demo store first, no signup needed.</p>
        <span className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" className="rounded-xl bg-white px-6 py-3 font-extrabold" style={{ color: "var(--accent)" }} onClick={() => onRegister("free")}>Create seller account</button>
          <button type="button" className="rounded-xl border border-white/60 px-6 py-3 font-extrabold text-white" disabled={demoPending} onClick={onDemo}>{demoPending ? "Opening demo…" : "Explore the demo"}</button>
        </span>
      </section>
      <footer className="flex flex-wrap items-center justify-between gap-3 pt-8 text-sm" style={{ color: "var(--dim)" }}>
        <Logo size={30} />
        <span className="inline-flex items-center gap-1.5"><ShieldCheck size={15} /> Seller accounts + Facebook/Instagram are live · WhatsApp, payments & billing still demo</span>
      </footer>
    </div>
  );
}


function AuthView({ initialMode, initialPlan, onAuthed, onBack, onDemo, demoPending, theme, onToggleTheme }: {
  initialMode: "login" | "register";
  initialPlan: "free" | "grow" | "scale";
  onAuthed: (token: string) => void;
  onBack: () => void;
  onDemo: () => void;
  demoPending: boolean;
  theme: "light" | "dark";
  onToggleTheme: () => void;
}) {
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [name, setName] = useState("");
  const [storeName, setStoreName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [plan, setPlan] = useState<"free" | "grow" | "scale">(initialPlan);
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const register = useMutation({
    mutationFn: () => api.register({ name: name.trim(), email: email.trim(), password, storeName: storeName.trim(), plan }),
    onSuccess: (r) => onAuthed(r.sessionToken),
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });
  const login = useMutation({
    mutationFn: () => api.login({ email: email.trim(), password }),
    onSuccess: (r) => onAuthed(r.sessionToken),
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });
  const pending = register.isPending || login.isPending;
  const submit = () => {
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError("Enter a valid email address."); return; }
    if (mode === "register") {
      if (!name.trim()) { setError("Enter your name."); return; }
      if (!storeName.trim()) { setError("Enter your store name — customers will see it on your storefront."); return; }
      if (password.length < 8) { setError("Password must be at least 8 characters."); return; }
      register.mutate();
    } else {
      if (!password) { setError("Enter your password."); return; }
      login.mutate();
    }
  };
  const switchMode = (m: "login" | "register") => { setMode(m); setError(""); };
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 pb-16 sm:px-6">
      <header className="flex items-center justify-between gap-2 py-5">
        <button type="button" aria-label="Back to DokoFlow home" onClick={onBack}><Logo size={42} /></button>
        <span className="flex items-center gap-2">
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
          <button type="button" className="btn-ghost" onClick={onBack}>← Back to home</button>
        </span>
      </header>
      <div className="grid flex-1 items-center gap-10 py-6 lg:grid-cols-2">
        <div className="hidden lg:block">
          <span className="badge" style={{ background: "var(--surface2)", color: "var(--accent)" }}>🇳🇵 Built for social sellers in Nepal</span>
          <h1 className="mt-4 text-4xl font-extrabold leading-tight tracking-tight">
            {mode === "register" ? <>Your shop, your account, <span style={{ color: "var(--accent)" }}>your customers.</span></> : <>Welcome back to <span style={{ color: "var(--accent)" }}>your shop.</span></>}
          </h1>
          <p className="mt-4 max-w-md text-lg" style={{ color: "var(--dim)" }}>
            {mode === "register"
              ? "Create a seller account and get your own storefront, catalog, orders, unified inbox and AI assistant — completely separate from every other seller."
              : "Log in to your seller dashboard: inbox, orders, products, AI assistant and storefront, exactly as you left them."}
          </p>
          <ul className="mt-7 space-y-3 font-semibold" style={{ color: "var(--dim)" }}>
            {["Private workspace — only you see your store's data", "AI replies in English, Nepali & Romanized Nepali", "COD, eSewa, Khalti & QR checkout on your storefront"].map((t) => (
              <li key={t} className="flex items-center gap-2.5"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white" style={{ background: "var(--accent)" }}><Check size={14} /></span>{t}</li>
            ))}
          </ul>
        </div>
        <section className="card mx-auto w-full max-w-md p-6 shadow-xl sm:p-8" aria-label={mode === "register" ? "Create seller account" : "Log in"}>
          <div className="flex items-center gap-3 lg:hidden">
            <img src={logoUrl} alt="DokoFlow logo" className="h-12 w-12 rounded-xl object-cover" />
            <div>
              <h1 className="text-xl font-extrabold leading-tight">{mode === "register" ? "Create your seller account" : "Welcome back"}</h1>
              <p className="text-sm" style={{ color: "var(--dim)" }}>Sell from every chat, all over Nepal.</p>
            </div>
          </div>
          <h1 className="hidden text-2xl font-extrabold tracking-tight lg:block">{mode === "register" ? "Create your seller account" : "Log in to DokoFlow"}</h1>
          <div className="mt-5 grid grid-cols-2 gap-1 rounded-2xl p-1" style={{ background: "var(--surface2)" }} role="tablist" aria-label="Account mode">
            <button type="button" role="tab" aria-selected={mode === "login"} className="rounded-xl py-2.5 text-sm font-extrabold"
              style={mode === "login" ? { background: "var(--surface)", color: "var(--accent)", boxShadow: "0 1px 4px rgba(0,0,0,0.08)" } : { color: "var(--dim)" }}
              onClick={() => switchMode("login")}>Log in</button>
            <button type="button" role="tab" aria-selected={mode === "register"} className="rounded-xl py-2.5 text-sm font-extrabold"
              style={mode === "register" ? { background: "var(--surface)", color: "var(--accent)", boxShadow: "0 1px 4px rgba(0,0,0,0.08)" } : { color: "var(--dim)" }}
              onClick={() => switchMode("register")}>Create account</button>
          </div>
          <form className="mt-5 space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            {mode === "register" && (
              <>
                <div>
                  <label className="label" htmlFor="auth-name">Your name *</label>
                  <span className="relative block">
                    <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--dim)" }} />
                    <input {...FIELDS.register.name} id="auth-name" className="input" style={{ paddingLeft: "2.25rem" }} autoComplete="name" placeholder="e.g. Sita Sharma" value={name} onChange={(e) => setName(e.target.value)} />
                  </span>
                </div>
                <div>
                  <label className="label" htmlFor="auth-store">Store name *</label>
                  <span className="relative block">
                    <Store size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--dim)" }} />
                    <input {...FIELDS.register.storeName} id="auth-store" className="input" style={{ paddingLeft: "2.25rem" }} autoComplete="organization" placeholder="e.g. Sita's Fashion House" value={storeName} onChange={(e) => setStoreName(e.target.value)} />
                  </span>
                  <p className="mt-1 text-xs" style={{ color: "var(--dim)" }}>Shown on your storefront. Your store link slug is created from it automatically.</p>
                </div>
              </>
            )}
            <div>
              <label className="label" htmlFor="auth-email">Email *</label>
              <span className="relative block">
                <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--dim)" }} />
                <input {...FIELDS.register.email} type="email" id="auth-email" className="input" style={{ paddingLeft: "2.25rem" }} autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              </span>
            </div>
            <div>
              <label className="label" htmlFor="auth-password">Password *</label>
              <span className="relative block">
                <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--dim)" }} />
                {mode === "register" ? (
                  <input {...FIELDS.register.password} type={showPw ? "text" : "password"} id="auth-password" className="input" style={{ paddingLeft: "2.25rem", paddingRight: "2.25rem" }}
                    autoComplete="new-password" placeholder="At least 8 characters"
                    value={password} onChange={(e) => setPassword(e.target.value)} />
                ) : (
                  <input {...FIELDS.login.password} type={showPw ? "text" : "password"} id="auth-password" className="input" style={{ paddingLeft: "2.25rem", paddingRight: "2.25rem" }}
                    autoComplete="current-password" placeholder="Your password"
                    value={password} onChange={(e) => setPassword(e.target.value)} />
                )}
                <button type="button" aria-label={showPw ? "Hide password" : "Show password"} className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-2" style={{ color: "var(--dim)" }} onClick={() => setShowPw(!showPw)}>
                  {showPw ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
              {mode === "login" && <p className="mt-1 text-xs" style={{ color: "var(--dim)" }}>Forgot your password? Email reset is not available yet in this MVP — keep it somewhere safe.</p>}
            </div>
            {mode === "register" && (
              <div>
                <span className="label">Plan (demo billing — no charge)</span>
                <div className="grid grid-cols-3 gap-2">
                  {PLANS.map((p) => (
                    <button key={p.id} type="button" aria-pressed={plan === p.id} className={`chip py-2.5 text-xs ${plan === p.id ? "chip-on" : ""}`} style={{ paddingInline: "0.35rem" }} onClick={() => setPlan(p.id)}>
                      {p.name}{p.price > 0 ? ` · ${rs(p.price)}` : ""}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {error && <p role="alert" className="rounded-xl px-3.5 py-2.5 text-sm font-semibold" style={{ background: "var(--red-bg)", color: "var(--red)" }}>{error}</p>}
            <button type="submit" className="btn-primary w-full py-3 text-base" disabled={pending}>
              {pending ? (mode === "register" ? "Creating your store…" : "Logging in…") : mode === "register" ? "Create account & open my store" : "Log in"}
              {!pending && <ArrowRight size={17} />}
            </button>
          </form>
          <div className="my-5 flex items-center gap-3 text-xs font-bold" style={{ color: "var(--dim)" }}>
            <span className="h-px flex-1" style={{ background: "var(--border)" }} />OR<span className="h-px flex-1" style={{ background: "var(--border)" }} />
          </div>
          <button type="button" className="btn-ghost w-full py-3" disabled={demoPending || pending} onClick={onDemo}>
            <Sparkles size={16} style={{ color: "var(--accent)" }} /> {demoPending ? "Opening demo…" : "Explore the demo account — no signup"}
          </button>
          <p className="mt-3 text-center text-xs" style={{ color: "var(--dim)" }}>
            The demo store (Himalayan Threads) is sample data in your own private copy. Your seller account is private to you too.
          </p>
          <p className="mt-4 text-center text-sm font-semibold" style={{ color: "var(--dim)" }}>
            {mode === "register" ? "Already have an account? " : "New to DokoFlow? "}
            <button type="button" className="font-extrabold underline underline-offset-2" style={{ color: "var(--accent)" }} onClick={() => switchMode(mode === "register" ? "login" : "register")}>
              {mode === "register" ? "Log in" : "Create a free account"}
            </button>
          </p>
        </section>
      </div>
    </div>
  );
}

function Overview({ data, go }: { data: State; go: (s: Section) => void }) {
  const revenue = data.orders.filter((o) => o.status !== "cancelled").reduce((s, o) => s + o.total, 0);
  const delivered = data.orders.filter((o) => o.status === "delivered").length;
  const active = data.orders.filter((o) => !["delivered", "cancelled"].includes(o.status)).length;
  const unread = data.conversations.reduce((s, c) => s + c.unread, 0);
  const aiReplies = data.conversations.reduce((s, c) => s + c.messages.filter((m) => m.sender === "ai").length, 0);
  const conversion = data.conversations.length ? Math.min(100, Math.round((data.orders.length / data.conversations.length) * 100)) : 0;
  const dayMs = 24 * 3600_000;
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const series = Array.from({ length: 7 }, (_, i) => {
    const start = todayStart.getTime() - (6 - i) * dayMs;
    return data.orders
      .filter((o) => o.status !== "cancelled" && new Date(o.createdAt).getTime() >= start && new Date(o.createdAt).getTime() < start + dayMs)
      .reduce((sum, o) => sum + o.total, 0);
  });
  const max = Math.max(1, ...series);
  const days = Array.from({ length: 7 }, (_, i) =>
    i === 6 ? "Today" : new Date(todayStart.getTime() - (6 - i) * dayMs).toLocaleDateString("en-GB", { weekday: "short" }));
  const stats = [
    { label: "Revenue (all orders)", value: rs(revenue), icon: <Wallet size={18} />, sub: `${delivered} delivered` },
    { label: "Orders", value: String(data.orders.length), icon: <ShoppingBag size={18} />, sub: `${active} in progress` },
    { label: "Conversations", value: String(data.conversations.length), icon: <MessageCircle size={18} />, sub: `${unread} unread` },
    { label: "Chat → order conversion", value: `${conversion}%`, icon: <TrendingUp size={18} />, sub: "AI-assisted" },
  ];
  const top = [...data.products].sort((a, b) => b.sold - a.sold).slice(0, 4);
  const low = data.products.filter((p) => p.stock <= 8 && p.status === "active");
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight">Namaste, {data.seller.name.split(" ")[0]} 👋</h2>
          <p className="text-sm" style={{ color: "var(--dim)" }}>
            {data.store.storeName} · storefront slug <strong>{data.seller.storeSlug}</strong>.{" "}
            {data.seller.isDemo
              ? <span className="badge" style={{ background: "var(--amber-bg)", color: "var(--amber)" }}>Demo account</span>
              : <span className="badge" style={{ background: "var(--surface2)", color: "var(--accent)" }}>Your private workspace</span>}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-ghost" onClick={() => go("inbox")}><Inbox size={16} /> Inbox{unread > 0 && <span className="badge text-white" style={{ background: "var(--accent)" }}>{unread}</span>}</button>
          <button type="button" className="btn-primary" onClick={() => go("storefront")}><Store size={16} /> Storefront</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="card p-4">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg" style={{ background: "var(--surface2)", color: "var(--accent)" }}>{s.icon}</span>
            <p className="mt-2.5 text-xl font-extrabold leading-tight sm:text-2xl">{s.value}</p>
            <p className="text-xs font-semibold" style={{ color: "var(--dim)" }}>{s.label}</p>
            <p className="text-xs font-bold" style={{ color: "var(--accent)" }}>{s.sub}</p>
          </div>
        ))}
      </div>

      {data.products.length === 0 && (
        <section className="card p-5" aria-label="Get started checklist">
          <h3 className="font-extrabold">Get your store selling 🚀</h3>
          <p className="mt-1 text-sm" style={{ color: "var(--dim)" }}>Your account is ready. Three quick steps and customers can order from your storefront.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <button type="button" className="rounded-2xl p-4 text-left" style={{ background: "var(--surface2)" }} onClick={() => go("products")}>
              <Package size={20} style={{ color: "var(--accent)" }} />
              <span className="mt-2 block font-extrabold">1. Add your first product</span>
              <span className="text-sm" style={{ color: "var(--dim)" }}>Name, NPR price and stock — it appears on your storefront instantly.</span>
            </button>
            <button type="button" className="rounded-2xl p-4 text-left" style={{ background: "var(--surface2)" }} onClick={() => go("ai")}>
              <Bot size={20} style={{ color: "var(--accent)" }} />
              <span className="mt-2 block font-extrabold">2. Train your AI assistant</span>
              <span className="text-sm" style={{ color: "var(--dim)" }}>Set delivery and COD rules, then test it like a customer.</span>
            </button>
            <button type="button" className="rounded-2xl p-4 text-left" style={{ background: "var(--surface2)" }} onClick={() => go("storefront")}>
              <Store size={20} style={{ color: "var(--accent)" }} />
              <span className="mt-2 block font-extrabold">3. Preview your storefront</span>
              <span className="text-sm" style={{ color: "var(--dim)" }}>See exactly what customers see at checkout.</span>
            </button>
          </div>
        </section>
      )}

      {low.length > 0 && (
        <div className="flex items-start gap-3 rounded-2xl px-4 py-3 text-sm" style={{ background: "var(--amber-bg)", color: "var(--amber)" }}>
          <CircleAlert size={18} className="mt-0.5 shrink-0" />
          <p><strong>Low stock:</strong> {low.map((p) => `${p.name} (${p.stock} left)`).join(", ")}. <button type="button" className="font-extrabold underline" onClick={() => go("products")}>Restock in Products</button></p>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="card p-5 lg:col-span-3" aria-label="Sales last 7 days">
          <div className="flex items-center justify-between">
            <h3 className="font-extrabold">Sales — last 7 days</h3>
            <span className="badge" style={{ background: "var(--surface2)", color: "var(--accent)" }}>{data.seller.isDemo ? "Demo orders" : "Your orders"}</span>
          </div>
          <div className="mt-5 flex h-40 items-end gap-2 sm:gap-3">
            {series.map((v, i) => (
              <div key={days[i]} className="flex flex-1 flex-col items-center gap-2">
                <span className="text-[11px] font-bold" style={{ color: "var(--dim)" }}>{v >= 1000 ? `${Math.round(v / 100) / 10}k` : v > 0 ? String(v) : "0"}</span>
                <div className="w-full rounded-t-lg" style={{ height: `${Math.max(8, (v / max) * 110)}px`, background: i === series.length - 1 ? "linear-gradient(180deg,var(--accent2),var(--accent))" : "var(--surface2)", border: "1px solid var(--border)" }} />
                <span className="text-[11px] font-semibold" style={{ color: "var(--dim)" }}>{days[i]}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 border-t pt-4 text-center" style={{ borderColor: "var(--border)" }}>
            {[["Avg. order", rs(data.orders.length ? Math.round(revenue / data.orders.length) : 0)], ["COD share", `${data.orders.length ? Math.round((data.orders.filter((o) => o.payment === "COD").length / data.orders.length) * 100) : 0}%`], ["AI replies", String(aiReplies)]].map(([k, v]) => (
              <div key={k}><p className="font-extrabold">{v}</p><p className="text-xs" style={{ color: "var(--dim)" }}>{k}</p></div>
            ))}
          </div>
        </section>

        <section className="card p-5 lg:col-span-2" aria-label="Top products">
          <h3 className="font-extrabold">Top products</h3>
          {top.length === 0 && <p className="mt-3 text-sm" style={{ color: "var(--dim)" }}>No products yet — add your first one and it will show up here.</p>}
          <ul className="mt-3 space-y-3">
            {top.map((p) => (
              <li key={p.id} className="flex items-center gap-3">
                {p.imageUrl
                  ? <img src={p.imageUrl} alt={p.name} className="h-11 w-11 shrink-0 rounded-xl object-cover" loading="lazy" />
                  : <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl" style={{ background: `hsl(${p.hue} 75% 88%)` }}>{p.emoji}</span>}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{p.name}</p>
                  <p className="text-xs" style={{ color: "var(--dim)" }}>{p.sold} sold · {p.stock} in stock</p>
                </div>
                <p className="text-sm font-extrabold" style={{ color: "var(--accent)" }}>{rs(p.price)}</p>
              </li>
            ))}
          </ul>
          <button type="button" className="btn-ghost mt-4 w-full" onClick={() => go("products")}>Manage catalog</button>
        </section>
      </div>

      <section className="card p-5" aria-label="Recent orders">
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold">Recent orders</h3>
          <button type="button" className="text-sm font-bold" style={{ color: "var(--accent)" }} onClick={() => go("orders")}>View all →</button>
        </div>
        <ul className="mt-3 divide-y" style={{ borderColor: "var(--border)" }}>
          {data.orders.slice(0, 5).map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">{o.code} · {o.customer}</p>
                <p className="truncate text-xs" style={{ color: "var(--dim)" }}>{o.items.map((i) => `${i.emoji} ${i.name} ×${i.qty}`).join(", ")} · {timeAgo(o.createdAt)}</p>
              </div>
              <ChannelBadge channel={o.channel} />
              <StatusBadge status={o.status} />
              <p className="w-24 text-right font-extrabold">{rs(o.total)}</p>
            </li>
          ))}
        </ul>
        {data.orders.length === 0 && <p className="py-6 text-center text-sm" style={{ color: "var(--dim)" }}>No orders yet — share your storefront link to get the first one.</p>}
      </section>
    </div>
  );
}

function InboxView({ data, token }: { data: State; token: string }) {
  const queryClient = useQueryClient();
  const [channel, setChannel] = useState("All");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const send = useMutation({
    mutationFn: (v: { conversationId: number; text: string }) =>
      api.sendReply({ ...v, sessionToken: token, pageAccessToken: loadMetaToken(data.seller.id) || undefined }),
    onSuccess: (r) => { setDraft(""); setNotice(r.sentLive ? "Reply sent live via Meta ✓" : "Reply saved to the conversation."); },
    onError: (e) => setNotice(e instanceof Error ? e.message : String(e)),
    onSettled: invalidate,
  });
  const sync = useMutation({
    mutationFn: () => api.syncMetaInbox({ sessionToken: token, pageAccessToken: loadMetaToken(data.seller.id) }),
    onSuccess: (r) => setNotice(
      `Synced ${r.facebookConversations} Messenger + ${r.instagramConversations} Instagram conversations · ${r.newMessages} new messages.` +
      (r.instagramSkipped ? " Instagram was skipped — check the token has instagram_manage_messages permission and your IG account is linked to the Page." : "")),
    onError: (e) => setNotice(e instanceof Error ? e.message : String(e)),
    onSettled: invalidate,
  });
  const fbConn = data.connections.find((c) => c.provider === "facebook");
  const igConn = data.connections.find((c) => c.provider === "instagram");
  const takeover = useMutation({ mutationFn: (v: { conversationId: number; aiEnabled: boolean }) => api.setTakeover({ ...v, sessionToken: token }), onSettled: invalidate });
  const markRead = useMutation({ mutationFn: (id: number) => api.markRead({ sessionToken: token, conversationId: id }), onSettled: invalidate });

  const channels = ["All", "Facebook", "Instagram", "WhatsApp", "TikTok"];
  const list = data.conversations.filter((c) => channel === "All" || c.channel === channel);
  const selected: Conversation | undefined = data.conversations.find((c) => c.id === selectedId) ?? list[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight">Unified inbox</h2>
          <p className="text-sm" style={{ color: "var(--dim)" }}>Facebook, Instagram, WhatsApp & TikTok in one queue. {data.seller.isDemo
            ? <span className="badge" style={{ background: "var(--amber-bg)", color: "var(--amber)" }}>Demo conversations</span>
            : fbConn
              ? <span className="badge" style={{ background: "var(--surface2)", color: "var(--accent)" }}>● {fbConn.externalName}{igConn ? ` + @${igConn.username || igConn.externalName}` : ""} connected</span>
              : <span className="badge" style={{ background: "var(--amber-bg)", color: "var(--amber)" }}>Connect Facebook & Instagram in Integrations</span>}</p>
        </div>
        {fbConn && !data.seller.isDemo && (
          <button type="button" className="btn-primary" disabled={sync.isPending}
            onClick={() => {
              if (!loadMetaToken(data.seller.id)) { setNotice("Your Page Access Token is not saved in this browser. Paste it again in Integrations to sync."); return; }
              sync.mutate();
            }}>
            <RotateCcw size={16} /> {sync.isPending ? "Syncing Meta inbox…" : "Sync Facebook & Instagram"}
          </button>
        )}
      </div>
      {notice && <p role="status" className="text-sm font-bold" style={{ color: "var(--accent)" }}>{notice}</p>}
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Channel filter">
        {channels.map((c) => (
          <button key={c} type="button" role="tab" aria-selected={channel === c} className={`chip ${channel === c ? "chip-on" : ""}`} onClick={() => setChannel(c)}>
            {c}{c !== "All" && ` (${data.conversations.filter((x) => x.channel === c).length})`}
          </button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        <section className="card overflow-hidden lg:col-span-2" aria-label="Conversations">
          {list.length === 0 && <p className="px-5 py-10 text-center text-sm" style={{ color: "var(--dim)" }}>No {channel} conversations yet.</p>}
          <ul className="divide-y" style={{ borderColor: "var(--border)" }}>
            {list.map((c) => {
              const last = c.messages[c.messages.length - 1];
              return (
                <li key={c.id}>
                  <button type="button" className="flex w-full items-start gap-3 px-4 py-3.5 text-left" style={{ background: selected?.id === c.id ? "var(--surface2)" : undefined }}
                    onClick={() => { setSelectedId(c.id); setDraft(""); setNotice(""); if (c.unread) markRead.mutate(c.id); }}>
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-extrabold text-white" style={{ background: "linear-gradient(135deg,var(--accent2),var(--accent))" }}>{c.customer[0]}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2"><span className="truncate text-sm font-bold">{c.customer}</span>{c.unread > 0 && <span className="badge text-white" style={{ background: "var(--accent)" }}>{c.unread} new</span>}</span>
                      <span className="block truncate text-xs" style={{ color: "var(--dim)" }}>{last ? `${last.sender === "customer" ? "" : last.sender === "ai" ? "🤖 " : "You: "}${last.text}` : ""}</span>
                      <span className="mt-1.5 flex flex-wrap gap-1.5"><ChannelBadge channel={c.channel} /><span className="badge" style={{ background: "var(--surface2)", color: "var(--dim)" }}>{c.intent}</span>{!c.aiEnabled && <span className="badge" style={{ background: "var(--amber-bg)", color: "var(--amber)" }}>Human takeover</span>}</span>
                    </span>
                    <span className="shrink-0 text-[11px] font-semibold" style={{ color: "var(--dim)" }}>{timeAgo(c.updatedAt)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="card flex flex-col lg:col-span-3" aria-label="Conversation detail">
          {selected ? (
            <>
              <div className="flex flex-wrap items-center gap-3 border-b px-5 py-4" style={{ borderColor: "var(--border)" }}>
                <span className="flex h-11 w-11 items-center justify-center rounded-full font-extrabold text-white" style={{ background: "linear-gradient(135deg,var(--accent2),var(--accent))" }}>{selected.customer[0]}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-extrabold leading-tight">{selected.customer}</p>
                  <p className="text-xs" style={{ color: "var(--dim)" }}>{selected.intent} · {timeAgo(selected.updatedAt)}</p>
                </div>
                <ChannelBadge channel={selected.channel} />
                <label className="flex cursor-pointer items-center gap-2 text-sm font-bold">
                  <Hand size={16} style={{ color: selected.aiEnabled ? "var(--dim)" : "var(--amber)" }} />
                  Human takeover
                  <input type="checkbox" aria-label={`Human takeover for ${selected.customer}`} className="h-5 w-5 accent-emerald-600"
                    checked={!selected.aiEnabled} onChange={(e) => takeover.mutate({ conversationId: selected.id, aiEnabled: !e.target.checked })} />
                </label>
              </div>
              <p className="px-5 pt-3 text-xs font-semibold" style={{ color: selected.aiEnabled ? "var(--accent)" : "var(--amber)" }}>
                {selected.aiEnabled ? "🤖 AI auto-reply is ON for this conversation." : "✋ You have taken over — AI will not reply here."}
              </p>
              <div className="flex-1 space-y-3 px-5 py-4">
                {selected.messages.map((m) => (
                  <div key={m.id} className={m.sender === "customer" ? "" : "flex flex-col items-end"}>
                    <p className="max-w-[88%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm"
                      style={m.sender === "customer"
                        ? { background: "var(--surface2)", borderBottomLeftRadius: 6 }
                        : { background: m.sender === "ai" ? "linear-gradient(135deg,var(--accent2),var(--accent))" : "#0b2e22", color: "#fff", borderBottomRightRadius: 6 }}>
                      {m.text}
                    </p>
                    <p className="mt-1 text-[11px]" style={{ color: "var(--dim)" }}>{m.sender === "customer" ? selected.customer : m.sender === "ai" ? "🤖 DokoFlow AI" : "You"} · {timeAgo(m.createdAt)}</p>
                  </div>
                ))}
              </div>
              <div className="border-t px-5 py-4" style={{ borderColor: "var(--border)" }}>
                <div className="rounded-2xl p-3.5" style={{ background: "var(--surface2)" }}>
                  <p className="flex items-center gap-1.5 text-xs font-extrabold" style={{ color: "var(--accent)" }}><Sparkles size={14} /> AI SUGGESTED REPLY</p>
                  <p className="mt-1.5 text-sm">{selected.suggestedReply}</p>
                  <div className="mt-2.5 flex gap-2">
                    <button type="button" className="btn-primary px-3.5 py-1.5 text-sm" disabled={send.isPending} onClick={() => send.mutate({ conversationId: selected.id, text: selected.suggestedReply })}>Send suggestion</button>
                    <button type="button" className="btn-ghost px-3.5 py-1.5 text-sm" onClick={() => setDraft(selected.suggestedReply)}>Edit first</button>
                  </div>
                </div>
                <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) send.mutate({ conversationId: selected.id, text: draft.trim() }); }}>
                  <input {...FIELDS.sendReply.text} aria-label="Write a reply" className="input flex-1" placeholder={`Reply to ${selected.customer}…`} value={draft} onChange={(e) => setDraft(e.target.value)} />
                  <button type="submit" className="btn-primary" disabled={send.isPending || !draft.trim()}><Send size={16} /> Send</button>
                </form>

              </div>
            </>
          ) : (
            <div className="px-5 py-12 text-center">
              <MessageCircle size={36} className="mx-auto" style={{ color: "var(--accent)" }} />
              <p className="mt-3 font-bold">{data.conversations.length === 0 ? "No conversations yet" : "Select a conversation"}</p>
              <p className="mx-auto mt-1 max-w-sm text-sm" style={{ color: "var(--dim)" }}>
                {data.conversations.length === 0
                  ? "When customers message your Facebook, Instagram, WhatsApp or TikTok, their chats land here and your AI can reply. Live channel connections still need Meta/TikTok business approval — see Integrations."
                  : "Pick a chat on the left to read and reply."}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function AiView({ data, token }: { data: State; token: string }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(data.ai);
  const [saved, setSaved] = useState("");
  const [chat, setChat] = useState<{ role: "customer" | "ai"; text: string }[]>([
    { role: "ai", text: data.ai.greeting },
  ]);
  const [msg, setMsg] = useState("");
  const save = useMutation({ mutationFn: () => api.saveAiSettings({ sessionToken: token, settings: form }), onSuccess: () => setSaved("AI settings saved ✓ The assistant now answers with these rules."), onError: (e) => setSaved(String(e)), onSettled: () => queryClient.invalidateQueries({ queryKey: ["state"] }) });
  const test = useMutation({
    mutationFn: (message: string) => api.testChat({ sessionToken: token, message }),
    onSuccess: (r) => setChat((c) => [...c, { role: "ai", text: r.reply }]),
    onError: () => setChat((c) => [...c, { role: "ai", text: "Sorry, test chat could not answer just now. Please try again." }]),
  });
  const ask = (text: string) => {
    const t = text.trim();
    if (!t || test.isPending) return;
    setChat((c) => [...c, { role: "customer", text: t }]);
    setMsg("");
    test.mutate(t);
  };
  const langs = ["English", "Nepali", "Romanized Nepali"];
  const field = (label: string, key: keyof State["ai"], rows = 3) => (
    <div>
      <label className="label" htmlFor={`ai-${key}`}>{label}</label>
      <textarea id={`ai-${key}`} className="input" rows={rows} value={String(form[key])} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </div>
  );
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-extrabold tracking-tight">AI assistant</h2>
        <p className="text-sm" style={{ color: "var(--dim)" }}>Train DokoFlow AI on your shop rules, then test it like a customer.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-4 p-5" aria-label="AI settings">
          <label className="flex cursor-pointer items-center justify-between gap-3">
            <span><span className="font-extrabold">AI auto-reply</span><span className="block text-sm" style={{ color: "var(--dim)" }}>Answer new customer messages automatically</span></span>
            <input type="checkbox" aria-label="AI auto-reply" className="h-6 w-6 accent-emerald-600" checked={form.aiAutoReply} onChange={(e) => setForm({ ...form, aiAutoReply: e.target.checked })} />
          </label>
          {field("Business description — what you sell", "businessDescription")}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="ai-tone">Tone</label>
              <select id="ai-tone" className="input" value={form.tone} onChange={(e) => setForm({ ...form, tone: e.target.value })}>
                {["Friendly & helpful", "Short & direct", "Warm & respectful (hajur)", "Playful"].map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <span className="label">Languages</span>
              <div className="flex flex-wrap gap-2">
                {langs.map((l) => {
                  const on = form.languages.includes(l);
                  return (
                    <button key={l} type="button" aria-pressed={on} className={`chip ${on ? "chip-on" : ""}`}
                      onClick={() => setForm({ ...form, languages: on ? form.languages.filter((x) => x !== l) : [...form.languages, l] })}>{l}</button>
                  );
                })}
              </div>
            </div>
          </div>
          {field("Greeting message", "greeting", 2)}
          {field("Delivery rules", "deliveryRules")}
          {field("COD & payment rules", "codRules")}
          {field("Escalation — when to hand over to a human", "escalationRules")}
          <button type="button" className="btn-primary w-full" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save AI settings"}</button>
          {saved && <p role="status" className="text-sm font-semibold" style={{ color: "var(--accent)" }}>{saved}</p>}
        </section>

        <section className="card flex flex-col p-5" aria-label="Test chat">
          <div className="flex items-center gap-3">
            <img src={logoUrl} alt="DokoFlow logo" className="h-11 w-11 rounded-xl object-cover" />
            <div>
              <p className="font-extrabold leading-tight">{data.store.storeName} assistant</p>
              <p className="text-xs" style={{ color: "var(--dim)" }}>Test chat · answers from your catalog & saved rules</p>
            </div>
            <button type="button" className="btn-ghost ml-auto px-3 py-1.5 text-sm" onClick={() => setChat([{ role: "ai", text: form.greeting }])}><RotateCcw size={14} /> Reset</button>
          </div>
          <div className="mt-4 flex-1 space-y-3 overflow-y-auto rounded-2xl p-4" style={{ background: "var(--surface2)", minHeight: 280, maxHeight: 420 }}>
            {chat.map((m, i) => (
              <p key={i} className="max-w-[88%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm"
                style={m.role === "customer"
                  ? { marginLeft: "auto", background: "#0b2e22", color: "#fff", borderBottomRightRadius: 6 }
                  : { background: "var(--surface)", borderBottomLeftRadius: 6 }}>
                {m.text}
              </p>
            ))}
            {test.isPending && <p className="text-sm font-semibold" style={{ color: "var(--dim)" }}>🤖 typing…</p>}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {(data.seller.isDemo
              ? ["Hoodie ko price kati ho?", "Pokhara delivery charge?", "COD chha?", "Kurti order garna chahiyo", "Refund chahiyo, item damaged chha"]
              : ["Price kati ho?", "Pokhara delivery charge?", "COD chha?", "Order garna chahiyo", "Refund chahiyo, item damaged chha"]
            ).map((q) => (
              <button key={q} type="button" className="chip" onClick={() => ask(q)}>{q}</button>
            ))}
          </div>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(msg); }}>
            <input {...FIELDS.testChat.message} aria-label="Test message" className="input flex-1" placeholder="Message as a customer…" value={msg} onChange={(e) => setMsg(e.target.value)} />
            <button type="submit" className="btn-primary" disabled={test.isPending || !msg.trim()}><Send size={16} /> Send</button>
          </form>
        </section>
      </div>
    </div>
  );
}

type ProductForm = { id: number | null; name: string; description: string; price: string; compareAt: string; stock: string; category: string; status: Product["status"]; emoji: string; imageUrl: string | null };
const blankForm: ProductForm = { id: null, name: "", description: "", price: "", compareAt: "", stock: "10", category: "Clothing", status: "active", emoji: "🛍️", imageUrl: null };

function ProductsView({ data, token }: { data: State; token: string }) {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("All");
  const [form, setForm] = useState<ProductForm | null>(null);
  const [picture, setPicture] = useState<{ dataBase64: string; mimeType: "image/jpeg"; previewUrl: string } | null>(null);
  const [removePicture, setRemovePicture] = useState(false);
  const [error, setError] = useState("");
  const openForm = (f: ProductForm) => { setForm(f); setPicture(null); setRemovePicture(false); setError(""); };
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const save = useMutation({
    mutationFn: async (f: ProductForm) => {
      const saved = await api.upsertProduct({
        sessionToken: token,
        id: f.id, name: f.name.trim(), description: f.description.trim(), price: Number(f.price),
        compareAt: f.compareAt ? Number(f.compareAt) : null, stock: Number(f.stock),
        category: f.category.trim() || "General", status: f.status, emoji: f.emoji.trim() || "🛍️",
      });
      if (picture) {
        await api.uploadProductImage({ sessionToken: token, productId: saved.id, image: { dataBase64: picture.dataBase64, mimeType: picture.mimeType } });
      } else if (removePicture && f.id) {
        await api.removeProductImage({ sessionToken: token, productId: f.id });
      }
      return saved;
    },
    onSuccess: () => { setForm(null); setPicture(null); setRemovePicture(false); setError(""); },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
    onSettled: () => { invalidate(); queryClient.invalidateQueries({ queryKey: ["storefront"] }); },
  });
  const del = useMutation({ mutationFn: (id: number) => api.deleteProduct({ sessionToken: token, id }), onSettled: invalidate });
  const cats = ["All", ...Array.from(new Set(data.products.map((p) => p.category)))];
  const list = data.products.filter((p) => (cat === "All" || p.category === cat) && p.name.toLowerCase().includes(query.toLowerCase()));

  const submit = () => {
    if (!form) return;
    if (!form.name.trim()) { setError("Give the product a name."); return; }
    if (!form.price || Number(form.price) < 0) { setError("Enter a price in NPR."); return; }
    save.mutate(form);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight">Products</h2>
          <p className="text-sm" style={{ color: "var(--dim)" }}>{data.products.length} products · prices in NPR · shown on your storefront & used by the AI.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => openForm(blankForm)}><Plus size={16} /> Add product</button>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--dim)" }} />
          <input aria-label="Search products" className="input pl-9" placeholder="Search products…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="flex gap-2 overflow-x-auto">
          {cats.map((c) => <button key={c} type="button" className={`chip ${cat === c ? "chip-on" : ""}`} onClick={() => setCat(c)}>{c}</button>)}
        </div>
      </div>

      {form && (
        <section className="card p-5" aria-label={form.id ? "Edit product" : "Add product"}>
          <div className="flex items-center justify-between">
            <h3 className="font-extrabold">{form.id ? "Edit product" : "Add product"}</h3>
            <button type="button" aria-label="Close product form" className="btn-ghost px-2.5 py-1.5" onClick={() => setForm(null)}><X size={16} /></button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-2xl" style={{ background: "var(--surface2)" }}>
              {picture
                ? <img src={picture.previewUrl} alt="New product picture preview" className="h-full w-full object-cover" />
                : form.imageUrl && !removePicture
                  ? <img src={form.imageUrl} alt={`${form.name || "Product"} picture`} className="h-full w-full object-cover" />
                  : <span className="text-center" style={{ color: "var(--dim)" }}><ImagePlus size={30} className="mx-auto" /><span className="mt-1 block text-xs font-bold">No picture</span></span>}
            </div>
            <div className="min-w-52 flex-1">
              <span className="label">Product picture</span>
              <div className="flex flex-wrap gap-2">
                <label htmlFor="pf-picture" className="btn-primary cursor-pointer px-4 py-2 text-sm">
                  <ImagePlus size={16} /> {picture || (form.imageUrl && !removePicture) ? "Change picture" : "Add picture"}
                </label>
                <input id="pf-picture" aria-label="Product picture" type="file" accept="image/jpeg,image/png,image/webp,image/*" className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    try {
                      setPicture(await fileToProductImage(file));
                      setRemovePicture(false);
                      setError("");
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "That picture could not be used.");
                    }
                  }} />
                {(picture || (form.imageUrl && !removePicture)) && (
                  <button type="button" className="btn-ghost px-4 py-2 text-sm" style={{ color: "var(--red)" }}
                    onClick={() => { setPicture(null); setRemovePicture(true); }}>
                    <Trash2 size={15} /> Remove
                  </button>
                )}
              </div>
              <p className="mt-2 text-xs" style={{ color: "var(--dim)" }}>
                JPG, PNG or WebP from your phone or computer. It is resized automatically and shown on your storefront, product list and dashboard. Without a picture, the emoji icon is shown instead.
              </p>
              {picture && <p className="mt-1 text-xs font-bold" style={{ color: "var(--accent)" }}>New picture ready — it uploads when you save.</p>}
              {removePicture && form.imageUrl && !picture && <p className="mt-1 text-xs font-bold" style={{ color: "var(--amber)" }}>Picture will be removed when you save.</p>}
            </div>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2"><label className="label" htmlFor="pf-name">Product name *</label><input {...FIELDS.upsertProduct.name} id="pf-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. CloudSoft Hoodie — Sage" /></div>
            <div><label className="label" htmlFor="pf-emoji">Icon (emoji)</label><input {...FIELDS.upsertProduct.emoji} id="pf-emoji" className="input" value={form.emoji} onChange={(e) => setForm({ ...form, emoji: e.target.value })} /></div>
            <div><label className="label" htmlFor="pf-price">Price (NPR) *</label><input {...FIELDS.upsertProduct.price} id="pf-price" className="input" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></div>
            <div><label className="label" htmlFor="pf-compare">Compare-at price (NPR)</label><input {...FIELDS.upsertProduct.compareAt} id="pf-compare" className="input" value={form.compareAt} onChange={(e) => setForm({ ...form, compareAt: e.target.value })} placeholder="Optional" /></div>
            <div><label className="label" htmlFor="pf-stock">Stock</label><input {...FIELDS.upsertProduct.stock} id="pf-stock" className="input" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} /></div>
            <div><label className="label" htmlFor="pf-cat">Category</label><input {...FIELDS.upsertProduct.category} id="pf-cat" className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
            <div>
              <label className="label" htmlFor="pf-status">Status</label>
              <select id="pf-status" className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Product["status"] })}>
                <option value="active">Active — visible on storefront</option>
                <option value="draft">Draft — hidden</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <div className="sm:col-span-2 lg:col-span-3"><label className="label" htmlFor="pf-desc">Description (the AI quotes this)</label><textarea {...FIELDS.upsertProduct.description} id="pf-desc" className="input" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          </div>
          {error && <p role="alert" className="mt-3 text-sm font-semibold" style={{ color: "var(--red)" }}>{error}</p>}
          <div className="mt-4 flex gap-2">
            <button type="button" className="btn-primary" disabled={save.isPending} onClick={submit}>{save.isPending ? (picture ? "Saving & uploading picture…" : "Saving…") : form.id ? "Save changes" : "Add product"}</button>
            <button type="button" className="btn-ghost" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </section>
      )}

      {list.length === 0 ? (
        <Empty icon={<Package size={36} />} title="No products match" body="Try another search, or add a product to start selling from chat and your storefront." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {list.map((p) => (
            <article key={p.id} className="card overflow-hidden">
              <ProductVisual p={p} height={110} />
              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-extrabold leading-snug">{p.name}</h3>
                  <span className="badge shrink-0" style={p.status === "active" ? { background: "var(--surface2)", color: "var(--accent)" } : { background: "var(--amber-bg)", color: "var(--amber)" }}>{p.status}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-xs" style={{ color: "var(--dim)" }}>{p.description}</p>
                <p className="mt-2.5 flex items-baseline gap-2">
                  <span className="font-extrabold" style={{ color: "var(--accent)" }}>{rs(p.price)}</span>
                  {p.compareAt && <span className="text-xs line-through" style={{ color: "var(--dim)" }}>{rs(p.compareAt)}</span>}
                </p>
                <p className="mt-1 text-xs font-semibold" style={{ color: p.stock === 0 ? "var(--red)" : p.stock <= 8 ? "var(--amber)" : "var(--dim)" }}>
                  {p.stock === 0 ? "Out of stock" : `${p.stock} in stock`} · {p.sold} sold · {p.category}
                </p>
                <div className="mt-3 flex gap-2">
                  <button type="button" className="btn-ghost flex-1 px-3 py-1.5 text-sm" onClick={() => openForm({ id: p.id, name: p.name, description: p.description, price: String(p.price), compareAt: p.compareAt ? String(p.compareAt) : "", stock: String(p.stock), category: p.category, status: p.status, emoji: p.emoji, imageUrl: p.imageUrl })}>
                    <Pencil size={14} /> Edit
                  </button>
                  <button type="button" aria-label={`Delete ${p.name}`} className="btn-ghost px-3 py-1.5 text-sm" style={{ color: "var(--red)" }} disabled={del.isPending} onClick={() => del.mutate(p.id)}><Trash2 size={14} /></button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function OrdersView({ data, token }: { data: State; token: string }) {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const update = useMutation({
    mutationFn: (v: { id: number; status: Order["status"] }) => api.updateOrderStatus({ ...v, sessionToken: token }),
    onSuccess: (_r, v) => setNotice(`Order marked ${STATUS_LABEL[v.status]} ✓`),
    onError: (e) => setNotice(String(e)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
  });
  const filters = ["all", "new", "confirmed", "packed", "shipped", "delivered", "cancelled"];
  const list = data.orders.filter((o) => filter === "all" || o.status === filter);
  const selected = data.orders.find((o) => o.id === selectedId) ?? list[0];
  const nextStatus: Partial<Record<Order["status"], Order["status"]>> = { new: "confirmed", confirmed: "packed", packed: "shipped", shipped: "delivered" };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-extrabold tracking-tight">Orders</h2>
        <p className="text-sm" style={{ color: "var(--dim)" }}>From chat and storefront, in one fulfilment queue. Totals in NPR.</p>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Order status filter">
        {filters.map((f) => (
          <button key={f} type="button" role="tab" aria-selected={filter === f} className={`chip ${filter === f ? "chip-on" : ""}`} onClick={() => setFilter(f)}>
            {f === "all" ? "All" : STATUS_LABEL[f]} ({f === "all" ? data.orders.length : data.orders.filter((o) => o.status === f).length})
          </button>
        ))}
      </div>
      {notice && <p role="status" className="text-sm font-bold" style={{ color: "var(--accent)" }}>{notice}</p>}
      <div className="grid gap-4 lg:grid-cols-5">
        <section className="card overflow-hidden lg:col-span-3" aria-label="Order list">
          {list.length === 0 && <p className="px-5 py-12 text-center text-sm" style={{ color: "var(--dim)" }}>No {filter === "all" ? "" : STATUS_LABEL[filter]?.toLowerCase()} orders right now.</p>}
          <ul className="divide-y" style={{ borderColor: "var(--border)" }}>
            {list.map((o) => (
              <li key={o.id}>
                <button type="button" className="flex w-full flex-wrap items-center gap-3 px-4 py-3.5 text-left" style={{ background: selected?.id === o.id ? "var(--surface2)" : undefined }} onClick={() => setSelectedId(o.id)}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-extrabold">{o.code} · {o.customer}</span>
                    <span className="block truncate text-xs" style={{ color: "var(--dim)" }}>{o.items.map((i) => `${i.emoji} ${i.name} ×${i.qty}`).join(", ")}</span>
                    <span className="mt-1.5 flex flex-wrap gap-1.5"><ChannelBadge channel={o.channel} /><span className="badge" style={{ background: "var(--surface2)", color: "var(--dim)" }}>{o.payment}</span><span className="badge" style={{ background: "var(--surface2)", color: "var(--dim)" }}>{o.city} · {timeAgo(o.createdAt)}</span></span>
                  </span>
                  <StatusBadge status={o.status} />
                  <span className="w-24 text-right font-extrabold">{rs(o.total)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="card h-fit p-5 lg:col-span-2" aria-label="Order detail">
          {selected ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-extrabold">{selected.code}</h3>
                <StatusBadge status={selected.status} />
              </div>
              <dl className="mt-4 space-y-2.5 text-sm">
                <div className="flex gap-2"><dt className="w-24 shrink-0 font-bold" style={{ color: "var(--dim)" }}>Customer</dt><dd className="font-semibold">{selected.customer}</dd></div>
                <div className="flex gap-2"><dt className="w-24 shrink-0 font-bold" style={{ color: "var(--dim)" }}>Phone</dt><dd className="font-semibold inline-flex items-center gap-1.5"><Phone size={13} />{selected.phone}</dd></div>
                <div className="flex gap-2"><dt className="w-24 shrink-0 font-bold" style={{ color: "var(--dim)" }}>Address</dt><dd className="font-semibold">{selected.address}, {selected.city}</dd></div>
                <div className="flex gap-2"><dt className="w-24 shrink-0 font-bold" style={{ color: "var(--dim)" }}>Payment</dt><dd className="font-semibold">{selected.payment}{selected.payment === "COD" ? " — collect on delivery" : " — demo payment"}</dd></div>
                <div className="flex gap-2"><dt className="w-24 shrink-0 font-bold" style={{ color: "var(--dim)" }}>Channel</dt><dd><ChannelBadge channel={selected.channel} /></dd></div>
                {selected.note && <div className="flex gap-2"><dt className="w-24 shrink-0 font-bold" style={{ color: "var(--dim)" }}>Note</dt><dd className="font-semibold">{selected.note}</dd></div>}
              </dl>
              <ul className="mt-4 space-y-2 border-t pt-4 text-sm" style={{ borderColor: "var(--border)" }}>
                {selected.items.map((i) => (
                  <li key={i.productId} className="flex justify-between gap-3"><span>{i.emoji} {i.name} <span style={{ color: "var(--dim)" }}>×{i.qty}</span></span><span className="font-bold">{rs(i.price * i.qty)}</span></li>
                ))}
                <li className="flex justify-between" style={{ color: "var(--dim)" }}><span>Subtotal</span><span>{rs(selected.subtotal)}</span></li>
                <li className="flex justify-between" style={{ color: "var(--dim)" }}><span>Delivery</span><span>{selected.deliveryFee === 0 ? "Free" : rs(selected.deliveryFee)}</span></li>
                <li className="flex justify-between border-t pt-2 text-base font-extrabold" style={{ borderColor: "var(--border)" }}><span>Total</span><span style={{ color: "var(--accent)" }}>{rs(selected.total)}</span></li>
              </ul>
              <div className="mt-5">
                <label className="label" htmlFor="order-status">Delivery status</label>
                <select id="order-status" className="input" value={selected.status} disabled={update.isPending}
                  onChange={(e) => update.mutate({ id: selected.id, status: e.target.value as Order["status"] })}>
                  {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                {nextStatus[selected.status] && (
                  <button type="button" className="btn-primary mt-3 w-full" disabled={update.isPending}
                    onClick={() => update.mutate({ id: selected.id, status: nextStatus[selected.status]! })}>
                    <Truck size={16} /> Mark {STATUS_LABEL[nextStatus[selected.status]!]}
                  </button>
                )}
              </div>
            </>
          ) : <p className="py-10 text-center text-sm" style={{ color: "var(--dim)" }}>Select an order to see details.</p>}
        </section>
      </div>
    </div>
  );
}

function Storefront({ shop, isPreview, goOrders }: { shop: ShopData; isPreview: boolean; goOrders?: () => void }) {
  const queryClient = useQueryClient();
  const [cart, setCart] = useState<Record<number, number>>({});
  const [detail, setDetail] = useState<Product | null>(null);
  const [checkout, setCheckout] = useState(false);
  const [form, setForm] = useState({ customer: "", phone: "", address: "", city: "Kathmandu", zone: "inside" as "inside" | "outside", payment: "COD" as Order["payment"], note: "" });
  const [error, setError] = useState("");
  const [placed, setPlaced] = useState<{ code: string; total: number } | null>(null);
  const products = shop.products;
  const store = shop.store;
  const cartItems = Object.entries(cart).map(([id, qty]) => ({ p: products.find((x) => x.id === Number(id))!, qty })).filter((x) => x.p && x.qty > 0);
  const subtotal = cartItems.reduce((s, x) => s + x.p.price * x.qty, 0);
  const fee = subtotal === 0 || subtotal >= store.freeDeliveryAbove ? 0 : form.zone === "inside" ? store.deliveryInside : store.deliveryOutside;

  const order = useMutation({
    mutationFn: () => api.createOrder({ ...form, storeSlug: shop.storeSlug, items: cartItems.map((x) => ({ productId: x.p.id, qty: x.qty })) }),
    onSuccess: (r) => { setPlaced(r); setCart({}); setCheckout(false); setError(""); },
    onError: (e) => setError(String(e)),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["state"] });
      queryClient.invalidateQueries({ queryKey: ["storefront"] });
    },
  });
  const add = (p: Product, delta = 1) => setCart((c) => ({ ...c, [p.id]: Math.max(0, Math.min(p.stock, (c[p.id] ?? 0) + delta)) }));
  const submit = () => {
    if (!form.customer.trim()) { setError("Please enter your name."); return; }
    if (form.phone.trim().length < 7) { setError("Please enter a valid phone number."); return; }
    if (form.address.trim().length < 3) { setError("Please enter your delivery address."); return; }
    order.mutate();
  };

  if (placed) {
    return (
      <div className="mx-auto max-w-lg py-10 text-center">
        <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full" style={{ background: "var(--surface2)" }}>
          <BadgeCheck size={44} style={{ color: "var(--accent)" }} />
        </span>
        <h2 className="mt-5 text-3xl font-extrabold">Order confirmed! 🎉</h2>
        <p className="mt-2" style={{ color: "var(--dim)" }}>
          Dhanyabad {form.customer}! Your order <strong style={{ color: "var(--text)" }}>{placed.code}</strong> totalling <strong style={{ color: "var(--text)" }}>{rs(placed.total)}</strong> is in.
          {form.payment === "COD" ? " Please keep cash ready on delivery." : ` Demo ${form.payment} payment recorded — no real money moved.`}
        </p>
        {goOrders && <p className="mt-2 text-sm" style={{ color: "var(--dim)" }}>It now appears in your Orders dashboard — go see it land.</p>}
        <div className="mt-6 flex justify-center gap-3">
          {goOrders && <button type="button" className="btn-primary" onClick={goOrders}>View in Orders</button>}
          <button type="button" className="btn-ghost" onClick={() => setPlaced(null)}>Keep shopping</button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-3xl text-white" style={{ background: "linear-gradient(120deg,#0b2e22,var(--accent))" }}>
        <div className="flex flex-wrap items-center gap-4 p-6 sm:p-8">
          <img src={logoUrl} alt="DokoFlow logo" className="h-16 w-16 rounded-2xl object-cover shadow-lg" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-extrabold uppercase tracking-widest text-white/70">{shop.isDemo ? "Demo storefront" : isPreview ? "Your storefront preview" : "Online store"} · powered by DokoFlow</p>
            <h2 className="text-3xl font-extrabold">{shop.storeName}</h2>
            <p className="text-white/85">{store.tagline || "Order online — cash on delivery available across Nepal."}</p>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-white/85">
              <span className="inline-flex items-center gap-1.5"><Truck size={15} /> Valley {rs(store.deliveryInside)} · Outside {rs(store.deliveryOutside)} · Free above {rs(store.freeDeliveryAbove)}</span>
              <span className="inline-flex items-center gap-1.5"><Wallet size={15} /> COD · eSewa · Khalti · QR</span>
            </p>
          </div>
          <button type="button" className="rounded-xl bg-white px-5 py-3 font-extrabold" style={{ color: "var(--accent)" }} disabled={cartItems.length === 0} onClick={() => setCheckout(true)}>
            <ShoppingBag size={17} className="mr-1.5 inline" /> Cart ({cartItems.reduce((s, x) => s + x.qty, 0)}) · {rs(subtotal)}
          </button>
        </div>
      </section>

      {detail && (
        <section className="card grid overflow-hidden sm:grid-cols-2" aria-label={`Product detail: ${detail.name}`}>
          <ProductVisual p={detail} height={240} />
          <div className="p-6">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-xl font-extrabold">{detail.name}</h3>
              <button type="button" aria-label="Close product detail" className="btn-ghost px-2.5 py-1.5" onClick={() => setDetail(null)}><X size={16} /></button>
            </div>
            <p className="mt-2 text-sm" style={{ color: "var(--dim)" }}>{detail.description}</p>
            <p className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold" style={{ color: "var(--accent)" }}>{rs(detail.price)}</span>
              {detail.compareAt && <span className="line-through" style={{ color: "var(--dim)" }}>{rs(detail.compareAt)}</span>}
              <span className="badge" style={{ background: "var(--surface2)", color: "var(--dim)" }}>{detail.category}</span>
            </p>
            <p className="mt-1 text-sm font-semibold" style={{ color: detail.stock === 0 ? "var(--red)" : "var(--dim)" }}>{detail.stock === 0 ? "Out of stock" : `${detail.stock} in stock`} · {detail.sold} sold</p>
            <div className="mt-5 flex items-center gap-3">
              <div className="flex items-center gap-1 rounded-xl border px-1 py-1" style={{ borderColor: "var(--border)" }}>
                <button type="button" aria-label="Decrease quantity" className="px-2.5 py-1.5" onClick={() => add(detail, -1)}><Minus size={16} /></button>
                <span className="w-8 text-center font-extrabold">{cart[detail.id] ?? 0}</span>
                <button type="button" aria-label="Increase quantity" className="px-2.5 py-1.5" disabled={detail.stock === 0} onClick={() => add(detail, 1)}><Plus size={16} /></button>
              </div>
              <button type="button" className="btn-primary flex-1" disabled={detail.stock === 0} onClick={() => { if (!cart[detail.id]) add(detail, 1); setCheckout(true); }}>
                {detail.stock === 0 ? "Sold out" : "Buy now"}
              </button>
            </div>
          </div>
        </section>
      )}

      {products.length === 0 ? (
        <Empty icon={<Store size={36} />} title="Storefront is empty" body="Add active products in the Products tab and they will appear here for customers." />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {products.map((p) => (
            <article key={p.id} className="card overflow-hidden">
              <button type="button" className="block w-full text-left" aria-label={`View ${p.name}`} onClick={() => setDetail(p)}>
                <ProductVisual p={p} height={120} />
              </button>
              <div className="p-3.5">
                <h3 className="line-clamp-2 min-h-10 text-sm font-extrabold leading-snug">{p.name}</h3>
                <p className="mt-1 flex flex-wrap items-baseline gap-1.5">
                  <span className="font-extrabold" style={{ color: "var(--accent)" }}>{rs(p.price)}</span>
                  {p.compareAt && <span className="text-xs line-through" style={{ color: "var(--dim)" }}>{rs(p.compareAt)}</span>}
                </p>
                <p className="text-xs font-semibold" style={{ color: p.stock === 0 ? "var(--red)" : "var(--dim)" }}>{p.stock === 0 ? "Out of stock" : p.stock <= 8 ? `Only ${p.stock} left` : "In stock"}</p>
                <button type="button" className="btn-primary mt-2.5 w-full px-3 py-2 text-sm" disabled={p.stock === 0} onClick={() => add(p, 1)}>
                  {p.stock === 0 ? "Sold out" : cart[p.id] ? `In cart (${cart[p.id]}) — add more` : "Add to cart"}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {checkout && (
        <section className="card p-5 sm:p-6" aria-label="Checkout">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-extrabold">Checkout</h3>
            <button type="button" aria-label="Close checkout" className="btn-ghost px-2.5 py-1.5" onClick={() => setCheckout(false)}><X size={16} /></button>
          </div>
          {cartItems.length === 0 ? (
            <p className="py-8 text-center text-sm" style={{ color: "var(--dim)" }}>Your cart is empty — add a product first.</p>
          ) : (
            <div className="mt-4 grid gap-6 lg:grid-cols-2">
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div><label className="label" htmlFor="co-name">Your name *</label><input {...FIELDS.createOrder.customer} id="co-name" className="input" value={form.customer} onChange={(e) => setForm({ ...form, customer: e.target.value })} placeholder="e.g. Priya Shrestha" /></div>
                  <div><label className="label" htmlFor="co-phone">Phone *</label><input {...FIELDS.createOrder.phone} id="co-phone" className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="98XXXXXXXX" /></div>
                </div>
                <div><label className="label" htmlFor="co-address">Delivery address *</label><input {...FIELDS.createOrder.address} id="co-address" className="input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Tole, landmark…" /></div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div><label className="label" htmlFor="co-city">City</label><input {...FIELDS.createOrder.city} id="co-city" className="input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
                  <div>
                    <span className="label">Delivery zone</span>
                    <div className="flex gap-2">
                      <button type="button" aria-pressed={form.zone === "inside"} className={`chip flex-1 ${form.zone === "inside" ? "chip-on" : ""}`} onClick={() => setForm({ ...form, zone: "inside" })}>Inside Valley · {rs(store.deliveryInside)}</button>
                      <button type="button" aria-pressed={form.zone === "outside"} className={`chip flex-1 ${form.zone === "outside" ? "chip-on" : ""}`} onClick={() => setForm({ ...form, zone: "outside" })}>Outside · {rs(store.deliveryOutside)}</button>
                    </div>
                  </div>
                </div>
                <div>
                  <span className="label">Payment method (demo — no real charge)</span>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(["COD", "eSewa", "Khalti", "QR"] as const).map((pay) => (
                      <button key={pay} type="button" aria-pressed={form.payment === pay} className={`chip py-2.5 ${form.payment === pay ? "chip-on" : ""}`} onClick={() => setForm({ ...form, payment: pay })}>
                        {pay === "COD" ? "💵 COD" : pay === "eSewa" ? "🟢 eSewa" : pay === "Khalti" ? "🟣 Khalti" : "▦ QR"}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-xs" style={{ color: "var(--dim)" }}>
                    {form.payment === "COD" ? "Pay cash when your order arrives." : `You would be redirected to ${form.payment} in the live version. Here it is simulated.`}
                  </p>
                </div>
                <div><label className="label" htmlFor="co-note">Order note (optional)</label><input {...FIELDS.createOrder.note} id="co-note" className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Size, colour, gift wrap…" /></div>
              </div>
              <div className="h-fit rounded-2xl p-5" style={{ background: "var(--surface2)" }}>
                <h4 className="font-extrabold">Order summary</h4>
                <ul className="mt-3 space-y-2.5 text-sm">
                  {cartItems.map(({ p, qty }) => (
                    <li key={p.id} className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate">{p.emoji} {p.name}</span>
                      <span className="flex items-center gap-1">
                        <button type="button" aria-label={`Remove one ${p.name}`} className="px-1.5" onClick={() => add(p, -1)}><Minus size={14} /></button>
                        <span className="w-6 text-center font-bold">{qty}</span>
                        <button type="button" aria-label={`Add one ${p.name}`} className="px-1.5" onClick={() => add(p, 1)}><Plus size={14} /></button>
                      </span>
                      <span className="w-20 text-right font-bold">{rs(p.price * qty)}</span>
                    </li>
                  ))}
                  <li className="flex justify-between border-t pt-2.5" style={{ borderColor: "var(--border)", color: "var(--dim)" }}><span>Subtotal</span><span>{rs(subtotal)}</span></li>
                  <li className="flex justify-between" style={{ color: "var(--dim)" }}><span>Delivery ({form.zone === "inside" ? "inside" : "outside"} Valley)</span><span>{fee === 0 ? "Free 🎉" : rs(fee)}</span></li>
                  <li className="flex justify-between text-base font-extrabold"><span>Total</span><span style={{ color: "var(--accent)" }}>{rs(subtotal + fee)}</span></li>
                </ul>
                {error && <p role="alert" className="mt-3 text-sm font-semibold" style={{ color: "var(--red)" }}>{error}</p>}
                <button type="button" className="btn-primary mt-4 w-full py-3" disabled={order.isPending} onClick={submit}>
                  {order.isPending ? "Placing order…" : `Place order · ${rs(subtotal + fee)}`}
                </button>
                <p className="mt-2 text-center text-xs" style={{ color: "var(--dim)" }}>{shop.isDemo ? "Demo checkout — no real payment is processed and your details are not stored." : "Demo payment — no real money moves in this MVP."}</p>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function MetaConnectPanel({ data, token }: { data: State; token: string }) {
  const queryClient = useQueryClient();
  const sellerId = data.seller.id;
  const fb = data.connections.find((c) => c.provider === "facebook");
  const ig = data.connections.find((c) => c.provider === "instagram");
  const [tokenInput, setTokenInput] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const hasSavedToken = !!loadMetaToken(sellerId);
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });

  const connect = useMutation({
    mutationFn: () => api.connectMeta({ sessionToken: token, pageAccessToken: tokenInput.trim() }),
    onSuccess: (r) => {
      saveMetaToken(sellerId, tokenInput.trim());
      setTokenInput("");
      setError("");
      setNotice(r.instagramLinked
        ? `Connected ✓ ${r.pageName} on Facebook and its linked Instagram account are now live in DokoFlow. Hit “Sync inbox” to pull your real conversations in.`
        : `Connected ✓ ${r.pageName} is live on Facebook. No Instagram account is linked to this Page yet — link one in Meta Business Suite (Page settings → Linked accounts), then reconnect here to add Instagram DMs.`);
    },
    onError: (e) => { setNotice(""); setError(e instanceof Error ? e.message : String(e)); },
    onSettled: invalidate,
  });
  const sync = useMutation({
    mutationFn: () => api.syncMetaInbox({
      sessionToken: token,
      pageAccessToken: tokenInput.trim() || loadMetaToken(sellerId),
    }),
    onSuccess: (r) => {
      if (tokenInput.trim()) { saveMetaToken(sellerId, tokenInput.trim()); setTokenInput(""); }
      setError("");
      setNotice(`Synced ${r.facebookConversations} Messenger + ${r.instagramConversations} Instagram conversations · ${r.newMessages} new messages. Open the Inbox to reply.` +
        (r.instagramSkipped ? " Instagram was skipped — the token may be missing instagram_manage_messages, or no IG account is linked to the Page." : ""));
    },
    onError: (e) => { setNotice(""); setError(e instanceof Error ? e.message : String(e)); },
    onSettled: invalidate,
  });
  const disconnect = useMutation({
    mutationFn: (provider: "facebook" | "instagram") => api.disconnectMeta({ sessionToken: token, provider }),
    onSuccess: (_r, provider) => {
      if (provider === "facebook") saveMetaToken(sellerId, "");
      setError("");
      setNotice(provider === "facebook" ? "Facebook Page and Instagram disconnected." : "Instagram disconnected. Facebook stays connected.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
    onSettled: invalidate,
  });
  const pending = connect.isPending || sync.isPending || disconnect.isPending;
  const submitConnect = () => {
    setError(""); setNotice("");
    if (tokenInput.trim().length < 20) { setError("Paste the full Page Access Token first."); return; }
    connect.mutate();
  };

  return (
    <section className="card p-5 sm:p-6" aria-label="Connect Facebook and Instagram">
      <div className="flex flex-wrap items-start gap-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-3xl" style={{ background: "var(--surface2)" }}>📘</span>
        <div className="min-w-0 flex-1">
          <h3 className="flex flex-wrap items-center gap-2 text-lg font-extrabold">
            Facebook Page + Instagram
            {fb
              ? <span className="badge" style={{ background: "var(--surface2)", color: "var(--accent)" }}>● Connected</span>
              : <span className="badge" style={{ background: "var(--amber-bg)", color: "var(--amber)" }}>Not connected</span>}
          </h3>
          <p className="mt-1 max-w-2xl text-sm" style={{ color: "var(--dim)" }}>
            Connect your real Page Messenger and Instagram DMs to the DokoFlow inbox. One Meta Page Access Token connects both — Instagram must be a Business/Creator account linked to your Facebook Page.
          </p>
        </div>
      </div>

      {data.seller.isDemo ? (
        <div className="mt-4 rounded-2xl px-4 py-3.5 text-sm font-semibold" style={{ background: "var(--amber-bg)", color: "var(--amber)" }}>
          You are in the demo store. Create your own seller account (Settings → Create my account) to connect your real Facebook Page and Instagram — real channel connections are never attached to the demo.
        </div>
      ) : (
        <>
          {(fb || ig) && (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {fb && (
                <div className="rounded-2xl p-4" style={{ background: "var(--surface2)" }}>
                  <p className="flex items-center gap-2 font-extrabold">📘 {fb.externalName} <span className="badge" style={{ background: "var(--surface)", color: "var(--accent)" }}>Facebook</span></p>
                  <p className="mt-1 text-sm" style={{ color: "var(--dim)" }}>
                    {fb.username ? `@${fb.username} · ` : ""}Connected {new Date(fb.connectedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                    {fb.lastSyncAt ? ` · last synced ${timeAgo(fb.lastSyncAt)}` : " · not synced yet"}
                  </p>
                  <button type="button" className="btn-ghost mt-3 px-3.5 py-1.5 text-sm" disabled={pending} onClick={() => disconnect.mutate("facebook")}>Disconnect Page + Instagram</button>
                </div>
              )}
              {ig ? (
                <div className="rounded-2xl p-4" style={{ background: "var(--surface2)" }}>
                  <p className="flex items-center gap-2 font-extrabold">📸 @{ig.username || ig.externalName} <span className="badge" style={{ background: "var(--surface)", color: "var(--accent)" }}>Instagram</span></p>
                  <p className="mt-1 text-sm" style={{ color: "var(--dim)" }}>
                    Linked to your Page · connected {new Date(ig.connectedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                    {ig.lastSyncAt ? ` · last synced ${timeAgo(ig.lastSyncAt)}` : " · not synced yet"}
                  </p>
                  <button type="button" className="btn-ghost mt-3 px-3.5 py-1.5 text-sm" disabled={pending} onClick={() => disconnect.mutate("instagram")}>Disconnect Instagram only</button>
                </div>
              ) : fb ? (
                <div className="rounded-2xl p-4 text-sm" style={{ background: "var(--amber-bg)", color: "var(--amber)" }}>
                  <p className="font-extrabold">📸 Instagram not linked to this Page</p>
                  <p className="mt-1">Link a Business/Creator Instagram account in Meta Business Suite (Page settings → Linked accounts), then reconnect here with a fresh token to add Instagram DMs.</p>
                </div>
              ) : null}
            </div>
          )}

          <ol className="mt-5 list-decimal space-y-1.5 pl-5 text-sm" style={{ color: "var(--dim)" }}>
            <li>Go to <strong style={{ color: "var(--text)" }}>Meta for Developers → Tools → Graph API Explorer</strong> and select (or create) your app.</li>
            <li>Click <strong style={{ color: "var(--text)" }}>Generate Access Token</strong> and grant: <span className="font-mono text-[13px]">pages_messaging</span>, <span className="font-mono text-[13px]">pages_read_engagement</span>, <span className="font-mono text-[13px]">instagram_basic</span>, <span className="font-mono text-[13px]">instagram_manage_messages</span>.</li>
            <li>Then choose <strong style={{ color: "var(--text)" }}>Get Page Access Token</strong> and pick your Facebook Page. For a long-lived token, exchange it in the Access Token Tool.</li>
            <li>Paste the Page Access Token below and connect. DokoFlow validates it directly with Meta.</li>
          </ol>

          <form className="mt-4" onSubmit={(e) => { e.preventDefault(); submitConnect(); }}>
            <label className="label" htmlFor="meta-token">Meta Page Access Token</label>
            <span className="relative block">
              <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--dim)" }} />
              <input {...FIELDS.connectMeta.pageAccessToken} type={showToken ? "text" : "password"} id="meta-token"
                className="input" style={{ paddingLeft: "2.25rem", paddingRight: "2.25rem" }}
                autoComplete="off" spellCheck={false}
                placeholder={hasSavedToken ? "Token saved in this browser — paste a new one to reconnect" : "EAAB… paste your Page Access Token"}
                value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} />
              <button type="button" aria-label={showToken ? "Hide token" : "Show token"} className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-2" style={{ color: "var(--dim)" }} onClick={() => setShowToken(!showToken)}>
                {showToken ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
            <p className="mt-1.5 flex items-start gap-1.5 text-xs" style={{ color: "var(--dim)" }}>
              <ShieldCheck size={14} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />
              Your token is saved only in this browser. When you connect, sync or reply, it passes through DokoFlow's server to Meta for that request only — the server never stores it. On a new device, paste it again. Never share it with anyone else.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="submit" className="btn-primary px-5 py-2.5" disabled={pending}>
                {connect.isPending ? "Validating with Meta…" : fb ? "Reconnect / update token" : "Connect Facebook + Instagram"}
              </button>
              {fb && (
                <button type="button" className="btn-ghost px-5 py-2.5" disabled={pending}
                  onClick={() => {
                    setError(""); setNotice("");
                    if (!tokenInput.trim() && !hasSavedToken) { setError("Paste your Page Access Token above first — it is not saved in this browser."); return; }
                    sync.mutate();
                  }}>
                  <RotateCcw size={16} /> {sync.isPending ? "Syncing…" : "Sync inbox now"}
                </button>
              )}
            </div>
          </form>
          {error && <p role="alert" className="mt-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold" style={{ background: "var(--red-bg)", color: "var(--red)" }}>{error}</p>}
          {notice && <p role="status" className="mt-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold" style={{ background: "var(--surface2)", color: "var(--accent)" }}>{notice}</p>}
          <p className="mt-3 text-xs" style={{ color: "var(--dim)" }}>
            Sync pulls the 25 most recent Messenger and Instagram conversations. Replies you send from the Inbox go out live as your Page. Automatic AI auto-replies to new messages still need Meta app review + webhooks, so for now sync and reply from DokoFlow, with AI-suggested replies ready to send.
          </p>
        </>
      )}
    </section>
  );
}

function IntegrationsView({ data, token }: { data: State; token: string }) {
  const queryClient = useQueryClient();
  const toggle = useMutation({ mutationFn: (id: string) => api.toggleIntegration({ sessionToken: token, id }), onSettled: () => queryClient.invalidateQueries({ queryKey: ["state"] }) });
  const icons: Record<string, string> = { whatsapp: "💬", tiktok: "🎵", esewa: "🟢", khalti: "🟣", courier: "🚚" };
  const statusBadge = (s: string) =>
    s === "connected_demo" ? <span className="badge" style={{ background: "var(--surface2)", color: "var(--accent)" }}>Connected (demo)</span>
    : s === "setup" ? <span className="badge" style={{ background: "var(--amber-bg)", color: "var(--amber)" }}>Setup needed</span>
    : <span className="badge" style={{ background: "var(--surface2)", color: "var(--dim)" }}>Demo only</span>;
  const others = data.integrations.filter((i) => i.id !== "facebook" && i.id !== "instagram");
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-extrabold tracking-tight">Integrations</h2>
        <p className="max-w-2xl text-sm" style={{ color: "var(--dim)" }}>
          Facebook and Instagram connect live with a Meta Page Access Token. WhatsApp, TikTok, payments and courier are still demo/setup in this MVP.
        </p>
      </div>
      <MetaConnectPanel data={data} token={token} />
      <div className="grid gap-4 sm:grid-cols-2">
        {others.map((i) => (
          <article key={i.id} className="card p-5">
            <div className="flex items-start gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl" style={{ background: "var(--surface2)" }}>{icons[i.id] ?? "🔌"}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-extrabold">{i.name}</h3>
                  {statusBadge(i.status)}
                </div>
                <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--dim)" }}>{i.kind}</p>
                <p className="mt-1.5 text-sm" style={{ color: "var(--dim)" }}>{i.detail}</p>
              </div>
            </div>
            <button type="button" className={i.status === "connected_demo" ? "btn-ghost mt-4 w-full" : "btn-primary mt-4 w-full"} disabled={toggle.isPending} onClick={() => toggle.mutate(i.id)}>
              {i.status === "connected_demo" ? "Disconnect demo" : "Connect (demo)"}
            </button>
          </article>
        ))}
      </div>
      <p className="flex items-start gap-2 text-sm" style={{ color: "var(--dim)" }}>
        <ShieldCheck size={17} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />
        Still to come: Meta app review + webhooks for instant AI auto-replies, WhatsApp Business Platform, eSewa & Khalti merchant checkout, and a courier contract. DokoFlow never asks for your Facebook password.
      </p>
    </div>
  );
}

function BillingView({ data, token }: { data: State; token: string }) {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState("");
  const setPlan = useMutation({
    mutationFn: (plan: "free" | "grow" | "scale") => api.setPlan({ sessionToken: token, plan }),
    onSuccess: (_r, plan) => setNotice(`You are now on the ${PLANS.find((p) => p.id === plan)?.name} plan (demo — no charge made).`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
  });
  const current = PLANS.find((p) => p.id === data.plan) ?? PLANS[0];
  const aiUsed = data.conversations.reduce((sum, c) => sum + c.messages.filter((m) => m.sender === "ai").length, 0);
  const aiLimit = current.id === "free" ? 100 : current.id === "grow" ? 2000 : null;
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-extrabold tracking-tight">Billing & subscription</h2>
        <p className="text-sm" style={{ color: "var(--dim)" }}>Demo billing — switching plans here never charges you.</p>
      </div>
      <section className="card flex flex-wrap items-center gap-4 p-5" aria-label="Current plan">
        <img src={logoUrl} alt="DokoFlow logo" className="h-14 w-14 rounded-2xl object-cover" />
        <div className="flex-1">
          <p className="text-sm font-bold" style={{ color: "var(--dim)" }}>Current plan</p>
          <p className="text-2xl font-extrabold">{current.name} {current.price > 0 && <span className="text-base font-bold" style={{ color: "var(--dim)" }}>· {rs(current.price)}/month</span>}</p>
          <p className="text-sm" style={{ color: "var(--dim)" }}>{data.store.storeName} · {data.seller.email} · demo billing, no real charge yet</p>
        </div>
        <div className="min-w-44">
          <p className="text-xs font-bold" style={{ color: "var(--dim)" }}>AI replies used</p>
          <div className="mt-1.5 h-2.5 overflow-hidden rounded-full" style={{ background: "var(--surface2)" }}>
            <div className="h-full rounded-full" style={{ width: `${aiLimit ? Math.min(100, Math.round((aiUsed / aiLimit) * 100)) : 4}%`, background: "linear-gradient(90deg,var(--accent2),var(--accent))" }} />
          </div>
          <p className="mt-1 text-xs font-semibold" style={{ color: "var(--dim)" }}>{aiUsed} of {aiLimit ? aiLimit.toLocaleString("en-IN") : "unlimited"} AI replies in your inbox</p>
        </div>
      </section>
      {notice && <p role="status" className="text-sm font-bold" style={{ color: "var(--accent)" }}>{notice}</p>}
      <div className="grid gap-4 md:grid-cols-3">
        {PLANS.map((p) => {
          const isCurrent = p.id === data.plan;
          return (
            <article key={p.id} className="card relative p-6" style={isCurrent ? { borderColor: "var(--accent)", borderWidth: 2 } : undefined}>
              {isCurrent && <span className="badge absolute -top-3 left-5 text-white" style={{ background: "var(--accent)" }}>Current plan</span>}
              {"popular" in p && p.popular && !isCurrent && <span className="badge absolute -top-3 left-5" style={{ background: "var(--amber-bg)", color: "var(--amber)" }}>Most popular</span>}
              <h3 className="font-extrabold">{p.name}</h3>
              <p className="text-sm" style={{ color: "var(--dim)" }}>{p.blurb}</p>
              <p className="mt-4"><span className="text-3xl font-extrabold">{p.price === 0 ? "Free" : rs(p.price)}</span>{p.price > 0 && <span style={{ color: "var(--dim)" }}> / month</span>}</p>
              <ul className="mt-4 space-y-2 text-sm">
                {p.features.map((f) => <li key={f} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />{f}</li>)}
              </ul>
              <button type="button" className={isCurrent ? "btn-ghost mt-6 w-full" : "btn-primary mt-6 w-full"} disabled={isCurrent || setPlan.isPending}
                onClick={() => setPlan.mutate(p.id)}>
                {isCurrent ? "Current plan" : p.price === 0 ? "Downgrade to Free" : `Upgrade to ${p.name}`}
              </button>
            </article>
          );
        })}
      </div>
      <section className="card p-5" aria-label="Invoices">
        <h3 className="font-extrabold">Invoices (demo)</h3>
        <ul className="mt-3 divide-y text-sm" style={{ borderColor: "var(--border)" }}>
          {[["INV-2026-12", "1 Dec 2026", current.price], ["INV-2026-11", "1 Nov 2026", current.price]].map(([id, date, amt]) => (
            <li key={String(id)} className="flex items-center gap-3 py-3">
              <CreditCard size={17} style={{ color: "var(--accent)" }} />
              <span className="flex-1 font-semibold">{id} · {date}</span>
              <span className="badge" style={{ background: "var(--surface2)", color: "var(--accent)" }}>Paid (demo)</span>
              <span className="w-24 text-right font-extrabold">{Number(amt) === 0 ? "Free" : rs(Number(amt))}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}


function AccountCard({ data, token, onLogout, onCreateAccount }: { data: State; token: string; onLogout: () => void; onCreateAccount: () => void }) {
  const queryClient = useQueryClient();
  const seller = data.seller;
  const [name, setName] = useState(seller.name);
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const saveName = useMutation({
    mutationFn: () => api.updateProfile({ sessionToken: token, name: name.trim() }),
    onSuccess: () => { setNotice("Name updated ✓"); setError(""); },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
    onSettled: invalidate,
  });
  const changePw = useMutation({
    mutationFn: () => api.changePassword({ sessionToken: token, currentPassword: currentPw, newPassword: newPw }),
    onSuccess: () => { setCurrentPw(""); setNewPw(""); setNotice("Password changed ✓ Other sessions have been signed out."); setError(""); },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });
  const memberSince = new Date(seller.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return (
    <section className="card p-5" aria-label="Seller account">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-xl font-extrabold text-white" style={{ background: "linear-gradient(135deg,var(--accent2),var(--accent))" }}>
          {(seller.name.trim()[0] ?? "S").toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-lg font-extrabold">
            {seller.name}
            {seller.isDemo
              ? <span className="badge" style={{ background: "var(--amber-bg)", color: "var(--amber)" }}>Demo account</span>
              : <span className="badge" style={{ background: "var(--surface2)", color: "var(--accent)" }}><BadgeCheck size={12} className="mr-1 inline" />Seller account</span>}
          </p>
          <p className="break-all text-sm" style={{ color: "var(--dim)" }}>{seller.email} · {PLANS.find((pl) => pl.id === seller.plan)?.name} plan · member since {memberSince}</p>
          <p className="text-sm" style={{ color: "var(--dim)" }}>Storefront slug: <strong style={{ color: "var(--text)" }}>{seller.storeSlug}</strong></p>
        </div>
        </div>
        <button type="button" className="btn-ghost self-start sm:self-center" onClick={onLogout}><LogOut size={16} /> Log out</button>
      </div>
      {seller.isDemo ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3.5 text-sm" style={{ background: "var(--amber-bg)", color: "var(--amber)" }}>
          <p className="min-w-52 flex-1 font-semibold">You are exploring your own private copy of the demo store. Create your own seller account to get a private store with your own products and orders.</p>
          <button type="button" className="btn-primary" onClick={onCreateAccount}>Create my account</button>
        </div>
      ) : (
        <div className="mt-5 grid gap-5 border-t pt-5 md:grid-cols-2" style={{ borderColor: "var(--border)" }}>
          <form onSubmit={(e) => { e.preventDefault(); if (!name.trim()) { setError("Enter your name."); return; } saveName.mutate(); }}>
            <label className="label" htmlFor="acct-name">Your name</label>
            <div className="flex gap-2">
              <input {...FIELDS.updateProfile.name} id="acct-name" className="input flex-1" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
              <button type="submit" className="btn-ghost" disabled={saveName.isPending || name.trim() === seller.name}>Save</button>
            </div>
            <label className="label mt-4" htmlFor="acct-email">Login email</label>
            <input id="acct-email" className="input" value={seller.email} disabled aria-describedby="acct-email-note" />
            <p id="acct-email-note" className="mt-1 text-xs" style={{ color: "var(--dim)" }}>Your email is your login ID and cannot be changed yet.</p>
          </form>
          <form onSubmit={(e) => {
            e.preventDefault();
            if (!currentPw) { setError("Enter your current password."); return; }
            if (newPw.length < 8) { setError("New password must be at least 8 characters."); return; }
            changePw.mutate();
          }}>
            <label className="label" htmlFor="acct-current-pw">Current password</label>
            <input {...FIELDS.changePassword.currentPassword} type="password" id="acct-current-pw" className="input" autoComplete="current-password" value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} />
            <label className="label mt-4" htmlFor="acct-new-pw">New password</label>
            <input {...FIELDS.changePassword.newPassword} type="password" id="acct-new-pw" className="input" autoComplete="new-password" placeholder="At least 8 characters" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
            <button type="submit" className="btn-primary mt-4" disabled={changePw.isPending}>{changePw.isPending ? "Changing…" : "Change password"}</button>
          </form>
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm font-semibold" style={{ color: "var(--red)" }}>{error}</p>}
      {notice && <p role="status" className="mt-3 text-sm font-bold" style={{ color: "var(--accent)" }}>{notice}</p>}
    </section>
  );
}

function SettingsView({ data, token, onLogout, onCreateAccount, themePref, onThemePref }: { data: State; token: string; onLogout: () => void; onCreateAccount: () => void; themePref: ThemePref; onThemePref: (p: ThemePref) => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(data.store);
  const [notice, setNotice] = useState("");
  const save = useMutation({
    mutationFn: () => api.saveStoreSettings({ sessionToken: token, settings: form }),
    onSuccess: () => setNotice("Settings saved ✓ Storefront and checkout now use these values."),
    onError: (e) => setNotice(String(e)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
  });
  const text = (label: string, key: keyof State["store"], placeholder = "") => (
    <div>
      <label className="label" htmlFor={`set-${key}`}>{label}</label>
      <input id={`set-${key}`} className="input" value={String(form[key])} placeholder={placeholder} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </div>
  );
  const num = (label: string, key: "deliveryInside" | "deliveryOutside" | "freeDeliveryAbove") => (
    <div>
      <label className="label" htmlFor={`set-${key}`}>{label}</label>
      <input id={`set-${key}`} className="input" type="number" min={0} value={form[key]} onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })} />
    </div>
  );
  const toggle = (label: string, body: string, key: "notifyNewOrder" | "notifyLowStock" | "notifyDailySummary") => (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-2">
      <span><span className="font-bold">{label}</span><span className="block text-sm" style={{ color: "var(--dim)" }}>{body}</span></span>
      <input type="checkbox" aria-label={label} className="h-6 w-6 shrink-0 accent-emerald-600" checked={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.checked })} />
    </label>
  );
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-extrabold tracking-tight">Settings</h2>
        <p className="text-sm" style={{ color: "var(--dim)" }}>Your seller account, store profile, branding, delivery, payments and notifications.</p>
      </div>
      <AccountCard data={data} token={token} onLogout={onLogout} onCreateAccount={onCreateAccount} />
      <section className="card space-y-3 p-5" aria-label="Appearance">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-extrabold">Appearance</h3>
            <p className="mt-0.5 text-sm" style={{ color: "var(--dim)" }}>Light, dark, or follow your device. Saved on this device.</p>
          </div>
          <div className="flex gap-2" role="group" aria-label="Theme">
            {([
              { id: "light", label: "Light", icon: <Sun size={15} /> },
              { id: "dark", label: "Dark", icon: <Moon size={15} /> },
              { id: "system", label: "System", icon: <Monitor size={15} /> },
            ] as const).map((o) => (
              <button key={o.id} type="button" aria-pressed={themePref === o.id}
                className={`chip flex items-center gap-1.5 ${themePref === o.id ? "chip-on" : ""}`}
                onClick={() => onThemePref(o.id)}>
                {o.icon} {o.label}
              </button>
            ))}
          </div>
        </div>
      </section>
      <section className="card space-y-3 p-5" aria-label="Export to Netlify">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-xl">
            <h3 className="font-extrabold">Export to Netlify</h3>
            <p className="mt-1 text-sm" style={{ color: "var(--dim)" }}>
              Download the full DokoFlow project ready to deploy on your own Netlify account — React site,
              Netlify Functions backend, product pictures in Netlify Blobs, and data in a free Supabase
              (Postgres) database. Unzip it, follow the README inside (create a Supabase project, set one
              environment variable, deploy from Git or the Netlify CLI), and DokoFlow runs on your own domain.
            </p>
          </div>
          <a href={netlifyExportUrl} download="dokoflow-netlify.zip" className="btn-primary px-4 py-2.5 text-sm">
            <Download size={16} /> Download Netlify export (.zip)
          </a>
        </div>
        <ol className="list-decimal space-y-1 pl-5 text-sm" style={{ color: "var(--dim)" }}>
          <li>Create a free project at supabase.com and copy the Transaction pooler connection string (Connect button), with your database password filled in.</li>
          <li>Push the unzipped folder to GitHub (or use the Netlify CLI).</li>
          <li>Import it in Netlify and set <span className="font-mono font-bold">SUPABASE_DATABASE_URL</span> to that connection string.</li>
          <li>Deploy — tables and the demo store are created automatically on first visit.</li>
        </ol>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-4 p-5" aria-label="Store profile">
          <h3 className="font-extrabold">Store profile</h3>
          <div className="flex items-center gap-3.5">
            <img src={logoUrl} alt="DokoFlow logo" className="h-16 w-16 rounded-2xl object-cover shadow" />
            <div>
              <p className="font-extrabold">{form.productName} logo</p>
              <p className="text-sm" style={{ color: "var(--dim)" }}>Your uploaded mint shopping-bag / chat mark, used across the app.</p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {text("Product name", "productName")}
            {text("Store name", "storeName")}
          </div>
          {text("Tagline", "tagline")}
          <div className="grid gap-4 sm:grid-cols-2">
            {text("Phone / WhatsApp", "phone")}
            {text("Email", "email")}
          </div>
          {text("Shop address", "address")}
          <div>
            <label className="label" htmlFor="set-brand">Brand color</label>
            <div className="flex items-center gap-3">
              <input id="set-brand" type="color" className="h-11 w-16 cursor-pointer rounded-xl border" style={{ borderColor: "var(--border)", background: "var(--surface)" }} value={form.brandColor} onChange={(e) => setForm({ ...form, brandColor: e.target.value })} />
              <span className="font-mono text-sm font-bold">{form.brandColor}</span>
              <span className="badge text-white" style={{ background: form.brandColor }}>Preview</span>
            </div>
            <p className="mt-1 text-xs" style={{ color: "var(--dim)" }}>Defaults to the mint/emerald green from your logo.</p>
          </div>
        </section>

        <div className="space-y-4">
          <section className="card space-y-4 p-5" aria-label="Delivery charges">
            <h3 className="font-extrabold">Delivery charges (NPR)</h3>
            <div className="grid gap-4 sm:grid-cols-3">
              {num("Inside Kathmandu Valley", "deliveryInside")}
              {num("Outside Valley", "deliveryOutside")}
              {num("Free delivery above", "freeDeliveryAbove")}
            </div>
          </section>
          <section className="card space-y-4 p-5" aria-label="Payment details">
            <h3 className="font-extrabold">Payment details</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              {text("eSewa ID", "esewaId")}
              {text("Khalti ID", "khaltiId")}
            </div>
            <p className="text-sm" style={{ color: "var(--dim)" }}>COD is always available. eSewa/Khalti IDs are stored for checkout display; live payment processing needs merchant onboarding.</p>
          </section>
          <section className="card p-5" aria-label="Notifications">
            <h3 className="font-extrabold">Notifications</h3>
            <div className="divide-y" style={{ borderColor: "var(--border)" }}>
              {toggle("New order alerts", "Ping me when an order lands from chat or storefront", "notifyNewOrder")}
              {toggle("Low stock warnings", "Warn when a product drops to 8 or fewer", "notifyLowStock")}
              {toggle("Daily summary", "Revenue, orders and conversations every morning", "notifyDailySummary")}
            </div>
          </section>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary px-6 py-3" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save settings"}</button>
        {notice && <p role="status" className="text-sm font-bold" style={{ color: "var(--accent)" }}>{notice}</p>}
      </div>
    </div>
  );
}

const NAV: { id: Section; label: string; icon: ReactNode }[] = [
  { id: "overview", label: "Overview", icon: <LayoutDashboard size={19} /> },
  { id: "inbox", label: "Inbox", icon: <Inbox size={19} /> },
  { id: "ai", label: "AI Assistant", icon: <Bot size={19} /> },
  { id: "products", label: "Products", icon: <Package size={19} /> },
  { id: "orders", label: "Orders", icon: <ShoppingBag size={19} /> },
  { id: "storefront", label: "Storefront", icon: <Store size={19} /> },
  { id: "integrations", label: "Integrations", icon: <Plug size={19} /> },
  { id: "billing", label: "Billing", icon: <CreditCard size={19} /> },
  { id: "settings", label: "Settings", icon: <Settings size={19} /> },
];

export function App() {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string>(() => {
    try { return localStorage.getItem(SESSION_KEY) ?? ""; } catch { return ""; }
  });
  const [view, setView] = useState<"landing" | "auth" | "app" | "shop">(() => {
    try { return localStorage.getItem(SESSION_KEY) ? "app" : "landing"; } catch { return "landing"; }
  });
  const [section, setSection] = useState<Section>("overview");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authPlan, setAuthPlan] = useState<"free" | "grow" | "scale">("free");
  const [shopSlug, setShopSlug] = useState(DEMO_SLUG);
  const [themePref, setThemePref] = useState<ThemePref>(loadThemePref);
  const [systemDark, setSystemDark] = useState(() => systemTheme() === "dark");
  const theme: "light" | "dark" = themePref === "system" ? (systemDark ? "dark" : "light") : themePref;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const chooseTheme = (pref: ThemePref) => {
    setThemePref(pref);
    try {
      if (pref === "system") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, pref);
    } catch { /* choice still applies for this visit */ }
  };
  const toggleTheme = () => chooseTheme(theme === "dark" ? "light" : "dark");

  const state = useQuery({
    queryKey: ["state", token],
    queryFn: () => api.getState({ sessionToken: token }),
    enabled: !!token && (view === "app" || view === "shop"),
  });
  const data = state.data;
  const unread = data?.conversations.reduce((sum, c) => sum + c.unread, 0) ?? 0;

  const previewSlug = data?.seller.storeSlug ?? "";
  const preview = useQuery({
    queryKey: ["storefront", previewSlug],
    queryFn: () => api.getStorefront({ slug: previewSlug }),
    enabled: view === "app" && section === "storefront" && !!previewSlug,
  });
  const shop = useQuery({
    queryKey: ["storefront", shopSlug],
    queryFn: () => api.getStorefront({ slug: shopSlug }),
    enabled: view === "shop",
  });

  const onAuthed = (newToken: string) => {
    try { localStorage.setItem(SESSION_KEY, newToken); } catch { /* session still works for this visit */ }
    setToken(newToken);
    setSection("overview");
    setView("app");
    window.scrollTo({ top: 0 });
    queryClient.invalidateQueries({ queryKey: ["state"] });
  };
  const demo = useMutation({
    mutationFn: () => api.demoLogin({}),
    onSuccess: (r) => onAuthed(r.sessionToken),
  });
  const logout = () => {
    const old = token;
    try { localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
    setToken("");
    setView("landing");
    setSection("overview");
    queryClient.removeQueries({ queryKey: ["state"] });
    if (old) void api.logout({ sessionToken: old }).catch(() => undefined);
    window.scrollTo({ top: 0 });
  };

  // Expired or revoked session: send the seller back to login.
  useEffect(() => {
    if (state.error && /session has expired/i.test(String(state.error))) {
      try { localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
      setToken("");
      setAuthMode("login");
      setView("auth");
    }
  }, [state.error]);

  const go = (s: Section) => { setSection(s); setView("app"); window.scrollTo({ top: 0 }); };
  const openAuth = (mode: "login" | "register", plan: "free" | "grow" | "scale" = "free") => {
    setAuthMode(mode);
    setAuthPlan(plan);
    setView("auth");
    window.scrollTo({ top: 0 });
  };

  if (view === "landing") {
    return (
      <div className="min-h-screen" style={{ background: "var(--bg)", color: "var(--text)" }}>
        {token && (
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 pt-4 sm:px-6">
            <p className="flex-1 text-sm font-bold">
              You are logged in{data ? ` as ${data.seller.name} (${data.store.storeName})` : ""}.
            </p>
            <button type="button" className="btn-primary" onClick={() => go("overview")}>Open my dashboard <ArrowRight size={16} /></button>
            <button type="button" className="btn-ghost" onClick={logout}><LogOut size={15} /> Log out</button>
          </div>
        )}
        <Landing
          onLogin={() => (token ? go("overview") : openAuth("login"))}
          onRegister={(plan) => openAuth("register", plan)}
          onDemo={() => demo.mutate()}
          onStorefront={() => { setShopSlug(DEMO_SLUG); setView("shop"); window.scrollTo({ top: 0 }); }}
          demoPending={demo.isPending}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        {demo.error && (
          <p role="alert" className="mx-auto max-w-6xl px-4 pb-8 text-sm font-bold sm:px-6" style={{ color: "var(--red)" }}>
            Could not open the demo account: {String(demo.error)}
          </p>
        )}
      </div>
    );
  }

  if (view === "auth") {
    return (
      <div className="min-h-screen" style={{ background: "var(--bg)", color: "var(--text)" }}>
        <AuthView
          key={`${authMode}-${authPlan}`}
          initialMode={authMode}
          initialPlan={authPlan}
          onAuthed={onAuthed}
          onBack={() => setView("landing")}
          onDemo={() => demo.mutate()}
          demoPending={demo.isPending}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      </div>
    );
  }

  if (view === "shop") {
    const ownShop = !!data && data.seller.storeSlug === shopSlug;
    return (
      <div className="min-h-screen" style={{ background: "var(--bg)", color: "var(--text)" }}>
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-5 sm:px-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <button type="button" aria-label="Back to DokoFlow home" onClick={() => setView(token ? "app" : "landing")}><Logo size={40} /></button>
            <div className="flex gap-2">
              <ThemeToggle theme={theme} onToggle={toggleTheme} />
              {token
                ? <button type="button" className="btn-primary" onClick={() => go("overview")}>Seller dashboard</button>
                : <button type="button" className="btn-ghost" onClick={() => openAuth("register")}>Sell with DokoFlow</button>}
              <button type="button" className="btn-ghost" onClick={() => setView("landing")}>← Home</button>
            </div>
          </div>
          {shop.isPending && (
            <div className="flex flex-col items-center gap-3 py-24 text-center">
              <img src={logoUrl} alt="DokoFlow logo" className="h-16 w-16 animate-pulse rounded-2xl object-cover" />
              <p className="font-bold">Loading storefront…</p>
            </div>
          )}
          {shop.error && (
            <>
              <Empty icon={<CircleAlert size={36} />} title="Storefront not found" body="This store link does not match any DokoFlow seller. Check the slug and try again." />
              <div className="mt-4 text-center"><button type="button" className="btn-primary" onClick={() => setView("landing")}>Back to DokoFlow</button></div>
            </>
          )}
          {shop.data && (
            <Storefront shop={shop.data} isPreview={false} goOrders={ownShop ? () => go("orders") : undefined} />
          )}
        </div>
      </div>
    );
  }

  // Signed-in seller workspace
  return (
    <div className="min-h-screen" style={{ background: "var(--bg)", color: "var(--text)" }}>
      <div className="mx-auto flex max-w-7xl">
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r p-4 md:flex" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
          <button type="button" className="text-left" aria-label="Back to DokoFlow landing page" onClick={() => setView("landing")}>
            <Logo size={42} name={data?.store.productName ?? "DokoFlow"} />
          </button>
          <div className="mt-4 rounded-2xl p-3.5" style={{ background: "var(--surface2)" }}>
            <p className="truncate text-sm font-extrabold">{data?.store.storeName ?? "…"}</p>
            <p className="truncate text-xs" style={{ color: "var(--dim)" }}>
              {data ? `${data.seller.name} · ${PLANS.find((p) => p.id === data.plan)?.name} plan${data.seller.isDemo ? " · demo" : ""}` : "Loading…"}
            </p>
            {data && <p className="truncate text-xs" style={{ color: "var(--dim)" }}>{data.seller.email}</p>}
          </div>
          <nav className="mt-4 flex-1 space-y-1" aria-label="Main">
            {NAV.map((n) => (
              <button key={n.id} type="button" aria-current={section === n.id ? "page" : undefined}
                className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-bold"
                style={section === n.id ? { background: "linear-gradient(135deg,var(--accent2),var(--accent))", color: "#fff" } : { color: "var(--dim)" }}
                onClick={() => go(n.id)}>
                {n.icon}<span className="flex-1 text-left">{n.label}</span>
                {n.id === "inbox" && unread > 0 && <span className="badge" style={{ background: section === "inbox" ? "#fff" : "var(--accent)", color: section === "inbox" ? "var(--accent)" : "#fff" }}>{unread}</span>}
              </button>
            ))}
          </nav>
          <div className="flex items-center justify-between gap-2 px-1 py-1">
            <span className="text-sm font-bold" style={{ color: "var(--dim)" }}>{theme === "dark" ? "Dark mode" : "Light mode"}</span>
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
          </div>
          <button type="button" className="btn-ghost w-full" onClick={() => setView("landing")}><Globe size={16} /> Landing page</button>
          <button type="button" className="btn-ghost mt-2 w-full" onClick={logout}><LogOut size={16} /> Log out</button>
          <p className="mt-3 flex items-center gap-1.5 text-xs" style={{ color: "var(--dim)" }}>
            <Zap size={13} style={{ color: "var(--accent)" }} />
            {data?.seller.isDemo ? "Demo account" : "Your private seller workspace"}
          </p>
        </aside>

        <main className="min-w-0 flex-1 px-4 pb-28 pt-5 sm:px-6 md:pb-10">
          <div className="mb-5 flex items-center justify-between gap-2 md:hidden">
            <button type="button" aria-label="Back to DokoFlow landing page" onClick={() => setView("landing")}><Logo size={38} hideNameOnMobile name={data?.store.productName ?? "DokoFlow"} /></button>
            <span className="flex items-center gap-2">
              <ThemeToggle theme={theme} onToggle={toggleTheme} />
              <span className="badge max-w-36 truncate" style={{ background: "var(--surface2)", color: "var(--accent)" }}>{data?.store.storeName ?? "My store"}</span>
              <button type="button" aria-label="Log out" className="btn-ghost px-2.5 py-2" onClick={logout}><LogOut size={16} /></button>
            </span>
          </div>

          {state.isPending && (
            <div className="flex flex-col items-center gap-3 py-24 text-center">
              <img src={logoUrl} alt="DokoFlow logo" className="h-16 w-16 animate-pulse rounded-2xl object-cover" />
              <p className="font-bold">Loading your DokoFlow workspace…</p>
            </div>
          )}
          {state.error && !/session has expired/i.test(String(state.error)) && (
            <Empty icon={<CircleAlert size={36} />} title="Could not load the workspace" body={`${String(state.error)} — check your connection and try again.`} />
          )}
          {data && section === "overview" && <Overview data={data} go={go} />}
          {data && section === "inbox" && <InboxView data={data} token={token} />}
          {data && section === "ai" && <AiView key={JSON.stringify(data.ai)} data={data} token={token} />}
          {data && section === "products" && <ProductsView data={data} token={token} />}
          {data && section === "orders" && <OrdersView data={data} token={token} />}
          {data && section === "storefront" && (
            preview.data
              ? <Storefront shop={preview.data} isPreview goOrders={() => go("orders")} />
              : preview.error
                ? <Empty icon={<CircleAlert size={36} />} title="Could not load your storefront" body="Please try again in a moment." />
                : <p className="py-16 text-center font-bold">Loading your storefront preview…</p>
          )}
          {data && section === "integrations" && <IntegrationsView data={data} token={token} />}
          {data && section === "billing" && <BillingView data={data} token={token} />}
          {data && section === "settings" && (
            <SettingsView
              key={`${JSON.stringify(data.store)}-${data.seller.name}`}
              data={data} token={token} onLogout={logout}
              onCreateAccount={() => openAuth("register")}
              themePref={themePref} onThemePref={chooseTheme}
            />
          )}
          {state.error && !/session has expired/i.test(String(state.error)) && (
            <div className="mt-4 text-center"><button type="button" className="btn-primary" onClick={() => state.refetch()}>Retry</button></div>
          )}
        </main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t pb-safe md:hidden" style={{ borderColor: "var(--border)", background: "var(--surface)" }} aria-label="Main">
        <div className="grid grid-cols-5">
          {NAV.slice(0, 5).map((n) => (
            <button key={n.id} type="button" aria-current={section === n.id ? "page" : undefined}
              className="relative flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-bold"
              style={{ color: section === n.id ? "var(--accent)" : "var(--dim)" }} onClick={() => go(n.id)}>
              {n.icon}{n.label}
              {n.id === "inbox" && unread > 0 && <span className="badge absolute right-3 top-1.5 text-white" style={{ background: "var(--accent)" }}>{unread}</span>}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-4 border-t" style={{ borderColor: "var(--border)" }}>
          {NAV.slice(5).map((n) => (
            <button key={n.id} type="button" aria-current={section === n.id ? "page" : undefined}
              className="flex flex-col items-center gap-0.5 py-2 text-[11px] font-bold"
              style={{ color: section === n.id ? "var(--accent)" : "var(--dim)" }} onClick={() => go(n.id)}>
              {n.icon}{n.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
