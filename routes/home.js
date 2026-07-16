const express = require("express");
const router = express.Router();

function visibleToViewer(product, req) {
  if (!req.session.user) return true;
  const loc = req.session.user.location || "";
  if (!loc || loc === "Global") return true;
  const permitted = product.permittedCountries || [];
  if (!permitted.length) return true;
  return permitted.includes(loc);
}

router.get("/", async (req, res) => {
  try {
    const Product  = require("../models/Product");
    const Feedback = require("../models/Feedback");

    let featuredList = await Product.find({ featured: true, active: true }).sort({ sortOrder: 1, createdAt: -1 }).limit(6);
    featuredList = featuredList.filter((p) => visibleToViewer(p, req));

    let allActive = await Product.find({ active: true }).sort({ sortOrder: 1, createdAt: -1 });
    allActive = allActive.filter((p) => visibleToViewer(p, req));
    const homeProducts = allActive.slice(0, 8);

    let feedbacks = await Feedback.findAll();
    feedbacks.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const reviewsTotal = feedbacks.length;
    const reviewsAvg   = reviewsTotal ? (feedbacks.reduce((s, f) => s + f.rating, 0) / reviewsTotal) : 0;
    const homeReviews  = feedbacks.slice(0, 6);

    const categories = [...new Set(allActive.map(p => (p.category || "").trim()).filter(Boolean))];

    res.render("home", { featuredList, homeProducts, homeReviews, reviewsTotal, reviewsAvg, categories, page: "home" });
  } catch (err) {
    console.error(err);
    res.render("home", { featuredList: [], homeProducts: [], homeReviews: [], reviewsTotal: 0, reviewsAvg: 0, categories: [], page: "home" });
  }
});

router.get("/terms",   (req, res) => res.render("terms",   { page: "" }));
router.get("/privacy", (req, res) => res.render("privacy", { page: "" }));
router.get("/support", (req, res) => {
  res.render("support", {
    page:      "support",
    error:     req.query.error === "1",
    ticketNum: req.query.ticket ? decodeURIComponent(req.query.ticket) : null,
  });
});

// Search API
router.get("/api/search", async (req, res) => {
  try {
    const q = (req.query.q || "").trim();
    if (!q) return res.json([]);
    const Product = require("../models/Product");
    const products = await Product.find({
      active: true,
      name: { $regex: require("../lib/security").escapeRegex(q), $options: "i" },
    }).limit(8).select("name slug image options category");
    res.json(products);
  } catch { res.json([]); }
});

module.exports = router;
