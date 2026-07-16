// ============================================================
//  PayGG — Centralized email copy & templates
//  Every email the app sends is defined here: subject + HTML.
//  Routes should only call these builders + lib/mailer.js —
//  never inline HTML/subjects in route files.
// ============================================================

function shell(bodyHtml) {
  return `<div style="background:#000;color:#f8fafc;font-family:Tajawal,Arial,sans-serif;padding:40px;max-width:520px;margin:auto;border-radius:16px;border:1px solid #1f1f1f">
    <div style="text-align:center;margin-bottom:28px">
      <span style="font-size:28px;font-weight:900">Pay<span style="color:#3b82f6">GG</span></span>
    </div>
    ${bodyHtml}
    <hr style="border-color:#1f1f1f;margin:28px 0 16px"/>
    <p style="color:#52525b;font-size:12px;margin:0">PayGG — Your #1 Gaming Store · Need help? support@paygg.store</p>
  </div>`;
}

function codeBlock(title, code, desc, expiresMinutes) {
  return shell(`
    <h2 style="font-size:20px;margin-bottom:8px">${title}</h2>
    <p style="color:#a1a1aa;margin-bottom:24px">${desc}</p>
    <div style="background:#171717;border:1px solid #3b82f6;border-radius:12px;padding:20px;text-align:center;margin-bottom:24px">
      <span style="font-size:32px;font-weight:900;letter-spacing:6px;color:#3b82f6">${code}</span>
    </div>
    <p style="color:#52525b;font-size:12px">Expires in ${expiresMinutes} minutes. Ignore this email if you didn't request it.</p>
  `);
}

module.exports = {
  // ── Sign-in (email + one-time code, no password) ──────────
  loginCode(code) {
    return {
      subject: "PayGG — Your sign-in code",
      html: codeBlock(
        "Sign in to PayGG",
        code,
        "Enter this code to sign in. If you don't have an account yet, one will be created automatically.",
        10
      ),
    };
  },

  // ── Change / set password ──────────────────────────────────
  passwordChangeCode(code) {
    return {
      subject: "PayGG — Confirm your password change",
      html: codeBlock(
        "Confirm password change",
        code,
        "Enter this 6-character code to confirm the new password on your PayGG account. If you didn't request this, you can safely ignore this email.",
        10
      ),
    };
  },

  // ── Delete account ─────────────────────────────────────────
  deleteAccountCode(code) {
    return {
      subject: "PayGG — Confirm Account Deletion",
      html: codeBlock(
        "Delete your account?",
        code,
        "Enter this 6-character code to permanently delete your PayGG account and all associated data. This cannot be undone.",
        10
      ),
    };
  },

  // ── Purchase / checkout confirmation (product store) ──────
  purchaseVerifyCode(code, minutes) {
    return {
      subject: "PayGG — Order Verification Code",
      html: codeBlock("Confirm your order", code, "Enter this code to confirm and complete your purchase.", minutes),
    };
  },

  // ── Balance top-up checkout confirmation ──────────────────
  balanceCheckoutCode(code, minutes) {
    return {
      subject: "PayGG — Confirm your balance top-up",
      html: codeBlock("Confirm your top-up", code, "Enter this code to confirm your PayGG Balance top-up request.", minutes),
    };
  },

  // ── Post-checkout "thank you, payment pending" notice ─────
  purchasePendingThanks({ amount, currency, address, expiresMinutes }) {
    return {
      subject: "Thnx for using PayGG — payment instructions inside",
      html: shell(`
        <h2 style="font-size:20px;margin-bottom:8px">Thnx for using PayGG 🎮</h2>
        <p style="color:#a1a1aa;margin-bottom:16px">Your order is now pending payment. Send exactly:</p>
        <div style="background:#171717;border:1px solid #3b82f6;border-radius:12px;padding:20px;text-align:center;margin-bottom:16px">
          <div style="font-size:26px;font-weight:900;color:#3b82f6">${amount} ${currency}</div>
          <div style="word-break:break-all;font-size:14px;color:#e4e4e7;margin-top:10px">${address}</div>
        </div>
        <p style="color:#a1a1aa;margin-bottom:8px">You have ${expiresMinutes} minutes to complete the transfer.</p>
        <p style="color:#52525b;font-size:12px">Please check your email periodically — we'll notify you as soon as your payment is confirmed and your balance is credited.</p>
      `),
    };
  },

  // ── Payment confirmed / balance credited ──────────────────
  balanceCredited(amount, newBalance) {
    return {
      subject: "PayGG — Payment received, balance updated",
      html: shell(`
        <h2 style="font-size:20px;margin-bottom:8px">Payment confirmed ✅</h2>
        <p style="color:#a1a1aa;margin-bottom:16px">We received your payment. <strong style="color:#3b82f6">${amount}</strong> was added to your PayGG Balance.</p>
        <p style="color:#a1a1aa">New balance: <strong style="color:#3b82f6">${newBalance}</strong></p>
      `),
    };
  },

  // ── Account registration (First/Last/Username/Email/Password) ─────
  registerCode(code) {
    return {
      subject: "PayGG — Verify your new account",
      html: codeBlock(
        "Confirm your email",
        code,
        "Enter this 8-digit code to finish creating your PayGG account.",
        10
      ),
    };
  },

  // ── Order invoice submitted — awaiting admin review ────────
  orderSubmittedForReview({ productName, invoiceId, amount, currency }) {
    return {
      subject: `PayGG — Order ${invoiceId} received, under review`,
      html: shell(`
        <h2 style="font-size:20px;margin-bottom:8px">We received your payment info ✅</h2>
        <p style="color:#a1a1aa;margin-bottom:16px">Your order for <strong style="color:#fff">${productName}</strong> is now being reviewed by our team.</p>
        <div style="background:#171717;border:1px solid #3b82f6;border-radius:12px;padding:16px 20px;margin-bottom:16px">
          <p style="margin:0 0 6px;color:#a1a1aa;font-size:12px">Invoice ID</p>
          <p style="margin:0 0 12px;font-size:16px;font-weight:800;color:#3b82f6">${invoiceId}</p>
          <p style="margin:0 0 6px;color:#a1a1aa;font-size:12px">Amount</p>
          <p style="margin:0;font-size:16px;font-weight:800">${amount} ${currency}</p>
        </div>
        <p style="color:#a1a1aa;font-size:13px">Delivery typically happens anywhere from instantly up to 12 hours after your transaction is confirmed. We'll email you as soon as it's done.</p>
      `),
    };
  },

  // ── Order approved / delivered by admin ────────────────────
  orderCompleted({ productName, invoiceId }) {
    return {
      subject: `PayGG — Order ${invoiceId} delivered`,
      html: shell(`
        <h2 style="font-size:20px;margin-bottom:8px">Order delivered 🎉</h2>
        <p style="color:#a1a1aa">Your order for <strong style="color:#fff">${productName}</strong> (Invoice ${invoiceId}) has been completed. Thanks for using PayGG!</p>
      `),
    };
  },

  // ── Order declined by admin ────────────────────────────────
  orderDeclined({ productName, invoiceId, reason }) {
    return {
      subject: `PayGG — Order ${invoiceId} declined`,
      html: shell(`
        <h2 style="font-size:20px;margin-bottom:8px;color:#ef4444">Order declined</h2>
        <p style="color:#a1a1aa;margin-bottom:12px">Your order for <strong style="color:#fff">${productName}</strong> (Invoice ${invoiceId}) could not be verified and was declined.</p>
        ${reason ? `<p style="color:#a1a1aa;margin-bottom:12px">Reason: ${reason}</p>` : ""}
        <p style="color:#52525b;font-size:12px">If you believe this is a mistake, please contact support.</p>
      `),
    };
  },
};
