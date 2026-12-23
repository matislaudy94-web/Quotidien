-- Quotidien — mini-jeu « Dames » entre amis (23/12/2026).
--
-- Un duel (code de 6 caractères) : deux joueurs, une partie après l'autre. Elle commence dès que le second arrive.
-- Règles du jeu de dames joué en France (dames internationales), les mêmes que dames.js (comparées par
-- tests/test_dames_sql.js) : damier de 10 × 10, 20 pions chacun, les blancs commencent ; le pion avance d'une case et
-- prend aussi vers l'arrière ; la dame se déplace et prend à distance ; prendre est obligatoire, et il faut prendre le
-- plus de pièces possible ; les pièces prises ne quittent le damier qu'à la fin de la rafle ; un pion ne devient dame que
-- s'il FINIT son coup sur la dernière rangée. Qui n'a plus de pièce ou plus de coup perd. Nulles : même position trois
-- fois ; 25 coups chacun sans prise ni coup de pion ; une dame seule contre trois pièces dont une dame, 16 coups chacun ;
-- contre deux pièces ou une seule, dont une dame, 5 coups chacun ; ou d'un commun accord (dm_nulle).
-- Le serveur vérifie chaque coup : à qui le tour, et le coup fait partie des coups permis (_dm_coups).
-- Contre le robot, tout se passe dans le navigateur : rien ici.
-- Une case : son numéro officiel, de 1 (en haut à gauche, côté noir) à 50. Une position : 50 lettres, une par case
-- (« . » vide, « b » pion blanc, « B » dame blanche, « n » pion noir, « N » dame noire). Un coup : les cases où la pièce
-- se pose, deux chiffres chacune, départ compris (« 3228 », rafle « 28190817 »). Une partie : ses coups séparés par un
-- espace. Camp 0 : les blancs.
-- Temps, choisi à la création du duel : sans chrono (chacun joue quand il veut, la partie attend 30 jours), ou 3, 5, 10
-- ou 15 minutes par joueur pour toute la partie. Le chrono d'un joueur ne tourne que pendant son tour, et seulement
-- après le premier coup de chacun. À zéro, il perd. C'est le serveur qui compte (_dm_temps, à chaque appel).
-- Siège 0 : celui qui a créé le duel ; siège 1 : son adversaire. « premier » : le siège qui a les blancs dans la partie
-- en cours, tiré au sort à la première, puis à tour de rôle.
-- Quand un joueur rejoint, joue, propose la nulle ou relance et que son ami n'est pas sur le duel, l'ami reçoit une
-- invitation (bandeau).
--
-- Quatre fonctions existantes apprennent le jeu « dames » : _conv_salon et _conv_bilan (carte et résultats dans une
-- conversation), am_inviter, _amis_bloquer (un blocage ferme les duels entre les deux). Leur version de référence est
-- DÉSORMAIS ICI : rejouer sql/2026-12-21_amis_petits_chevaux.sql, sql/2026-12-22_conversations.sql,
-- sql/2026-12-22_puissance4.sql, sql/2026-12-22_derniere_carte.sql, sql/2026-12-22_echecs.sql ou
-- sql/2026-12-22_bataille_navale.sql impose de rejouer ce fichier ensuite. Les branches des autres jeux sont recopiées
-- telles quelles de sql/2026-12-22_bataille_navale.sql (appliqué avant celui-ci).
-- GARDE-FOU : ces quatre fonctions sont réécrites en entier par chaque nouveau jeu. Si la base connaît déjà un jeu que
-- ce fichier ne connaît pas (ajouté entre-temps par un autre fichier), ce fichier s'arrête sans rien changer, au lieu
-- d'effacer ce jeu des invitations et des conversations : il faut alors reporter ici les lignes de ce jeu.
-- Il peut être rejoué tel quel.
-- Tables illisibles avec la clé publique : tout passe par les fonctions dm_*. L'identifiant d'un joueur ne sort jamais.
-- Retour arrière : remettre les quatre fonctions d'avant (sql/2026-12-22_bataille_navale.sql), supprimer dm_* et _dm_*,
-- les lignes « dames » de conv_messages et amis_invitations, remettre les contraintes « jeu », puis supprimer les
-- tables dm_*. Reproduit par tests/dames_base.js.

begin;

-- Garde-fou : aucun jeu inconnu de ce fichier dans la base (voir plus haut).
do $$
declare v_def text; v_inconnus text;
begin
  for v_def in select pg_catalog.pg_get_constraintdef(c.oid) from pg_catalog.pg_constraint c where c.conname in ('amis_invitations_jeu_check', 'conv_messages_jeu_check') loop
    select string_agg(m[1], ', ') into v_inconnus from regexp_matches(v_def, '''([a-z0-9_]+)''', 'g') m where m[1] not in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames');
    if v_inconnus is not null then
      raise exception 'Dames : la base connaît un jeu que ce fichier ne connaît pas (%). Reporter ce jeu dans _conv_salon, _conv_bilan, am_inviter, _amis_bloquer et les deux contraintes « jeu » de ce fichier avant de le rejouer.', v_inconnus;
    end if;
  end loop;
end $$;

create table if not exists public.dm_salons (
  code text primary key,
  nom text not null,
  hote text not null,
  max_membres int not null default 2,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '30 days',
  partie int not null default 0,             -- numéro de la partie ; 0 : l'adversaire n'est pas encore là
  coups text not null default '',            -- les coups joués, séparés par un espace
  n int not null default 0,                  -- leur nombre
  premier int not null default 0,            -- siège qui a les blancs dans cette partie
  gagnant int,                               -- siège du vainqueur, 2 : partie nulle, null : partie en cours
  fin text,                                  -- 'prise', 'bloque', 'repetition', '25coups', '16coups', '5coups', 'accord', 'abandon' ou 'temps'
  nulle_par int,                             -- siège qui propose la nulle ; null : personne
  nulle_n int[] not null default '{-9,-9}',  -- nombre de coups joués quand chaque siège a proposé la nulle pour la dernière fois
  duree int not null default 0,              -- secondes par joueur ; 0 : sans chrono
  restes int[] not null default '{0,0}',     -- millisecondes restantes du siège 0, puis du siège 1
  tour_depuis timestamptz                    -- le chrono de celui qui doit jouer tourne depuis ; null : arrêté
);
create table if not exists public.dm_membres (
  salon text not null references public.dm_salons(code) on delete cascade,
  joueur text not null,
  siege int not null check (siege in (0, 1)),
  pseudo text not null,
  vu_le timestamptz not null default now(),
  parties int not null default 0,
  victoires int not null default 0,
  primary key (salon, joueur),
  unique (salon, siege)
);
create index if not exists dm_membres_joueur on public.dm_membres (joueur);
create index if not exists dm_salons_hote on public.dm_salons (hote, cree_le);
alter table public.dm_salons enable row level security;
alter table public.dm_membres enable row level security;
revoke all on public.dm_salons, public.dm_membres from anon, authenticated;

alter table public.amis_invitations drop constraint if exists amis_invitations_jeu_check;
alter table public.amis_invitations add constraint amis_invitations_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames'));
alter table public.conv_messages drop constraint if exists conv_messages_jeu_check;
alter table public.conv_messages add constraint conv_messages_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames'));

-- ---------- Règles ----------
-- La case (1 à 50) d'une ligne et d'une colonne du damier (0 à 9, la ligne 0 en haut) ; null hors du damier.
-- La case x est en ligne (x - 1) / 5, colonne 2 * ((x - 1) % 5), plus 1 sur les lignes paires.
create or replace function public._dm_case(p_l int, p_c int) returns int
language sql immutable set search_path to '' as $$
  select case when p_l between 0 and 9 and p_c between 0 and 9 then p_l * 5 + p_c / 2 + 1 end
$$;

-- Les rafles d'une pièce arrivée en p_x (sa case de départ est déjà vidée dans p_pos), chacune menée jusqu'au bout.
-- p_pris : les cases des pièces déjà prises pendant ce coup. Elles restent sur le damier : on ne les saute pas deux
-- fois, et elles barrent le passage. p_chemin : les cases où la pièce s'est posée jusqu'ici.
create or replace function public._dm_prises(p_pos text, p_x int, p_dame boolean, p_camp int, p_pris int[], p_chemin text) returns text[]
language plpgsql immutable set search_path to '' as $$
declare l int := (p_x - 1) / 5; c int; d int[]; k int; y int; z int; v_p text; r text[] := '{}';
begin
  c := 2 * ((p_x - 1) % 5) + case when l % 2 = 0 then 1 else 0 end;
  foreach d slice 1 in array array[[-1, -1], [-1, 1], [1, -1], [1, 1]] loop
    k := 1; y := public._dm_case(l + d[1], c + d[2]);
    if p_dame then
      while y is not null and substr(p_pos, y, 1) = '.' loop k := k + 1; y := public._dm_case(l + k * d[1], c + k * d[2]); end loop;
    end if;
    continue when y is null;
    v_p := substr(p_pos, y, 1);
    continue when v_p = '.' or (v_p in ('b', 'B')) = (p_camp = 0) or y = any(p_pris);
    loop
      k := k + 1; z := public._dm_case(l + k * d[1], c + k * d[2]);
      exit when z is null or substr(p_pos, z, 1) <> '.';
      r := r || public._dm_prises(p_pos, z, p_dame, p_camp, p_pris || y, p_chemin || lpad(z::text, 2, '0'));
      exit when not p_dame;
    end loop;
  end loop;
  if cardinality(r) = 0 and cardinality(p_pris) > 0 then return array[p_chemin]; end if;
  return r;
end $$;

-- Les coups permis d'un camp dans une position, triés : les rafles les plus longues s'il y a une prise, sinon les
-- déplacements. Aucun coup : le camp a perdu.
create or replace function public._dm_coups(p_pos text, p_camp int) returns text[]
language plpgsql immutable set search_path to '' as $$
declare x int; y int; l int; c int; k int; d int[]; v_p text; r text[] := '{}'; v_max int;
begin
  for x in 1 .. 50 loop
    v_p := substr(p_pos, x, 1);
    continue when v_p = '.' or (v_p in ('b', 'B')) <> (p_camp = 0);
    r := r || public._dm_prises(overlay(p_pos placing '.' from x for 1), x, v_p in ('B', 'N'), p_camp, '{}'::int[], lpad(x::text, 2, '0'));
  end loop;
  if cardinality(r) > 0 then
    select max(length(m)) into v_max from unnest(r) m;
    return array(select m from unnest(r) m where length(m) = v_max order by m);
  end if;
  for x in 1 .. 50 loop
    v_p := substr(p_pos, x, 1);
    continue when v_p = '.' or (v_p in ('b', 'B')) <> (p_camp = 0);
    l := (x - 1) / 5; c := 2 * ((x - 1) % 5) + case when l % 2 = 0 then 1 else 0 end;
    foreach d slice 1 in array array[[-1, -1], [-1, 1], [1, -1], [1, 1]] loop
      -- Un pion n'avance que vers le camp d'en face : les blancs montent, les noirs descendent.
      continue when v_p in ('b', 'n') and (d[1] = -1) <> (p_camp = 0);
      k := 1;
      loop
        y := public._dm_case(l + k * d[1], c + k * d[2]);
        exit when y is null or substr(p_pos, y, 1) <> '.';
        r := r || (lpad(x::text, 2, '0') || lpad(y::text, 2, '0'));
        exit when v_p in ('b', 'n'); k := k + 1;
      end loop;
    end loop;
  end loop;
  return array(select m from unnest(r) m order by m);
end $$;

-- La position après un coup (déjà reconnu permis) : la pièce va au bout de son chemin, les pièces sautées sont ôtées,
-- le pion arrivé sur la dernière rangée devient dame.
create or replace function public._dm_poser(p_pos text, p_coup text) returns text
language plpgsql immutable set search_path to '' as $$
declare v_pos text; a int := substr(p_coup, 1, 2)::int; b int; la int; ca int; lb int; cb int; i int; k int; y int; v_p text := substr(p_pos, a, 1);
begin
  v_pos := overlay(p_pos placing '.' from a for 1);
  for i in 2 .. length(p_coup) / 2 loop
    b := substr(p_coup, 2 * i - 1, 2)::int;
    la := (a - 1) / 5; ca := 2 * ((a - 1) % 5) + case when la % 2 = 0 then 1 else 0 end;
    lb := (b - 1) / 5; cb := 2 * ((b - 1) % 5) + case when lb % 2 = 0 then 1 else 0 end;
    for k in 1 .. abs(lb - la) - 1 loop
      y := public._dm_case(la + k * sign(lb - la)::int, ca + k * sign(cb - ca)::int);
      if substr(v_pos, y, 1) <> '.' then v_pos := overlay(v_pos placing '.' from y for 1); end if;
    end loop;
    a := b;
  end loop;
  if v_p = 'b' and a <= 5 then v_p := 'B'; elsif v_p = 'n' and a >= 46 then v_p := 'N'; end if;
  return overlay(v_pos placing v_p from a for 1);
end $$;

-- Fin de partie à peu de pièces : 16 (une dame seule contre trois pièces dont une dame), 5 (contre deux pièces ou une
-- seule, dont une dame), sinon 0.
create or replace function public._dm_finale(p_pos text) returns int
language plpgsql immutable set search_path to '' as $$
declare nb int[] := array[length(regexp_replace(p_pos, '[^bB]', '', 'g')), length(regexp_replace(p_pos, '[^nN]', '', 'g'))];
  dames int[] := array[length(regexp_replace(p_pos, '[^B]', '', 'g')), length(regexp_replace(p_pos, '[^N]', '', 'g'))]; c int;
begin
  for c in 1 .. 2 loop
    if nb[c] = 1 and dames[c] = 1 and dames[3 - c] >= 1 and nb[3 - c] <= 3 then return case when nb[3 - c] = 3 then 16 else 5 end; end if;
  end loop;
  return 0;
end $$;

-- Où en est une partie : « pos » (la position), « camp » (qui doit jouer), « n » (coups joués), « coups » (les coups
-- permis), « gagnant » (0 ou 1 : ce camp gagne ; 2 : nulle ; null : elle continue) et « fin » (la raison).
-- Les coups de p_coups ont déjà été vérifiés un par un : ils sont rejoués sans contrôle.
-- p_depuis (tests) : une position de départ, 50 lettres puis le camp qui doit jouer ; sans lui, le départ habituel.
create or replace function public._dm_lire(p_coups text, p_depuis text default null) returns jsonb
language plpgsql immutable set search_path to '' as $$
declare v_pos text := coalesce(left(p_depuis, 50), repeat('n', 20) || repeat('.', 10) || repeat('b', 20)); v_camp int := coalesce(substr(p_depuis, 51, 1)::int, 0);
  v_liste text[] := case when coalesce(p_coups, '') = '' then '{}'::text[] else string_to_array(p_coups, ' ') end; v_cles text[]; v_calme int := 0; v_cfg int; v_cfgn int := 0;
  m text; v_suite text; v_irreversible boolean; v_f int; v_permis text[]; v_gagnant int; v_fin text;
begin
  v_cles := array[v_pos || v_camp]; v_cfg := public._dm_finale(v_pos);
  foreach m in array v_liste loop
    v_suite := public._dm_poser(v_pos, m);
    -- Coup de pion, ou prise (une pièce de moins) : la position ne reviendra plus.
    v_irreversible := substr(v_pos, substr(m, 1, 2)::int, 1) in ('b', 'n') or length(replace(v_suite, '.', '')) < length(replace(v_pos, '.', ''));
    v_pos := v_suite; v_camp := 1 - v_camp;
    if v_irreversible then v_calme := 0; v_cles := '{}'; else v_calme := v_calme + 1; end if;
    v_cles := v_cles || (v_pos || v_camp);
    v_f := public._dm_finale(v_pos);
    if v_f <> v_cfg then v_cfg := v_f; v_cfgn := 0; else v_cfgn := v_cfgn + 1; end if;
  end loop;
  v_permis := public._dm_coups(v_pos, v_camp);
  if cardinality(v_permis) = 0 then
    v_gagnant := 1 - v_camp; v_fin := case when v_pos ~ (case when v_camp = 0 then '[bB]' else '[nN]' end) then 'bloque' else 'prise' end;
  elsif (select count(*) from unnest(v_cles) k where k = v_pos || v_camp) >= 3 then v_gagnant := 2; v_fin := 'repetition';
  elsif v_calme >= 50 then v_gagnant := 2; v_fin := '25coups';
  elsif v_cfg = 16 and v_cfgn >= 32 then v_gagnant := 2; v_fin := '16coups';
  elsif v_cfg = 5 and v_cfgn >= 10 then v_gagnant := 2; v_fin := '5coups';
  end if;
  return jsonb_build_object('pos', v_pos, 'camp', v_camp, 'n', cardinality(v_liste), 'coups', to_jsonb(v_permis), 'gagnant', v_gagnant, 'fin', v_fin);
end $$;

-- ---------- Duels ----------
-- Ce qu'un joueur voit du duel. La partie n'est montrée qu'aux deux joueurs. « gagnant » : 0, 1 (camp) ou 2 (nulle).
-- « nulle » : le camp qui propose la nulle, s'il y en a un.
create or replace function public._dm_vue(p_code text, p_joueur text) returns jsonb
language sql stable set search_path to '' as $$
  select coalesce((select jsonb_build_object('existe', true, 'code', s.code, 'nom', s.nom, 'ouvert', s.expire_le > now(), 'max_membres', s.max_membres,
      'membre', moi.joueur is not null, 'hote', s.hote = p_joueur,
      'duree', s.duree, 'membres', (select jsonb_agg(jsonb_build_object('pseudo', m.pseudo, 'hote', m.siege = 0, 'moi', m.joueur = p_joueur, 'en_ligne', m.vu_le > now() - interval '12 seconds',
          'parties', m.parties, 'victoires', m.victoires, 'avatar', a.avatar) order by m.siege)
        from public.dm_membres m left join public.amis_profils a on a.joueur = m.joueur where m.salon = s.code),
      'partie', case when s.partie > 0 and moi.joueur is not null then jsonb_build_object('numero', s.partie, 'coups', s.coups, 'mon_camp', (moi.siege + s.premier) % 2,
          'gagnant', case when s.gagnant = 2 then 2 else (s.gagnant + s.premier) % 2 end, 'fin', s.fin, 'nulle', (s.nulle_par + s.premier) % 2,
          -- Temps restant du camp 0 puis du camp 1, à l'instant de la réponse ; « tourne » : le chrono de celui qui doit jouer avance.
          'restes', case when s.duree > 0 then (select jsonb_agg(greatest(0, s.restes[(c + s.premier) % 2 + 1] - case when s.tour_depuis is not null and c = s.n % 2
              then extract(epoch from now() - s.tour_depuis) * 1000 else 0 end)::int order by c) from generate_series(0, 1) c) end, 'tourne', s.tour_depuis is not null) end)
    from public.dm_salons s left join public.dm_membres moi on moi.salon = s.code and moi.joueur = p_joueur where s.code = p_code), jsonb_build_object('existe', false))
$$;

-- Fin d'une partie : p_gagnant est un siège, ou 2 (nulle). p_fin : la raison.
create or replace function public._dm_finir(p_code text, p_gagnant int, p_fin text) returns void
language sql set search_path to '' as $$
  update public.dm_salons set gagnant = p_gagnant, fin = p_fin, tour_depuis = null, nulle_par = null where code = p_code;
  update public.dm_membres set parties = parties + 1, victoires = victoires + case when siege = p_gagnant then 1 else 0 end where salon = p_code;
$$;

-- Le chrono de celui qui doit jouer est-il à zéro ? Si oui, il perd. (Le verrou évite de compter deux fois la même fin.)
create or replace function public._dm_temps(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.dm_salons; v_siege int;
begin
  select * into s from public.dm_salons where code = p_code and gagnant is null and tour_depuis + restes[(premier + n) % 2 + 1] * interval '1 millisecond' <= now() for update;
  if not found then return; end if;
  v_siege := (s.premier + s.n) % 2;
  update public.dm_salons set restes[v_siege + 1] = 0 where code = p_code;
  perform public._dm_finir(p_code, 1 - v_siege, 'temps');
end $$;

-- L'autre joueur n'est pas devant le duel : s'il est ami avec « de », le bandeau le prévient (une seule invitation à la
-- fois). Sans chrono, elle attend une semaine qu'il rouvre Quotidien ; avec un chrono, 10 minutes comme les autres.
create or replace function public._dm_prevenir(p_code text, p_de text) returns void
language plpgsql set search_path to '' as $$
declare v_vers text; v_duree int;
begin
  select m.joueur, s.duree into v_vers, v_duree from public.dm_membres m join public.dm_salons s on s.code = m.salon
  where m.salon = p_code and m.joueur <> p_de and m.vu_le < now() - interval '12 seconds';
  if not found or not public._conv_amis(p_de, v_vers) then return; end if;
  delete from public.amis_invitations where de = p_de and vers = v_vers and jeu = 'dames' and code = p_code;
  insert into public.amis_invitations (de, vers, jeu, code, expire_le) values (p_de, v_vers, 'dames', p_code, now() + case when v_duree = 0 then interval '7 days' else interval '10 minutes' end);
end $$;

-- ---------- Fonctions appelées par le jeu ----------
-- Créer un duel. p_duree : secondes par joueur (180, 300, 600 ou 900), 0 pour jouer sans chrono.
create or replace function public.dm_creer(p_joueur text, p_pseudo text, p_duree int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); i int;
begin
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if coalesce(p_duree, 0) not in (0, 180, 300, 600, 900) then return jsonb_build_object('ok', false, 'raison', 'duree'); end if;
  if (select count(*) from public.dm_salons where hote = v_j and cree_le > now() - interval '1 day') >= 40 then return jsonb_build_object('ok', false, 'raison', 'trop_de_salons'); end if;
  delete from public.dm_salons where expire_le < now() - interval '7 days';
  for i in 1..10 loop
    v_code := upper(translate(substr(md5(random()::text || clock_timestamp()::text), 1, 6), '01', 'KX'));
    exit when not exists (select 1 from public.dm_salons where code = v_code);
  end loop;
  insert into public.dm_salons (code, nom, hote, duree) values (v_code, 'Duel de ' || v_pseudo, v_j, coalesce(p_duree, 0));
  insert into public.dm_membres (salon, joueur, siege, pseudo) values (v_code, v_j, 0, v_pseudo);
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;

-- Rejoindre : la première partie commence aussitôt.
create or replace function public.dm_rejoindre(p_code text, p_joueur text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.dm_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo);
begin
  select * into s from public.dm_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if exists (select 1 from public.dm_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', true, 'deja', true); end if;
  if public._amis_bloque(s.hote, v_j) or public._amis_bloque(v_j, s.hote) then return jsonb_build_object('ok', false, 'raison', 'refuse'); end if;
  if exists (select 1 from public.dm_membres where salon = s.code and siege = 1) then return jsonb_build_object('ok', false, 'raison', 'complet'); end if;
  if exists (select 1 from public.dm_membres where salon = s.code and lower(pseudo) = lower(v_pseudo)) then return jsonb_build_object('ok', false, 'raison', 'pseudo_pris'); end if;
  insert into public.dm_membres (salon, joueur, siege, pseudo) values (s.code, v_j, 1, v_pseudo);
  update public.dm_salons set partie = 1, restes = array[duree * 1000, duree * 1000], premier = floor(random() * 2)::int, expire_le = now() + interval '30 days' where code = s.code;
  perform public._dm_prevenir(s.code, v_j);
  return jsonb_build_object('ok', true);
end $$;

-- Jouer un coup. p_partie et p_n (nombre de coups déjà joués) : ce que le téléphone a sous les yeux. S'il est en
-- retard, ou si le même coup part deux fois, rien n'est joué. « salon » : l'état à jour, renvoyé dans tous les cas.
create or replace function public.dm_jouer(p_code text, p_joueur text, p_partie int, p_n int, p_coup text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.dm_salons; m public.dm_membres; e jsonb; v_coups text; v_raison text; v_restes int[];
begin
  perform public._dm_temps(upper(btrim(coalesce(p_code, ''))));
  select * into s from public.dm_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into m from public.dm_membres where salon = s.code and joueur = left(coalesce(p_joueur, ''), 24);
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  v_raison := case when s.expire_le <= now() then 'ferme' when s.partie = 0 or s.gagnant is not null then 'pas_de_partie'
    when p_partie is distinct from s.partie or p_n is distinct from s.n then 'retard' when (s.premier + s.n) % 2 <> m.siege then 'pas_ton_tour' end;
  if v_raison is null and not coalesce(public._dm_lire(s.coups) -> 'coups' ? p_coup, false) then v_raison := 'coup'; end if;
  if v_raison is not null then return jsonb_build_object('ok', false, 'raison', v_raison, 'salon', public._dm_vue(s.code, m.joueur)); end if;
  v_coups := s.coups || case when s.coups = '' then '' else ' ' end || p_coup; e := public._dm_lire(v_coups);
  v_restes := s.restes;
  if s.tour_depuis is not null then v_restes[m.siege + 1] := greatest(1, v_restes[m.siege + 1] - greatest(0, extract(epoch from now() - s.tour_depuis) * 1000)::int); end if;
  update public.dm_salons set coups = v_coups, n = s.n + 1, nulle_par = null, restes = v_restes, tour_depuis = case when s.duree > 0 and s.n + 1 >= 2 then now() end, expire_le = now() + interval '30 days' where code = s.code;
  update public.dm_membres set vu_le = now() where salon = s.code and joueur = m.joueur;
  if e ->> 'gagnant' is not null then perform public._dm_finir(s.code, case when (e ->> 'gagnant')::int = 2 then 2 else m.siege end, e ->> 'fin'); end if;
  perform public._dm_prevenir(s.code, m.joueur);
  return jsonb_build_object('ok', true, 'salon', public._dm_vue(s.code, m.joueur));
end $$;

-- Proposer la nulle, l'accepter ou la refuser. p_action : 'proposer', 'accepter' ou 'refuser'. Une proposition tombe
-- dès qu'un coup est joué ; on n'en refait pas une avant deux coups de plus.
create or replace function public.dm_nulle(p_code text, p_joueur text, p_partie int, p_action text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.dm_salons; m public.dm_membres;
begin
  perform public._dm_temps(upper(btrim(coalesce(p_code, ''))));
  select * into s from public.dm_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into m from public.dm_membres where salon = s.code and joueur = left(coalesce(p_joueur, ''), 24);
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.partie = 0 or s.partie is distinct from p_partie or s.gagnant is not null or s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'pas_de_partie', 'salon', public._dm_vue(s.code, m.joueur)); end if;
  if p_action = 'accepter' or (p_action = 'proposer' and s.nulle_par = 1 - m.siege) then
    if s.nulle_par = 1 - m.siege then perform public._dm_finir(s.code, 2, 'accord'); end if;
  elsif p_action = 'refuser' then
    update public.dm_salons set nulle_par = null where code = s.code and nulle_par = 1 - m.siege;
  elsif p_action = 'proposer' then
    if s.nulle_par is null and s.n - s.nulle_n[m.siege + 1] < 2 then return jsonb_build_object('ok', false, 'raison', 'trop_tot', 'salon', public._dm_vue(s.code, m.joueur)); end if;
    if s.nulle_par is null then
      update public.dm_salons set nulle_par = m.siege, nulle_n[m.siege + 1] = s.n where code = s.code;
      perform public._dm_prevenir(s.code, m.joueur);
    end if;
  else return jsonb_build_object('ok', false, 'raison', 'action');
  end if;
  return jsonb_build_object('ok', true, 'salon', public._dm_vue(s.code, m.joueur));
end $$;

-- Partie suivante, à la demande de l'un ou de l'autre ; l'autre joueur prend les blancs. p_partie : la partie finie que
-- le téléphone affiche (si les deux touchent « Revanche » en même temps, une seule partie démarre).
create or replace function public.dm_rejouer(p_code text, p_joueur text, p_partie int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.dm_salons; v_j text := left(coalesce(p_joueur, ''), 24);
begin
  select * into s from public.dm_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found or not exists (select 1 from public.dm_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme', 'salon', public._dm_vue(s.code, v_j)); end if;
  if s.gagnant is not null and s.partie = p_partie then
    update public.dm_salons set partie = partie + 1, coups = '', n = 0, premier = 1 - premier, gagnant = null, fin = null, nulle_par = null, nulle_n = '{-9,-9}', restes = array[duree * 1000, duree * 1000],
      tour_depuis = null, expire_le = now() + interval '30 days' where code = s.code;
    perform public._dm_prevenir(s.code, v_j);
  end if;
  return jsonb_build_object('ok', true, 'salon', public._dm_vue(s.code, v_j));
end $$;

-- Abandonner la partie en cours : l'autre la gagne.
create or replace function public.dm_abandonner(p_code text, p_joueur text, p_partie int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.dm_salons; m public.dm_membres;
begin
  perform public._dm_temps(upper(btrim(coalesce(p_code, ''))));
  select * into s from public.dm_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into m from public.dm_membres where salon = s.code and joueur = left(coalesce(p_joueur, ''), 24);
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.partie > 0 and s.partie = p_partie and s.gagnant is null and s.expire_le > now() then perform public._dm_finir(s.code, 1 - m.siege, 'abandon'); end if;
  return jsonb_build_object('ok', true, 'salon', public._dm_vue(s.code, m.joueur));
end $$;

-- État du duel, demandé toutes les secondes ou presque par un téléphone qui l'affiche. Être là vaut réponse à l'invitation.
create or replace function public.dm_etat(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, '')));
begin
  update public.dm_membres set vu_le = now() where salon = v_code and joueur = v_j;
  if found then update public.amis_invitations set etat = 'acceptee' where vers = v_j and jeu = 'dames' and code = v_code and etat = 'envoyee'; end if;
  perform public._dm_temps(v_code);
  return public._dm_vue(v_code, v_j);
end $$;

-- ---------- Fonctions existantes, avec le jeu « dames » en plus ----------
-- Le salon d'une carte de conversation. « a_moi » et « duree » : puissance 4, échecs, bataille navale et dames (à ce
-- joueur de jouer, ou de placer sa flotte ; secondes par joueur).
create or replace function public._conv_salon(p_jeu text, p_code text, p_joueur text) returns jsonb
language plpgsql stable set search_path to '' as $$
declare r jsonb := null;
begin
  if p_jeu = 'chevaux' then
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false)) into r
    from public.chevaux_salons s left join public.chevaux_membres m on m.salon = s.code where s.code = p_code group by s.code;
  elsif p_jeu = 'cartes' then
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false)) into r
    from public.cartes_salons s left join public.cartes_membres m on m.salon = s.code where s.code = p_code group by s.code;
  elsif p_jeu = 'bac' then
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false)) into r
    from public.bac_salons s left join public.bac_membres m on m.salon = s.code where s.code = p_code group by s.code;
  elsif p_jeu = 'defi' then
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false)) into r
    from public.defi_groupes s left join public.defi_membres m on m.groupe = s.code where s.code = p_code group by s.code;
  elsif p_jeu = 'puissance' then
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false),
        'a_moi', s.expire_le > now() and s.partie > 0 and s.gagnant is null
          and coalesce(s.tour_depuis + s.restes[(s.premier + length(s.coups)) % 2 + 1] * interval '1 millisecond' > now(), true) and coalesce(bool_or(m.joueur = p_joueur and m.siege = (s.premier + length(s.coups)) % 2), false), 'duree', s.duree) into r
    from public.p4_salons s left join public.p4_membres m on m.salon = s.code where s.code = p_code group by s.code;
  elsif p_jeu = 'echecs' then
    select jsonb_build_object('ouvert', public._ec_ouvert(s.code), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false),
        'a_moi', public._ec_ouvert(s.code) and exists (select 1 from public.echecs_parties g where g.salon = s.code and g.tournoi = s.tournoi and g.gagnant is null and g.ronde <= s.ronde
          and p_joueur = case when g.n % 2 = 0 then g.blanc else g.noir end and coalesce(g.tour_depuis + g.restes[g.n % 2 + 1] * interval '1 millisecond' > now(), true)),
        'duree', s.duree, 'tournoi', s.genre = 'tournoi') into r
    from public.echecs_salons s left join public.echecs_membres m on m.salon = s.code where s.code = p_code group by s.code;
  elsif p_jeu = 'navale' then
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false),
        'a_moi', s.expire_le > now() and s.partie > 0 and s.gagnant is null
          and coalesce(s.tour_depuis + s.restes[(s.premier + length(s.tirs) / 2) % 2 + 1] * interval '1 millisecond' > now(), true)
          and coalesce(bool_or(m.joueur = p_joueur and (s.flottes[m.siege + 1] is null
            or (s.flottes[1] is not null and s.flottes[2] is not null and m.siege = (s.premier + length(s.tirs) / 2) % 2))), false), 'duree', s.duree) into r
    from public.bn_salons s left join public.bn_membres m on m.salon = s.code where s.code = p_code group by s.code;
  elsif p_jeu = 'dames' then
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false),
        'a_moi', s.expire_le > now() and s.partie > 0 and s.gagnant is null
          and coalesce(s.tour_depuis + s.restes[(s.premier + s.n) % 2 + 1] * interval '1 millisecond' > now(), true) and coalesce(bool_or(m.joueur = p_joueur and m.siege = (s.premier + s.n) % 2), false), 'duree', s.duree) into r
    from public.dm_salons s left join public.dm_membres m on m.salon = s.code where s.code = p_code group by s.code;
  end if;
  return coalesce(r, jsonb_build_object('ouvert', false, 'max', 0, 'nb', 0, 'membre', false));
end $$;
-- Bilan d'un salon, pour la carte et le total de la conversation. Dames : parties finies, nulles comprises.
create or replace function public._conv_bilan(p_jeu text, p_code text) returns jsonb
language plpgsql stable set search_path to '' as $$
declare v_n int; v_scores jsonb;
begin
  if p_jeu = 'chevaux' then
    select s.partie - s.annulees - case when s.etat is not null and s.finie_le is null then 1 else 0 end into v_n from public.chevaux_salons s where s.code = p_code;
    select jsonb_agg(jsonb_build_object('j', joueur, 'p', pseudo, 'v', victoires) order by victoires desc, pseudo) into v_scores from public.chevaux_membres where salon = p_code and parties > 0;
  elsif p_jeu = 'cartes' then
    select s.partie - s.annulees - case when s.etat is not null and s.finie_le is null then 1 else 0 end into v_n from public.cartes_salons s where s.code = p_code;
    select jsonb_agg(jsonb_build_object('j', joueur, 'p', pseudo, 'v', victoires) order by victoires desc, pseudo) into v_scores from public.cartes_membres where salon = p_code and parties > 0;
  elsif p_jeu = 'bac' then
    select count(m.id)::int into v_n from public.bac_salons s left join public.bac_manches m on m.salon = s.code and m.close_le is not null where s.code = p_code group by s.code;
    select jsonb_agg(jsonb_build_object('j', y.joueur, 'p', y.pseudo, 'v', y.v) order by y.v desc, y.pseudo) into v_scores
    from (select mb.joueur, mb.pseudo, (count(*) filter (where x.total > 0 and x.total = x.maxi))::int as v
          from (select r.joueur, r.total, max(r.total) over (partition by r.manche) as maxi
                from public.bac_reponses r join public.bac_manches m on m.id = r.manche where m.salon = p_code and m.close_le is not null) x
          join public.bac_membres mb on mb.salon = p_code and mb.joueur = x.joueur group by mb.joueur, mb.pseudo) y;
  elsif p_jeu = 'defi' then
    select count(m.id)::int into v_n from public.defi_groupes g left join public.defi_manches m on m.groupe = g.code and public._g_statut(m.id) = 'terminee' where g.code = p_code group by g.code;
    select jsonb_agg(jsonb_build_object('j', y.joueur, 'p', y.pseudo, 'v', y.v) order by y.v desc, y.pseudo) into v_scores
    from (select mb.joueur, mb.pseudo, (count(*) filter (where x.rang = 1))::int as v
          from (select r.joueur, rank() over (partition by r.manche order by r.paliers desc, r.temps_ms asc) as rang
                from public.defi_resultats r join public.defi_manches m on m.id = r.manche
                where m.groupe = p_code and r.termine_le is not null and public._g_statut(m.id) = 'terminee') x
          join public.defi_membres mb on mb.groupe = p_code and mb.joueur = x.joueur group by mb.joueur, mb.pseudo) y;
  elsif p_jeu = 'puissance' then
    select s.partie - case when s.partie > 0 and s.gagnant is null then 1 else 0 end into v_n from public.p4_salons s where s.code = p_code;
    select jsonb_agg(jsonb_build_object('j', joueur, 'p', pseudo, 'v', victoires) order by victoires desc, pseudo) into v_scores from public.p4_membres where salon = p_code and parties > 0;
  elsif p_jeu = 'echecs' then
    select (select count(*) from public.echecs_parties g where g.salon = s.code and g.gagnant in (0, 1, 2))::int into v_n from public.echecs_salons s where s.code = p_code;
    select jsonb_agg(jsonb_build_object('j', joueur, 'p', pseudo, 'v', victoires) order by victoires desc, pseudo) into v_scores from public.echecs_membres where salon = p_code and parties > 0;
  elsif p_jeu = 'navale' then
    select s.partie - case when s.partie > 0 and s.gagnant is null then 1 else 0 end into v_n from public.bn_salons s where s.code = p_code;
    select jsonb_agg(jsonb_build_object('j', joueur, 'p', pseudo, 'v', victoires) order by victoires desc, pseudo) into v_scores from public.bn_membres where salon = p_code and parties > 0;
  elsif p_jeu = 'dames' then
    select s.partie - case when s.partie > 0 and s.gagnant is null then 1 else 0 end into v_n from public.dm_salons s where s.code = p_code;
    select jsonb_agg(jsonb_build_object('j', joueur, 'p', pseudo, 'v', victoires) order by victoires desc, pseudo) into v_scores from public.dm_membres where salon = p_code and parties > 0;
  end if;
  if v_n is null then return null; end if;
  return jsonb_build_object('n', greatest(v_n, 0), 'scores', coalesce(v_scores, '[]'::jsonb));
end $$;
-- Inviter des amis dans un salon dont on est membre.
create or replace function public.am_inviter(p_joueur text, p_liens bigint[], p_jeu text, p_code text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')); v_membre boolean; v_cible text; v_nb int := 0;
begin
  if not exists (select 1 from public.amis_profils where joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'profil'); end if;
  v_membre := case p_jeu
    when 'chevaux' then exists (select 1 from public.chevaux_membres m join public.chevaux_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now())
    when 'cartes' then exists (select 1 from public.cartes_membres m join public.cartes_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now())
    when 'bac' then exists (select 1 from public.bac_membres m join public.bac_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now())
    when 'defi' then exists (select 1 from public.defi_membres m join public.defi_groupes s on s.code = m.groupe where m.groupe = v_code and m.joueur = v_j and s.expire_le > now())
    when 'puissance' then exists (select 1 from public.p4_membres m join public.p4_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now())
    when 'echecs' then exists (select 1 from public.echecs_membres m join public.echecs_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now())
    when 'navale' then exists (select 1 from public.bn_membres m join public.bn_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now())
    when 'dames' then exists (select 1 from public.dm_membres m join public.dm_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now())
    else false end;
  if not coalesce(v_membre, false) then return jsonb_build_object('ok', false, 'raison', 'salon'); end if;
  if (select count(*) from public.amis_invitations where de = v_j and cree_le > now() - interval '1 hour') >= 60 then return jsonb_build_object('ok', false, 'raison', 'trop'); end if;
  delete from public.amis_invitations where expire_le < now() - interval '1 day';
  for v_cible in
    select case when l.a = v_j then l.b else l.a end from public.amis_liens l
    where l.id = any(coalesce(p_liens, '{}'::bigint[])) and l.etat = 'ok' and (l.a = v_j or l.b = v_j) limit 10
  loop
    delete from public.amis_invitations where de = v_j and vers = v_cible and jeu = p_jeu and code = v_code and etat = 'envoyee';
    insert into public.amis_invitations (de, vers, jeu, code) values (v_j, v_cible, p_jeu, v_code);
    v_nb := v_nb + 1;
  end loop;
  return jsonb_build_object('ok', true, 'envoyees', v_nb);
end $$;
-- Effets d'un blocage : plus d'amitié, de demande ni d'invitation entre les deux ; la cible sort des salons de petits
-- chevaux et des tables de cartes dont « qui » est l'hôte (le serveur finit de jouer à sa place) ; les duels de
-- puissance 4, de bataille navale et de dames entre les deux se ferment.
create or replace function public._amis_bloquer(p_qui text, p_cible text, p_pseudo text) returns void
language plpgsql set search_path to '' as $$
begin
  insert into public.amis_blocages (qui, cible, pseudo) values (p_qui, p_cible, p_pseudo) on conflict (qui, cible) do update set pseudo = excluded.pseudo;
  delete from public.amis_liens where (a = p_qui and b = p_cible) or (a = p_cible and b = p_qui);
  delete from public.amis_invitations where (de = p_qui and vers = p_cible) or (de = p_cible and vers = p_qui);
  delete from public.chevaux_membres m using public.chevaux_salons s where m.salon = s.code and s.hote = p_qui and m.joueur = p_cible;
  delete from public.cartes_membres m using public.cartes_salons s where m.salon = s.code and s.hote = p_qui and m.joueur = p_cible;
  update public.p4_salons s set expire_le = now() where s.expire_le > now()
    and exists (select 1 from public.p4_membres where salon = s.code and joueur = p_qui) and exists (select 1 from public.p4_membres where salon = s.code and joueur = p_cible);
  update public.bn_salons s set expire_le = now() where s.expire_le > now()
    and exists (select 1 from public.bn_membres where salon = s.code and joueur = p_qui) and exists (select 1 from public.bn_membres where salon = s.code and joueur = p_cible);
  update public.dm_salons s set expire_le = now() where s.expire_le > now()
    and exists (select 1 from public.dm_membres where salon = s.code and joueur = p_qui) and exists (select 1 from public.dm_membres where salon = s.code and joueur = p_cible);
end $$;

-- ---------- Droits : seules les fonctions dm_* sont appelables avec la clé publique ----------
-- (« create or replace » ne change pas les droits des quatre fonctions existantes.)
revoke all on function public._dm_case(int, int), public._dm_prises(text, int, boolean, int, int[], text), public._dm_coups(text, int), public._dm_poser(text, text), public._dm_finale(text),
  public._dm_lire(text, text), public._dm_vue(text, text), public._dm_finir(text, int, text), public._dm_temps(text), public._dm_prevenir(text, text) from public, anon, authenticated;
revoke all on function public.dm_creer(text, text, int), public.dm_rejoindre(text, text, text), public.dm_jouer(text, text, int, int, text), public.dm_nulle(text, text, int, text),
  public.dm_rejouer(text, text, int), public.dm_abandonner(text, text, int), public.dm_etat(text, text) from public, authenticated;
grant execute on function public.dm_creer(text, text, int), public.dm_rejoindre(text, text, text), public.dm_jouer(text, text, int, int, text), public.dm_nulle(text, text, int, text),
  public.dm_rejouer(text, text, int), public.dm_abandonner(text, text, int), public.dm_etat(text, text) to anon;

commit;
