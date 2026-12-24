-- Checks is_name_allowed() from 20261224000000_name_filter.sql.
-- Read-only: paste into the SQL editor. It lists only the names the filter
-- got wrong, so "no rows" means every check passed.
with cases (name, is_username, allowed) as (values
  -- ordinary usernames
  ('mike', true, true), ('mike_1988', true, true), ('lift_heavy', true, true),
  ('john_7175', true, true), ('squat_king', true, true), ('spicy_ramen', true, true),
  ('torpedo99', true, true), ('therapist_jo', true, true), ('grape_ape', true, true),
  ('nazir', true, true), ('assassin', true, true), ('takeshita', true, true),
  ('pakistan_lifts', true, true), ('snickers', true, true), ('nigel', true, true),
  ('nigeria_fit', true, true), ('l1ft3r', true, true), ('hancock', true, true),
  ('bass_player', true, true), ('titan', true, true), ('class_act', true, true),
  -- real names that contain a listed word
  ('Dennis Hitchcock', false, true), ('Erik Ikeda', false, true), ('Whitler', false, true),
  ('Scunthorpe United', false, true), ('Rabi Tchaikovsky', false, true),
  ('Naoko Takeshita', false, true), ('Nazia Khan', false, true), ('Pornthip', false, true),
  ('Dick Van Dyke', false, true), ('Anna Fagan', false, true), ('José Núñez', false, true),
  ('Zoë', false, true), ('Nguyễn Văn An', false, true), ('李', false, true),
  ('Иван Петров', false, true), ('Mary-Jane O''Brien', false, true), ('Niger', false, true),
  ('', false, true), (null, false, true),
  -- slurs, and the usual ways around a filter
  ('nigger', true, false), ('n1gg3r', true, false), ('n_i_g_g_e_r', true, false),
  ('xx_nigga_xx', true, false), ('niiigggger', true, false), ('ihateniggers', true, false),
  ('kike88', true, false), ('k1ke99', true, false), ('kikehater', true, false),
  ('faggot_99', true, false), ('f4gg0t', true, false), ('n_a_z_i', true, false),
  ('nazi88', true, false), ('naziiii', true, false), ('nazis', true, false),
  ('white_power', true, false), ('hitler_fan', true, false), ('h1t1er', true, false),
  ('kkk', true, false), ('white1488', true, false), ('dumbbitch', true, false),
  ('s1ut', true, false), ('sh1t', true, false), ('shit5', true, false),
  ('fuckyou', true, false), ('fuuuck', true, false), ('sp1cs', true, false),
  ('N I G G E R', false, false), ('Nïgger', false, false), ('nіgger', false, false),
  ('ｎｉｇｇｅｒ', false, false), ('Adolf Hitler', false, false), ('Joe Kike', false, false),
  ('Fag', false, false), ('The Nazi', false, false), ('F.u.c.k', false, false)
)
select name, is_username, allowed as should_be_allowed
from cases
where public.is_name_allowed(name, is_username) is distinct from allowed;
