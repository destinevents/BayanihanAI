// lib/supabase.js — server-side Supabase RPC helper for the credit system.
//
// Uses the SERVICE ROLE key (env: SUPABASE_SERVICE_ROLE_KEY). This key is
// server-only and bypasses Row Level Security — it must NEVER be sent to the
// browser. Jenn pastes the real value into Vercel; we only reference the name.

export function creditsConfigured() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

// Call a Postgres RPC and return its scalar result.
export async function rpc(fn, args = {}) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("supabase_not_configured");

  const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": key,
      "Authorization": "Bearer " + key
    },
    body: JSON.stringify(args)
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`supabase_rpc_${fn}_failed_${res.status}:${detail}`);
  }
  // RPCs that RETURN a scalar come back as the bare value (e.g. 5 or -1).
  return res.json();
}
