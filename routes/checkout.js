const express = require("express");
const router  = express.Router();
const crypto  = require("crypto");
const config  = require("../config");
const Product = require("../models/Product");
const Order   = require("../models/Order");
const emails  = require("../configuration/emails/emails");
const { sendMail } = require("../lib/mailer");
const { rateLimitMiddleware } = require("../lib/security");

const checkoutLimiter = rateLimitMiddleware({ max: 30, windowMs: 10 * 60 * 1000, keyPrefix: "checkout" });

const CHECKOUT_WINDOW_MS = 60 * 60 * 1000; // 1 hour

function generateInvoiceId() {
  return "PGG-" + crypto.randomBytes(4).toString("hex").toUpperCase();
}

// ── Step 1: Initiate — creates order + auto-assigns Litecoin ──
router.post("/checkout/initiate", checkoutLimiter, async (req, res) => {
  try {
    if (!req.session.user) return res.json({ ok: false, requireLogin: true });

    const { productId, optionIndex, quantity } = req.body;
    const qty   = parseInt(quantity) || 1;
    const email = req.session.user.email;

    const product = await Product.findById(productId);
    if (!product) return res.json({ ok: false, message: "Product not found." });

    const option = product.options[parseInt(optionIndex)];
    if (!option) return res.json({ ok: false, message: "Option not found." });

    if (!config.LTC_ADDRESS) {
      return res.json({ ok: false, message: "Payments are not configured yet. Please contact support." });
    }

    const total     = parseFloat((option.price * qty).toFixed(2));
    const invoiceId = generateInvoiceId();

    const order = await Order.create({
      type:          "product",
      userEmail:     email,
      userId:        req.session.user.id,
      product:       product._id,
      productName:   product.name,
      option:        { label: option.label, price: option.price, currency: option.currency || "USD" },
      quantity:      qty,
      totalPrice:    total,
      currency:      option.currency || "USD",
      status:        "awaiting_tx",
      paymentMethod: "litecoin",
      cryptoAddress: config.LTC_ADDRESS,
      invoiceId,
    });

    req.session.activeCheckoutOrderId = order._id;

    res.json({ ok: true, redirect: `/checkout/${order._id}` });
  } catch (err) {
    console.error("checkout-initiate:", err.message);
    res.json({ ok: false, message: "Something went wrong. Please try again." });
  }
});

// ── Checkout page — dedicated full page ────────────────────────
router.get("/checkout/:orderId", async (req, res) => {
  try {
    if (!req.session.user) return res.redirect("/login");

    const order = await Order.findById(req.params.orderId);
    if (!order || order.userId !== req.session.user.id) {
      return res.redirect("/products");
    }

    // Check expiry (1 hour window)
    const createdAt = new Date(order.createdAt).getTime();
    const expiresAt = createdAt + CHECKOUT_WINDOW_MS;
    if (Date.now() > expiresAt || order.status === "pending" || order.status === "completed" || order.status === "declined") {
      if (order.status === "pending") {
        return res.redirect("/account?ordered=1");
      }
      return res.redirect("/products");
    }

    res.render("checkout", {
      page:     "checkout",
      order,
      expiresAt,
      address:  config.LTC_ADDRESS,
    });
  } catch (err) {
    console.error("checkout-page:", err.message);
    res.redirect("/products");
  }
});

// ── Submit the transaction hash ────────────────────────────────
router.post("/checkout/submit-tx", checkoutLimiter, async (req, res) => {
  try {
    if (!req.session.user) return res.json({ ok: false, requireLogin: true });
    const { orderId, txId } = req.body;
    const transactionUid = String(txId || "").trim();
    if (!transactionUid || transactionUid.length < 4) {
      return res.json({ ok: false, message: "Please enter a valid transaction ID / hash." });
    }

    const order = await Order.findById(orderId);
    if (!order || order.userId !== req.session.user.id) return res.json({ ok: false, message: "Order not found." });
    if (order.status !== "awaiting_tx") return res.json({ ok: false, message: "This order is no longer awaiting payment." });

    // Check expiry
    const createdAt = new Date(order.createdAt).getTime();
    if (Date.now() > createdAt + CHECKOUT_WINDOW_MS) {
      return res.json({ ok: false, message: "This checkout session has expired. Please start a new order." });
    }

    await Order.findByIdAndUpdate(order._id, { status: "pending", transactionUid });

    if (order.userEmail) {
      const { subject, html } = emails.orderSubmittedForReview({
        productName: order.productName,
        invoiceId:   order.invoiceId,
        amount:      order.totalPrice,
        currency:    order.currency,
      });
      await sendMail(order.userEmail, { subject, html }).catch((e) => console.error("submit-tx-email:", e.message));
    }

    delete req.session.activeCheckoutOrderId;
    res.json({ ok: true, invoiceId: order.invoiceId });
  } catch (err) {
    console.error("checkout-submit-tx:", err.message);
    res.json({ ok: false, message: "Something went wrong. Please try again." });
  }
});

// ── Cancel an order ────────────────────────────────────────────
router.post("/checkout/cancel", async (req, res) => {
  try {
    if (!req.session.user) return res.json({ ok: false, message: "Not logged in." });
    const { orderId } = req.body;
    const order = await Order.findById(orderId);
    if (!order || order.userId !== req.session.user.id) return res.json({ ok: false, message: "Order not found." });
    if (!["awaiting_method", "awaiting_tx"].includes(order.status)) {
      return res.json({ ok: false, message: "This order can no longer be cancelled." });
    }
    const { Store } = require("../lib/jsondb");
    await new Store("orders").findByIdAndDelete(order._id);
    if (req.session.activeCheckoutOrderId === order._id) delete req.session.activeCheckoutOrderId;
    res.json({ ok: true });
  } catch (err) {
    console.error("checkout-cancel:", err.message);
    res.json({ ok: false, message: "Something went wrong." });
  }
});

module.exports = router;
