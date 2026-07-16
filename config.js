// ============================================================
//  PayGG — Configuration (ALL settings live here)
// ============================================================
require("dotenv").config();

const REPLIT_DOMAIN = process.env.REPLIT_DOMAINS
  ? process.env.REPLIT_DOMAINS.split(",")[0]
  : null;

if (!process.env.SESSION_SECRET) {
  throw new Error(
    "SESSION_SECRET is not set. It is required for sessions AND to derive the database encryption key — refusing to start without it."
  );
}

if (process.env.NODE_ENV === "production") {
  if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) {
    throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD must be set in production.");
  }
}

// ── Supported currencies ─────────────────────────────────────
// Rates are approximate, fixed conversion factors relative to USD
// (the store's base/official currency). Used only to *display*
// prices in the currency a visitor picks from the navbar — all
// orders/prices are still stored and processed in USD internally.
const CURRENCIES = {
  USD: { code: "USD", label: "US Dollar",        symbol: "$",     rate: 1 },
  EUR: { code: "EUR", label: "Euro",              symbol: "€",     rate: 0.92 },
  GBP: { code: "GBP", label: "British Pound",     symbol: "£",     rate: 0.78 },
  TND: { code: "TND", label: "Tunisian Dinar",    symbol: "TND",   rate: 3.1 },
  SAR: { code: "SAR", label: "Saudi Riyal",       symbol: "SAR",   rate: 3.75 },
  AED: { code: "AED", label: "UAE Dirham",        symbol: "AED",   rate: 3.67 },
  EGP: { code: "EGP", label: "Egyptian Pound",    symbol: "EGP",   rate: 49 },
  KWD: { code: "KWD", label: "Kuwaiti Dinar",     symbol: "KWD",   rate: 0.31 },
  QAR: { code: "QAR", label: "Qatari Riyal",      symbol: "QAR",   rate: 3.64 },
  MAD: { code: "MAD", label: "Moroccan Dirham",   symbol: "MAD",   rate: 10 },
  DZD: { code: "DZD", label: "Algerian Dinar",    symbol: "DZD",   rate: 134 },
};

module.exports = {
  // ── Server ────────────────────────────────────────────────
  PORT: process.env.PORT || 20290,
  NODE_ENV: process.env.NODE_ENV || "development",
  PUBLIC_URL: REPLIT_DOMAIN ? `https://${REPLIT_DOMAIN}` : `http://localhost:${process.env.PORT || 8080}`,

  // ── Session ───────────────────────────────────────────────
  SESSION_SECRET: process.env.SESSION_SECRET,

  // ── Resend (Email) ────────────────────────────────────────
  RESEND_API_KEY: process.env.RESEND_API_KEY || "",
  RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL || "PayGG <noreply@paygg.gg>",
  SUPPORT_EMAIL: process.env.SUPPORT_EMAIL || "support@paygg.store",

  // ── Admin Credentials (dashboard) ─────────────────────────
  ADMIN_EMAIL:      process.env.ADMIN_EMAIL    || "admin@paygg.gg",
  ADMIN_PASSWORD:   process.env.ADMIN_PASSWORD || "dev-only-change-me",

  // ── Site Identity ─────────────────────────────────────────
  SITE_NAME:     "PayGG",
  SITE_TAGLINE:  "Your #1 Gaming Store",
  SITE_LOGO:     "/images/logo.png",
  PRIMARY_COLOR: "#3b82f6",

  // ── Social Links ──────────────────────────────────────────
  FACEBOOK_URL:  process.env.FACEBOOK_URL  || "",
  INSTAGRAM_URL: process.env.INSTAGRAM_URL || "",
  DISCORD_URL:   process.env.DISCORD_URL   || "",

  // ── Codes ─────────────────────────────────────────────────
  VERIFY_CODE_EXPIRE_MINUTES: 10,

  // ── Currency ──────────────────────────────────────────────
  DEFAULT_CURRENCY: "USD",
  CURRENCIES,

  // ── Balance / Crypto top-up ────────────────────────────────
  LTC_ADDRESS: process.env.LTC_ADDRESS || "",
  MAX_BALANCE_TOPUP: 500,
  BALANCE_PAYMENT_WINDOW_MINUTES: 60,

  // ── Per-order crypto checkout (product purchases) ──────────
  // Bitcoin/USDT are modeled so the UI can show them as "coming soon" —
  // only Litecoin actually processes payments right now.
  PAYMENT_METHODS: {
    litecoin: { label: "Litecoin (LTC)", enabled: true },
    bitcoin:  { label: "Bitcoin (BTC)",  enabled: false },
    usdt:     { label: "USDT (TRC20)",   enabled: false },
  },

  // ── Discord OAuth login (optional) ─────────────────────────
  DISCORD_CLIENT_ID:     process.env.DISCORD_CLIENT_ID || "",
  DISCORD_CLIENT_SECRET: process.env.DISCORD_CLIENT_SECRET || "",
  get DISCORD_REDIRECT_URI() {
    return `${this.PUBLIC_URL}/auth/discord/callback`;
  },
  get DISCORD_ENABLED() {
    return !!(this.DISCORD_CLIENT_ID && this.DISCORD_CLIENT_SECRET);
  },

  // ── Password hashing ────────────────────────────────────────
  BCRYPT_ROUNDS: 10,
  REGISTER_CODE_EXPIRE_MINUTES: 10,

  // ── Upload ────────────────────────────────────────────────
  UPLOAD_DIR:      "configuration/public/uploads",
  MAX_FILE_SIZE_MB: 5,
};
