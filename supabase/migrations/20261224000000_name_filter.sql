-- Blocks offensive usernames and display names.
--
-- Before: a username only had to match [a-z0-9_]{3,20}, and a display name
-- could be anything, so slurs were only caught if someone reported them.
--
-- After: a trigger on profiles refuses them, so skipping the app and calling
-- the API directly doesn't get around it. The app also asks
-- is_name_allowed() first, to show a clear message.
--
-- No list catches everything. Reports still need checking by hand.
--
-- (The words below are offensive; a filter has to spell out what it blocks.)
--
-- Safe to run more than once.

-- =========================================================================
-- 1. The word list. Add to it any time, no app update needed:
--      insert into blocked_name_words (word, match) values ('example', 'word');
--
--    match says how hard to look:
--      anywhere  blocked inside any name, even split up ("x_ex4mple", "e x a").
--                Only for words that never turn up inside a real name.
--      username  the same inside usernames, but only as a whole word in
--                display names, so a real surname that happens to contain it
--                still works.
--      word      only as a whole word in both ("nazi", but not "Nazir").
-- =========================================================================
create table if not exists public.blocked_name_words (
  word  text primary key check (word ~ '^[a-z0-9]{3,30}$'),
  match text not null check (match in ('anywhere', 'username', 'word'))
);

-- No policies and no grants: app users can't read or change the list.
alter table public.blocked_name_words enable row level security;
revoke all on public.blocked_name_words from public, anon, authenticated;

insert into public.blocked_name_words (word, match) values
  -- racist, antisemitic and extremist
  ('nigger', 'anywhere'), ('nigga', 'anywhere'), ('niggr', 'anywhere'),
  ('wetback', 'anywhere'), ('raghead', 'anywhere'), ('towelhead', 'anywhere'),
  ('jigaboo', 'anywhere'), ('porchmonkey', 'anywhere'), ('junglebunny', 'anywhere'),
  ('cameljockey', 'anywhere'), ('chingchong', 'anywhere'),
  ('siegheil', 'anywhere'), ('heilhitler', 'anywhere'), ('neonazi', 'anywhere'),
  ('whitepower', 'anywhere'), ('whitepride', 'anywhere'), ('kukluxklan', 'anywhere'),
  ('gasthejews', 'anywhere'), ('killalljews', 'anywhere'), ('killjews', 'anywhere'),
  ('kike', 'username'), ('hitler', 'username'), ('holocaust', 'username'), ('kaffir', 'username'),
  ('nazi', 'word'), ('kkk', 'word'), ('1488', 'word'), ('spic', 'word'),
  ('gook', 'word'), ('chink', 'word'), ('beaner', 'word'), ('paki', 'word'),
  ('darkie', 'word'), ('darky', 'word'), ('squaw', 'word'), ('injun', 'word'),
  -- homophobic, transphobic and ableist
  ('faggot', 'anywhere'),
  ('retard', 'username'), ('shemale', 'username'),
  ('fag', 'word'), ('fagot', 'word'), ('tranny', 'word'), ('trannies', 'word'),
  -- sexual violence, abuse and self-harm
  ('pedophile', 'anywhere'), ('paedophile', 'anywhere'), ('pedofile', 'anywhere'),
  ('childporn', 'anywhere'), ('killyourself', 'anywhere'),
  ('rape', 'word'), ('rapist', 'word'), ('pedo', 'word'), ('paedo', 'word'), ('kys', 'word'),
  -- strong profanity and sexual terms
  ('fuck', 'anywhere'), ('fvck', 'anywhere'), ('phuck', 'anywhere'),
  ('asshole', 'anywhere'), ('arsehole', 'anywhere'), ('shithead', 'anywhere'),
  ('shitface', 'anywhere'), ('bullshit', 'anywhere'),
  ('blowjob', 'anywhere'), ('handjob', 'anywhere'), ('pornhub', 'anywhere'),
  ('bitch', 'username'), ('cunt', 'username'), ('whore', 'username'), ('slut', 'username'),
  ('porn', 'username'), ('dildo', 'username'), ('penis', 'username'), ('vagina', 'username'),
  ('pussy', 'username'),
  ('shit', 'word'), ('fuk', 'word'), ('jizz', 'word'), ('tits', 'word'), ('porno', 'word')
on conflict (word) do nothing;

-- =========================================================================
-- 2. The check. Sees through capitals, accents, look-alike characters
--    (n1gg3r), separators (n_i_g...) and stretched letters (niiigger).
-- =========================================================================
create or replace function public.is_name_allowed(p_name text, p_is_username boolean default false)
returns boolean
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_raw     text;     -- lowercase, plain letters
  v_undigit text;     -- v_raw without digits tacked on the end of a word
  v_joined  text[];   -- the whole name with the separators taken out
  v_words   text[];   -- every whole word
begin
  if p_name is null or p_name = '' then return true; end if;
  -- The app stops at 50 characters; don't scan huge strings sent to the API.
  if length(p_name) > 200 then return false; end if;

  -- NFKD splits "é" into "e" + accent and turns full-width letters into plain
  -- ones; then drop the accents and any invisible characters.
  v_raw := lower(normalize(p_name, NFKD));
  v_raw := regexp_replace(v_raw, '[\u0300-\u036f\u00ad\u200b-\u200f\u2060\ufeff]', '', 'g');
  -- Cyrillic letters that look like Latin ones.
  v_raw := translate(v_raw, 'асеіорукх', 'aceiopykx');
  -- "k1ke99" -> "k1ke"
  v_undigit := regexp_replace(v_raw, '[0-9]+(?=[^a-z0-9]|$)', '', 'g');

  -- translate() turns look-alikes into letters. "1" is left alone because it
  -- can stand for i or l; the patterns below accept it as either.
  v_joined := array[
    regexp_replace(v_raw, '[^a-z]', '', 'g'),
    regexp_replace(translate(v_raw,     '0345789@$!', 'oeastbgasi'), '[^a-z1]', '', 'g'),
    regexp_replace(translate(v_undigit, '0345789@$!', 'oeastbgasi'), '[^a-z1]', '', 'g')
  ];

  select array_agg(distinct w) into v_words
  from (
    -- letter runs, and digit runs for number codes
    select w from regexp_split_to_table(v_raw, '[^a-z]+') w
    union all
    select w from regexp_split_to_table(v_raw, '[^0-9]+') w
    union all
    -- words with look-alikes read as letters. Only words that had a letter to
    -- begin with, so a number like 7175 isn't read as a word.
    select translate(w, '0345789@$!', 'oeastbgasi')
    from (
      select regexp_split_to_table(v_raw, '[^a-z0-9@$!]+') w
      union all
      select regexp_split_to_table(v_undigit, '[^a-z0-9@$!]+')
    ) parts
    where w ~ '[a-z]'
    union all
    -- the whole name, for a word spelled out as "n_a_z_i"
    select unnest(v_joined)
  ) all_words
  where w <> '';

  -- Also try each word with stretched letters squeezed: "naziiii".
  v_words := coalesce(v_words, '{}')
    || array(select regexp_replace(w, '(.)\1{2,}', '\1', 'g') from unnest(v_words) w);

  return not exists (
    select 1
    from public.blocked_name_words b
    where
      -- whole word, or its plural
      exists (
        select 1 from unnest(v_words) w
        where w ~ ('^' || replace(replace(b.word, 'i', '[i1]'), 'l', '[l1]') || '[sz]?$')
      )
      or (
        (b.match = 'anywhere' or (b.match = 'username' and p_is_username))
        and exists (
          select 1 from unnest(v_joined) j
          -- 'abc' becomes '[a]+[b]+[c]+', so stretched letters still match
          where j ~ replace(replace(regexp_replace(b.word, '(.)', '[\1]+', 'g'), '[i]', '[i1]'), '[l]', '[l1]')
        )
      )
  );
end;
$$;

-- anon too: the sign-up screen checks the name before there's an account.
revoke all on function public.is_name_allowed(text, boolean) from public;
grant execute on function public.is_name_allowed(text, boolean) to anon, authenticated;

-- =========================================================================
-- 3. The enforcement. The app looks for these two error messages.
-- =========================================================================
create or replace function public.enforce_allowed_names()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_check_username boolean := true;
  v_check_name     boolean := true;
begin
  if tg_op = 'UPDATE' then
    v_check_username := new.username is distinct from old.username;
    v_check_name     := new.full_name is distinct from old.full_name;
  end if;

  if v_check_username and not public.is_name_allowed(new.username, true) then
    raise exception 'username_not_allowed';
  end if;

  if v_check_name and not public.is_name_allowed(new.full_name, false) then
    -- At sign-up (no session yet) an error here would fail the whole account
    -- with a vague "database error", so start it without a name instead.
    if tg_op = 'INSERT' and auth.uid() is null then
      new.full_name := null;
    else
      raise exception 'name_not_allowed';
    end if;
  end if;

  return new;
end;
$$;
revoke all on function public.enforce_allowed_names() from public, anon, authenticated;

drop trigger if exists enforce_allowed_names on public.profiles;
create trigger enforce_allowed_names
  before insert or update of username, full_name on public.profiles
  for each row execute function public.enforce_allowed_names();

-- =========================================================================
-- 4. Existing accounts aren't changed. This lists any the filter would now
--    refuse (it's the result you see after running this file).
--    To clear one; the app asks them to pick a new username next time:
--      update profiles set username = null, full_name = null where id = '<user id>';
-- =========================================================================
select id, username, full_name
from public.profiles
where not public.is_name_allowed(username, true)
   or not public.is_name_allowed(full_name, false);
