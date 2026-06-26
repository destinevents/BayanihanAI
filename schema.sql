-- ============================================================================
-- Bayanihan Builder — database schema (Railway Postgres)
-- Run ONCE against your Railway Postgres (psql, or the Railway "Query" tab, or
-- `psql "$DATABASE_URL" -f schema.sql`).
--
-- Stores ONLY anonymous voucher codes + balances and a single usage counter.
-- No accounts, no email, no community plans — keeps the privacy-first promise.
-- Access is only via DATABASE_URL (server-side), so no RLS/roles needed here.
-- ============================================================================

-- ── Impact Credits (no-login voucher model) ─────────────────────────────────
create table if not exists credit_codes (
  code            text primary key,
  balance         int  not null default 0 check (balance >= 0),
  total_purchased int  not null default 0,
  pack            text,
  created_at      timestamptz not null default now(),
  last_used_at    timestamptz
);

-- Atomically spend 1 credit. Returns the NEW balance, or -1 if the code is
-- invalid / has no credits. The single UPDATE ... WHERE balance > 0 is atomic,
-- so it is safe against double-spend / races.
create or replace function spend_credit(p_code text)
returns int language plpgsql as $$
declare new_balance int;
begin
  update credit_codes
     set balance = balance - 1, last_used_at = now()
   where code = p_code and balance > 0
   returning balance into new_balance;
  if new_balance is null then
    return -1;
  end if;
  return new_balance;
end;
$$;

-- Add credits to a code (creating it if needed). Used by the PayMongo webhook
-- after a successful payment, and for refunds/top-ups. Returns the new balance.
create or replace function add_credits(p_code text, p_amount int, p_pack text default null)
returns int language plpgsql as $$
declare new_balance int;
begin
  insert into credit_codes (code, balance, total_purchased, pack)
  values (p_code, p_amount, p_amount, p_pack)
  on conflict (code) do update
    set balance         = credit_codes.balance + excluded.balance,
        total_purchased = credit_codes.total_purchased + excluded.total_purchased,
        pack            = coalesce(excluded.pack, credit_codes.pack);
  select balance into new_balance from credit_codes where code = p_code;
  return new_balance;
end;
$$;

-- Read a code's balance. Returns -1 if the code does not exist.
create or replace function get_balance(p_code text)
returns int language sql as $$
  select coalesce((select balance from credit_codes where code = p_code), -1);
$$;

-- ── Anonymous usage counter (optional) ──────────────────────────────────────
create table if not exists plan_counter (
  id         int primary key default 1,
  count      int not null default 0,
  updated_at timestamptz not null default now()
);
insert into plan_counter (id, count) values (1, 0) on conflict (id) do nothing;

create or replace function increment_plan_count()
returns void language sql as $$
  update plan_counter set count = count + 1, updated_at = now() where id = 1;
$$;

-- Reporting:
--   select sum(total_purchased) as credits_sold, count(*) as codes from credit_codes;
--   select count, updated_at from plan_counter where id = 1;
