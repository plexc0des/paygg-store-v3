// ============================================================
//  Site settings — single encrypted JSON record.
//  Public site config (not account data), but still stored
//  through the same AES-256-GCM envelope for consistency.
//  Kept synchronous (fs sync calls) since callers use it
//  without await, matching the original JSON-file contract.
// ============================================================
const fs = require("fs");
const path = require("path");
const { DB_DIR, encrypt, decrypt, ensureDbDir } = require("./crypto");

const FILE = path.join(DB_DIR, "settings.enc.json");

const DEFAULTS = {
  siteLogo: "/images/logo.png",
  metaTitle: "PayGG",
  metaText: "Your #1 Gaming Store",
  metaColor: "#3b82f6",
  metaBanner: "/images/banner.svg",
  facebookUrl: "",
  instagramUrl: "",
  discordUrl: "",
  supportEmail: "support@paygg.gg",
  // Logos shown in the "Trusted By" strip on the home page, just
  // above the footer, billboard-style.
  partners: [],
  // Customer reviews shown in the "What Players Say" section on
  // the home page. photo is optional — falls back to initials.
  testimonials: [],
  // Badges shown in the footer under "We Accept". image is optional —
  // falls back to a built-in icon looked up by name.
  paymentMethods: [],
};

function get() {
  try {
    if (!fs.existsSync(FILE)) return { ...DEFAULTS };
    const envelope = JSON.parse(fs.readFileSync(FILE, "utf8"));
    const json = decrypt(envelope);
    const parsed = JSON.parse(json);
    return {
      ...DEFAULTS,
      ...parsed,
      partners:       Array.isArray(parsed.partners)       ? parsed.partners       : [],
      testimonials:   Array.isArray(parsed.testimonials)   ? parsed.testimonials   : [],
      paymentMethods: Array.isArray(parsed.paymentMethods) ? parsed.paymentMethods : [],
    };
  } catch (err) {
    console.error("[db:settings] failed to read/decrypt:", err.message);
    return { ...DEFAULTS };
  }
}

function save(data) {
  ensureDbDir();
  const updated = { ...get(), ...data };
  const envelope = encrypt(JSON.stringify(updated), "db-file:settings");
  const tmp = FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(envelope, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, FILE);
  return updated;
}

module.exports = { get, save };
