// /api/redeem.js — check a voucher code's balance (no login).
// GET /api/redeem?code=BB-XXXX-XXXX  ->  { code, balance }
//
// Used when the user pastes a code into the app, and polled by success.html
// after a purchase until the PayMongo webhook has credited the code.

import { rpc, creditsConfigured } from "../lib/supabase.js";

export default async function handler(req, res) {
  const code = String((req.query && req.query.code) || "").trim().toUpperCase();
  if (!code) {
    return res.status(400).json({ error: "missing_code" });
  }
  if (!creditsConfigured()) {
    return res.status(503).json({ error: "credits_unavailable" });
  }

  try {
    const balance = await rpc("get_balance", { p_code: code });
    if (balance === -1) {
      return res.status(404).json({ error: "invalid_code" });
    }
    return res.status(200).json({ code, balance });
  } catch (err) {
    console.error("redeem error:", err);
    return res.status(503).json({ error: "credits_unavailable" });
  }
}
