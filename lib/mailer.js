// ============================================================
//  PayGG — Mail sending
//  Single choke point for outbound email. In development (or
//  whenever RESEND_API_KEY is unset/placeholder) it logs to the
//  console instead of sending, so the app is fully usable without
//  a Resend account.
// ============================================================
const { Resend } = require("resend");
const config = require("../config");

function hasRealResendKey() {
  return !!(config.RESEND_API_KEY && !config.RESEND_API_KEY.includes("XXXX"));
}

async function sendMail(to, { subject, html }) {
  if (!hasRealResendKey()) {
    console.log(`[DEV EMAIL] To: ${to} | Subject: ${subject}`);
    const codeMatch = html.match(/font-weight:900;letter-spacing:6px;color:#22c55e">([^<]+)</);
    if (codeMatch) console.log(`[DEV CODE] ${codeMatch[1]}`);
    const linkMatch = html.match(/href="([^"]+)"/);
    if (linkMatch) console.log(`[DEV LINK] ${linkMatch[1]}`);
    return { ok: true, dev: true };
  }
  const re = new Resend(config.RESEND_API_KEY);
  await re.emails.send({ from: config.RESEND_FROM_EMAIL, to: [to], subject, html });
  return { ok: true };
}

module.exports = { sendMail, hasRealResendKey };
