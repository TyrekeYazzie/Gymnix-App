-- Lets people choose whether they're on the public leaderboards.
--
-- Before: every account was on them, with no way out.
--
-- After: profiles.show_on_leaderboard decides, and it's off until someone
-- turns it on (asked during setup, changeable in Settings). Existing accounts
-- start hidden too: they were never asked.
--   - Everyone boards list only people who turned it on.
--   - Friends boards are unchanged: you and your accepted friends.
--   - "Your rank" counts you and the people actually on the board, so the
--     number matches what's shown.
-- Function bodies are otherwise unchanged from
-- 20261003010000_usernames_on_public_boards.sql,
-- 20261004000000_local_time_streaks.sql and 20260805000000_leaderboards.sql.
-- Same signatures, so CREATE OR REPLACE keeps the existing grants.
--
-- Safe to run more than once.

alter table public.profiles add column if not exists show_on_leaderboard boolean not null default false;

-- Clients write profiles through column-level grants
-- (20261003000000_server_side_xp.sql); add the new column to them.
grant insert (show_on_leaderboard), update (show_on_leaderboard) on public.profiles to authenticated;

-- =========================================================================
-- The boards
-- =========================================================================
create or replace function public.get_level_leaderboard(limit_count integer default 50, friends_only boolean default false)
returns table (user_id uuid, username text, full_name text, avatar_path text, total_xp integer, level integer, rnk bigint)
language sql
security definer
set search_path = public
stable
as $$
  select ranked.user_id, ranked.username,
         case when public.is_friend_or_me(ranked.user_id) then ranked.full_name end,
         ranked.avatar_path, ranked.total_xp, ranked.level, ranked.rnk
  from (
    select
      p.id as user_id,
      p.username,
      p.full_name,
      p.avatar_path,
      coalesce(p.total_xp, 0) as total_xp,
      floor(sqrt(greatest(coalesce(p.total_xp, 0), 0) / 100.0))::integer as level,
      rank() over (order by coalesce(p.total_xp, 0) desc) as rnk
    from public.profiles p
    where not exists (select 1 from public.hidden_users h where h.user_id = p.id)
      and case when friends_only then public.is_friend_or_me(p.id) else p.show_on_leaderboard end
  ) ranked
  where not exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = auth.uid() and b.blocked_id = ranked.user_id)
       or (b.blocker_id = ranked.user_id and b.blocked_id = auth.uid())
  )
  order by ranked.total_xp desc
  limit least(coalesce(limit_count, 50), 200);
$$;

create or replace function public.get_strength_leaderboard(limit_count integer default 50, friends_only boolean default false)
returns table (user_id uuid, username text, full_name text, avatar_path text, log_count bigint, rnk bigint)
language sql
security definer
set search_path = public
stable
as $$
  select ranked.user_id, ranked.username,
         case when public.is_friend_or_me(ranked.user_id) then ranked.full_name end,
         ranked.avatar_path, ranked.log_count, ranked.rnk
  from (
    select
      w.user_id,
      p.username,
      p.full_name,
      p.avatar_path,
      count(*) as log_count,
      rank() over (order by count(*) desc) as rnk
    from public.workouts w
    join public.profiles p on p.id = w.user_id
    where not exists (select 1 from public.hidden_users h where h.user_id = w.user_id)
      and case when friends_only then public.is_friend_or_me(w.user_id) else p.show_on_leaderboard end
    group by w.user_id, p.username, p.full_name, p.avatar_path
  ) ranked
  where not exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = auth.uid() and b.blocked_id = ranked.user_id)
       or (b.blocker_id = ranked.user_id and b.blocked_id = auth.uid())
  )
  order by ranked.log_count desc
  limit least(coalesce(limit_count, 50), 200);
$$;

create or replace function public.get_cardio_leaderboard(limit_count integer default 50, friends_only boolean default false)
returns table (user_id uuid, username text, full_name text, avatar_path text, log_count bigint, rnk bigint)
language sql
security definer
set search_path = public
stable
as $$
  select ranked.user_id, ranked.username,
         case when public.is_friend_or_me(ranked.user_id) then ranked.full_name end,
         ranked.avatar_path, ranked.log_count, ranked.rnk
  from (
    select
      c.user_id,
      p.username,
      p.full_name,
      p.avatar_path,
      count(*) as log_count,
      rank() over (order by count(*) desc) as rnk
    from public.cardio_logs c
    join public.profiles p on p.id = c.user_id
    where not exists (select 1 from public.hidden_users h where h.user_id = c.user_id)
      and case when friends_only then public.is_friend_or_me(c.user_id) else p.show_on_leaderboard end
    group by c.user_id, p.username, p.full_name, p.avatar_path
  ) ranked
  where not exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = auth.uid() and b.blocked_id = ranked.user_id)
       or (b.blocker_id = ranked.user_id and b.blocked_id = auth.uid())
  )
  order by ranked.log_count desc
  limit least(coalesce(limit_count, 50), 200);
$$;

create or replace function public.get_streak_leaderboard(limit_count integer default 50, friends_only boolean default false)
returns table (user_id uuid, username text, full_name text, avatar_path text, current_streak integer, rnk bigint)
language sql
security definer
set search_path = public
stable
as $$
  with logged_days as (
    select distinct w.user_id, (w.created_at at time zone coalesce(p.time_zone, 'UTC'))::date as log_date
    from public.workouts w
    join public.profiles p on p.id = w.user_id
  ),
  islands as (
    select
      user_id,
      log_date,
      log_date - (row_number() over (partition by user_id order by log_date))::integer as island
    from logged_days
  ),
  streaks as (
    select user_id, max(log_date) as streak_end, count(*)::integer as streak_len
    from islands
    group by user_id, island
  ),
  current_streaks as (
    select distinct on (s.user_id) s.user_id, s.streak_len as current_streak
    from streaks s
    join public.profiles p on p.id = s.user_id
    where s.streak_end >= (now() at time zone coalesce(p.time_zone, 'UTC'))::date - 1
    order by s.user_id, s.streak_end desc
  ),
  ranked as (
    select
      p.id as user_id,
      p.username,
      p.full_name,
      p.avatar_path,
      coalesce(cs.current_streak, 0) as current_streak,
      rank() over (order by coalesce(cs.current_streak, 0) desc) as rnk
    from public.profiles p
    left join current_streaks cs on cs.user_id = p.id
    where not exists (select 1 from public.hidden_users h where h.user_id = p.id)
      and case when friends_only then public.is_friend_or_me(p.id) else p.show_on_leaderboard end
  )
  select ranked.user_id, ranked.username,
         case when public.is_friend_or_me(ranked.user_id) then ranked.full_name end,
         ranked.avatar_path, ranked.current_streak, ranked.rnk
  from ranked
  where not exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = auth.uid() and b.blocked_id = ranked.user_id)
       or (b.blocker_id = ranked.user_id and b.blocked_id = auth.uid())
  )
  order by ranked.current_streak desc
  limit least(coalesce(limit_count, 50), 200);
$$;

-- =========================================================================
-- Your own rank
-- =========================================================================
create or replace function public.get_my_level_rank()
returns table (rnk bigint, total_xp integer, level integer)
language sql
security definer
set search_path = public
stable
as $$
  select ranked.rnk, ranked.total_xp, ranked.level
  from (
    select
      p.id,
      coalesce(p.total_xp, 0) as total_xp,
      floor(sqrt(greatest(coalesce(p.total_xp, 0), 0) / 100.0))::integer as level,
      rank() over (order by coalesce(p.total_xp, 0) desc) as rnk
    from public.profiles p
    where p.id = auth.uid()
       or (p.show_on_leaderboard
           and not exists (select 1 from public.hidden_users h where h.user_id = p.id))
  ) ranked
  where ranked.id = auth.uid();
$$;

create or replace function public.get_my_strength_rank()
returns table (rnk bigint, log_count bigint)
language sql
security definer
set search_path = public
stable
as $$
  select ranked.rnk, ranked.log_count
  from (
    select
      p.id,
      count(w.id) as log_count,
      rank() over (order by count(w.id) desc) as rnk
    from public.profiles p
    left join public.workouts w on w.user_id = p.id
    where p.id = auth.uid()
       or (p.show_on_leaderboard
           and not exists (select 1 from public.hidden_users h where h.user_id = p.id))
    group by p.id
  ) ranked
  where ranked.id = auth.uid();
$$;

create or replace function public.get_my_cardio_rank()
returns table (rnk bigint, log_count bigint)
language sql
security definer
set search_path = public
stable
as $$
  select ranked.rnk, ranked.log_count
  from (
    select
      p.id,
      count(c.id) as log_count,
      rank() over (order by count(c.id) desc) as rnk
    from public.profiles p
    left join public.cardio_logs c on c.user_id = p.id
    where p.id = auth.uid()
       or (p.show_on_leaderboard
           and not exists (select 1 from public.hidden_users h where h.user_id = p.id))
    group by p.id
  ) ranked
  where ranked.id = auth.uid();
$$;

create or replace function public.get_my_streak_rank()
returns table (rnk bigint, current_streak integer)
language sql
security definer
set search_path = public
stable
as $$
  with logged_days as (
    select distinct w.user_id, (w.created_at at time zone coalesce(p.time_zone, 'UTC'))::date as log_date
    from public.workouts w
    join public.profiles p on p.id = w.user_id
  ),
  islands as (
    select
      user_id,
      log_date,
      log_date - (row_number() over (partition by user_id order by log_date))::integer as island
    from logged_days
  ),
  streaks as (
    select user_id, max(log_date) as streak_end, count(*)::integer as streak_len
    from islands
    group by user_id, island
  ),
  current_streaks as (
    select distinct on (s.user_id) s.user_id, s.streak_len as current_streak
    from streaks s
    join public.profiles p on p.id = s.user_id
    where s.streak_end >= (now() at time zone coalesce(p.time_zone, 'UTC'))::date - 1
    order by s.user_id, s.streak_end desc
  ),
  ranked as (
    select
      p.id,
      coalesce(cs.current_streak, 0) as current_streak,
      rank() over (order by coalesce(cs.current_streak, 0) desc) as rnk
    from public.profiles p
    left join current_streaks cs on cs.user_id = p.id
    where p.id = auth.uid()
       or (p.show_on_leaderboard
           and not exists (select 1 from public.hidden_users h where h.user_id = p.id))
  )
  select ranked.rnk, ranked.current_streak
  from ranked
  where ranked.id = auth.uid();
$$;
