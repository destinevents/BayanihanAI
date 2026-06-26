// /api/increment_counter.js — anonymous usage counter (Railway Postgres).
//
// Increments the single plan_counter row by +1. No user data, no PII, no content.
// Until DATABASE_URL is set (or if anything fails), it succeeds silently so the
// counter never breaks the user experience.

import { rpc, dbConfigured } from "../lib/db.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method_not_allowed" });
  }

  if (!dbConfigured()) {
    return res.status(204).end();
  }

  try {
    await rpc("increment_plan_count", {});
  } catch (err) {
    console.error("counter error:", err);
  }
  return res.status(204).end();
}
