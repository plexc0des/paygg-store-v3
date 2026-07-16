# PayGG Store

A gaming top-up / gift-card storefront (Express + EJS, server-rendered), styled
in a blue-and-black theme inspired by Razer Gold.

## Features
- Product catalog with options, discount codes, and stock status
- Guided checkout modal (Litecoin crypto payment or account balance)
- Accounts: register/login, email verification, balance top-ups, order history
- Customer reviews
- Admin dashboard: products, orders, users, reviews, pages, email blasts, site settings
- Data is stored in an encrypted local JSON "database" (AES-256-GCM) — no external DB required

## Setup

```bash
npm install
cp .env.example .env
# edit .env and fill in real values (see comments in the file)
npm run dev
```

The app starts on `http://localhost:3000` by default, or `PORT` if set.

### Required environment variables (`.env`)
- `SESSION_SECRET` — signs session cookies and derives the database encryption key.
  Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"`.
  **Once real data exists, changing this makes it unreadable — treat it as permanent.**
- `ADMIN_EMAIL` / `ADMIN_PASSWORD` — admin dashboard login (`/dashboard/login`).

### Optional environment variables
- `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `SUPPORT_EMAIL` — outbound email via Resend.
  Without a key, emails are logged to the console instead of sent — the app still works.
- `LTC_ADDRESS` — the Litecoin address shown to customers at checkout. Leave unset to
  disable crypto checkout until you configure it.
- `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` — Discord sign-in (hidden until set).
- `FACEBOOK_URL`, `INSTAGRAM_URL`, `DISCORD_URL` — footer social links.

## Notes
- On first run with a fresh `SESSION_SECRET`, the app seeds 3 sample products automatically.
- Uploaded images are written to `configuration/public/uploads/` — this folder must be writable.
- Sessions are file-backed in `sessions/` — safe to delete to force everyone to log in again.
