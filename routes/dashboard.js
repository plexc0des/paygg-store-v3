const express  = require("express");
const router   = express.Router();
const multer   = require("multer");
const path     = require("path");
const { v4: uuidv4 } = require("uuid");
const config         = require("../config");
const { requireAdmin } = require("../middleware/adminAuth");
const Product        = require("../models/Product");
const Order          = require("../models/Order");
const User           = require("../models/User");
const Notification   = require("../models/Notification");
const Discount       = require("../models/Discount");
const settings       = require("../lib/settings");
const emails         = require("../configuration/emails/emails");
const { sendMail }   = require("../lib/mailer");
const { safeCompare, rateLimitMiddleware } = require("../lib/security");
const { COUNTRIES }  = require("../lib/countries");
const onlineUsers    = require("../lib/onlineUsers");

const loginLimiter = rateLimitMiddleware({ max: 10, windowMs: 10 * 60 * 1000, keyPrefix: "dash-login" });

const UPLOADS_DIR = path.join(__dirname, "../configuration/public/uploads");
const fs = require("fs");
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"]);
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename:    (req, file, cb) => cb(null, uuidv4() + path.extname(file.originalname)),
});
const upload = multer({
  storage,
  limits: { fileSize: config.MAX_FILE_SIZE_MB * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) return cb(new Error("Only image uploads are allowed."));
    cb(null, true);
  },
});

// ── Login ────────────────────────────────────────────────────
router.get("/dashboard/login", (req, res) => {
  if (req.session.isAdmin) return res.redirect("/dashboard");
  res.render("dashboard/login", { error: null, page: "dashboard" });
});

router.post("/dashboard/login", loginLimiter, (req, res) => {
  const { email, password } = req.body;
  const emailOk = safeCompare(String(email || "").toLowerCase(), config.ADMIN_EMAIL.toLowerCase());
  const passOk  = safeCompare(password || "", config.ADMIN_PASSWORD);
  if (emailOk && passOk) {
    req.session.regenerate(() => {
      req.session.isAdmin = true;
      res.redirect("/dashboard");
    });
    return;
  }
  res.render("dashboard/login", { error: "Wrong email or password.", page: "dashboard" });
});

router.post("/dashboard/logout", (req, res) => {
  req.session.destroy(() => res.redirect("/dashboard/login"));
});

router.get("/dashboard/logout", (req, res) => {
  req.session.destroy(() => res.redirect("/dashboard/login"));
});

// ── Dashboard home ────────────────────────────────────────────
router.get("/dashboard", requireAdmin, async (req, res) => {
  const t0 = process.hrtime.bigint();
  try {
    const Visit = require("../models/Visit");
    const today = new Date().toISOString().slice(0, 10);

    const [allProducts, recentOrders, totalUsers, visitorsToday, allOrders] = await Promise.all([
      Product.countDocuments(),
      Order.find().sort({ createdAt: -1 }).limit(10),
      User.countDocuments(),
      Visit.countForDate(today),
      Order.find().sort({ createdAt: -1 }),
    ]);

    const isRevOrder = (o) => ["completed","confirmed","paid"].includes(o.status);
    const revOrders  = allOrders.filter(isRevOrder);
    const totalRevenue   = revOrders.reduce((s, o) => s + (Number(o.totalPrice) || 0), 0);
    const totalOrders    = revOrders.length;
    const pendingOrders  = allOrders.filter(o => o.status === "pending").length;

    // 14-day revenue chart
    const days = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate() - i);
      days.push(d);
    }
    const dayLabels  = days.map(d => d.toLocaleDateString("en", { month: "short", day: "numeric" }));
    const dayRevenue = days.map(d => {
      const next = new Date(d); next.setDate(next.getDate() + 1);
      return revOrders.filter(o => { const t = new Date(o.createdAt).getTime(); return t >= d.getTime() && t < next.getTime(); })
                      .reduce((s,o) => s + (Number(o.totalPrice) || 0), 0);
    });
    const dayOrders = days.map(d => {
      const next = new Date(d); next.setDate(next.getDate() + 1);
      return allOrders.filter(o => { const t = new Date(o.createdAt).getTime(); return t >= d.getTime() && t < next.getTime(); }).length;
    });

    const mem = process.memoryUsage();
    const pingMs = Number(process.hrtime.bigint() - t0) / 1e6;
    const server = {
      uptime:    process.uptime(),
      memMB:     Math.round(mem.rss / 1024 / 1024),
      heapMB:    Math.round(mem.heapUsed / 1024 / 1024),
      pingMs:    Math.round(pingMs),
      nodeVer:   process.version,
    };

    res.render("dashboard/index", {
      page: "dash-home",
      products: allProducts, orders: recentOrders,
      totalOrders, totalRevenue, pendingOrders,
      totalUsers, visitorsToday, onlineNow: onlineUsers.count(),
      server,
      chart: { dayLabels, dayRevenue: dayRevenue.map(n => Math.round(n * 100) / 100), dayOrders },
    });
  } catch (err) {
    console.error("dashboard-home:", err.message);
    res.render("dashboard/index", {
      page: "dash-home", products: 0, orders: [], totalOrders: 0, totalRevenue: 0, pendingOrders: 0,
      totalUsers: 0, visitorsToday: 0, onlineNow: 0,
      server: { uptime: process.uptime(), memMB: 0, heapMB: 0, pingMs: 0, nodeVer: process.version },
      chart: { dayLabels: [], dayRevenue: [], dayOrders: [] },
    });
  }
});

// ── Analytics ────────────────────────────────────────────────
router.get("/dashboard/analytics", requireAdmin, async (req, res) => {
  try {
    const [allOrders, allProducts, allUsers] = await Promise.all([
      Order.find().sort({ createdAt: -1 }),
      Product.find(),
      User.find(),
    ]);

    const isRevenueOrder = (o) => o.status === "completed" || o.status === "confirmed" || o.status === "paid";
    const revenueOrders = allOrders.filter(isRevenueOrder);
    const totalRevenue = revenueOrders.reduce((sum, o) => sum + (Number(o.totalPrice) || 0), 0);
    const avgOrderValue = revenueOrders.length ? totalRevenue / revenueOrders.length : 0;

    // Revenue + order count for the last 14 days
    const days = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      days.push(d);
    }
    const dayLabels = days.map((d) => d.toLocaleDateString("en", { month: "short", day: "numeric" }));
    const dayRevenue = days.map((d) => {
      const next = new Date(d);
      next.setDate(next.getDate() + 1);
      return revenueOrders
        .filter((o) => {
          const t = new Date(o.createdAt).getTime();
          return t >= d.getTime() && t < next.getTime();
        })
        .reduce((sum, o) => sum + (Number(o.totalPrice) || 0), 0);
    });
    const dayOrderCounts = days.map((d) => {
      const next = new Date(d);
      next.setDate(next.getDate() + 1);
      return allOrders.filter((o) => {
        const t = new Date(o.createdAt).getTime();
        return t >= d.getTime() && t < next.getTime();
      }).length;
    });

    // Order status breakdown
    const statusCounts = {};
    allOrders.forEach((o) => {
      const s = o.status || "unknown";
      statusCounts[s] = (statusCounts[s] || 0) + 1;
    });

    // Top products by revenue
    const productRevenue = {};
    revenueOrders.forEach((o) => {
      const name = o.productName || (o.product && o.product.name) || "Unknown";
      if (!productRevenue[name]) productRevenue[name] = { revenue: 0, count: 0 };
      productRevenue[name].revenue += Number(o.totalPrice) || 0;
      productRevenue[name].count += 1;
    });
    const topProducts = Object.entries(productRevenue)
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    // New users over the last 14 days
    const dayNewUsers = days.map((d) => {
      const next = new Date(d);
      next.setDate(next.getDate() + 1);
      return allUsers.filter((u) => {
        const t = new Date(u.createdAt).getTime();
        return t >= d.getTime() && t < next.getTime();
      }).length;
    });

    res.render("dashboard/analytics", {
      page: "dash-analytics",
      stats: {
        totalRevenue,
        avgOrderValue,
        totalOrders: allOrders.length,
        completedOrders: revenueOrders.length,
        totalProducts: allProducts.length,
        totalUsers: allUsers.length,
      },
      chart: {
        dayLabels,
        dayRevenue: dayRevenue.map((n) => Math.round(n * 100) / 100),
        dayOrderCounts,
        dayNewUsers,
        statusLabels: Object.keys(statusCounts),
        statusValues: Object.values(statusCounts),
      },
      topProducts,
    });
  } catch (err) {
    console.error("dashboard-analytics:", err.message);
    res.render("dashboard/analytics", {
      page: "dash-analytics",
      stats: { totalRevenue: 0, avgOrderValue: 0, totalOrders: 0, completedOrders: 0, totalProducts: 0, totalUsers: 0 },
      chart: { dayLabels: [], dayRevenue: [], dayOrderCounts: [], dayNewUsers: [], statusLabels: [], statusValues: [] },
      topProducts: [],
    });
  }
});

// ── Products ─────────────────────────────────────────────────
router.get("/dashboard/products", requireAdmin, async (req, res) => {
  try {
    const products = await Product.find().sort({ sortOrder: 1, createdAt: -1 });
    res.render("dashboard/products", { products, countries: COUNTRIES, page: "dashboard" });
  } catch (err) {
    console.error("dashboard-products:", err.message);
    res.render("dashboard/products", { products: [], countries: COUNTRIES, error: true, page: "dashboard" });
  }
});

function parsePermittedCountries(body) {
  return [].concat(body["permittedCountries"] || []).map((c) => (c || "").trim()).filter(Boolean);
}

function parseExtraFields(body) {
  const labels = [].concat(body["extra_label"] || []);
  return labels.map((label) => (label || "").trim()).filter(Boolean).map((label) => ({ label }));
}

const productImageUpload = upload.fields([
  { name: "image", maxCount: 1 },
]);

router.post("/dashboard/products/add", requireAdmin, productImageUpload, async (req, res) => {
  try {
    const { name, description, productNotes, category, badges, badgeColors, featured, active, sortOrder, stockStatus } = req.body;
    const slug    = name.toLowerCase().trim().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
    const options = [];
    const labels     = [].concat(req.body["option_label"]     || []);
    const prices     = [].concat(req.body["option_price"]     || []);
    const pricesTND  = [].concat(req.body["option_price_tnd"] || []);
    const currencies = [].concat(req.body["option_currency"]  || []);
    labels.forEach((label, i) => {
      if (label) options.push({
        label,
        price:    parseFloat(prices[i]) || 0,
        priceTND: pricesTND[i] ? parseFloat(pricesTND[i]) : undefined,
        currency: currencies[i] || "USD",
      });
    });
    const imageFile         = req.files && req.files["image"] && req.files["image"][0];
    const image = imageFile ? `/uploads/${imageFile.filename}` : "/images/placeholder.png";
    await Product.create({
      name, slug: slug + "-" + Date.now(), description, productNotes: productNotes || "",
      category: (category || "").trim(),
      image,
      badges: (badges || "").split(",").map(b => b.trim()).filter(Boolean),
      badgeColors: badgeColors || "",
      stockStatus: stockStatus || "instock",
      options, featured: !!featured, active: active !== "false",
      sortOrder: parseInt(sortOrder) || 0,
      extraFields: parseExtraFields(req.body),
      permittedCountries: parsePermittedCountries(req.body),
    });
    res.redirect("/dashboard/products");
  } catch (err) {
    console.error(err);
    res.redirect("/dashboard/products?error=1");
  }
});

router.post("/dashboard/products/:id/edit", requireAdmin, productImageUpload, async (req, res) => {
  try {
    const { name, description, productNotes, category, badges, badgeColors, featured, active, sortOrder, stockStatus } = req.body;
    const options    = [];
    const labels     = [].concat(req.body["option_label"]     || []);
    const prices     = [].concat(req.body["option_price"]     || []);
    const pricesTND  = [].concat(req.body["option_price_tnd"] || []);
    const currencies = [].concat(req.body["option_currency"]  || []);
    labels.forEach((label, i) => {
      if (label) options.push({
        label,
        price:    parseFloat(prices[i]) || 0,
        priceTND: pricesTND[i] ? parseFloat(pricesTND[i]) : undefined,
        currency: currencies[i] || "USD",
      });
    });
    const update = {
      name, description, productNotes: productNotes || "",
      category: (category || "").trim(),
      badges:     (badges || "").split(",").map(b => b.trim()).filter(Boolean),
      badgeColors: badgeColors || "",
      stockStatus: stockStatus || "instock",
      options, featured: !!featured, active: active !== "false",
      sortOrder: parseInt(sortOrder) || 0,
      extraFields: parseExtraFields(req.body),
      permittedCountries: parsePermittedCountries(req.body),
    };
    const imageFile         = req.files && req.files["image"] && req.files["image"][0];
    if (imageFile) update.image = `/uploads/${imageFile.filename}`;
    await Product.findByIdAndUpdate(req.params.id, update);
    res.redirect("/dashboard/products");
  } catch (err) {
    console.error(err);
    res.redirect("/dashboard/products?error=1");
  }
});

router.post("/dashboard/products/:id/delete", requireAdmin, async (req, res) => {
  try {
    await Product.findByIdAndDelete(req.params.id);
    res.redirect("/dashboard/products");
  } catch (err) {
    console.error("delete-product:", err.message);
    res.redirect("/dashboard/products?error=1");
  }
});

// ── Pages (Terms / Privacy / Crypto) ─────────────────────────
router.get("/dashboard/pages", requireAdmin, (req, res) => {
  const s = settings.get();
  res.render("dashboard/pages", { settings: s, page: "dashboard", saved: false });
});

router.post("/dashboard/pages", requireAdmin, (req, res) => {
  const { termsContent, privacyContent, litecoinAddress, bitcoinAddress, usdtAddress } = req.body;
  const saved = settings.save({ termsContent, privacyContent, litecoinAddress, bitcoinAddress, usdtAddress });
  res.render("dashboard/pages", { settings: saved, page: "dashboard", saved: true });
});

// ── Email Sender ──────────────────────────────────────────────
router.get("/dashboard/email", requireAdmin, (req, res) => {
  res.render("dashboard/email", { page: "dashboard", sent: false, error: null });
});

router.post("/dashboard/email/send", requireAdmin, upload.single("attachment"), async (req, res) => {
  const { to, subject, bgColor, textColor, bodyHtml } = req.body;
  try {
    const html = `
      <div style="background:${bgColor || "#000"};color:${textColor || "#ffffff"};font-family:Cairo,sans-serif;padding:40px;max-width:600px;margin:auto;border-radius:16px">
        ${bodyHtml || ""}
        <hr style="border-color:#1f1f1f;margin:32px 0"/>
        <p style="font-size:12px;color:#52525b">Sent via PayGG Dashboard</p>
      </div>`;
    const recipients = String(to || "").split(",").map((e) => e.trim()).filter(Boolean);
    await Promise.all(recipients.map((r) => sendMail(r, { subject, html })));
    res.render("dashboard/email", { page: "dashboard", sent: true, error: null });
  } catch (err) {
    console.error(err);
    res.render("dashboard/email", { page: "dashboard", sent: false, error: "Failed to send. Please check the recipient list and try again." });
  }
});

// ── Settings ──────────────────────────────────────────────────
router.get("/dashboard/settings", requireAdmin, (req, res) => {
  const s = settings.get();
  res.render("dashboard/settings", { settings: s, page: "dashboard", saved: false });
});

router.post("/dashboard/settings", requireAdmin, upload.fields([
  { name: "metaLogo",   maxCount: 1 },
  { name: "metaBanner", maxCount: 1 },
  { name: "siteLogo",   maxCount: 1 },
]), (req, res) => {
  const update = {};
  const fields = ["metaTitle", "metaText", "metaColor", "facebookUrl", "instagramUrl", "discordUrl"];
  fields.forEach(f => { if (req.body[f] !== undefined) update[f] = req.body[f]; });
  if (req.files["metaLogo"])   update.metaLogo   = `/uploads/${req.files["metaLogo"][0].filename}`;
  if (req.files["metaBanner"]) update.metaBanner = `/uploads/${req.files["metaBanner"][0].filename}`;
  if (req.files["siteLogo"])   update.siteLogo   = `/uploads/${req.files["siteLogo"][0].filename}`;
  const saved = settings.save(update);
  res.render("dashboard/settings", { settings: saved, page: "dashboard", saved: true });
});

router.post("/dashboard/settings/partners", requireAdmin, upload.single("logo"), (req, res) => {
  const s = settings.get();
  const partners = Array.isArray(s.partners) ? [...s.partners] : [];
  if (req.file) {
    partners.push({ name: (req.body.name || "").trim(), image: `/uploads/${req.file.filename}` });
    settings.save({ partners });
  }
  res.redirect("/dashboard/settings");
});

router.post("/dashboard/settings/partners/:index/delete", requireAdmin, (req, res) => {
  const s = settings.get();
  const partners = Array.isArray(s.partners) ? [...s.partners] : [];
  const idx = parseInt(req.params.index, 10);
  if (idx >= 0 && idx < partners.length) { partners.splice(idx, 1); settings.save({ partners }); }
  res.redirect("/dashboard/settings");
});

router.post("/dashboard/settings/testimonials", requireAdmin, upload.single("photo"), (req, res) => {
  const s = settings.get();
  const testimonials = Array.isArray(s.testimonials) ? [...s.testimonials] : [];
  const name = (req.body.name || "").trim();
  const text = (req.body.text || "").trim();
  if (name && text) {
    testimonials.push({
      name, email: (req.body.email || "").trim(), text,
      rating: Math.min(5, Math.max(1, parseInt(req.body.rating, 10) || 5)),
      photo: req.file ? `/uploads/${req.file.filename}` : "",
    });
    settings.save({ testimonials });
  }
  res.redirect("/dashboard/settings");
});

router.post("/dashboard/settings/testimonials/:index/delete", requireAdmin, (req, res) => {
  const s = settings.get();
  const testimonials = Array.isArray(s.testimonials) ? [...s.testimonials] : [];
  const idx = parseInt(req.params.index, 10);
  if (idx >= 0 && idx < testimonials.length) { testimonials.splice(idx, 1); settings.save({ testimonials }); }
  res.redirect("/dashboard/settings");
});

router.post("/dashboard/settings/payment-methods", requireAdmin, upload.single("logo"), (req, res) => {
  const s = settings.get();
  const paymentMethods = Array.isArray(s.paymentMethods) ? [...s.paymentMethods] : [];
  const name = (req.body.name || "").trim();
  if (name) {
    paymentMethods.push({ name, icon: (req.body.icon || "").trim(), image: req.file ? `/uploads/${req.file.filename}` : "" });
    settings.save({ paymentMethods });
  }
  res.redirect("/dashboard/settings");
});

router.post("/dashboard/settings/payment-methods/:index/delete", requireAdmin, (req, res) => {
  const s = settings.get();
  const paymentMethods = Array.isArray(s.paymentMethods) ? [...s.paymentMethods] : [];
  const idx = parseInt(req.params.index, 10);
  if (idx >= 0 && idx < paymentMethods.length) { paymentMethods.splice(idx, 1); settings.save({ paymentMethods }); }
  res.redirect("/dashboard/settings");
});

// ── Admins ────────────────────────────────────────────────────
router.get("/dashboard/admins", requireAdmin, async (req, res) => {
  try {
    const admins = await User.find({ isAdmin: true }).sort({ createdAt: -1 });
    res.render("dashboard/admins", {
      admins, page: "dashboard",
      error: req.query.error ? decodeURIComponent(req.query.error) : null,
      added: req.query.added === "1",
    });
  } catch (err) {
    console.error("dashboard-admins:", err.message);
    res.render("dashboard/admins", { admins: [], page: "dashboard", error: "Failed to load admins.", added: false });
  }
});

router.post("/dashboard/admins", requireAdmin, async (req, res) => {
  try {
    const email = String(req.body.email || "").toLowerCase().trim();
    if (!email) return res.redirect("/dashboard/admins?error=" + encodeURIComponent("Enter an email address."));
    const user = await User.findOne({ email });
    if (!user) return res.redirect("/dashboard/admins?error=" + encodeURIComponent("No account found with that email."));
    if (user.isAdmin) return res.redirect("/dashboard/admins?error=" + encodeURIComponent("That account is already an admin."));
    await User.findByIdAndUpdate(user._id, { isAdmin: true });
    res.redirect("/dashboard/admins?added=1");
  } catch (err) {
    console.error("dashboard-admins-add:", err.message);
    res.redirect("/dashboard/admins?error=" + encodeURIComponent("Failed to grant admin access."));
  }
});

router.post("/dashboard/admins/:id/remove", requireAdmin, async (req, res) => {
  try {
    await User.findByIdAndUpdate(req.params.id, { isAdmin: false });
    res.redirect("/dashboard/admins");
  } catch (err) {
    console.error("dashboard-admins-remove:", err.message);
    res.redirect("/dashboard/admins?error=" + encodeURIComponent("Failed to remove admin."));
  }
});

// ── Notifications ─────────────────────────────────────────────
router.get("/dashboard/notifications", requireAdmin, async (req, res) => {
  try {
    const notifications = await Notification.find().sort({ createdAt: -1 }).limit(50);
    res.render("dashboard/notifications", {
      notifications, page: "dashboard",
      sent:  req.query.sent === "1",
      error: req.query.error ? decodeURIComponent(req.query.error) : null,
    });
  } catch (err) {
    console.error("dashboard-notifications:", err.message);
    res.render("dashboard/notifications", { notifications: [], page: "dashboard", sent: false, error: "Failed to load notifications." });
  }
});

router.post("/dashboard/notifications", requireAdmin, async (req, res) => {
  try {
    const email   = String(req.body.email || "").toLowerCase().trim();
    const title   = String(req.body.title || "").trim();
    const message = String(req.body.message || "").trim();
    if (!email || !title || !message) {
      return res.redirect("/dashboard/notifications?error=" + encodeURIComponent("Email, title and message are all required."));
    }
    const user = await User.findOne({ email });
    if (!user) return res.redirect("/dashboard/notifications?error=" + encodeURIComponent("No account found with that email."));
    await Notification.create({ userId: user._id, recipientEmail: email, title, message });
    res.redirect("/dashboard/notifications?sent=1");
  } catch (err) {
    console.error("dashboard-notifications-send:", err.message);
    res.redirect("/dashboard/notifications?error=" + encodeURIComponent("Failed to send notification."));
  }
});

// ── Orders ────────────────────────────────────────────────────
router.get("/dashboard/orders", requireAdmin, async (req, res) => {
  const filter = req.query.type ? { type: req.query.type } : {};
  const orders = await Order.find(filter).sort({ createdAt: -1 }).populate("product", "name image");
  res.render("dashboard/orders", { orders, page: "dashboard" });
});

router.post("/dashboard/orders/:id/complete", requireAdmin, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order || order.type !== "product" || order.status !== "pending") {
      return res.redirect("/dashboard/orders?error=" + encodeURIComponent("Order is not awaiting review."));
    }
    await Order.findByIdAndUpdate(order._id, { status: "completed" });
    if (order.userEmail) {
      const { subject, html } = emails.orderCompleted({ productName: order.productName, invoiceId: order.invoiceId });
      await sendMail(order.userEmail, { subject, html }).catch((e) => console.error("order-complete-email:", e.message));
    }
    res.redirect("/dashboard/orders");
  } catch (err) {
    console.error("order-complete:", err.message);
    res.redirect("/dashboard/orders?error=1");
  }
});

router.post("/dashboard/orders/:id/decline", requireAdmin, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order || order.type !== "product" || order.status !== "pending") {
      return res.redirect("/dashboard/orders?error=" + encodeURIComponent("Order is not awaiting review."));
    }
    await Order.findByIdAndUpdate(order._id, { status: "declined" });
    if (order.userEmail) {
      const { subject, html } = emails.orderDeclined({ productName: order.productName, invoiceId: order.invoiceId, reason: req.body.reason || "" });
      await sendMail(order.userEmail, { subject, html }).catch((e) => console.error("order-decline-email:", e.message));
    }
    res.redirect("/dashboard/orders");
  } catch (err) {
    console.error("order-decline:", err.message);
    res.redirect("/dashboard/orders?error=1");
  }
});

router.post("/dashboard/orders/:id/mark-paid", requireAdmin, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order || order.type !== "balance") return res.redirect("/dashboard/orders?error=1");
    if (order.status === "completed") return res.redirect("/dashboard/orders");
    if (order.status !== "pending_payment") {
      return res.redirect("/dashboard/orders?error=" + encodeURIComponent("Order is not awaiting payment confirmation yet."));
    }
    if (order.paymentExpiresAt && new Date(order.paymentExpiresAt) < new Date()) {
      return res.redirect("/dashboard/orders?error=" + encodeURIComponent("This top-up request has expired."));
    }
    const user = order.userId ? await User.findById(order.userId) : null;
    const newBalance = ((user && user.balance) || 0) + Number(order.totalPrice);
    if (user) await User.findByIdAndUpdate(user._id, { balance: newBalance });
    await Order.findByIdAndUpdate(order._id, { status: "completed" });
    if (order.userEmail) {
      const { subject, html } = emails.balanceCredited(order.totalPrice, newBalance);
      await sendMail(order.userEmail, { subject, html }).catch((e) => console.error("mark-paid-email:", e.message));
    }
    res.redirect("/dashboard/orders");
  } catch (err) {
    console.error("mark-paid:", err.message);
    res.redirect("/dashboard/orders?error=1");
  }
});

// ── Discount Codes ────────────────────────────────────────────
router.get("/dashboard/discounts", requireAdmin, async (req, res) => {
  try {
    const discounts = await Discount.find().sort({ createdAt: -1 });
    res.render("dashboard/discounts", {
      discounts, page: "dashboard",
      added:   req.query.added   === "1",
      deleted: req.query.deleted === "1",
      error:   req.query.error ? decodeURIComponent(req.query.error) : null,
    });
  } catch (err) {
    console.error("dashboard-discounts:", err.message);
    res.render("dashboard/discounts", { discounts: [], page: "dashboard", error: "Failed to load discount codes." });
  }
});

router.post("/dashboard/discounts/add", requireAdmin, async (req, res) => {
  try {
    const code = String(req.body.code || "").trim().toUpperCase();
    if (!code) return res.redirect("/dashboard/discounts?error=" + encodeURIComponent("Code is required."));
    const existing = await Discount.findOne({ code });
    if (existing) return res.redirect("/dashboard/discounts?error=" + encodeURIComponent("A discount with that code already exists."));
    await Discount.create({
      code,
      type:        req.body.type === "fixed" ? "fixed" : "percentage",
      value:       parseFloat(req.body.value) || 0,
      currency:    req.body.currency || "USD",
      minOrder:    parseFloat(req.body.minOrder) || 0,
      maxUses:     parseInt(req.body.maxUses, 10) || 0,
      uses:        0,
      active:      true,
      description: (req.body.description || "").trim(),
    });
    res.redirect("/dashboard/discounts?added=1");
  } catch (err) {
    console.error("discount-add:", err.message);
    res.redirect("/dashboard/discounts?error=" + encodeURIComponent("Failed to create discount."));
  }
});

router.post("/dashboard/discounts/:id/toggle", requireAdmin, async (req, res) => {
  try {
    const disc = await Discount.findById(req.params.id);
    if (disc) await Discount.findByIdAndUpdate(disc._id, { active: !disc.active });
    res.redirect("/dashboard/discounts");
  } catch (err) {
    console.error("discount-toggle:", err.message);
    res.redirect("/dashboard/discounts?error=" + encodeURIComponent("Failed to toggle discount."));
  }
});

// ── Reviews — admin-only. Users cannot submit; this is the only
//    way reviews get added, and they show up publicly on /reviews ──
router.get("/dashboard/reviews", requireAdmin, async (req, res) => {
  try {
    const Feedback = require("../models/Feedback");
    const all = await Feedback.findAll();
    all.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.render("dashboard/reviews", {
      reviews: all, page: "dashboard",
      added: req.query.added === "1",
      error: req.query.error ? decodeURIComponent(req.query.error) : null,
    });
  } catch (err) {
    console.error("dashboard-reviews:", err.message);
    res.render("dashboard/reviews", { reviews: [], page: "dashboard", added: false, error: "Failed to load reviews." });
  }
});

router.post("/dashboard/reviews/add", requireAdmin, async (req, res) => {
  try {
    const Feedback = require("../models/Feedback");
    const username = String(req.body.username || "").trim();
    const rating   = parseInt(req.body.rating) || 0;
    const comment  = String(req.body.comment || "").trim();
    if (!username) return res.redirect("/dashboard/reviews?error=" + encodeURIComponent("Enter a customer name."));
    if (rating < 1 || rating > 5) return res.redirect("/dashboard/reviews?error=" + encodeURIComponent("Rating must be 1-5."));
    if (!comment) return res.redirect("/dashboard/reviews?error=" + encodeURIComponent("Enter a review comment."));
    await Feedback.create({ userId: null, username, avatar: null, rating, comment });
    res.redirect("/dashboard/reviews?added=1");
  } catch (err) {
    console.error("dashboard-reviews-add:", err.message);
    res.redirect("/dashboard/reviews?error=" + encodeURIComponent("Failed to add review."));
  }
});

router.post("/dashboard/reviews/:id/delete", requireAdmin, async (req, res) => {
  try {
    const { Store } = require("../lib/jsondb");
    await new Store("feedbacks").findByIdAndDelete(req.params.id);
    res.redirect("/dashboard/reviews");
  } catch (err) {
    console.error("dashboard-reviews-delete:", err.message);
    res.redirect("/dashboard/reviews?error=" + encodeURIComponent("Failed to delete review."));
  }
});

// ── Users — look up any account by email, view + edit its info.
//    This is the only way a user's Location can change after
//    registration (users can no longer edit it themselves). ────
router.get("/dashboard/users", requireAdmin, async (req, res) => {
  const email = String(req.query.email || "").toLowerCase().trim();
  let foundUser = null;
  let error = req.query.error ? decodeURIComponent(req.query.error) : null;
  if (email) {
    try {
      foundUser = await User.findOne({ email });
      if (!foundUser) error = "No account found with that email.";
    } catch (err) {
      console.error("dashboard-users-lookup:", err.message);
      error = "Lookup failed. Try again.";
    }
  }
  res.render("dashboard/users", {
    page: "dashboard",
    email, foundUser, error,
    countries: COUNTRIES,
    updated: req.query.updated === "1",
  });
});

router.post("/dashboard/users/:id/update", requireAdmin, async (req, res) => {
  try {
    const email = String(req.body.email || "").toLowerCase().trim();
    const location = String(req.body.location || "").trim();
    const birthday = String(req.body.birthday || "").trim();
    const balance  = parseFloat(req.body.balance);
    const isAdminFlag = req.body.isAdmin === "on";

    const update = {};
    if (location && COUNTRIES.includes(location)) update.location = location;
    if (birthday) update.birthday = birthday;
    if (!Number.isNaN(balance) && balance >= 0) update.balance = balance;
    update.isAdmin = isAdminFlag;

    await User.findByIdAndUpdate(req.params.id, update);
    res.redirect("/dashboard/users?email=" + encodeURIComponent(email) + "&updated=1");
  } catch (err) {
    console.error("dashboard-users-update:", err.message);
    res.redirect("/dashboard/users?error=" + encodeURIComponent("Failed to update account."));
  }
});

router.post("/dashboard/discounts/:id/delete", requireAdmin, async (req, res) => {
  try {
    await Discount.findByIdAndDelete(req.params.id);
    res.redirect("/dashboard/discounts?deleted=1");
  } catch (err) {
    console.error("discount-delete:", err.message);
    res.redirect("/dashboard/discounts?error=" + encodeURIComponent("Failed to delete discount."));
  }
});

module.exports = router;
