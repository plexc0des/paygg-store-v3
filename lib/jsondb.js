// ============================================================
//  PayGG — Encrypted JSON "database" engine
//  Every collection lives as one AES-256-GCM encrypted file in
//  databases/*.enc.json. Fields listed in `encryptedFields` get
//  a SECOND, independent AES-256-GCM layer (different derived
//  key) before the whole file is encrypted — so account data
//  (emails, password hashes, verification codes...) is wrapped
//  twice. Nothing sensitive ever touches disk as plaintext.
// ============================================================
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { DB_DIR, encrypt, decrypt, encryptField, decryptField, ensureDbDir } = require("./crypto");

function clone(obj) {
  return obj === undefined ? obj : JSON.parse(JSON.stringify(obj));
}

function newId() {
  return crypto.randomUUID();
}

// ── Minimal mongo-like filter matcher (operates on plain, already
//    decrypted in-memory documents) ────────────────────────────
function matchesFilter(doc, filter) {
  if (!filter || Object.keys(filter).length === 0) return true;
  return Object.entries(filter).every(([key, cond]) => {
    if (key === "$or") return cond.some((sub) => matchesFilter(doc, sub));
    const val = doc[key];
    if (cond && typeof cond === "object" && !(cond instanceof Date)) {
      if ("$regex" in cond) {
        const re = new RegExp(cond.$regex, cond.$options || "");
        return re.test(val ?? "");
      }
      if ("$ne" in cond) return val !== cond.$ne;
      if ("$gt" in cond) return new Date(val).getTime() > new Date(cond.$gt).getTime();
      if ("$gte" in cond) return new Date(val).getTime() >= new Date(cond.$gte).getTime();
      if ("$lt" in cond) return new Date(val).getTime() < new Date(cond.$lt).getTime();
      if ("$lte" in cond) return new Date(val).getTime() <= new Date(cond.$lte).getTime();
      return false;
    }
    return val === cond;
  });
}

function pick(doc, fields) {
  const out = {};
  for (const f of fields) if (f in doc) out[f] = doc[f];
  return out;
}

class QueryResult {
  constructor(store, docs) {
    this._store = store;
    this._docs = docs;
    this._sortSpec = null;
    this._limitN = null;
    this._selectFields = null;
    this._populates = [];
  }

  sort(spec) {
    this._sortSpec = spec;
    return this;
  }

  limit(n) {
    this._limitN = n;
    return this;
  }

  select(fieldsStr) {
    this._selectFields = fieldsStr;
    return this;
  }

  populate(field, selectStr) {
    this._populates.push({ field, select: selectStr });
    return this;
  }

  async _resolve() {
    let docs = this._docs.map(clone);

    if (this._sortSpec) {
      const entries = Object.entries(this._sortSpec);
      docs.sort((a, b) => {
        for (const [k, dir] of entries) {
          const av = a[k];
          const bv = b[k];
          const an = av instanceof Date || typeof av === "string" ? new Date(av).getTime() : av;
          const bn = bv instanceof Date || typeof bv === "string" ? new Date(bv).getTime() : bv;
          if (Number.isFinite(an) && Number.isFinite(bn)) {
            if (an < bn) return dir > 0 ? -1 : 1;
            if (an > bn) return dir > 0 ? 1 : -1;
          } else {
            if (av < bv) return dir > 0 ? -1 : 1;
            if (av > bv) return dir > 0 ? 1 : -1;
          }
        }
        return 0;
      });
    }

    if (this._limitN != null) docs = docs.slice(0, this._limitN);

    for (const { field, select } of this._populates) {
      const refStore = this._store._refs && this._store._refs[field];
      if (!refStore) continue;
      const store = refStore();
      for (const doc of docs) {
        const refId = doc[field];
        if (!refId) continue;
        const refDoc = await store.findById(refId);
        if (refDoc) {
          const fields = select ? select.split(" ").filter(Boolean) : null;
          doc[field] = fields ? pick(refDoc, fields.concat(["_id"])) : refDoc;
        } else {
          doc[field] = null;
        }
      }
    }

    if (this._selectFields) {
      const fields = this._selectFields.split(" ").filter(Boolean).concat(["_id"]);
      docs = docs.map((d) => pick(d, fields));
    }

    return docs;
  }

  then(resolve, reject) {
    return this._resolve().then(resolve, reject);
  }

  catch(reject) {
    return this._resolve().catch(reject);
  }
}

class Store {
  /**
   * @param {string} name              collection name (file: databases/<name>.enc.json)
   * @param {object} opts
   * @param {string[]} opts.encryptedFields  fields to double-encrypt at rest
   * @param {object}   opts.refs            { fieldName: () => otherStore } for populate()
   */
  constructor(name, opts = {}) {
    this.name = name;
    this.encryptedFields = opts.encryptedFields || [];
    this._refs = opts.refs || {};
    this.file = path.join(DB_DIR, `${name}.enc.json`);
    ensureDbDir();
  }

  _decryptRecord(record) {
    const out = { ...record };
    for (const f of this.encryptedFields) {
      if (f in out) out[f] = decryptField(out[f], `${this.name}.${f}`);
    }
    return out;
  }

  _encryptRecord(record) {
    const out = { ...record };
    for (const f of this.encryptedFields) {
      if (f in out && out[f] !== null && out[f] !== undefined) {
        out[f] = encryptField(out[f], `${this.name}.${f}`);
      }
    }
    return out;
  }

  _readAll() {
    if (!fs.existsSync(this.file)) return [];
    try {
      const envelope = JSON.parse(fs.readFileSync(this.file, "utf8"));
      const json = decrypt(envelope);
      const records = JSON.parse(json);
      return records.map((r) => this._decryptRecord(r));
    } catch (err) {
      console.error(`[db:${this.name}] failed to read/decrypt database file:`, err.message);
      return [];
    }
  }

  _writeAll(records) {
    const encryptedRecords = records.map((r) => this._encryptRecord(r));
    const json = JSON.stringify(encryptedRecords);
    const envelope = encrypt(json, `db-file:${this.name}`);
    const tmp = this.file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(envelope, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  find(filter = {}) {
    const all = this._readAll().filter((d) => matchesFilter(d, filter));
    return new QueryResult(this, all);
  }

  async findOne(filter = {}) {
    const all = this._readAll();
    const doc = all.find((d) => matchesFilter(d, filter));
    return doc ? clone(doc) : null;
  }

  async findById(id) {
    if (!id) return null;
    return this.findOne({ _id: String(id) });
  }

  async create(data) {
    const all = this._readAll();
    const now = new Date().toISOString();
    const doc = {
      _id: newId(),
      ...data,
      createdAt: now,
      updatedAt: now,
    };
    all.push(doc);
    this._writeAll(all);
    return clone(doc);
  }

  async findByIdAndUpdate(id, patch) {
    const all = this._readAll();
    const idx = all.findIndex((d) => d._id === String(id));
    if (idx === -1) return null;
    const before = clone(all[idx]);
    all[idx] = { ...all[idx], ...patch, updatedAt: new Date().toISOString() };
    this._writeAll(all);
    return before;
  }

  async findByIdAndDelete(id) {
    const all = this._readAll();
    const idx = all.findIndex((d) => d._id === String(id));
    if (idx === -1) return null;
    const [removed] = all.splice(idx, 1);
    this._writeAll(all);
    return clone(removed);
  }

  async countDocuments(filter = {}) {
    return this._readAll().filter((d) => matchesFilter(d, filter)).length;
  }

  // For models that need a raw synchronous read/write escape hatch
  // (e.g. Settings singleton).
  _raw() {
    return { readAll: () => this._readAll(), writeAll: (r) => this._writeAll(r) };
  }
}

module.exports = { Store, newId };
