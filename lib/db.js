// lib/db.js — Postgres data layer (Railway Postgres, via DATABASE_URL).
//
// Replaces the old Supabase REST helper. The serverless/Express handlers call
// the same `rpc(fn, args)` interface; here it runs the Postgres function over a
// real DB connection. Railway injects DATABASE_URL when you add its Postgres.
//
// All keys are server-side env vars — never exposed to the browser.

import pg from "pg";
const { Pool } = pg;

// Only these DB functions may be called (function name is interpolated into SQL,
// so we whitelist it; all argument VALUES are passed as bound parameters).
const ALLOWED = new Set([
  "spend_credit",
  "add_credits",
  "get_balance",
  "increment_plan_count"
]);

export function dbConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

// SSL: Railway's private network host (*.railway.internal) needs no SSL; a public
// connection string does. Override with DATABASE_SSL=disable if needed.
function sslOption(url) {
  if (process.env.DATABASE_SSL === "disable") return false;
  if (url && url.includes("railway.internal")) return false;
  if (url && /(localhost|127\.0\.0\.1)/.test(url)) return false;
  return { rejectUnauthorized: false };
}

let pool;
function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    pool = new Pool({ connectionString, ssl: sslOption(connectionString), max: 5 });
    pool.on("error", (e) => console.error("pg pool error:", e));
  }
  return pool;
}

// Call a Postgres function by name with named arguments, e.g.
//   rpc("spend_credit", { p_code: "BB-XXXX-XXXX" })  ->  new balance (int) or -1
// Returns the function's scalar result (or undefined for void functions).
export async function rpc(fn, args = {}) {
  if (!ALLOWED.has(fn)) throw new Error(`rpc_not_allowed:${fn}`);
  if (!process.env.DATABASE_URL) throw new Error("db_not_configured");

  const keys = Object.keys(args);
  for (const k of keys) {
    if (!/^[a-z_]+$/.test(k)) throw new Error(`bad_arg_name:${k}`);
  }
  const params = keys.map((k) => args[k]);
  const named = keys.map((k, i) => `${k} => $${i + 1}`).join(", ");
  const sql = `SELECT ${fn}(${named}) AS result`;

  const res = await getPool().query(sql, params);
  return res.rows[0] ? res.rows[0].result : undefined;
}
