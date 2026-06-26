# Bayanihan Builder — Deployment Package

AI-powered community event planning tool · disenyo diGITALs Collective
Vercel static site + serverless functions, with a **no-login Impact Credits** system.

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
├── lib/
│   ├── supabase.js                         ← server-side Supabase RPC helper
│   └── codes.js                            ← voucher-code generator + credit packs
├── supabase_credits.sql                    ← run once in Supabase (credit tables/RPCs)
├── package.json · vercel.json · .gitignore
└── BayanihanBuilder_RegistrationTracker.xlsx   ← ⚠️ NOT INCLUDED — add this (see below)
```

## How the money model works (no accounts)

- **1 credit = 1 AI-personalized plan.** All other tools (checklist, calendar, survey, registration) stay free.
- **No credit / no code → free local template plan** (still useful) + an upsell to buy credits.
- Buying = PayMongo checkout → user gets an anonymous voucher **code** (e.g. `BB-7K2P-9XQM`). The code *is* the credential — no email, no password, no profile.
- The balance lives **server-side** and is spent in `/api/generate` (atomic, refunded if Claude fails). It can't be faked from the browser.

This keeps the privacy promise nearly intact: we store only `code → balance`, never plans or participant data.

## Security model (per handover Section 3)

No live credentials live in this code — only **placeholder env-var names**. Jenn pastes the real values into
the Vercel dashboard. The browser never receives the Anthropic key, the Supabase service key, or the PayMongo key.

---

## Env vars to send to Jenn (variable names only)

| Variable name                | Service                         | Needed for          |
|------------------------------|---------------------------------|---------------------|
| `ANTHROPIC_API_KEY`          | Claude API                      | AI generation       |
| `SUPABASE_URL`               | Supabase                        | counter + credits   |
| `SUPABASE_SERVICE_ROLE_KEY`  | Supabase (server-only)          | **credits** (spend/add balance) |
| `SUPABASE_ANON_KEY`          | Supabase                        | anonymous counter (optional) |
| `PAYMONGO_SECRET_KEY`        | PayMongo                        | selling credits     |
| `PAYMONGO_WEBHOOK_SECRET`    | PayMongo                        | verifying payments  |
| `APP_BASE_URL`               | (your live URL, e.g. https://…) | checkout redirects (optional; auto-detected if unset) |

Add them in Vercel: **Project → Settings → Environment Variables** (Production), then redeploy.

> ⚠️ `SUPABASE_SERVICE_ROLE_KEY` is a **secret admin key** — server-side only. It is used by the serverless
> functions and must never appear in client code. (It already doesn't — it's only read inside `lib/supabase.js`.)

---

## One-time setup

### 1. Supabase (credits)
Run **`supabase_credits.sql`** in the Supabase SQL Editor. It creates the `credit_codes` table and the
`spend_credit` / `add_credits` / `get_balance` RPCs, with RLS on so only the service role can touch balances.

(Optional anonymous counter: the original counter SQL is in the handover §4.)

### 2. PayMongo
- Jenn creates a PayMongo account and gets the **secret key** → Vercel env var `PAYMONGO_SECRET_KEY`.
- Add a **webhook** in the PayMongo dashboard pointing to
  `https://<your-domain>/api/paymongo-webhook` for the event **`checkout_session.payment.paid`**.
- Paste the webhook **signing secret** into Vercel as `PAYMONGO_WEBHOOK_SECRET`.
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
4. Run `supabase_credits.sql` in Supabase; add the PayMongo webhook pointing to
   `https://<your-railway-domain>/api/paymongo-webhook` for `checkout_session.payment.paid`.
5. (Optional) set `APP_BASE_URL` to your Railway URL so checkout redirects are exact.
6. Test: free template (no code) → buy a pack in PayMongo test mode → code credited → AI plan spends 1 credit.

Local run: `npm install && npm start` → http://localhost:3000  (`/healthz` returns `{ok:true}`).

### Vercel (alternative)
**Add New → Project → Import** the repo. Framework preset: **Other**. Add the same env vars.
`server.js` is ignored by Vercel; the `/api` functions are used instead.

## Behaviour before keys are set (safe to deploy early)

- No `ANTHROPIC_API_KEY` **or** no Supabase service key → AI returns 402 → app shows the **free template**.
- No `PAYMONGO_SECRET_KEY` → buy buttons show "payments being set up."
- Nothing crashes; the 5 tools all work. The site is shippable before billing is wired.
