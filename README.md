# Bayanihan Builder — Deployment Package

AI-powered community event planning tool · disenyo diGITALs Collective
Runs on **Railway** (Express server + Railway Postgres), with a **no-login Impact Credits** system.
Also deployable on Vercel via the `/api` functions.

## What's in this folder

```
bayanihan-builder/
├── index.html                              ← the app (5 tabs + credit bar)
├── success.html                            ← post-purchase page (shows the voucher code)
├── api/
│   ├── generate.js                         ← Claude proxy + credit enforcement
│   ├── redeem.js                           ← check a code's balance
│   ├── create-checkout.js                  ← start a PayMongo purchase
│   ├── paymongo-webhook.js                 ← credit a code after payment
│   └── increment_counter.js                ← anonymous usage counter (optional)
├── server.js                               ← Railway entry point (Express; serves app + mounts /api)
├── lib/
│   ├── db.js                               ← Postgres data layer (DATABASE_URL)
│   └── codes.js                            ← voucher-code generator + credit packs
├── schema.sql                              ← run once against Railway Postgres (tables + functions)
├── package.json · railway.json · vercel.json · .gitignore
└── BayanihanBuilder_RegistrationTracker.xlsx   ← ⚠️ NOT INCLUDED — add this (see below)
```

## How the money model works (no accounts)

- **1 credit = 1 AI-personalized plan.** All other tools (checklist, calendar, survey, registration) stay free.
- **No credit / no code → free local template plan** (still useful) + an upsell to buy credits.
- Buying = PayMongo checkout → user gets an anonymous voucher **code** (e.g. `BB-7K2P-9XQM`). The code *is* the credential — no email, no password, no profile.
- The balance lives **server-side** and is spent in `/api/generate` (atomic, refunded if Claude fails). It can't be faked from the browser.

This keeps the privacy promise nearly intact: we store only `code → balance`, never plans or participant data.

## Security model (per handover Section 3)

No live credentials live in this code — only env-var names. The key holder pastes the real values into the
Railway dashboard. The browser never receives the Anthropic key, the database URL, or the PayMongo key.

---

## Env vars to send to Jenn (variable names only)

| Variable name                | Service                         | Needed for          |
|------------------------------|---------------------------------|---------------------|
| `ANTHROPIC_API_KEY`          | Claude API                      | AI generation       |
| `DATABASE_URL`               | Railway Postgres                | credits + counter   |
| `PAYMONGO_SECRET_KEY`        | PayMongo                        | selling credits     |
| `PAYMONGO_WEBHOOK_SECRET`    | PayMongo                        | verifying payments  |
| `APP_BASE_URL`               | (your live URL, e.g. https://…) | checkout redirects (optional; auto-detected if unset) |

Add them in Railway: **your service → Variables**. `DATABASE_URL` is set automatically when you add Railway
Postgres and reference it as `${{Postgres.DATABASE_URL}}`.

> ⚠️ `DATABASE_URL` and the PayMongo / Anthropic keys are **server-side only** — read only inside the handlers
> and `lib/db.js`, never in client code.

---

## One-time setup

### 1. Railway Postgres (credits + counter)
- In your Railway project: **New → Database → Add PostgreSQL**.
- In the **app** service → Variables, add `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`.
- Run **`schema.sql`** once against the database (Railway Postgres → **Data / Query** tab, or
  `psql "$DATABASE_URL" -f schema.sql`). It creates `credit_codes` + `plan_counter` and the functions.

### 2. PayMongo
- Create a PayMongo account and get the **secret key** → Railway variable `PAYMONGO_SECRET_KEY` (start with `sk_test_`).
- Add a **webhook** in the PayMongo dashboard pointing to
  `https://<your-railway-domain>/api/paymongo-webhook` for the event **`checkout_session.payment.paid`**.
- Paste the webhook **signing secret** into Railway as `PAYMONGO_WEBHOOK_SECRET`.
- Test the full buy → pay → code-credited flow in PayMongo **test mode** before going live.

---

## ⚠️ Missing file: the Excel tracker

`index.html` links to `BayanihanBuilder_RegistrationTracker.xlsx` (Registration tab → Download).
It was listed in the handover but **was not in the package**. Get it from Jenn and drop it in **this folder**
(next to `index.html`) before deploying, or the download button will 404.

---

## Deploy steps

This repo runs on **two hosts** from the same code:
- **Railway** (long-lived Node server) via `server.js` — `npm start`.
- **Vercel** (serverless) via the `/api/*.js` functions — no server needed.

### Railway (primary)
1. Add `BayanihanBuilder_RegistrationTracker.xlsx` to this folder (for the download link).
2. Railway → **New Project → Deploy from GitHub repo** → pick `destinevents/BayanihanAI`.
   Nixpacks auto-detects Node, runs `npm install`, and starts `node server.js` (`railway.json`).
3. Railway → the service → **Variables** → add the env vars from the table above.
4. Add Railway Postgres and run `schema.sql` (see One-time setup); add the PayMongo webhook pointing to
   `https://<your-railway-domain>/api/paymongo-webhook` for `checkout_session.payment.paid`.
5. (Optional) set `APP_BASE_URL` to your Railway URL so checkout redirects are exact.
6. Test: free template (no code) → buy a pack in PayMongo test mode → code credited → AI plan spends 1 credit.

Local run: `npm install && npm start` → http://localhost:3000  (`/healthz` returns `{ok:true}`).

### Vercel (alternative)
**Add New → Project → Import** the repo. Framework preset: **Other**. Add the same env vars.
`server.js` is ignored by Vercel; the `/api` functions are used instead.

## Behaviour before keys are set (safe to deploy early)

- No `ANTHROPIC_API_KEY` **or** no `DATABASE_URL` → AI returns 402/503 → app shows the **free template**.
- No `PAYMONGO_SECRET_KEY` → buy buttons show "payments being set up."
- Nothing crashes; the 5 tools all work. The site is shippable before billing is wired.
