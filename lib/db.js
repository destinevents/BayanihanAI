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

// ── Self-creating schema ─────────────────────────────────────────────────────
// Runs on server startup so the tables/functions are created automatically — no
// manual SQL needed (Railway's Data tab can't run DDL). Everything is idempotent
// (create if not exists / create or replace), so it's safe to run on every boot.
const SCHEMA_SQL = `
create table if not exists credit_codes (
  code            text primary key,
  balance         int  not null default 0 check (balance >= 0),
  total_purchased int  not null default 0,
  pack            text,
  created_at      timestamptz not null default now(),
  last_used_at    timestamptz
);

create or replace function spend_credit(p_code text)
returns int language plpgsql as $$
declare new_balance int;
begin
  update credit_codes set balance = balance - 1, last_used_at = now()
   where code = p_code and balance > 0
   returning balance into new_balance;
  if new_balance is null then return -1; end if;
  return new_balance;
end; $$;

create or replace function add_credits(p_code text, p_amount int, p_pack text default null)
returns int language plpgsql as $$
declare new_balance int;
begin
  insert into credit_codes (code, balance, total_purchased, pack)
  values (p_code, p_amount, p_amount, p_pack)
  on conflict (code) do update
    set balance = credit_codes.balance + excluded.balance,
        total_purchased = credit_codes.total_purchased + excluded.total_purchased,
        pack = coalesce(excluded.pack, credit_codes.pack);
  select balance into new_balance from credit_codes where code = p_code;
  return new_balance;
end; $$;

create or replace function get_balance(p_code text)
returns int language sql as $$
  select coalesce((select balance from credit_codes where code = p_code), -1);
$$;

create table if not exists plan_counter (
  id int primary key default 1,
  count int not null default 0,
  updated_at timestamptz not null default now()
);
insert into plan_counter (id, count) values (1, 0) on conflict (id) do nothing;

create or replace function increment_plan_count()
returns void language sql as $$
  update plan_counter set count = count + 1, updated_at = now() where id = 1;
$$;
`;

let schemaPromise;
export async function ensureSchema() {
  if (!process.env.DATABASE_URL) {
    console.warn("[db] DATABASE_URL not set — skipping schema setup");
    return;
  }
  if (!schemaPromise) {
    // pg uses the simple query protocol for a text-only query, which runs the
    // whole multi-statement script (functions included) in one go.
    schemaPromise = getPool()
      .query(SCHEMA_SQL)
      .then(() => console.log("[db] schema ready (credit_codes + plan_counter)"))
      .catch((e) => {
        schemaPromise = null;
        console.error("[db] ensureSchema failed:", e.message);
      });
  }
  return schemaPromise;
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
