// ============================================================
//  PayGG — Encryption core
//  AES-256-GCM (authenticated encryption) with a key derived
//  via scrypt from SESSION_SECRET + a locally-generated salt.
//  Nothing here ever writes plaintext account data to disk.
// ============================================================
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const DB_DIR = path.join(__dirname, "../configuration/databases");
const SALT_FILE = path.join(DB_DIR, ".keysalt");
const ALGO = "aes-256-gcm";
const IV_LEN = 12; // recommended IV length for GCM
const SCRYPT_OPTS = { N: 16384, r: 8, p: 1 };

function ensureDbDir() {
  if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true, mode: 0o700 });
}

function ensureSalt() {
  ensureDbDir();
  if (!fs.existsSync(SALT_FILE)) {
    fs.writeFileSync(SALT_FILE, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
  }
  return fs.readFileSync(SALT_FILE, "utf8").trim();
}

function getSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error(
      "SESSION_SECRET is not set. It is required to derive the database encryption key — refusing to run without it."
    );
  }
  return secret;
}

const keyCache = new Map();

function deriveKey(purpose) {
  const cacheKey = purpose;
  if (keyCache.has(cacheKey)) return keyCache.get(cacheKey);
  const salt = ensureSalt();
  const key = crypto.scryptSync(`${getSecret()}::${purpose}`, salt, 32, SCRYPT_OPTS);
  keyCache.set(cacheKey, key);
  return key;
}

function encrypt(plainText, purpose = "db-file") {
  const key = deriveKey(purpose);
  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const enc = Buffer.concat([cipher.update(Buffer.from(String(plainText), "utf8")), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    alg: ALGO,
    purpose,
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    data: enc.toString("base64"),
  };
}

function decrypt(envelope) {
  if (!envelope || typeof envelope !== "object" || !envelope.data) {
    throw new Error("Invalid or corrupt encrypted envelope");
  }
  const key = deriveKey(envelope.purpose || "db-file");
  const iv = Buffer.from(envelope.iv, "base64");
  const tag = Buffer.from(envelope.tag, "base64");
  const data = Buffer.from(envelope.data, "base64");
  const decipher = crypto.createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(tag);
  const dec = Buffer.concat([decipher.update(data), decipher.final()]);
  return dec.toString("utf8");
}

function isEnvelope(value) {
  return !!value && typeof value === "object" && value.alg === ALGO && typeof value.data === "string";
}

function encryptField(value, purpose = "field") {
  if (value === null || value === undefined) return value;
  return encrypt(String(value), `field:${purpose}`);
}

function decryptField(value, purpose = "field") {
  if (value === null || value === undefined) return value;
  if (!isEnvelope(value)) return value;
  return decrypt(value);
}

module.exports = {
  DB_DIR,
  encrypt,
  decrypt,
  isEnvelope,
  encryptField,
  decryptField,
  ensureDbDir,
};
