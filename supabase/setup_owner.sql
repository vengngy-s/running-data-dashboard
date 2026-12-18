-- =====================================================================
-- Running Data Dashboard — make your account the owner (run once)
-- 1. Replace the email below with the email you sign in to RunLedger with.
-- 2. Supabase → SQL Editor → New query → paste → Run.
-- The last statement should return one row with your email.
-- =====================================================================

with me as (
  select id, email from auth.users where lower(email) = lower('YOUR_EMAIL@example.com')
),
owner as (
  insert into public.rdd_owner (user_id)
  select id from me
  on conflict (user_id) do nothing
  returning user_id
)
insert into public.rdd_profiles (id, email, display_name)
select id, email, split_part(email, '@', 1) from me
on conflict (id) do nothing;

select o.user_id, u.email from public.rdd_owner o join auth.users u on u.id = o.user_id;
