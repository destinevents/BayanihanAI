// /api/paymongo-webhook.js — credits a voucher code after a successful payment.
//
// PayMongo calls this URL when a checkout is paid. We verify the signature,
// read the `code` + `credits` we put in metadata, and add the credits to that
// code (add_credits RPC). The buyer's success.html is polling /api/redeem and
// will see the balance appear.
//
// Setup (Jenn, in PayMongo dashboard): add a webhook pointing to
//   https://<your-domain>/api/paymongo-webhook
// for the event `checkout_session.payment.paid`, then paste the signing secret
// into Vercel as PAYMONGO_WEBHOOK_SECRET.
//
// NOTE: signature verification needs the RAW request body, so body parsing is
// disabled below. This path requires live testing in PayMongo test mode.

import { createHmac, timingSafeEqual } from "node:crypto";
import { rpc } from "../lib/supabase.js";

export const config = { api: { bodyParser: false } };

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

// PayMongo signature header: "t=<ts>,te=<test sig>,li=<live sig>"
function verifySignature(rawBody, header, secret) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(
    header.split(",").map((kv) => kv.split("=").map((s) => s.trim()))
  );
  const ts = parts.t;
  const provided = parts.li || parts.te; // live preferred, fall back to test
  if (!ts || !provided) return false;

  const expected = createHmac("sha256", secret)
    .update(`${ts}.${rawBody}`)
    .digest("hex");

  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).end();
  }

  const secret = process.env.PAYMONGO_WEBHOOK_SECRET;
  let raw;
  try {
    raw = await readRawBody(req);
  } catch {
    return res.status(400).json({ error: "bad_body" });
  }

  if (!verifySignature(raw, req.headers["paymongo-signature"], secret)) {
    return res.status(401).json({ error: "invalid_signature" });
  }

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return res.status(400).json({ error: "bad_json" });
  }

  const type = event?.data?.attributes?.type;
  if (type !== "checkout_session.payment.paid") {
    // Ignore everything except a paid checkout. Acknowledge so PayMongo stops retrying.
    return res.status(200).json({ ignored: type || "unknown" });
  }

  // Metadata we attached in create-checkout.js.
  const meta = event?.data?.attributes?.data?.attributes?.metadata || {};
  const code = String(meta.code || "").trim().toUpperCase();
  const credits = parseInt(meta.credits, 10);

  if (!code || !Number.isFinite(credits) || credits <= 0) {
    return res.status(200).json({ ignored: "missing_metadata" });
  }

  try {
    const newBalance = await rpc("add_credits", {
      p_code: code,
      p_amount: credits,
      p_pack: meta.pack || null
    });
    return res.status(200).json({ ok: true, code, balance: newBalance });
  } catch (err) {
    console.error("webhook add_credits error:", err);
    // 500 -> PayMongo will retry, so the credit isn't lost.
    return res.status(500).json({ error: "credit_failed" });
  }
}
