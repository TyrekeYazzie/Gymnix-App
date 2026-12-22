-- XP has a daily limit per kind of log.
--
-- Before: every log earned XP with no limit, so adding water over and over
-- (or scripting it) could top the level leaderboard.
--
-- After: each kind of log earns up to a set amount per day (xp_daily_limit()
-- below). Logs past the limit still save as normal; they just earn less, or 0.
-- A log counts toward the day it's for, in the owner's time zone. That day is
-- stored in xp_day once, so changing time zone can't restart the limit.
-- Existing XP, on logs and in total_xp, is kept as it is.
--
-- Run 20261221000000_store_xp_awarded.sql first. Runs as one transaction: if
-- anything fails, nothing changes. A second run stops at "already exists".

begin;

-- =========================================================================
-- 1. The limits. Keep in sync with XP_DAILY_LIMITS in src/lib/xp.ts.
-- =========================================================================
create function public.xp_daily_limit(p_table text)
returns integer
language sql
immutable
set search_path = public
as $$
  select case p_table
    when 'workouts'     then 750  -- 25 heavy sets
    when 'cardio_logs'  then 150  -- two hour-long sessions
    when 'calorie_logs' then 30   -- 6 meals
    when 'water_logs'   then 30   -- 10 drinks
    when 'weight_logs'  then 8    -- 1 weigh-in
    else 0
  end;
$$;

revoke all on function public.xp_daily_limit(text) from public, anon, authenticated;

-- =========================================================================
-- 2. The day each log counts toward, filled in for existing logs, and an
--    index so adding up a day stays fast. The current set_xp_awarded trigger
--    keeps xp_awarded unchanged during this update.
-- =========================================================================
do $$
declare
  t text;
begin
  foreach t in array array['workouts', 'cardio_logs', 'calorie_logs', 'water_logs', 'weight_logs'] loop
    execute format('alter table public.%I add column xp_day date', t);
    execute format(
      'update public.%I l
       set xp_day = (coalesce(l.created_at, now()) at time zone coalesce(
         (select p.time_zone from public.profiles p where p.id = l.user_id), ''UTC''))::date', t);
    execute format('alter table public.%I alter column xp_day set not null', t);
    execute format('create index %I on public.%I (user_id, xp_day)', t || '_user_id_xp_day_idx', t);
  end loop;
end;
$$;

-- =========================================================================
-- 3. Same trigger function as before, now stopping at the day's limit and
--    setting xp_day. Runs after guard_log_created_at (triggers fire in name
--    order), so created_at is already checked.
-- =========================================================================
create or replace function public.set_xp_awarded()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_imperial boolean;
  v_tz       text;
  v_earned   integer;
  v_others   integer;
begin
  if tg_op = 'UPDATE' then
    new.xp_day := old.xp_day;
    -- Compared as jsonb because only workouts has sets and only cardio_logs
    -- has duration that counts; a missing key is null on both sides.
    if (tg_table_name <> 'workouts'
        or to_jsonb(new)->'sets' is not distinct from to_jsonb(old)->'sets')
       and (tg_table_name <> 'cardio_logs'
        or to_jsonb(new)->'duration' is not distinct from to_jsonb(old)->'duration')
    then
      new.xp_awarded := old.xp_awarded;
      return new;
    end if;
  end if;

  -- Locks the owner's profile, so logs sent at the same moment are counted
  -- one after another and can't all slip under the limit.
  select p.units = 'imperial', p.time_zone into v_imperial, v_tz
  from public.profiles p where p.id = new.user_id
  for update;

  if tg_op = 'INSERT' then
    new.xp_day := (coalesce(new.created_at, now()) at time zone coalesce(v_tz, 'UTC'))::date;
  end if;

  v_earned := public.log_xp(tg_table_name, to_jsonb(new), coalesce(v_imperial, false));

  execute format(
    'select coalesce(sum(xp_awarded), 0)::integer from public.%I
     where user_id = $1 and xp_day = $2 and id is distinct from $3', tg_table_name)
  into v_others
  using new.user_id, new.xp_day, new.id;

  new.xp_awarded := least(v_earned, greatest(public.xp_daily_limit(tg_table_name) - v_others, 0));

  -- Days from before the limit can be over it. Editing one of their logs
  -- never takes away XP the log still earns.
  if tg_op = 'UPDATE' then
    new.xp_awarded := greatest(new.xp_awarded, least(v_earned, old.xp_awarded));
  end if;
  return new;
end;
$$;

revoke all on function public.set_xp_awarded() from public, anon, authenticated;

commit;
