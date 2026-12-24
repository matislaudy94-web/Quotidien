-- REVANCHE ACCEPTÉE (24/12/2026) : à la fin d'une partie entre amis, la suivante ne part plus toute seule. Un joueur la
-- propose, l'autre accepte ou refuse ; sans accord, pas de partie. Une seule règle pour neuf jeux :
--   la partie part quand tous les joueurs présents ont dit oui (et au moins deux, s'ils sont deux ou plus).
-- Duels : puissance (4), navale, dames, echecs (duels seulement). À plusieurs : yams, szpaki, bataille, chevaux, cartes (Ultimo).
-- Le Passe-couleur, le petit bac et le Défi avaient déjà leur « prêt ».
--
-- Le fichier n'a pas recopié les fonctions des jeux : il met les anciennes de côté, sous un nom interne, et pose les siennes
-- par-dessus, sous le même nom public (les téléphones qui ont encore l'ancienne page continuent de marcher) :
--   _p4_vue → _p4_vue_sans_rv   l'état du salon, auquel la nouvelle _p4_vue ajoute la clé « revanche » ;
--   p4_rejouer → _p4_relancer   ce qui lance vraiment la partie suivante, appelé seulement quand tout le monde est d'accord.
-- Se rejoue tel quel, y compris après avoir rejoué le fichier d'un jeu. À passer après ceux des neuf jeux.
begin;

create table if not exists public.revanches (
  jeu text not null,
  code text not null,
  partie bigint not null,                     -- la partie finie dont on propose la revanche : une autre partie, et la ligne ne vaut plus rien
  accords text[] not null default '{}',       -- identifiants des joueurs d'accord (ne sortent jamais) ; le premier a proposé
  refus text,                                 -- identifiant du dernier qui a dit non
  params jsonb,                               -- petits chevaux et Ultimo : réglages choisis par l'hôte (total, règles, noms des robots)
  maj timestamptz not null default now(),
  primary key (jeu, code)
);
alter table public.revanches enable row level security;
revoke all on public.revanches from public, anon, authenticated;

-- Met de côté la version d'origine de chaque fonction (celle qui ne parle pas de revanche).
do $$
declare v text[]; v_src text;
begin
  foreach v slice 1 in array array[
    ['_p4_vue', '_p4_vue_sans_rv', 'text, text'], ['_bn_vue', '_bn_vue_sans_rv', 'text, text'], ['_dm_vue', '_dm_vue_sans_rv', 'text, text'], ['_ec_vue', '_ec_vue_sans_rv', 'text, text, bigint'],
    ['_ym_vue', '_ym_vue_sans_rv', 'text, text'], ['_sz_vue', '_sz_vue_sans_rv', 'text, text'], ['_bt_vue', '_bt_vue_sans_rv', 'text, text'], ['_ch_vue', '_ch_vue_sans_rv', 'text, text'], ['_dc_vue_salon', '_dc_vue_salon_sans_rv', 'text, text, int'],
    ['p4_rejouer', '_p4_relancer', 'text, text, int'], ['bn_rejouer', '_bn_relancer', 'text, text, int'], ['dm_rejouer', '_dm_relancer', 'text, text, int'], ['ec_rejouer', '_ec_relancer', 'text, text, bigint'],
    ['ym_demarrer', '_ym_relancer', 'text, text, int'], ['sz_demarrer', '_sz_relancer', 'text, text, int'], ['bt_demarrer', '_bt_relancer', 'text, text, int'], ['c_lancer', '_ch_relancer', 'text, text, int, int, jsonb'], ['dc_lancer', '_dc_relancer', 'text, text, int, jsonb, jsonb']]
  loop
    select prosrc into v_src from pg_proc where oid = to_regprocedure(format('public.%I(%s)', v[1], v[3]));
    if v_src is not null and position('_rv_' in v_src) = 0 then
      execute format('drop function if exists public.%I(%s)', v[2], v[3]);
      execute format('alter function public.%I(%s) rename to %I', v[1], v[3], v[2]);
      execute format('revoke all on function public.%I(%s) from public, anon, authenticated', v[2], v[3]);
    end if;
  end loop;
end $$;

-- Où en est ce salon : {partie, finie, hote, params, membres: [{j, pseudo, ici}]} ; null s'il n'existe pas ou n'a pas de revanche.
create or replace function public._rv_salon(p_jeu text, p_code text) returns jsonb
language plpgsql stable set search_path to '' as $$
declare r jsonb; v_table text;
begin
  case p_jeu
    when 'puissance' then v_table := 'p4_membres'; select jsonb_build_object('partie', partie, 'finie', gagnant is not null, 'hote', hote) into r from public.p4_salons where code = p_code;
    when 'navale' then v_table := 'bn_membres'; select jsonb_build_object('partie', partie, 'finie', gagnant is not null, 'hote', hote) into r from public.bn_salons where code = p_code;
    when 'dames' then v_table := 'dm_membres'; select jsonb_build_object('partie', partie, 'finie', gagnant is not null, 'hote', hote) into r from public.dm_salons where code = p_code;
    when 'yams' then v_table := 'ym_membres'; select jsonb_build_object('partie', partie, 'finie', partie > 0 and gagnant is not null, 'hote', hote) into r from public.ym_salons where code = p_code;
    when 'szpaki' then v_table := 'sz_membres'; select jsonb_build_object('partie', partie, 'finie', partie > 0 and gagnant is not null, 'hote', hote) into r from public.sz_salons where code = p_code;
    when 'bataille' then v_table := 'bt_membres'; select jsonb_build_object('partie', partie, 'finie', partie > 0 and gagnant is not null, 'hote', hote) into r from public.bt_salons where code = p_code;
    when 'echecs' then v_table := 'echecs_membres'; select jsonb_build_object('partie', g.id, 'finie', g.gagnant is not null, 'hote', s.hote) into r
      from public.echecs_salons s join public.echecs_parties g on g.salon = s.code and g.tournoi = 0 and g.ronde = s.ronde where s.code = p_code and s.genre = 'duel';
    -- Réglages de la partie qui vient de finir : ils servent si personne n'en a choisi d'autres.
    when 'chevaux' then v_table := 'chevaux_membres'; select jsonb_build_object('partie', partie, 'finie', coalesce(jsonb_typeof(etat -> 'gagnant') <> 'null', false), 'hote', hote,
        'params', jsonb_build_object('total', jsonb_array_length(sieges), 'nb', etat -> 'nb', 'bots', (select coalesce(jsonb_agg(x -> 'pseudo'), '[]'::jsonb) from jsonb_array_elements(sieges) x where (x ->> 'bot')::boolean))) into r
      from public.chevaux_salons where code = p_code;
    when 'cartes' then v_table := 'cartes_membres'; select jsonb_build_object('partie', partie, 'finie', coalesce(jsonb_typeof(etat -> 'champion') <> 'null', false), 'hote', hote,
        'params', jsonb_build_object('total', jsonb_array_length(sieges), 'regles', etat -> 'regles', 'bots', (select coalesce(jsonb_agg(x -> 'pseudo'), '[]'::jsonb) from jsonb_array_elements(sieges) x where (x ->> 'bot')::boolean))) into r
      from public.cartes_salons where code = p_code;
    else return null;
  end case;
  if r is null then return null; end if;
  execute format('select $1 || jsonb_build_object(''membres'', coalesce(jsonb_agg(jsonb_build_object(''j'', joueur, ''pseudo'', pseudo, ''ici'', vu_le > now() - interval ''12 seconds'') order by pseudo), ''[]''::jsonb)) from public.%I where salon = $2', v_table)
    into r using r, p_code;
  return r;
end $$;

-- Tout le monde est-il d'accord ?
create or replace function public._rv_pret(p_salon jsonb, p_accords text[]) returns boolean
language sql immutable set search_path to '' as $$
  select count(*) filter (where m ->> 'j' = any(p_accords)) >= least(2, count(*)) and count(*) > 0
     and count(*) filter (where (m ->> 'ici')::boolean and not m ->> 'j' = any(p_accords)) = 0
  from jsonb_array_elements(p_salon -> 'membres') m
$$;

-- Ce que le téléphone affiche : null tant que personne n'a rien proposé, sinon
--   {moi: j'ai dit oui, qui: [pseudos d'accord, le premier a proposé], attend: [pseudos présents sans réponse], absents: [...],
--    refus: pseudo de celui qui a dit non, refus_moi, prete: tous d'accord mais pas encore partie (quelqu'un vient de sortir)}
create or replace function public._rv_vue(p_jeu text, p_code text, p_joueur text) returns jsonb
language plpgsql stable set search_path to '' as $$
declare rv public.revanches; s jsonb;
begin
  select * into rv from public.revanches where jeu = p_jeu and code = p_code;
  if not found then return null; end if;
  s := public._rv_salon(p_jeu, p_code);
  if s is null or not (s ->> 'finie')::boolean or (s ->> 'partie')::bigint <> rv.partie
     or not exists (select 1 from jsonb_array_elements(s -> 'membres') m where m ->> 'j' = p_joueur) then return null; end if;
  return (select jsonb_build_object('moi', p_joueur = any(rv.accords),
      'qui', coalesce(jsonb_agg(m -> 'pseudo' order by array_position(rv.accords, m ->> 'j')) filter (where m ->> 'j' = any(rv.accords)), '[]'::jsonb),
      'attend', coalesce(jsonb_agg(m -> 'pseudo') filter (where m ->> 'j' <> all(rv.accords) and (m ->> 'ici')::boolean), '[]'::jsonb),
      'absents', coalesce(jsonb_agg(m -> 'pseudo') filter (where m ->> 'j' <> all(rv.accords) and not (m ->> 'ici')::boolean), '[]'::jsonb),
      'refus', (jsonb_agg(m -> 'pseudo') filter (where m ->> 'j' = rv.refus)) -> 0, 'refus_moi', coalesce(rv.refus = p_joueur, false), 'prete', public._rv_pret(s, rv.accords))
    from jsonb_array_elements(s -> 'membres') m);
end $$;

create or replace function public._p4_vue(p_code text, p_joueur text) returns jsonb language sql stable set search_path to '' as $$ select public._p4_vue_sans_rv(p_code, p_joueur) || jsonb_build_object('revanche', public._rv_vue('puissance', p_code, p_joueur)) $$;
create or replace function public._bn_vue(p_code text, p_joueur text) returns jsonb language sql stable set search_path to '' as $$ select public._bn_vue_sans_rv(p_code, p_joueur) || jsonb_build_object('revanche', public._rv_vue('navale', p_code, p_joueur)) $$;
create or replace function public._dm_vue(p_code text, p_joueur text) returns jsonb language sql stable set search_path to '' as $$ select public._dm_vue_sans_rv(p_code, p_joueur) || jsonb_build_object('revanche', public._rv_vue('dames', p_code, p_joueur)) $$;
create or replace function public._ec_vue(p_code text, p_joueur text, p_partie bigint) returns jsonb language sql stable set search_path to '' as $$ select public._ec_vue_sans_rv(p_code, p_joueur, p_partie) || jsonb_build_object('revanche', public._rv_vue('echecs', p_code, p_joueur)) $$;
create or replace function public._ym_vue(p_code text, p_joueur text) returns jsonb language sql stable set search_path to '' as $$ select public._ym_vue_sans_rv(p_code, p_joueur) || jsonb_build_object('revanche', public._rv_vue('yams', p_code, p_joueur)) $$;
create or replace function public._sz_vue(p_code text, p_joueur text) returns jsonb language sql stable set search_path to '' as $$ select public._sz_vue_sans_rv(p_code, p_joueur) || jsonb_build_object('revanche', public._rv_vue('szpaki', p_code, p_joueur)) $$;
create or replace function public._bt_vue(p_code text, p_joueur text) returns jsonb language sql stable set search_path to '' as $$ select public._bt_vue_sans_rv(p_code, p_joueur) || jsonb_build_object('revanche', public._rv_vue('bataille', p_code, p_joueur)) $$;
create or replace function public._ch_vue(p_code text, p_joueur text) returns jsonb language sql stable set search_path to '' as $$ select public._ch_vue_sans_rv(p_code, p_joueur) || jsonb_build_object('revanche', public._rv_vue('chevaux', p_code, p_joueur)) $$;
create or replace function public._dc_vue_salon(p_code text, p_joueur text, p_vu int) returns jsonb language sql stable set search_path to '' as $$ select public._dc_vue_salon_sans_rv(p_code, p_joueur, p_vu) || jsonb_build_object('revanche', public._rv_vue('cartes', p_code, p_joueur)) $$;

-- L'état du salon, tel que le jeu le renvoie après chaque action.
create or replace function public._rv_etat(p_jeu text, p_code text, p_joueur text) returns jsonb
language sql stable set search_path to '' as $$
  select case p_jeu when 'puissance' then public._p4_vue(p_code, p_joueur) when 'navale' then public._bn_vue(p_code, p_joueur) when 'dames' then public._dm_vue(p_code, p_joueur)
    when 'echecs' then public._ec_vue(p_code, p_joueur, null) when 'yams' then public._ym_vue(p_code, p_joueur) when 'szpaki' then public._sz_vue(p_code, p_joueur) when 'bataille' then public._bt_vue(p_code, p_joueur) end
$$;

-- Répondre à la revanche. p_oui : vrai pour proposer ou accepter, faux pour refuser (ou retirer sa propre proposition).
-- p_partie : la partie finie que le joueur a sous les yeux ; si une autre est déjà lancée, rien ne se passe.
-- p_params : réglages de l'hôte (petits chevaux, Ultimo), ignorés s'ils viennent d'un autre.
create or replace function public.rv_repondre(p_jeu text, p_code text, p_joueur text, p_partie bigint, p_oui boolean, p_params jsonb default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s jsonb; rv public.revanches; p jsonb; r jsonb; v_hote text; v_neuf boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('revanche ' || coalesce(p_jeu, '') || v_code, 0));
  s := public._rv_salon(p_jeu, v_code);
  if s is null or not exists (select 1 from jsonb_array_elements(s -> 'membres') m where m ->> 'j' = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if not (s ->> 'finie')::boolean or (s ->> 'partie')::bigint is distinct from p_partie then
    return jsonb_build_object('ok', true, 'lancee', false, 'salon', public._rv_etat(p_jeu, v_code, v_j)); end if;
  delete from public.revanches where maj < now() - interval '60 days';
  select * into rv from public.revanches where jeu = p_jeu and code = v_code;
  if not found or rv.partie <> p_partie then rv := row(p_jeu, v_code, p_partie, '{}'::text[], null, null, now())::public.revanches; end if;
  if not coalesce(p_oui, false) then
    if v_j = any(rv.accords) then rv.accords := array_remove(rv.accords, v_j); else rv.accords := '{}'; rv.refus := v_j; end if;
  else
    v_neuf := cardinality(rv.accords) = 0;
    if not v_j = any(rv.accords) then rv.accords := rv.accords || v_j; end if;
    rv.refus := null;
    if v_j = s ->> 'hote' and jsonb_typeof(p_params) = 'object' and pg_column_size(p_params) < 4000 then
      -- L'hôte a changé les règles : les autres doivent les accepter à nouveau.
      if rv.params is not null and rv.params - 'bots' <> p_params - 'bots' then rv.accords := array[v_j]; end if;
      rv.params := p_params;
    end if;
  end if;
  insert into public.revanches values (rv.jeu, rv.code, rv.partie, rv.accords, rv.refus, rv.params, now())
    on conflict (jeu, code) do update set partie = excluded.partie, accords = excluded.accords, refus = excluded.refus, params = excluded.params, maj = now();
  if coalesce(p_oui, false) and public._rv_pret(s, rv.accords) then
    p := coalesce(rv.params, s -> 'params'); v_hote := s ->> 'hote';
    r := case p_jeu
      when 'puissance' then public._p4_relancer(v_code, v_j, p_partie::int) when 'navale' then public._bn_relancer(v_code, v_j, p_partie::int) when 'dames' then public._dm_relancer(v_code, v_j, p_partie::int)
      when 'echecs' then public._ec_relancer(v_code, v_j, p_partie) when 'yams' then public._ym_relancer(v_code, v_j, p_partie::int) when 'szpaki' then public._sz_relancer(v_code, v_j, p_partie::int) when 'bataille' then public._bt_relancer(v_code, v_j, p_partie::int)
      when 'chevaux' then public._ch_relancer(v_code, v_hote, least(9, coalesce((p ->> 'total')::numeric, 2))::int, least(9, coalesce((p ->> 'nb')::numeric, 2))::int, p -> 'bots')
      when 'cartes' then public._dc_relancer(v_code, v_hote, least(9, coalesce((p ->> 'total')::numeric, 2))::int, p -> 'regles', p -> 'bots') end;
    if (r ->> 'ok')::boolean then delete from public.revanches where jeu = p_jeu and code = v_code; end if;
    return r || jsonb_build_object('lancee', (r ->> 'ok')::boolean, 'salon', public._rv_etat(p_jeu, v_code, v_j));
  end if;
  -- Première proposition : l'ami qui a quitté le jeu reçoit une invitation (les mêmes règles que pour un coup joué).
  if v_neuf then
    case p_jeu when 'puissance' then perform public._p4_prevenir(v_code, v_j); when 'navale' then perform public._bn_prevenir(v_code, v_j); when 'dames' then perform public._dm_prevenir(v_code, v_j);
      when 'echecs' then perform public._ec_prevenir(v_code, v_j, m ->> 'j') from jsonb_array_elements(s -> 'membres') m where m ->> 'j' <> v_j;
      when 'yams' then perform public._ym_prevenir(v_code, v_j, true); when 'szpaki' then perform public._sz_prevenir(v_code, v_j, true); when 'bataille' then perform public._bt_prevenir(v_code, v_j); else null; end case;
  end if;
  return jsonb_build_object('ok', true, 'lancee', false, 'salon', public._rv_etat(p_jeu, v_code, v_j));
exception when invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('ok', false, 'raison', 'reglages');
end $$;

-- Les anciens noms : « rejouer » vaut désormais « je suis d'accord pour rejouer ».
create or replace function public.p4_rejouer(p_code text, p_joueur text, p_partie int) returns jsonb language sql security definer set search_path to '' as $$ select public.rv_repondre('puissance', p_code, p_joueur, p_partie, true) /* _rv_ */ $$;
create or replace function public.bn_rejouer(p_code text, p_joueur text, p_partie int) returns jsonb language sql security definer set search_path to '' as $$ select public.rv_repondre('navale', p_code, p_joueur, p_partie, true) /* _rv_ */ $$;
create or replace function public.dm_rejouer(p_code text, p_joueur text, p_partie int) returns jsonb language sql security definer set search_path to '' as $$ select public.rv_repondre('dames', p_code, p_joueur, p_partie, true) /* _rv_ */ $$;
create or replace function public.ec_rejouer(p_code text, p_joueur text, p_partie bigint) returns jsonb language sql security definer set search_path to '' as $$ select public.rv_repondre('echecs', p_code, p_joueur, p_partie, true) /* _rv_ */ $$;
create or replace function public.ym_demarrer(p_code text, p_joueur text, p_partie int) returns jsonb language sql security definer set search_path to '' as $$
  select case when coalesce(p_partie, 0) > 0 then public.rv_repondre('yams', p_code, p_joueur, p_partie, true) else public._ym_relancer(p_code, p_joueur, p_partie) end /* _rv_ */ $$;
create or replace function public.sz_demarrer(p_code text, p_joueur text, p_partie int) returns jsonb language sql security definer set search_path to '' as $$
  select case when coalesce(p_partie, 0) > 0 then public.rv_repondre('szpaki', p_code, p_joueur, p_partie, true) else public._sz_relancer(p_code, p_joueur, p_partie) end /* _rv_ */ $$;
create or replace function public.bt_demarrer(p_code text, p_joueur text, p_partie int) returns jsonb language sql security definer set search_path to '' as $$
  select case when coalesce(p_partie, 0) > 0 then public.rv_repondre('bataille', p_code, p_joueur, p_partie, true) else public._bt_relancer(p_code, p_joueur, p_partie) end /* _rv_ */ $$;
-- Petits chevaux et Ultimo : l'hôte lance la première partie comme avant ; après une partie finie, « Lancer » devient une proposition.
create or replace function public.c_lancer(p_code text, p_joueur text, p_total int, p_nb int, p_bots jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare s jsonb := public._rv_salon('chevaux', upper(btrim(coalesce(p_code, ''))));
begin
  if s is not null and (s ->> 'finie')::boolean and s ->> 'hote' = left(coalesce(p_joueur, ''), 24) then
    return public.rv_repondre('chevaux', p_code, p_joueur, (s ->> 'partie')::bigint, true, jsonb_build_object('total', p_total, 'nb', p_nb, 'bots', p_bots)); end if;
  return public._ch_relancer(p_code, p_joueur, p_total, p_nb, p_bots);
end $$;
create or replace function public.dc_lancer(p_code text, p_joueur text, p_total int, p_regles jsonb, p_bots jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare s jsonb := public._rv_salon('cartes', upper(btrim(coalesce(p_code, ''))));
begin
  if s is not null and (s ->> 'finie')::boolean and s ->> 'hote' = left(coalesce(p_joueur, ''), 24) then
    return public.rv_repondre('cartes', p_code, p_joueur, (s ->> 'partie')::bigint, true, jsonb_build_object('total', p_total, 'regles', p_regles, 'bots', p_bots)); end if;
  return public._dc_relancer(p_code, p_joueur, p_total, p_regles, p_bots);
end $$;

revoke all on function public._rv_salon(text, text), public._rv_pret(jsonb, text[]), public._rv_vue(text, text, text), public._rv_etat(text, text, text), public._p4_vue(text, text), public._bn_vue(text, text),
  public._dm_vue(text, text), public._ec_vue(text, text, bigint), public._ym_vue(text, text), public._sz_vue(text, text), public._bt_vue(text, text), public._ch_vue(text, text), public._dc_vue_salon(text, text, int) from public, anon, authenticated;
revoke all on function public.rv_repondre(text, text, text, bigint, boolean, jsonb), public.p4_rejouer(text, text, int), public.bn_rejouer(text, text, int), public.dm_rejouer(text, text, int), public.ec_rejouer(text, text, bigint),
  public.ym_demarrer(text, text, int), public.sz_demarrer(text, text, int), public.bt_demarrer(text, text, int), public.c_lancer(text, text, int, int, jsonb), public.dc_lancer(text, text, int, jsonb, jsonb) from public, authenticated;
grant execute on function public.rv_repondre(text, text, text, bigint, boolean, jsonb), public.p4_rejouer(text, text, int), public.bn_rejouer(text, text, int), public.dm_rejouer(text, text, int), public.ec_rejouer(text, text, bigint),
  public.ym_demarrer(text, text, int), public.sz_demarrer(text, text, int), public.bt_demarrer(text, text, int), public.c_lancer(text, text, int, int, jsonb), public.dc_lancer(text, text, int, jsonb, jsonb) to anon;

commit;
