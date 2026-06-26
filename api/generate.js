// /api/generate.js — Claude (Anthropic) proxy WITH no-login credit enforcement.
//
// Flow:
//   1. Read the voucher `creditCode` the browser sends.
//   2. Atomically spend 1 credit server-side (spend_credit RPC). The balance
//      lives in the DB — it CANNOT be faked from the browser.
//   3. If no/empty/invalid code or zero balance -> 402, and the app shows the
//      free local template instead (still useful, just not AI-personalized).
//   4. Call Claude. If Claude fails, REFUND the credit so the user isn't charged
//      for a failed generation.
//
// The Anthropic key stays server-side (env: ANTHROPIC_API_KEY). Jenn pastes all
// real key values into Vercel; this code only references placeholder names.

import { rpc, creditsConfigured } from "../lib/supabase.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method_not_allowed" });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: "anthropic_not_configured" });
  }

  // Credits must be configured for AI generation to be available at all.
  if (!creditsConfigured()) {
    return res.status(402).json({ error: "credits_unavailable" });
  }

  const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
  const code = String(body.creditCode || "").trim().toUpperCase();
  if (!code) {
    return res.status(402).json({ error: "no_credit_code" });
  }

  // ── 1. Spend a credit atomically ──────────────────────────────────────────
  let balanceAfter;
  try {
    balanceAfter = await rpc("spend_credit", { p_code: code });
  } catch (err) {
    console.error("spend_credit error:", err);
    return res.status(503).json({ error: "credits_unavailable" });
  }
  if (balanceAfter === -1) {
    return res.status(402).json({ error: "no_credits", balance: 0 });
  }

  // Don't forward our own field to Anthropic.
  delete body.creditCode;

  // ── 2. Call Claude (refund the credit on any failure) ─────────────────────
  const refund = () => rpc("add_credits", { p_code: code, p_amount: 1 }).catch(() => {});
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify(body)
    });

    const data = await response.json();
    if (!response.ok) {
      await refund();
      return res.status(response.status).json(data);
    }
    // Tell the UI the remaining balance so it can update the on-screen counter.
    return res.status(200).json({ ...data, _creditsRemaining: balanceAfter });
  } catch (err) {
    console.error("generate proxy error:", err);
    await refund();
    return res.status(500).json({ error: "proxy_failed" });
  }
}
