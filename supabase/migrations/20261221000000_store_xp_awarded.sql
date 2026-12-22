-- Each log remembers the XP it earned, so removing it takes back exactly that.
--
-- Before: apply_log_xp() recalculated a log's XP on edit and delete using the
-- account's CURRENT units. Workout XP depends on units (a weight in lbs is a
-- bigger number than in kg), so logging in lbs, switching to kg and deleting
-- left XP behind, repeatable for free XP. The other direction took away XP
-- that was never awarded.
--
-- After: the amount is stored in xp_awarded when the log is saved, and edits
-- and deletes use the stored amount. Clients can't set or change it.
-- Existing total_xp values are kept as they are.
--
-- Runs as one transaction: if anything fails, nothing changes. Running it a
-- second time stops at "column already exists", on purpose, so the backfill
-- can't overwrite stored amounts.

begin;

-- =========================================================================
-- 1. The stored amount.
-- =========================================================================
alter table public.workouts     add column xp_awarded integer not null default 0;
alter table public.cardio_logs  add column xp_awarded integer not null default 0;
alter table public.calorie_logs add column xp_awarded integer not null default 0;
alter table public.water_logs   add column xp_awarded integer not null default 0;
alter table public.weight_logs  add column xp_awarded integer not null default 0;

-- Fill in existing logs. Left at 0, deleting any of them would take back
-- nothing. What they really earned wasn't recorded, so this uses the owner's
-- units today: the same amount deleting them would have removed until now.
-- Doesn't touch total_xp: the XP triggers don't fire on this column. Must
-- come before section 2, whose trigger blocks changes to it.
do $$
declare
  t text;
begin
  foreach t in array array['workouts', 'cardio_logs', 'calorie_logs', 'water_logs', 'weight_logs'] loop
    execute format(
      'update public.%I l
       set xp_awarded = public.log_xp(%L, to_jsonb(l), coalesce(
         (select p.units = ''imperial'' from public.profiles p where p.id = l.user_id), false))',
      t, t);
  end loop;
end;
$$;

-- =========================================================================
-- 2. Set xp_awarded before the row is saved, ignoring whatever was sent.
--    Insert: calculate it. Update: keep the stored amount, unless the sets
--    or duration it's based on changed, then recalculate.
--    SECURITY DEFINER because clients can't call log_xp().
-- =========================================================================
create or replace function public.set_xp_awarded()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_imperial boolean;
begin
  -- Compared as jsonb because only workouts has sets and only cardio_logs
  -- has duration that counts; a missing key is null on both sides.
  if tg_op = 'UPDATE'
     and (tg_table_name <> 'workouts'
          or to_jsonb(new)->'sets' is not distinct from to_jsonb(old)->'sets')
     and (tg_table_name <> 'cardio_logs'
          or to_jsonb(new)->'duration' is not distinct from to_jsonb(old)->'duration')
  then
    new.xp_awarded := old.xp_awarded;
    return new;
  end if;

  select p.units = 'imperial' into v_imperial from public.profiles p where p.id = new.user_id;
  new.xp_awarded := public.log_xp(tg_table_name, to_jsonb(new), coalesce(v_imperial, false));
  return new;
end;
$$;

revoke all on function public.set_xp_awarded() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['workouts', 'cardio_logs', 'calorie_logs', 'water_logs', 'weight_logs'] loop
    execute format(
      'create trigger set_xp_awarded before insert or update on public.%I
         for each row execute function public.set_xp_awarded()', t);
  end loop;
end;
$$;

-- =========================================================================
-- 3. Apply the stored amounts to total_xp instead of recalculating. The
--    existing *_xp triggers keep calling this; they run after the row is
--    saved, so new.xp_awarded is already set.
-- =========================================================================
create or replace function public.apply_log_xp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
  v_old integer := 0;
  v_new integer := 0;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := old.xp_awarded; end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := new.xp_awarded; end if;

  if v_new <> v_old then
    update public.profiles
    set total_xp = coalesce(total_xp, 0) + (v_new - v_old)
    where id = v_user;
  end if;
  return null;
end;
$$;

revoke all on function public.apply_log_xp() from public, anon, authenticated;

commit;
