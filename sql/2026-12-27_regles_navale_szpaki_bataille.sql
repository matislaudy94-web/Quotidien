-- Quotidien — règles de trois jeux entre amis, à la demande du fondateur (27/12/2026).
--
--  1. BATAILLE NAVALE : celui qui touche (ou coule) un navire tire encore ; à l'eau, la main passe. Jusqu'ici, un tir
--     chacun. La suite des tirs ne suffit donc plus à savoir qui a tiré : la colonne « camps » le garde.
--  2. SZPAKI : une Dame prend UNE Dame, un Roi UN Roi, même s'il y en a deux au centre (le joueur choisit laquelle).
--  3. BATAILLE : les cartes gagnées ne sont plus jamais mélangées avant de passer sous le tas.
--
-- À jouer en dernier, après sql/2026-12-26_coup_de_crayon.sql. Se rejoue tel quel. Rejouer le fichier de la bataille
-- navale, de Szpaki, de la bataille, de la revanche, de Faux-semblant ou de Coup de crayon impose de rejouer celui-ci.
-- Les parties en cours continuent : ce qui est déjà joué ne change pas, la nouvelle règle vaut pour les coups suivants.
-- Retour arrière : rejouer les fichiers cités ci-dessus, dans l'ordre (la colonne « camps » peut rester).
begin;

do $$ begin
  if to_regprocedure('public._bn_vue_sans_rv(text, text)') is null or to_regprocedure('public._bn_relancer(text, text, int)') is null then
    raise exception 'Jouer d''abord sql/2026-12-24_revanche_acceptee.sql, puis ce fichier.';
  end if;
end $$;

-- ---------- 1. Bataille navale : on rejoue tant qu'on touche ----------
-- « camps » : un chiffre par tir (0 ou 1, le camp qui a tiré), puis un dernier : le camp qui doit tirer maintenant.
-- Toujours un caractère de plus que de tirs. Le camp 0 commence ; il est au siège « premier ».
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'bn_salons' and column_name = 'camps') then
    alter table public.bn_salons add column camps text not null default '0';
    -- Les parties commencées avant : un tir chacun, à tour de rôle.
    update public.bn_salons set camps = left(repeat('01', 101), length(tirs) / 2 + 1);
  end if;
end $$;

-- Les cases visées par un camp, dans l'ordre.
drop function if exists public._bn_cases(text, int);
create or replace function public._bn_cases(p_tirs text, p_camps text, p_camp int) returns int[]
language sql immutable set search_path to '' as $$
  select coalesce(array_agg(substr(p_tirs, 2 * k + 1, 1)::int + 10 * substr(p_tirs, 2 * k + 2, 1)::int order by k), '{}'::int[])
  from generate_series(0, length(p_tirs) / 2 - 1) k where substr(p_camps, k + 1, 1)::int = p_camp
$$;

-- Ce qu'un joueur voit du duel (la revanche s'y ajoute dans _bn_vue) : comme avant, avec « camps » en plus.
create or replace function public._bn_vue_sans_rv(p_code text, p_joueur text) returns jsonb
language plpgsql stable set search_path to '' as $$
declare s public.bn_salons; moi public.bn_membres; v_partie jsonb := null; v_camp int; v_mes jsonb; v_restes jsonb := null;
begin
  select * into s from public.bn_salons where code = p_code;
  if not found then return jsonb_build_object('existe', false); end if;
  select * into moi from public.bn_membres where salon = s.code and joueur = p_joueur;
  if s.partie > 0 and moi.joueur is not null then
    v_camp := (moi.siege + s.premier) % 2;
    if s.flottes[2 - moi.siege] is not null then v_mes := public._bn_subir(s.flottes[2 - moi.siege], public._bn_cases(s.tirs, s.camps, v_camp)); end if;
    -- Temps restant du camp 0 puis du camp 1, à l'instant de la réponse ; « tourne » : le chrono de celui qui doit tirer avance.
    if s.duree > 0 then
      select jsonb_agg(greatest(0, s.restes[(c + s.premier) % 2 + 1] - case when s.tour_depuis is not null and c = right(s.camps, 1)::int
          then extract(epoch from now() - s.tour_depuis) * 1000 else 0 end)::int order by c) into v_restes from generate_series(0, 1) c;
    end if;
    v_partie := jsonb_build_object('numero', s.partie, 'flotte', s.flottes[moi.siege + 1], 'adverse_pret', s.flottes[2 - moi.siege] is not null,
      'tirs', s.tirs, 'camps', s.camps, 'mon_camp', v_camp, 'res', coalesce(v_mes ->> 'res', ''), 'coules', coalesce(v_mes -> 'coules', '[]'::jsonb),
      'gagnant', (s.gagnant + s.premier) % 2, 'fin', s.fin, 'flotte_adverse', case when s.gagnant is not null then s.flottes[2 - moi.siege] end,
      'restes', v_restes, 'tourne', s.tour_depuis is not null);
  end if;
  return jsonb_build_object('existe', true, 'code', s.code, 'nom', s.nom, 'ouvert', s.expire_le > now(), 'max_membres', s.max_membres,
    'membre', moi.joueur is not null, 'hote', s.hote = p_joueur, 'duree', s.duree,
    'membres', (select jsonb_agg(jsonb_build_object('pseudo', m.pseudo, 'hote', m.siege = 0, 'moi', m.joueur = p_joueur, 'en_ligne', m.vu_le > now() - interval '12 seconds',
        'parties', m.parties, 'victoires', m.victoires, 'avatar', a.avatar) order by m.siege)
      from public.bn_membres m left join public.amis_profils a on a.joueur = m.joueur where m.salon = s.code),
    'partie', v_partie);
end $$;

-- Le chrono de celui qui doit tirer est-il à zéro ? Si oui, il perd.
create or replace function public._bn_temps(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.bn_salons; v_siege int;
begin
  select * into s from public.bn_salons where code = p_code and gagnant is null and tour_depuis + restes[(premier + right(camps, 1)::int) % 2 + 1] * interval '1 millisecond' <= now() for update;
  if not found then return; end if;
  v_siege := (s.premier + right(s.camps, 1)::int) % 2;
  update public.bn_salons set restes[v_siege + 1] = 0 where code = p_code;
  perform public._bn_finir(p_code, 1 - v_siege, 'temps');
end $$;

-- Tirer sur une case (0 à 99). p_n : nombre de tirs déjà faits, les deux camps réunis. Le chrono part quand chaque
-- camp a tiré au moins une fois.
create or replace function public.bn_tirer(p_code text, p_joueur text, p_partie int, p_n int, p_case int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bn_salons; m public.bn_membres; v_n int; v_camp int; v_tirs text; v_camps text; v_raison text; v_restes int[]; v_res jsonb;
begin
  perform public._bn_temps(upper(btrim(coalesce(p_code, ''))));
  select * into s from public.bn_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into m from public.bn_membres where salon = s.code and joueur = left(coalesce(p_joueur, ''), 24);
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  v_n := length(s.tirs) / 2; v_camp := (m.siege + s.premier) % 2;
  v_raison := case when s.expire_le <= now() then 'ferme' when s.partie = 0 or s.gagnant is not null then 'pas_de_partie'
    when p_partie is distinct from s.partie or p_n is distinct from v_n then 'retard' when s.flottes[1] is null or s.flottes[2] is null then 'placement'
    when right(s.camps, 1)::int <> v_camp then 'pas_ton_tour'
    when p_case is null or p_case not between 0 and 99 or p_case = any(public._bn_cases(s.tirs, s.camps, v_camp)) then 'case' end;
  if v_raison is not null then return jsonb_build_object('ok', false, 'raison', v_raison, 'salon', public._bn_vue(s.code, m.joueur)); end if;
  v_tirs := s.tirs || (p_case % 10)::text || (p_case / 10)::text;
  v_res := public._bn_subir(s.flottes[2 - m.siege], public._bn_cases(v_tirs, s.camps, v_camp));
  -- Touché ou coulé : le même camp tire encore. À l'eau : la main passe.
  v_camps := s.camps || case when right(v_res ->> 'res', 1) = 'e' then 1 - v_camp else v_camp end;
  v_restes := s.restes;
  if s.tour_depuis is not null then v_restes[m.siege + 1] := greatest(1, v_restes[m.siege + 1] - greatest(0, extract(epoch from now() - s.tour_depuis) * 1000)::int); end if;
  update public.bn_salons set tirs = v_tirs, camps = v_camps, restes = v_restes, tour_depuis = case when s.duree > 0 and position('0' in s.camps) > 0 and position('1' in s.camps) > 0 then now() end, expire_le = now() + interval '30 days' where code = s.code;
  update public.bn_membres set vu_le = now() where salon = s.code and joueur = m.joueur;
  if (v_res ->> 'perdu')::boolean then perform public._bn_finir(s.code, m.siege, null); end if;
  perform public._bn_prevenir(s.code, m.joueur);
  return jsonb_build_object('ok', true, 'salon', public._bn_vue(s.code, m.joueur));
end $$;

-- La partie suivante, une fois la revanche acceptée : comme avant, et « camps » repart à zéro. (La première partie d'un
-- duel commence avec la valeur par défaut de la colonne : bn_rejoindre ne change pas.)
create or replace function public._bn_relancer(p_code text, p_joueur text, p_partie int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bn_salons; v_j text := left(coalesce(p_joueur, ''), 24);
begin
  select * into s from public.bn_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found or not exists (select 1 from public.bn_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme', 'salon', public._bn_vue(s.code, v_j)); end if;
  if s.gagnant is not null and s.partie = p_partie then
    update public.bn_salons set partie = partie + 1, flottes = array[null, null]::text[], tirs = '', camps = '0', premier = 1 - premier, gagnant = null, fin = null,
      restes = array[duree * 1000, duree * 1000], tour_depuis = null, expire_le = now() + interval '30 days' where code = s.code;
    perform public._bn_prevenir(s.code, v_j);
  end if;
  return jsonb_build_object('ok', true, 'salon', public._bn_vue(s.code, v_j));
end $$;

-- La carte d'une conversation : à qui de tirer (le reste de la fonction, commune à tous les jeux, ne change pas).
do $patch$
declare d text; v_avant constant text := '(s.premier + length(s.tirs) / 2) % 2'; v_apres constant text := '(s.premier + right(s.camps, 1)::int) % 2';
begin
  select pg_catalog.pg_get_functiondef(p.oid) into strict d from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = '_conv_salon';
  if position(v_apres in d) > 0 and position(v_avant in d) = 0 then return; end if;   -- déjà fait
  if (length(d) - length(replace(d, v_avant, ''))) <> 2 * length(v_avant) then raise exception 'Règles : texte attendu absent de _conv_salon. Rejouer sql/2026-12-25_faux_semblant.sql et sql/2026-12-26_coup_de_crayon.sql, puis ce fichier.'; end if;
  execute replace(d, v_avant, v_apres);
end $patch$;

-- ---------- 2. Szpaki : une Dame prend une Dame, un Roi prend un Roi ----------
-- Les prises permises d'une carte, comme « options » dans szpaki.js (comparées par tests/test_szpaki_sql.js). Une ligne
-- par Dame (ou par Roi) du centre : le joueur choisit laquelle il prend. Le Valet et le 11 ne changent pas.
create or replace function public._sz_options(p_centre int[], p_carte int) returns setof int[]
language sql immutable set search_path to '' as $$
  with recursive n as (select c, c % 13 + 1 as v, row_number() over (order by c) as i from unnest(p_centre) c where c % 13 < 10),
  r(i, s, l) as (select 0::bigint, 0, '{}'::int[]
    union all select n.i, r.s + n.v, r.l || n.c from r join n on n.i > r.i and r.s + n.v <= 10 - p_carte % 13)
  select l from r where p_carte % 13 < 10 and s = 10 - p_carte % 13 and cardinality(l) > 0
  union all
  select x from (select array(select c from unnest(p_centre) c where c % 13 = 10 order by c) as x) v where p_carte % 13 = 10 and cardinality(x) > 0
  union all
  select x from (select array(select c from unnest(p_centre) c where c % 13 < 10 order by c) as x) v
    where p_carte % 13 = 10 and cardinality(x) > 0 and not exists (select 1 from unnest(p_centre) c where c % 13 = 10)
  union all
  select array[c] from unnest(p_centre) c where p_carte % 13 > 10 and c % 13 = p_carte % 13
$$;

-- ---------- 3. Bataille : plus aucun mélange ----------
-- Les cartes gagnées, dans l'ordre où elles passent sous le tas : celles que le gagnant vient de poser, puis les autres,
-- dans l'ordre où elles ont été posées ; un retournement sur trois, c'est l'inverse (rangées toujours pareil, certaines
-- parties tournent en rond sans fin). La même que « ramasser » dans bataille.js.
create or replace function public._bt_ramasser(p_pot int[], p_siennes int[], p_tours int) returns int[]
language sql immutable set search_path to '' as $$
  select coalesce(array_agg(c order by ((c = any(p_siennes)) = (p_tours % 3 <> 0)) desc, i), '{}'::int[]) from unnest(p_pot) with ordinality t(c, i)
$$;

-- La partie est-elle finie ? Comme avant ; le dernier joueur ramasse ce qui restait posé, sans mélange.
create or replace function public._bt_finir(p_code text, p_fin text) returns boolean
language plpgsql set search_path to '' as $$
declare s public.bt_salons; v_restants int[]; v_gagnant int; v_fin text := p_fin; v_max int;
begin
  select * into s from public.bt_salons where code = p_code;
  select coalesce(array_agg(siege order by siege), '{}'::int[]) into v_restants from public.bt_membres where salon = p_code and joue and not (siege = any(s.sortis));
  if cardinality(v_restants) = 1 then
    v_gagnant := v_restants[1];
    update public.bt_membres set tas = tas || s.pot where salon = p_code and siege = v_gagnant;
    update public.bt_salons set pot = '{}' where code = p_code;
  elsif cardinality(v_restants) = 0 then v_gagnant := -1; v_fin := 'nul';
  elsif s.tours >= 20000 then
    select max(cardinality(tas)) into v_max from public.bt_membres where salon = p_code and siege = any(v_restants);
    select case when count(*) = 1 then min(siege) else -1 end into v_gagnant from public.bt_membres where salon = p_code and siege = any(v_restants) and cardinality(tas) = v_max;
    v_fin := 'limite';
  else return false; end if;
  update public.bt_salons set gagnant = v_gagnant, fin = v_fin, lice = '{}', tour_fin = null where code = p_code;
  update public.bt_membres set parties = parties + 1, victoires = victoires + case when siege = v_gagnant then 1 else 0 end, pret = false where salon = p_code and joue;
  return true;
end $$;

-- Un retournement. Le même déroulé que « retourner » dans bataille.js.
create or replace function public._bt_pli(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.bt_salons; m public.bt_membres; v_bataille boolean; v_joueurs int[]; v_forfaits int[] := '{}'; v_joue jsonb := '[]'::jsonb; v_fortes int[] := '{}';
  v_pot int[]; v_lice int[]; v_sortis int[]; v_elimines int[] := '{}'; v_gagnant int := null; v_egalite boolean := false; v_reste int := 0; v_butin int := 0; v_max int := 0; v_carte int; v_cachee int; v_siennes int[] := '{}'; v_fin boolean; j int;
begin
  select * into s from public.bt_salons where code = p_code for update;
  if not found or s.partie = 0 or s.gagnant is not null then return; end if;
  v_bataille := cardinality(s.lice) > 0; v_pot := s.pot; v_lice := s.lice; v_sortis := s.sortis;
  v_joueurs := public._bt_attendus(p_code);
  if v_bataille then select coalesce(array_agg(x order by x), '{}'::int[]) into v_forfaits from unnest(s.lice) x where not (x = any(v_joueurs)); end if;
  if v_bataille and cardinality(v_joueurs) <= 1 then
    -- Bataille finie faute de cartes : le seul qui peut continuer ramasse ; s'il n'y a plus personne, les cartes restent en jeu.
    v_lice := '{}';
    if cardinality(v_joueurs) = 1 then v_gagnant := v_joueurs[1]; else v_reste := cardinality(v_pot); end if;
  else
    foreach j in array v_joueurs loop
      select * into m from public.bt_membres where salon = p_code and siege = j;
      if v_bataille and cardinality(m.tas) >= 2 then
        v_cachee := m.tas[1]; v_carte := m.tas[2]; v_pot := v_pot || v_cachee || v_carte;
        update public.bt_membres set tas = tas[3:] where salon = p_code and siege = j;
        v_joue := v_joue || jsonb_build_object('j', j, 'cachee', true, 'carte', v_carte);
      else
        v_cachee := null; v_carte := m.tas[1]; v_pot := v_pot || v_carte;
        update public.bt_membres set tas = tas[2:] where salon = p_code and siege = j;
        v_joue := v_joue || jsonb_build_object('j', j, 'cachee', false, 'carte', v_carte);
      end if;
      if public._bt_force(v_carte) > v_max then v_max := public._bt_force(v_carte); v_fortes := array[j]; v_siennes := array_remove(array[v_cachee, v_carte], null);
      elsif public._bt_force(v_carte) = v_max then v_fortes := v_fortes || j; end if;
    end loop;
    if cardinality(v_fortes) = 1 then v_gagnant := v_fortes[1]; v_lice := '{}';
    else v_egalite := true; v_lice := v_fortes; end if;
  end if;
  if v_gagnant is not null then
    v_butin := cardinality(v_pot);
    update public.bt_membres set tas = tas || public._bt_ramasser(v_pot, v_siennes, s.tours + 1) where salon = p_code and siege = v_gagnant;
    v_pot := '{}';
  end if;
  -- Plus de cartes, et plus rien à attendre d'une bataille : hors jeu.
  select coalesce(array_agg(siege order by siege), '{}'::int[]) into v_elimines from public.bt_membres
  where salon = p_code and joue and cardinality(tas) = 0 and not (siege = any(v_sortis)) and not (siege = any(v_lice));
  v_sortis := v_sortis || v_elimines;
  update public.bt_salons set coup = coup + 1, tours = tours + 1, batailles = batailles + case when v_egalite then 1 else 0 end, pot = v_pot, lice = v_lice, sortis = v_sortis,
    expire_le = now() + interval '30 days' where code = p_code;
  v_fin := public._bt_finir(p_code, 'cartes');
  update public.bt_salons set dernier = jsonb_build_object('coup', coup, 'bataille', v_bataille, 'joue', v_joue, 'forfaits', to_jsonb(v_forfaits), 'fortes', to_jsonb(v_fortes), 'egalite', v_egalite,
    'gagnant', v_gagnant, 'butin', v_butin, 'reste', v_reste, 'elimines', to_jsonb(v_elimines), 'fin', v_fin) where code = p_code;
  if not v_fin then perform public._bt_attendre(p_code); end if;
end $$;

drop function if exists public._bt_melanger(int[]);

-- Les fonctions internes ne s'appellent pas avec la clé publique ; celles du jeu, si.
revoke all on function public._bn_cases(text, text, int), public._bn_vue_sans_rv(text, text), public._bn_temps(text), public._bn_relancer(text, text, int),
  public._sz_options(int[], int), public._bt_ramasser(int[], int[], int), public._bt_finir(text, text), public._bt_pli(text), public._conv_salon(text, text, text) from public, anon, authenticated;
revoke all on function public.bn_tirer(text, text, int, int, int) from public, authenticated;
grant execute on function public.bn_tirer(text, text, int, int, int) to anon;

commit;
