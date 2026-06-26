-- ============================================================================
-- Bayanihan Builder — Impact Credits (NO-LOGIN / prepaid voucher model)
-- Run ONCE in the Supabase SQL Editor.
--
-- Stores ONLY anonymous voucher codes + their balances. No accounts, no email,
-- no passwords, no community plans — keeps the privacy-first promise intact.
--
-- Security: the serverless functions talk to this table using the SERVICE ROLE
-- key (server-side only). RLS is ON with no anon policies, so the browser can
-- NEVER read or change balances directly. All access goes through the RPCs below.
-- ============================================================================

create table if not exists credit_codes (
  code            text primary key,
  balance         int  not null default 0 check (balance >= 0),
  total_purchased int  not null default 0,
  pack            text,
  created_at      timestamptz not null default now(),
  last_used_at    timestamptz
);

alter table credit_codes enable row level security;
-- (Intentionally no policies for the anon role — only the service role, which
--  bypasses RLS, may touch this table. The browser never gets the service key.)

-- Atomically spend 1 credit. Returns the NEW balance, or -1 if the code is
-- invalid or has no credits left. The single UPDATE ... WHERE balance > 0 is
-- atomic, so it is safe against double-spend / race conditions.
create or replace function spend_credit(p_code text)
returns int
language plpgsql
security definer
as $$
declare new_balance int;
begin
  update credit_codes
     set balance = balance - 1, last_used_at = now()
   where code = p_code and balance > 0
   returning balance into new_balance;

  if new_balance is null then
    return -1;  -- invalid code or empty balance
  end if;
  return new_balance;
end;
$$;

-- Add credits to a code (creating it if needed). Used by the PayMongo webhook
-- after a successful payment, and for manual top-ups. Returns the new balance.
create or replace function add_credits(p_code text, p_amount int, p_pack text default null)
returns int
language plpgsql
security definer
as $$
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
returns int
language sql
security definer
as $$
  select coalesce((select balance from credit_codes where code = p_code), -1);
$$;

-- These RPCs are reached only via the service role key from the serverless
-- functions, so we do NOT grant execute to anon. (No GRANT ... TO anon here.)

-- Read total credits ever sold (handy for reporting):
--   select sum(total_purchased) as credits_sold, count(*) as codes from credit_codes;
