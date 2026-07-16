const express = require("express");
const router  = express.Router();
const bcrypt  = require("bcryptjs");
const config  = require("../config");
const emails  = require("../configuration/emails/emails");
const { sendMail } = require("../lib/mailer");
const {
  safeCompare, generateAlnumCode, rateLimitMiddleware,
} = require("../lib/security");
const { COUNTRIES } = require("../lib/countries");

function getUser() { return require("../models/User"); }

const codeLimiter     = rateLimitMiddleware({ max: 20, windowMs: 10 * 60 * 1000, keyPrefix: "code" });
const loginLimiter    = rateLimitMiddleware({ max: 15, windowMs: 10 * 60 * 1000, keyPrefix: "login" });
const registerLimiter = rateLimitMiddleware({ max: 10, windowMs: 10 * 60 * 1000, keyPrefix: "register" });

async function establishSession(req, user) {
  await new Promise((resolve) => req.session.regenerate(() => resolve()));
  req.session.user = {
    id:          user._id.toString(),
    username:    user.username,
    email:       user.email,
    avatar:      user.avatar,
    isAdmin:     !!user.isAdmin,
    location:    user.location || "",
    hasPassword: !!user.passwordHash,
  };
}

function usernameFromEmail(email) {
  const base = String(email).split("@")[0].replace(/[^a-zA-Z0-9_]/g, "").slice(0, 16) || "player";
  return `${base}${Math.floor(1000 + Math.random() * 9000)}`;
}

function generate8DigitCode() {
  const crypto = require("crypto");
  return String(crypto.randomInt(10000000, 100000000));
}

// ═══════════════════════════════════════════════════════════
//  SIGN IN
// ═══════════════════════════════════════════════════════════
router.get("/login", (req, res) => {
  if (req.session.user) return res.redirect("/account");
  res.render("login", {
    page:    "login",
    error:   req.query.error   ? decodeURIComponent(req.query.error)   : null,
    success: req.query.success ? decodeURIComponent(req.query.success) : null,
  });
});

router.post("/login", loginLimiter, async (req, res) => {
  try {
    const email    = String(req.body.email || "").toLowerCase().trim();
    const password = String(req.body.password || "");
    if (!email || !password) return res.json({ ok: false, message: "Enter your email and password." });

    const User = getUser();
    const user = await User.findOne({ email });
    if (!user || !user.passwordHash) return res.json({ ok: false, message: "Incorrect email or password." });

    const match = await bcrypt.compare(password, user.passwordHash);
    if (!match) return res.json({ ok: false, message: "Incorrect email or password." });

    await establishSession(req, user);
    res.json({ ok: true, redirect: "/account" });
  } catch (err) {
    console.error("login:", err.message);
    res.json({ ok: false, message: "Failed to sign in. Please try again." });
  }
});

// ═══════════════════════════════════════════════════════════
//  REGISTER — email + password + username → verification code
// ═══════════════════════════════════════════════════════════
router.get("/register", (req, res) => {
  if (req.session.user) return res.redirect("/account");
  res.render("register", { page: "register" });
});

router.post("/register/start", registerLimiter, async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const email    = String(req.body.email || "").toLowerCase().trim();
    const password = String(req.body.password || "");
    const confirm  = String(req.body.confirmPassword || "");

    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username))
      return res.json({ ok: false, message: "Username must be 3-20 characters (letters, numbers, underscore only)." });
    if (!/^\S+@\S+\.\S+$/.test(email))
      return res.json({ ok: false, message: "Enter a valid email address." });
    if (password.length < 8)
      return res.json({ ok: false, message: "Password must be at least 8 characters." });
    if (password !== confirm)
      return res.json({ ok: false, message: "Passwords do not match." });

    const User = getUser();
    const [emailTaken, usernameTaken] = await Promise.all([
      User.findOne({ email }),
      User.findOne({ username }),
    ]);
    if (emailTaken)    return res.json({ ok: false, message: "An account with that email already exists." });
    if (usernameTaken) return res.json({ ok: false, message: "That username is already taken." });

    const passwordHash = await bcrypt.hash(password, config.BCRYPT_ROUNDS);
    const code = generate8DigitCode();
    req.session.pendingRegister = {
      username, email, passwordHash,
      code, expires: Date.now() + config.REGISTER_CODE_EXPIRE_MINUTES * 60 * 1000,
    };

    const { subject, html } = emails.registerCode(code);
    await sendMail(email, { subject, html });

    res.json({ ok: true, email });
  } catch (err) {
    console.error("register/start:", err.message);
    res.json({ ok: false, message: "Failed to start registration. Please try again." });
  }
});

router.post("/register/verify", codeLimiter, async (req, res) => {
  try {
    const pending = req.session.pendingRegister;
    const code    = String(req.body.code || "").trim();
    if (!pending)               return res.json({ ok: false, message: "Session expired. Start again." });
    if (Date.now() > pending.expires) return res.json({ ok: false, message: "Code expired. Start again." });
    if (!safeCompare(code, pending.code)) return res.json({ ok: false, message: "Incorrect code. Try again." });

    const User = getUser();
    const user = await User.create({
      username:     pending.username,
      email:        pending.email,
      location:     "", // user will set on account page
      passwordHash: pending.passwordHash,
      isAdmin:      false,
    });

    delete req.session.pendingRegister;
    await establishSession(req, user);
    // redirect to account with setup flag so we can show the location prompt
    res.json({ ok: true, redirect: "/account?setup=1" });
  } catch (err) {
    console.error("register/verify:", err.message);
    res.json({ ok: false, message: "Failed to verify code. Please try again." });
  }
});

router.post("/register/resend", registerLimiter, async (req, res) => {
  try {
    const pending = req.session.pendingRegister;
    if (!pending) return res.json({ ok: false, message: "Session expired. Start again." });
    const code = generate8DigitCode();
    pending.code    = code;
    pending.expires = Date.now() + config.REGISTER_CODE_EXPIRE_MINUTES * 60 * 1000;
    const { subject, html } = emails.registerCode(code);
    await sendMail(pending.email, { subject, html });
    res.json({ ok: true });
  } catch (err) {
    console.error("register/resend:", err.message);
    res.json({ ok: false, message: "Failed to resend code." });
  }
});

// ═══════════════════════════════════════════════════════════
//  ACCOUNT + LOGOUT
// ═══════════════════════════════════════════════════════════
router.get("/logout", (req, res) => {
  req.session.destroy(() => res.redirect("/"));
});

router.get("/account", async (req, res) => {
  if (!req.session.user) return res.redirect("/login");
  const Notification = require("../models/Notification");
  const Order        = require("../models/Order");
  let notifications = [];
  let invoices = [];
  try {
    const freshUser = await getUser().findById(req.session.user.id);
    if (!freshUser || freshUser.deleted) {
      return req.session.destroy(() => res.redirect("/login"));
    }
    req.session.user.isAdmin     = !!freshUser.isAdmin;
    req.session.user.username    = freshUser.username;
    req.session.user.location    = freshUser.location || "";
    req.session.user.avatar      = freshUser.avatar || null;
    req.session.user.hasPassword = !!freshUser.passwordHash;

    notifications = await Notification.find({ userId: req.session.user.id }).sort({ createdAt: -1 }).limit(50);
    if (req.session.user.email) {
      invoices = await Order.find({ $or: [{ userEmail: req.session.user.email }, { userId: req.session.user.id }] })
        .sort({ createdAt: -1 }).limit(50);
    }
  } catch (err) {
    console.error("account-load:", err.message);
  }
  res.render("account", {
    page:          "account",
    title:         "My Account",
    user:          req.session.user,
    countries:     COUNTRIES,
    notifications,
    invoices,
    setup:         req.query.setup === "1",
    ordered:       req.query.ordered === "1",
    success:       req.query.success === "1" ? "Your account is ready." : null,
    error:         req.query.error ? decodeURIComponent(req.query.error) : null,
  });
});

router.post("/account/notifications/:id/read", async (req, res) => {
  if (!req.session.user) return res.json({ ok: false });
  try {
    const Notification = require("../models/Notification");
    const notif = await Notification.findById(req.params.id);
    if (!notif || notif.userId !== req.session.user.id) return res.json({ ok: false });
    await Notification.findByIdAndUpdate(req.params.id, { read: true });
    res.json({ ok: true });
  } catch (err) {
    console.error("account-notification-read:", err.message);
    res.json({ ok: false });
  }
});

router.post("/account/username", async (req, res) => {
  if (!req.session.user) return res.json({ ok: false, message: "Not logged in." });
  const username = String(req.body.username || "").trim();
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username))
    return res.json({ ok: false, message: "Username must be 3-20 characters (letters, numbers, underscore only)." });
  try {
    const User  = getUser();
    const taken = await User.findOne({ username });
    if (taken && taken._id.toString() !== req.session.user.id)
      return res.json({ ok: false, message: "That username is already taken." });
    await User.findByIdAndUpdate(req.session.user.id, { username });
    req.session.user.username = username;
    res.json({ ok: true, username });
  } catch (err) {
    console.error("account/username:", err.message);
    res.json({ ok: false, message: "Failed to update username." });
  }
});

// ── Location update (users can set / change their own location) ──
router.post("/account/location", async (req, res) => {
  if (!req.session.user) return res.json({ ok: false, message: "Not logged in." });
  const location = String(req.body.location || "").trim();
  if (location !== "Global" && !COUNTRIES.includes(location))
    return res.json({ ok: false, message: "Select a valid location." });
  try {
    await getUser().findByIdAndUpdate(req.session.user.id, { location });
    req.session.user.location = location;
    res.json({ ok: true, location });
  } catch (err) {
    console.error("account/location:", err.message);
    res.json({ ok: false, message: "Failed to update location." });
  }
});

// ── Security: change / set password ───────────────────────────
router.post("/account/password/request", codeLimiter, async (req, res) => {
  if (!req.session.user) return res.json({ ok: false, message: "Not logged in." });
  const currentPassword = String(req.body.currentPassword || "");
  const newPassword     = String(req.body.newPassword || "");
  const confirmPassword = String(req.body.confirmPassword || "");
  if (newPassword.length < 8) return res.json({ ok: false, message: "New password must be at least 8 characters." });
  if (newPassword !== confirmPassword) return res.json({ ok: false, message: "Passwords do not match." });
  if (!req.session.user.email) return res.json({ ok: false, message: "No email on file to confirm with." });
  try {
    const User = getUser();
    const user = await User.findById(req.session.user.id);
    if (!user) return res.json({ ok: false, message: "User not found." });
    if (user.passwordHash) {
      if (!currentPassword) return res.json({ ok: false, message: "Enter your current password." });
      const match = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!match) return res.json({ ok: false, message: "Current password is incorrect." });
    }
    const passwordHash = await bcrypt.hash(newPassword, config.BCRYPT_ROUNDS);
    const code = generateAlnumCode(6);
    req.session.pendingPasswordChange = {
      passwordHash, code, isSet: !user.passwordHash,
      expires: Date.now() + config.VERIFY_CODE_EXPIRE_MINUTES * 60 * 1000,
    };
    const { subject, html } = emails.passwordChangeCode(code);
    await sendMail(req.session.user.email, { subject, html });
    res.json({ ok: true, email: req.session.user.email });
  } catch (err) {
    console.error("account/password/request:", err.message);
    res.json({ ok: false, message: "Failed to start password change." });
  }
});

router.post("/account/password/confirm", codeLimiter, async (req, res) => {
  if (!req.session.user) return res.json({ ok: false, message: "Not logged in." });
  const pending = req.session.pendingPasswordChange;
  if (!pending || Date.now() > pending.expires)
    return res.json({ ok: false, message: "Code expired. Please start again." });
  if (!safeCompare(String(req.body.code || "").toUpperCase(), pending.code))
    return res.json({ ok: false, message: "Incorrect code." });
  try {
    await getUser().findByIdAndUpdate(req.session.user.id, { passwordHash: pending.passwordHash });
    req.session.user.hasPassword = true;
    delete req.session.pendingPasswordChange;
    res.json({ ok: true, message: pending.isSet ? "Password set." : "Password updated." });
  } catch (err) {
    console.error("account/password/confirm:", err.message);
    res.json({ ok: false, message: "Failed to update password." });
  }
});

router.post("/account/password/resend", codeLimiter, async (req, res) => {
  if (!req.session.user) return res.json({ ok: false, message: "Not logged in." });
  const pending = req.session.pendingPasswordChange;
  if (!pending) return res.json({ ok: false, message: "Nothing to resend. Please start again." });
  const code = generateAlnumCode(6);
  pending.code    = code;
  pending.expires = Date.now() + config.VERIFY_CODE_EXPIRE_MINUTES * 60 * 1000;
  const { subject, html } = emails.passwordChangeCode(code);
  await sendMail(req.session.user.email, { subject, html });
  res.json({ ok: true });
});

// ── Delete account ────────────────────────────────────────────
router.post("/account/delete/request", codeLimiter, async (req, res) => {
  if (!req.session.user) return res.json({ ok: false, message: "Not logged in." });
  if (!req.session.user.email) return res.json({ ok: false, message: "No email on file to confirm with." });
  const code = generateAlnumCode(6);
  req.session.pendingDelete = { code, expires: Date.now() + 10 * 60 * 1000 };
  const { subject, html } = emails.deleteAccountCode(code);
  await sendMail(req.session.user.email, { subject, html });
  res.json({ ok: true });
});

router.post("/account/delete/confirm", codeLimiter, async (req, res) => {
  if (!req.session.user) return res.json({ ok: false, message: "Not logged in." });
  const pending = req.session.pendingDelete;
  if (!pending || Date.now() > pending.expires) return res.json({ ok: false, message: "Code expired." });
  if (!safeCompare(String(req.body.code || "").toUpperCase(), pending.code))
    return res.json({ ok: false, message: "Incorrect code." });
  try {
    await getUser().findByIdAndUpdate(req.session.user.id, {
      email: null, username: `deleted-${Date.now()}`, avatar: null, deleted: true,
      passwordHash: null,
    });
    req.session.destroy(() => {});
    res.json({ ok: true });
  } catch (err) {
    console.error("delete-account:", err.message);
    res.json({ ok: false, message: "Failed to delete account." });
  }
});

module.exports = router;
