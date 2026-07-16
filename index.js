const express      = require("express");
const session      = require("express-session");
const FileStore    = require("session-file-store")(session);
const path         = require("path");
const fs           = require("fs");
const methodOverride = require("method-override");
const config       = require("./config");
const settings     = require("./lib/settings");
const onlineUsers  = require("./lib/onlineUsers");

const app = express();

require("./lib/seed").ensureSeedData();

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// ── Cache control — no caching for any dynamic response ───────
app.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  next();
});

app.use(express.static(path.join(__dirname, "configuration/public"), {
  maxAge: "1d",
  setHeaders(res) {
    res.setHeader("Cache-Control", "public, max-age=86400");
  },
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(methodOverride("_method"));

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "same-origin");
  next();
});

// ── Sessions ──────────────────────────────────────────────────
const sessionsDir = path.join(__dirname, "sessions");
app.use(session({
  store: new FileStore({
    path:    sessionsDir,
    secret:  config.SESSION_SECRET,
    retries: 1,
    ttl:     7 * 24 * 60 * 60,
    logFn:   () => {},
  }),
  secret:            config.SESSION_SECRET,
  resave:            false,
  saveUninitialized: false,
  cookie: {
    maxAge:   7 * 24 * 60 * 60 * 1000,
    httpOnly: true,
    sameSite: "lax",
    secure:   config.NODE_ENV === "production",
  },
}));

// ── res.locals ────────────────────────────────────────────────
app.use(async (req, res, next) => {
  res.locals.settings    = settings.get();
  res.locals.isAdmin     = !!(req.session && req.session.isAdmin);
  res.locals.currentUser = req.session.user || null;
  res.locals.config      = config;
  next();
});

// ── Online user tracker ───────────────────────────────────────
app.use((req, res, next) => {
  if (req.method === "GET" && !req.path.startsWith("/dashboard") && !req.path.startsWith("/api") && req.path !== "/healthz") {
    onlineUsers.touch(req.sessionID);
  }
  next();
});

// ── Visitor tracking (one per session per day) ────────────────
app.use(async (req, res, next) => {
  try {
    if (req.method === "GET" && !req.session.isAdmin && !req.path.startsWith("/dashboard") && !req.path.startsWith("/api") && req.path !== "/healthz") {
      const today = new Date().toISOString().slice(0, 10);
      if (req.session.lastVisitDate !== today) {
        req.session.lastVisitDate = today;
        const Visit = require("./models/Visit");
        await Visit.record(today);
      }
    }
  } catch (_) {}
  next();
});

// ── Cache file cleanup every 30 seconds ───────────────────────
setInterval(() => {
  try {
    if (!fs.existsSync(sessionsDir)) return;
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000; // 7 days
    const files  = fs.readdirSync(sessionsDir);
    for (const f of files) {
      if (!f.endsWith(".json")) continue;
      try {
        const fp   = path.join(sessionsDir, f);
        const stat = fs.statSync(fp);
        if (stat.mtimeMs < cutoff) fs.unlinkSync(fp);
      } catch (_) {}
    }
  } catch (_) {}
}, 30 * 1000).unref();

app.get("/healthz", (req, res) => res.status(200).json({ ok: true, uptime: process.uptime() }));

app.use("/", require("./routes/auth"));
app.use("/", require("./routes/home"));
app.use("/", require("./routes/products"));
app.use("/", require("./routes/checkout"));
app.use("/", require("./routes/dashboard"));

app.use((req, res) => {
  try { res.status(404).render("404", { page: "" }); }
  catch { res.status(404).send("Page not found"); }
});

app.use((err, req, res, next) => {
  console.error(err && err.stack || err);
  res.status(500).send("Something went wrong. Please try again.");
});

const PORT = process.env.PORT || config.PORT;
app.listen(PORT, "0.0.0.0", () => {
  console.log(`🚀 PayGG running on http://0.0.0.0:${PORT}`);
  console.log(`   Dashboard: /dashboard/login  (${config.ADMIN_EMAIL})`);
  console.log(`   Sessions:  file-backed (${sessionsDir})`);
});
