// ============================================================
//  PayGG Balance — buy-balance / crypto top-up flow
//  Honesty note: there is no blockchain-monitoring integration
//  configured, so payments are NOT auto-detected. An admin marks
//  a pending top-up as paid from the dashboard once they see the
//  transaction, and only then is the balance credited.
// ============================================================
const express = require("express");
const router = express.Router();
const config = require("../config");
const User = require("../models/User");
const Order = require("../models/Order");
const emails = require("../configuration/emails/emails");
const { sendMail } = require("../lib/mailer");
const { generate6DigitCode, safeCompare, rateLimitMiddleware } = require("../lib/security");

const limiter = rateLimitMiddleware({ max: 15, windowMs: 10 * 60 * 1000, keyPrefix: "balance" });

router.get("/account/balance", async (req, res) => {
  if (!req.session.user) return res.redirect("/login");
  const user = await User.findById(req.session.user.id);
  res.render("account-balance", {
    page: "account",
    title: "PayGG Balance",
    user: req.session.user,
    balance: (user && user.balance) || 0,
    ltcConfigured: !!config.LTC_ADDRESS,
    maxTopup: config.MAX_BALANCE_TOPUP,
  });
});

// Step 1: create a pending top-up order + email a 4-digit confirmation
// code to the buyer's own account email.
router.post("/account/balance/checkout", limiter, async (req, res) => {
  if (!req.session.user) return res.json({ ok: false, message: "Not logged in." });
  if (!req.session.user.email) return res.json({ ok: false, message: "Your account has no email on file." });
  try {
    const amount = parseFloat(req.body.amount);
    const method = req.body.method;
    if (!Number.isFinite(amount) || amount <= 0) return res.json({ ok: false, message: "Enter a valid amount." });
    if (amount > config.MAX_BALANCE_TOPUP) return res.json({ ok: false, message: `Max ${config.MAX_BALANCE_TOPUP} per transaction.` });
    if (method !== "litecoin") return res.json({ ok: false, message: "That payment method isn't available yet." });
    if (!config.LTC_ADDRESS) return res.json({ ok: false, message: "Litecoin payments are not configured yet. Please contact support." });

    const expiresAt = new Date(Date.now() + config.BALANCE_PAYMENT_WINDOW_MINUTES * 60 * 1000);
    const order = await Order.create({
      type: "balance",
      userId: req.session.user.id,
      userEmail: req.session.user.email,
      totalPrice: amount,
      currency: "USD",
      status: "awaiting_confirmation",
      paymentMethod: "litecoin",
      cryptoAddress: config.LTC_ADDRESS,
      paymentExpiresAt: expiresAt.toISOString(),
    });

    const code = generate6DigitCode().slice(0, 4);
    req.session.pendingBalanceCheckout = { orderId: order._id, code, expires: Date.now() + 10 * 60 * 1000 };

    const { subject, html } = emails.balanceCheckoutCode(code, 10);
    await sendMail(req.session.user.email, { subject, html });

    res.json({ ok: true, orderId: order._id });
  } catch (err) {
    console.error("balance-checkout:", err.message);
    res.json({ ok: false, message: "Failed to start checkout." });
  }
});

// Step 2: confirm the 4-digit code -> order becomes "pending payment",
// buyer is shown the LTC address + 1-hour countdown, and a follow-up
// "Thnx for using PayGG" email goes out with the same details.
router.post("/account/balance/checkout/confirm", limiter, async (req, res) => {
  if (!req.session.user) return res.json({ ok: false, message: "Not logged in." });
  const pending = req.session.pendingBalanceCheckout;
  if (!pending || Date.now() > pending.expires) return res.json({ ok: false, message: "Code expired. Start again." });
  if (!safeCompare(req.body.code, pending.code)) return res.json({ ok: false, message: "Incorrect code." });

  const order = await Order.findById(pending.orderId);
  if (!order) return res.json({ ok: false, message: "Order not found." });

  await Order.findByIdAndUpdate(order._id, { status: "pending_payment" });
  delete req.session.pendingBalanceCheckout;

  const { subject, html } = emails.purchasePendingThanks({
    amount: order.totalPrice, currency: "USD (in LTC)",
    address: order.cryptoAddress,
    expiresMinutes: config.BALANCE_PAYMENT_WINDOW_MINUTES,
  });
  await sendMail(req.session.user.email, { subject, html }).catch((e) => console.error("balance-thanks-email:", e.message));

  res.json({
    ok: true,
    order: {
      id: order._id,
      amount: order.totalPrice,
      address: order.cryptoAddress,
      expiresAt: order.paymentExpiresAt,
    },
  });
});

module.exports = router;
