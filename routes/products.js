const express = require("express");
const router = express.Router();

// Guests and "Global" users see everything.
// Country-restricted products are filtered by location once logged in.
function visibleToViewer(product, req) {
  if (!req.session.user) return true;
  const loc = req.session.user.location || "";
  if (!loc || loc === "Global") return true;
  const permitted = product.permittedCountries || [];
  if (!permitted.length) return true;
  return permitted.includes(loc);
}

router.get("/products", async (req, res) => {
  try {
    const Product = require("../models/Product");
    let products = await Product.find({ active: true }).sort({ sortOrder: 1, createdAt: -1 });
    products = products.filter((p) => visibleToViewer(p, req));
    const categories = [...new Set(products.map(p => (p.category || "").trim()).filter(Boolean))];
    const activeCategory = req.query.cat || "";
    const filtered = activeCategory ? products.filter(p => p.category === activeCategory) : products;
    res.render("products", { products: filtered, allProducts: products, categories, activeCategory, page: "products" });
  } catch {
    res.render("products", { products: [], allProducts: [], categories: [], activeCategory: "", page: "products" });
  }
});

router.get("/products/:slug", async (req, res) => {
  try {
    const Product = require("../models/Product");
    const product = await Product.findOne({ slug: req.params.slug, active: true });
    if (!product) return res.redirect("/products");
    res.render("product", { product, page: "products" });
  } catch {
    res.redirect("/products");
  }
});

// ── Discount code validation ────────────────────────────────
router.post("/api/discount/validate", async (req, res) => {
  try {
    const Discount = require("../models/Discount");
    const { code, amount } = req.body;
    if (!code) return res.json({ ok: false, message: "No code provided." });
    const disc = await Discount.findOne({ code: String(code).trim().toUpperCase(), active: true });
    if (!disc) return res.json({ ok: false, message: "Invalid or expired discount code." });
    if (disc.maxUses > 0 && (disc.uses || 0) >= disc.maxUses)
      return res.json({ ok: false, message: "This discount code has reached its usage limit." });
    const orderAmount = parseFloat(amount) || 0;
    if (disc.minOrder > 0 && orderAmount < disc.minOrder)
      return res.json({ ok: false, message: `Minimum order amount for this code is ${disc.minOrder} ${disc.currency || "USD"}.` });
    const label = disc.type === "percentage" ? `${disc.value}% off` : `${disc.value} ${disc.currency || "USD"} off`;
    return res.json({ ok: true, discount: { code: disc.code, type: disc.type, value: disc.value, currency: disc.currency || "USD", label, _id: disc._id } });
  } catch (err) {
    console.error("discount-validate:", err.message);
    res.json({ ok: false, message: "Could not validate discount. Try again." });
  }
});

module.exports = router;
