// /api/create-checkout.js — start a PayMongo purchase for a credit pack (no login).
//
// POST { pack: "starter" | "community" | "champion" | "organization" }
//  -> { checkout_url, code }
//
// We generate the anonymous voucher `code` up front and pass it to PayMongo as
// metadata. After payment, the webhook (/api/paymongo-webhook) credits THIS code.
// The buyer is redirected to /success.html?code=... which polls until credited.
//
// The PayMongo secret key stays server-side (env: PAYMONGO_SECRET_KEY). Jenn
// pastes the real value into Vercel; we only reference the placeholder name.

import { generateCode, PACKS } from "../lib/codes.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method_not_allowed" });
  }

  const secret = process.env.PAYMONGO_SECRET_KEY;
  if (!secret) {
    return res.status(503).json({ error: "payments_unavailable" });
  }

  const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
  const pack = PACKS[body.pack];
  if (!pack) {
    return res.status(400).json({ error: "invalid_pack" });
  }

  const code = generateCode();
  const base = process.env.APP_BASE_URL || `https://${req.headers.host}`;
  const auth = Buffer.from(secret + ":").toString("base64");

  try {
    const r = await fetch("https://api.paymongo.com/v1/checkout_sessions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Basic " + auth
      },
      body: JSON.stringify({
        data: {
          attributes: {
            line_items: [
              { name: pack.name, amount: pack.amount, currency: "PHP", quantity: 1 }
            ],
            payment_method_types: ["gcash", "paymaya", "grab_pay", "card"],
            description: pack.name,
            success_url: `${base}/success.html?code=${encodeURIComponent(code)}`,
            cancel_url: `${base}/?cancelled=1`,
            // The webhook reads this metadata to credit the right code.
            metadata: { code, credits: String(pack.credits), pack: body.pack }
          }
        }
      })
    });

    const data = await r.json();
    if (!r.ok) {
      console.error("paymongo checkout error:", JSON.stringify(data));
      return res.status(r.status).json({ error: "checkout_failed", detail: data });
    }

    const checkout_url = data?.data?.attributes?.checkout_url;
    return res.status(200).json({ checkout_url, code });
  } catch (err) {
    console.error("create-checkout error:", err);
    return res.status(500).json({ error: "checkout_failed" });
  }
}
