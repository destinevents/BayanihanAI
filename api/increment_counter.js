// /api/increment_counter.js — Serverless proxy for the Supabase anonymous counter.
//
// Increments the single plan_counter row by +1. No user data, no PII, no content.
// The Supabase project URL and anon key are pasted by Jenn into the Vercel env vars
// SUPABASE_URL and SUPABASE_ANON_KEY — this code only references the placeholder names.
//
// Until those env vars are set, this returns 204 and the app keeps working normally.

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;

  // Not configured yet — succeed silently so the counter never breaks the UX.
  if (!url || !anonKey) {
    return res.status(204).end();
  }

  try {
    await fetch(url + "/rest/v1/rpc/increment_plan_count", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": anonKey,
        "Authorization": "Bearer " + anonKey
      },
      body: JSON.stringify({})
    });
    return res.status(204).end();
  } catch (err) {
    // Never surface counter errors to the user.
    console.error("counter proxy error:", err);
    return res.status(204).end();
  }
}
