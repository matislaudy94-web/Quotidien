-- Quotidien — mini-jeu « Szpaki » (le jeu du 11) entre amis (23/12/2026).
--
-- Une table (code de 6 caractères) : 2 à 4 joueurs, jamais plus, une partie après l'autre. Le nombre de places, le
-- rythme et le nombre de points de la partie (11, 15, 21 ou 25) sont choisis à la création ; la première partie commence
-- dès que la table est pleine, ou plus tôt si l'hôte le décide (au moins deux joueurs). On ne rejoint pas une table
-- pendant une partie ; entre deux parties, oui, s'il reste une place.
-- Règles, les mêmes que szpaki.js (comparées par tests/test_szpaki_sql.js, coup par coup sur des parties entières) :
-- 52 cartes ; au début d'une manche, 4 cartes face visible au centre et 4 cartes à chaque joueur. À son tour, on joue
-- UNE carte : de l'As (1) au 10, elle prend une ou plusieurs cartes du centre (As à 10) qui font exactement 11 avec
-- elle (plusieurs façons : le joueur en choisit une) ; un Valet prend toutes les cartes de l'As au 10 du centre, ou
-- seulement le ou les Valets s'il y en a un au centre ; une Dame ne prend que les Dames, un Roi que les Rois ; une
-- carte qui ne prend rien reste au centre. Quand tout le monde a joué ses 4 cartes, 4 nouvelles cartes chacun (rien
-- au centre), jusqu'à la fin de la pioche ; le dernier joueur à avoir fait une prise ramasse alors le reste du centre.
-- Décompte : le plus de cartes 2 points, le plus de trèfles 1 point, le 2 de pique 1 point, le 10 de carreau 1 point,
-- soit 5 points par manche ; à égalité, les premiers se partagent les points. Le premier au but gagne ; le premier
-- joueur change à chaque manche.
-- Les trois points que les règles ne fixent pas sont réglés comme dans szpaki.js (provisoire, signalé au fondateur) :
-- une carte qui peut prendre prend toujours ; une manche sans aucune prise ne donne les cartes du centre à personne ;
-- plusieurs joueurs au but au même décompte : le plus haut score gagne, à égalité en tête on joue une manche de plus.
-- C'EST LE SERVEUR QUI MÉLANGE, DISTRIBUE, VÉRIFIE CHAQUE COUP ET COMPTE LES POINTS. Un téléphone n'envoie que la
-- carte jouée et les cartes du centre qu'elle prend ; il ne reçoit jamais la main des autres ni l'ordre de la pioche
-- (_sz_vue : sa main, le centre, le nombre de cartes des autres et de la pioche, les cartes jouées à la vue de tous).
-- Contre les robots, tout se passe dans le navigateur : rien ici.
-- Une carte : 0 à 51. Couleur = carte / 13 (0 pique, 1 cœur, 2 carreau, 3 trèfle) ; valeur = carte % 13 + 1
-- (1 : As … 10, 11 : Valet, 12 : Dame, 13 : Roi). Le 2 de pique : 1 ; le 10 de carreau : 35.
-- Un score est tenu en SIXIÈMES DE POINT (un nombre entier) : 1 point = 6, un demi-point = 3, un tiers = 2.
-- Rythme, choisi à la création : tranquille (3 jours pour jouer son tour, on joue quand on veut), en direct (60 secondes
-- par tour) ou éclair (30 secondes). Délai passé : le serveur joue la carte à la place du joueur (_sz_auto : celle qui
-- ramasse le plus de cartes, sinon sa plus petite carte posée au centre), et ses tours suivants passent en 5 secondes
-- tant qu'il n'est pas revenu devant la table. Après un décompte, la manche suivante commence dès qu'un joueur la
-- demande, ou toute seule après le même délai. C'est le serveur qui compte, à chaque appel.
-- Siège 0 : celui qui a créé la table ; les autres dans l'ordre d'arrivée. Une partie se joue entre tous ceux qui sont
-- à la table à son début : leurs sièges vont de 0 à nb - 1, et la main tourne dans cet ordre. « premier0 » : le siège
-- qui commence la première manche, tiré au sort à la première partie, puis à tour de rôle.
-- Abandonner : à deux, l'autre gagne. À trois ou quatre, la partie continue : le serveur joue aussitôt les cartes du
-- joueur parti (les 52 cartes restent en jeu), qui ne peut plus gagner ; s'il ne reste qu'un joueur, il gagne.
-- Quand un joueur arrive, lance une partie ou joue et qu'un ami n'est pas devant la table, cet ami reçoit une
-- invitation (bandeau).
--
-- Quatre fonctions existantes apprennent le jeu « szpaki » : _conv_salon et _conv_bilan (carte et résultats dans une
-- conversation), am_inviter, _amis_bloquer (un blocage ferme les tables de l'un où l'autre est assis). Leur version de
-- référence est DÉSORMAIS ICI : rejouer sql/2026-12-21_amis_petits_chevaux.sql, sql/2026-12-22_conversations.sql,
-- sql/2026-12-22_puissance4.sql, sql/2026-12-22_derniere_carte.sql, sql/2026-12-22_echecs.sql,
-- sql/2026-12-22_bataille_navale.sql, sql/2026-12-23_dames.sql, sql/2026-12-23_passe_couleur.sql ou
-- sql/2026-12-23_yams.sql impose de rejouer ce fichier ensuite. Les branches des autres jeux sont recopiées telles
-- quelles de sql/2026-12-23_yams.sql (appliqué avant celui-ci).
-- GARDE-FOU : ces quatre fonctions sont réécrites en entier par chaque nouveau jeu. Si la base connaît déjà un jeu que
-- ce fichier ne connaît pas (ajouté entre-temps par un autre fichier), ce fichier s'arrête sans rien changer, au lieu
-- d'effacer ce jeu des invitations et des conversations : il faut alors reporter ici les lignes de ce jeu.
-- Il peut être rejoué tel quel.
-- Tables illisibles avec la clé publique : tout passe par les fonctions sz_*. L'identifiant d'un joueur ne sort jamais.
-- Retour arrière : remettre les quatre fonctions d'avant (sql/2026-12-23_yams.sql), supprimer sz_* et _sz_*, les
-- lignes « szpaki » de conv_messages et amis_invitations, remettre les contraintes « jeu », puis supprimer les tables
-- sz_*. Reproduit par tests/szpaki_base.js.

begin;

-- Garde-fou : aucun jeu inconnu de ce fichier dans la base (voir plus haut).
do $$
declare v_def text; v_inconnus text;
begin
  for v_def in select pg_catalog.pg_get_constraintdef(c.oid) from pg_catalog.pg_constraint c where c.conname in ('amis_invitations_jeu_check', 'conv_messages_jeu_check') loop
    select string_agg(m[1], ', ') into v_inconnus from regexp_matches(v_def, '''([a-z0-9_]+)''', 'g') m where m[1] not in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur', 'yams', 'szpaki');
    if v_inconnus is not null then
      raise exception 'Szpaki : la base connaît un jeu que ce fichier ne connaît pas (%). Reporter ce jeu dans _conv_salon, _conv_bilan, am_inviter, _amis_bloquer et les deux contraintes « jeu » de ce fichier avant de le rejouer.', v_inconnus;
    end if;
  end loop;
end $$;

create table if not exists public.sz_salons (
  code text primary key,
  nom text not null,
  hote text not null,
  max_membres int not null default 2 check (max_membres between 2 and 4),
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '30 days',
  delai int not null default 259200,         -- secondes pour jouer son tour : 259200 (tranquille, 3 jours), 60 (en direct) ou 30 (éclair)
  cible int not null default 21 check (cible in (11, 15, 21, 25)),   -- points à atteindre pour gagner la partie
  partie int not null default 0,             -- numéro de la partie ; 0 : pas encore commencée
  nb int not null default 0 check (nb between 0 and 4),   -- joueurs de la partie en cours (sièges 0 à nb - 1)
  premier0 int not null default 0,           -- siège qui commence la première manche de cette partie
  manche int not null default 0,             -- numéro de la manche
  phase text check (phase in ('jeu', 'decompte', 'fin')),   -- 'decompte' : manche finie, la suivante attend ; null : pas de partie
  tour int,                                  -- siège de celui qui joue ; null hors d'une manche
  pioche int[] not null default '{}',        -- les cartes pas encore données, dans l'ordre : ne sort jamais
  centre int[] not null default '{}',        -- les cartes face visible
  dernier int,                               -- siège du dernier à avoir fait une prise dans la manche
  coup int not null default 0,               -- cartes jouées et manches données dans la partie : écarte un envoi en double ou en retard
  journal jsonb not null default '[]',       -- les douze dernières cartes jouées de la manche (vues de tous), pour les montrer à l'écran
  decompte jsonb,                            -- le dernier décompte (points en sixièmes)
  tour_fin timestamptz,                      -- heure limite du tour (ou du décompte) ; passée, le serveur joue (ou donne la manche suivante)
  gagnant int,                               -- siège du vainqueur ; null : partie en cours ou pas commencée
  fin text                                   -- 'score' (un joueur a atteint le but) ou 'abandon'
);
create table if not exists public.sz_membres (
  salon text not null references public.sz_salons(code) on delete cascade,
  joueur text not null,
  siege int not null check (siege between 0 and 3),
  pseudo text not null,
  vu_le timestamptz not null default now(),
  parties int not null default 0,
  victoires int not null default 0,
  main int[] not null default '{}',          -- ses cartes : ne sortent que pour lui
  prises int[] not null default '{}',        -- les cartes qu'il a ramassées dans la manche
  score int not null default 0,              -- ses points dans la partie, en sixièmes de point
  joue boolean not null default false,       -- était à la table au début de la partie en cours (ou de la dernière)
  abandon boolean not null default false,    -- a abandonné cette partie : le serveur joue ses cartes, il ne peut plus gagner
  auto boolean not null default false,       -- son dernier tour a été joué par le serveur : les suivants passent en 5 secondes, jusqu'à son retour
  primary key (salon, joueur),
  unique (salon, siege)
);
create index if not exists sz_membres_joueur on public.sz_membres (joueur);
create index if not exists sz_salons_hote on public.sz_salons (hote, cree_le);
alter table public.sz_salons enable row level security;
alter table public.sz_membres enable row level security;
revoke all on public.sz_salons, public.sz_membres from anon, authenticated;

alter table public.amis_invitations drop constraint if exists amis_invitations_jeu_check;
alter table public.amis_invitations add constraint amis_invitations_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur', 'yams', 'szpaki'));
alter table public.conv_messages drop constraint if exists conv_messages_jeu_check;
alter table public.conv_messages add constraint conv_messages_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur', 'yams', 'szpaki'));

-- ---------- Règles ----------
-- Ce qu'une carte jouée peut prendre au centre : une ligne par prise permise (les cartes du centre qu'elle ramasse,
-- triées). Aucune ligne : la carte ne prend rien, elle sera posée. Les mêmes règles que « options » dans szpaki.js
-- (comparées par tests/test_szpaki_sql.js) : une carte de l'As au 10 a autant de prises qu'il y a de façons de faire
-- 11 avec des cartes de l'As au 10 ; un Valet prend le ou les Valets du centre, sinon toutes les cartes de l'As au 10 ;
-- une Dame prend les Dames, un Roi les Rois.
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
  select x from (select array(select c from unnest(p_centre) c where c % 13 = p_carte % 13 order by c) as x) v where p_carte % 13 > 10 and cardinality(x) > 0
$$;

-- Quatre cartes à chaque joueur, prises sur la pioche dans l'ordre, en commençant par le premier joueur de la manche.
create or replace function public._sz_donne(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.sz_salons; v_premier int; i int;
begin
  select * into s from public.sz_salons where code = p_code;
  v_premier := (s.premier0 + s.manche - 1) % s.nb;
  for i in 0..s.nb - 1 loop
    update public.sz_membres set main = array(select c from unnest(s.pioche[1 + 4 * i : 4 + 4 * i]) c order by c) where salon = p_code and siege = (v_premier + i) % s.nb;
  end loop;
  update public.sz_salons set pioche = s.pioche[1 + 4 * s.nb : cardinality(s.pioche)] where code = p_code;
end $$;

-- Début d'une manche : le paquet est mélangé (p_paquet, pour les tests : les 52 cartes dans l'ordre où elles seront
-- données), 4 cartes vont au centre, 4 à chaque joueur. Le premier joueur change à chaque manche. Le dernier décompte
-- reste lisible.
create or replace function public._sz_manche(p_code text, p_paquet int[]) returns void
language plpgsql set search_path to '' as $$
declare v_p int[] := coalesce(p_paquet, array(select c from generate_series(0, 51) c order by random()));
begin
  update public.sz_membres set main = '{}', prises = '{}' where salon = p_code;
  update public.sz_salons set manche = manche + 1, phase = 'jeu', centre = v_p[1:4], pioche = v_p[5:52], tour = (premier0 + manche) % nb, dernier = null, coup = coup + 1, journal = '[]'::jsonb where code = p_code;
  perform public._sz_donne(p_code);
end $$;

-- Fin d'une manche : le décompte (points en sixièmes), les scores, et le vainqueur s'il y en a un. Le plus de cartes :
-- 2 points ; le plus de trèfles : 1 point ; à égalité les premiers se partagent ces points ; personne ne les marque
-- avec zéro carte. Le 2 de pique : 1 point ; le 10 de carreau : 1 point. Gagne celui qui a atteint le but, le plus haut
-- s'ils sont plusieurs ; à égalité en tête, une manche de plus. Un joueur qui a abandonné ne peut pas gagner.
create or replace function public._sz_compter(p_code text, p_ramasse jsonb) returns void
language plpgsql set search_path to '' as $$
declare s public.sz_salons; v_d jsonb; v_max int; v_nb int; v_gagnant int;
begin
  select * into s from public.sz_salons where code = p_code;
  with m as (select siege, score, cardinality(prises) as nc, (select count(*)::int from unnest(prises) c where c / 13 = 3) as nt, 1 = any(prises) as deux, 35 = any(prises) as dix
             from public.sz_membres where salon = p_code and joue),
       t as (select max(nc) as maxc, max(nt) as maxt from m),
       k as (select (select count(*)::int from m, t where maxc > 0 and nc = maxc) as kc, (select count(*)::int from m, t where maxt > 0 and nt = maxt) as kt),
       p as (select m.*, maxc > 0 and nc = maxc as pc, maxt > 0 and nt = maxt as pt,
               case when maxc > 0 and nc = maxc then round(12.0 / kc)::int else 0 end as ptc, case when maxt > 0 and nt = maxt then round(6.0 / kt)::int else 0 end as ptt from m, t, k)
  select jsonb_build_object('manche', s.manche, 'cartes', jsonb_agg(nc order by siege), 'trefles', jsonb_agg(nt order by siege), 'plusCartes', jsonb_agg(pc order by siege), 'plusTrefles', jsonb_agg(pt order by siege),
      'ptsCartes', jsonb_agg(ptc order by siege), 'ptsTrefles', jsonb_agg(ptt order by siege), 'deux', coalesce(min(siege) filter (where deux), -1), 'dix', coalesce(min(siege) filter (where dix), -1),
      'points', jsonb_agg(ptc + ptt + deux::int * 6 + dix::int * 6 order by siege), 'avant', jsonb_agg(score order by siege),
      'apres', jsonb_agg(score + ptc + ptt + deux::int * 6 + dix::int * 6 order by siege), 'ramasse', p_ramasse) into v_d from p;
  update public.sz_membres m set score = m.score + (v_d->'points'->>m.siege)::int where m.salon = p_code and m.joue;
  select max(score) into v_max from public.sz_membres where salon = p_code and joue and not abandon;
  select count(*), min(siege) into v_nb, v_gagnant from public.sz_membres where salon = p_code and joue and not abandon and score = v_max;
  if v_max >= s.cible * 6 and v_nb = 1 then
    update public.sz_salons set decompte = v_d, phase = 'fin', gagnant = v_gagnant, fin = 'score', tour = null, tour_fin = null where code = p_code;
    update public.sz_membres set parties = parties + 1, victoires = victoires + case when siege = v_gagnant then 1 else 0 end where salon = p_code and joue;
  else
    update public.sz_salons set decompte = v_d, phase = 'decompte', tour = null, tour_fin = now() + delai * interval '1 second' where code = p_code;
  end if;
end $$;

-- Celui dont c'est le tour joue p_carte et ramasse p_prise (vide : la carte est posée au centre). Le coup a déjà été
-- vérifié. Si tout le monde a joué ses cartes : nouvelle distribution, ou fin de la manche quand la pioche est vide
-- (le dernier à avoir fait une prise ramasse le reste du centre, puis on compte). Le coup entre dans le journal.
create or replace function public._sz_poser(p_code text, p_carte int, p_prise int[]) returns void
language plpgsql set search_path to '' as $$
declare s public.sz_salons; v_j int; v_prise int[] := coalesce(p_prise, '{}'::int[]); v_centre int[]; v_dernier int; v_suite text := null; v_ramasse jsonb := null;
begin
  select * into s from public.sz_salons where code = p_code;
  v_j := s.tour; v_dernier := s.dernier;
  if cardinality(v_prise) > 0 then
    v_centre := array(select c from unnest(s.centre) with ordinality u(c, o) where c <> all(v_prise) order by o);
    update public.sz_membres set main = array_remove(main, p_carte), prises = prises || p_carte || v_prise where salon = p_code and siege = v_j;
    v_dernier := v_j;
  else
    v_centre := s.centre || p_carte;
    update public.sz_membres set main = array_remove(main, p_carte) where salon = p_code and siege = v_j;
  end if;
  if not exists (select 1 from public.sz_membres where salon = p_code and joue and cardinality(main) > 0) then
    if cardinality(s.pioche) > 0 then v_suite := 'donne';
    else
      v_suite := 'manche';
      if cardinality(v_centre) > 0 then
        v_ramasse := jsonb_build_object('j', v_dernier, 'cartes', to_jsonb(v_centre));
        if v_dernier is not null then
          update public.sz_membres set prises = prises || v_centre where salon = p_code and siege = v_dernier;
          v_centre := '{}';
        end if;
      end if;
    end if;
  end if;
  update public.sz_salons set centre = v_centre, dernier = v_dernier, coup = s.coup + 1, tour = (v_j + 1) % s.nb,
    journal = (select coalesce(jsonb_agg(x.e order by x.o), '[]'::jsonb) from (select e, o from jsonb_array_elements(s.journal) with ordinality u(e, o) order by o desc limit 11) x)
      || jsonb_build_array(jsonb_build_object('n', s.coup + 1, 'j', v_j, 'c', p_carte, 'p', to_jsonb(v_prise), 's', v_suite, 'r', v_ramasse))
    where code = p_code;
  if v_suite = 'donne' then perform public._sz_donne(p_code);
  elsif v_suite = 'manche' then perform public._sz_compter(p_code, v_ramasse); end if;
end $$;

-- Le serveur joue la carte de celui dont c'est le tour : celle qui ramasse le plus de cartes (à égalité, la plus
-- petite carte) ; si aucune ne prend rien, il pose la carte de plus petite valeur.
create or replace function public._sz_auto(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.sz_salons; m public.sz_membres; v_carte int; v_prise int[];
begin
  select * into s from public.sz_salons where code = p_code;
  select * into m from public.sz_membres where salon = p_code and siege = s.tour;
  select c, o into v_carte, v_prise from unnest(m.main) c, lateral public._sz_options(s.centre, c) o order by cardinality(o) desc, c, o limit 1;
  if v_carte is null then
    select c into v_carte from unnest(m.main) c order by c % 13, c limit 1;
    v_prise := '{}';
  end if;
  perform public._sz_poser(p_code, v_carte, v_prise);
end $$;

-- Au joueur suivant : il a le délai de la table pour jouer (5 secondes si le serveur a joué son dernier tour : on ne
-- l'attend pas à chaque fois). Les cartes d'un joueur qui a abandonné sont jouées tout de suite par le serveur.
create or replace function public._sz_avancer(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.sz_salons; m public.sz_membres;
begin
  loop
    select * into s from public.sz_salons where code = p_code;
    exit when s.phase is distinct from 'jeu';
    select * into m from public.sz_membres where salon = p_code and siege = s.tour;
    if m.abandon then
      perform public._sz_auto(p_code);
    else
      update public.sz_salons set tour_fin = now() + case when m.auto then interval '5 seconds' else s.delai * interval '1 second' end where code = p_code;
      exit;
    end if;
  end loop;
end $$;

-- Début d'une partie : tous ceux qui sont à la table jouent, scores à zéro. p_premier : le siège qui commence la
-- première manche.
create or replace function public._sz_debut(p_code text, p_premier int) returns void
language plpgsql set search_path to '' as $$
begin
  update public.sz_membres set joue = true, abandon = false, auto = false, score = 0, main = '{}', prises = '{}' where salon = p_code;
  update public.sz_salons set partie = partie + 1, nb = (select count(*) from public.sz_membres where salon = p_code), premier0 = p_premier, manche = 0, coup = 0, gagnant = null, fin = null,
    decompte = null, dernier = null, expire_le = now() + interval '30 days' where code = p_code;
  perform public._sz_manche(p_code, null);
  perform public._sz_avancer(p_code);
end $$;

-- Il ne reste qu'un joueur (les autres ont abandonné) : il gagne la partie.
create or replace function public._sz_finir_abandon(p_code text) returns void
language plpgsql set search_path to '' as $$
declare v_gagnant int;
begin
  select min(siege) into v_gagnant from public.sz_membres where salon = p_code and joue and not abandon;
  update public.sz_salons set phase = 'fin', gagnant = coalesce(v_gagnant, 0), fin = 'abandon', tour = null, tour_fin = null where code = p_code;
  update public.sz_membres set parties = parties + 1, victoires = victoires + case when siege = v_gagnant then 1 else 0 end where salon = p_code and joue;
end $$;

-- Le délai est-il passé ? Pendant une manche, le serveur joue la carte de celui dont c'est le tour ; après un
-- décompte, il donne la manche suivante. (Le verrou évite de jouer deux fois le même tour.)
create or replace function public._sz_temps(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.sz_salons;
begin
  select * into s from public.sz_salons where code = p_code and partie > 0 and phase in ('jeu', 'decompte') and tour_fin <= now() and expire_le > now() for update;
  if not found then return; end if;
  if s.phase = 'decompte' then
    perform public._sz_manche(p_code, null);
  else
    update public.sz_membres set auto = true where salon = p_code and siege = s.tour;
    perform public._sz_auto(p_code);
  end if;
  perform public._sz_avancer(p_code);
end $$;

-- Ce qu'un joueur voit de la table. La partie n'est montrée qu'aux joueurs de la table, et chacun n'y reçoit que SA
-- main : des autres, seulement le nombre de cartes. La pioche : seulement son nombre de cartes. Les cartes ramassées :
-- leur nombre, le nombre de trèfles et les deux cartes à 1 point (tout le monde les a vues passer). « journal » : les
-- dernières cartes jouées, que tout le monde a vues. « reste_ms » : temps qu'il reste, à l'instant de la réponse.
create or replace function public._sz_vue(p_code text, p_joueur text) returns jsonb
language sql stable set search_path to '' as $$
  select coalesce((select jsonb_build_object('existe', true, 'code', s.code, 'nom', s.nom, 'ouvert', s.expire_le > now(), 'max_membres', s.max_membres,
      'membre', moi.joueur is not null, 'hote', s.hote = p_joueur, 'delai', s.delai, 'cible', s.cible, 'en_cours', s.partie > 0 and s.gagnant is null,
      'membres', (select jsonb_agg(jsonb_build_object('pseudo', m.pseudo, 'hote', m.siege = 0, 'moi', m.joueur = p_joueur, 'siege', m.siege, 'en_ligne', m.vu_le > now() - interval '12 seconds',
            'parties', m.parties, 'victoires', m.victoires, 'avatar', a.avatar, 'joue', m.joue, 'abandon', m.abandon, 'auto', m.auto)
          || case when moi.joueur is not null then jsonb_build_object('score', m.score, 'cartes', cardinality(m.main), 'prises', cardinality(m.prises),
            'trefles', (select count(*)::int from unnest(m.prises) c where c / 13 = 3), 'deux', 1 = any(m.prises), 'dix', 35 = any(m.prises)) else '{}'::jsonb end order by m.siege)
        from public.sz_membres m left join public.amis_profils a on a.joueur = m.joueur where m.salon = s.code),
      'partie', case when s.partie > 0 and moi.joueur is not null then jsonb_build_object('numero', s.partie, 'coup', s.coup, 'manche', s.manche, 'phase', s.phase, 'nb', s.nb, 'premier0', s.premier0,
          'mon_siege', moi.siege, 'tour', s.tour, 'centre', to_jsonb(s.centre), 'pioche', cardinality(s.pioche), 'dernier', s.dernier, 'main', to_jsonb(moi.main), 'journal', s.journal, 'decompte', s.decompte,
          'gagnant', s.gagnant, 'fin', s.fin, 'reste_ms', case when s.gagnant is null and s.tour_fin is not null then greatest(0, extract(epoch from s.tour_fin - now()) * 1000)::int end) end)
    from public.sz_salons s left join public.sz_membres moi on moi.salon = s.code and moi.joueur = p_joueur where s.code = p_code), jsonb_build_object('existe', false))
$$;

-- Prévenir par le bandeau ceux qui ne sont pas devant la table et qui sont amis avec « de » : celui dont c'est le tour,
-- ou tous (p_tous : quelqu'un arrive, une partie commence). Une seule invitation à la fois par joueur. En partie
-- tranquille elle attend une semaine qu'il rouvre Quotidien ; sinon 10 minutes, comme les autres.
create or replace function public._sz_prevenir(p_code text, p_de text, p_tous boolean) returns void
language plpgsql set search_path to '' as $$
declare s public.sz_salons; v_vers text;
begin
  select * into s from public.sz_salons where code = p_code;
  for v_vers in select m.joueur from public.sz_membres m where m.salon = p_code and m.joueur <> p_de and not m.abandon and m.vu_le < now() - interval '12 seconds' and (p_tous or m.siege = s.tour) loop
    if public._conv_amis(p_de, v_vers) then
      delete from public.amis_invitations where de = p_de and vers = v_vers and jeu = 'szpaki' and code = p_code;
      insert into public.amis_invitations (de, vers, jeu, code, expire_le) values (p_de, v_vers, 'szpaki', p_code, now() + case when s.delai > 3600 then interval '7 days' else interval '10 minutes' end);
    end if;
  end loop;
end $$;

-- ---------- Fonctions appelées par le jeu ----------
-- Créer une table. p_delai : secondes pour jouer son tour (259200 : tranquille ; 60 : en direct ; 30 : éclair).
-- p_places : 2, 3 ou 4 joueurs. p_cible : la partie se joue en 11, 15, 21 ou 25 points.
create or replace function public.sz_creer(p_joueur text, p_pseudo text, p_delai int, p_places int, p_cible int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); i int;
begin
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if p_delai is null or p_delai not in (259200, 60, 30) then return jsonb_build_object('ok', false, 'raison', 'delai'); end if;
  if p_places is null or p_places not between 2 and 4 then return jsonb_build_object('ok', false, 'raison', 'places'); end if;
  if p_cible is null or p_cible not in (11, 15, 21, 25) then return jsonb_build_object('ok', false, 'raison', 'cible'); end if;
  if (select count(*) from public.sz_salons where hote = v_j and cree_le > now() - interval '1 day') >= 40 then return jsonb_build_object('ok', false, 'raison', 'trop_de_salons'); end if;
  delete from public.sz_salons where expire_le < now() - interval '7 days';
  for i in 1..10 loop
    v_code := upper(translate(substr(md5(random()::text || clock_timestamp()::text), 1, 6), '01', 'KX'));
    exit when not exists (select 1 from public.sz_salons where code = v_code);
  end loop;
  insert into public.sz_salons (code, nom, hote, delai, max_membres, cible) values (v_code, 'Table de ' || v_pseudo, v_j, p_delai, p_places, p_cible);
  insert into public.sz_membres (salon, joueur, siege, pseudo) values (v_code, v_j, 0, v_pseudo);
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;

-- Rejoindre une table (pas pendant une partie). Quand la table est pleine pour la première fois, la partie commence
-- aussitôt ; celui qui commence est tiré au sort.
create or replace function public.sz_rejoindre(p_code text, p_joueur text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.sz_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); v_siege int;
begin
  select * into s from public.sz_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if exists (select 1 from public.sz_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', true, 'deja', true); end if;
  if public._amis_bloque(s.hote, v_j) or public._amis_bloque(v_j, s.hote) then return jsonb_build_object('ok', false, 'raison', 'refuse'); end if;
  if (select count(*) from public.sz_membres where salon = s.code) >= s.max_membres then return jsonb_build_object('ok', false, 'raison', 'complet'); end if;
  if s.partie > 0 and s.gagnant is null then return jsonb_build_object('ok', false, 'raison', 'en_cours'); end if;
  if exists (select 1 from public.sz_membres where salon = s.code and lower(pseudo) = lower(v_pseudo)) then return jsonb_build_object('ok', false, 'raison', 'pseudo_pris'); end if;
  select min(k) into v_siege from generate_series(0, 3) k where not exists (select 1 from public.sz_membres where salon = s.code and siege = k);
  insert into public.sz_membres (salon, joueur, siege, pseudo) values (s.code, v_j, v_siege, v_pseudo);
  update public.sz_salons set expire_le = now() + interval '30 days' where code = s.code;
  if s.partie = 0 and (select count(*) from public.sz_membres where salon = s.code) >= s.max_membres then
    perform public._sz_debut(s.code, (select siege from public.sz_membres where salon = s.code order by random() limit 1));
  end if;
  perform public._sz_prevenir(s.code, v_j, true);
  return jsonb_build_object('ok', true);
end $$;

-- Commencer une partie sans attendre que la table soit pleine (l'hôte seulement, pour la première), ou la suivante
-- (n'importe quel joueur ; un autre siège commence). Il faut être au moins deux. p_partie : la partie que le téléphone
-- affiche, 0 avant la première (si deux joueurs touchent « Revanche » en même temps, une seule partie démarre).
create or replace function public.sz_demarrer(p_code text, p_joueur text, p_partie int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.sz_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_nb int; v_premier int;
begin
  perform public._sz_temps(upper(btrim(coalesce(p_code, ''))));
  select * into s from public.sz_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found or not exists (select 1 from public.sz_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme', 'salon', public._sz_vue(s.code, v_j)); end if;
  if s.partie = coalesce(p_partie, 0) and (s.partie = 0 or s.gagnant is not null) then
    select count(*) into v_nb from public.sz_membres where salon = s.code;
    if v_nb < 2 then return jsonb_build_object('ok', false, 'raison', 'seul', 'salon', public._sz_vue(s.code, v_j)); end if;
    if s.partie = 0 and s.hote <> v_j then return jsonb_build_object('ok', false, 'raison', 'hote', 'salon', public._sz_vue(s.code, v_j)); end if;
    if s.partie = 0 then select siege into v_premier from public.sz_membres where salon = s.code order by random() limit 1;
    else v_premier := (s.premier0 + 1) % v_nb; end if;
    perform public._sz_debut(s.code, v_premier);
    perform public._sz_prevenir(s.code, v_j, true);
  end if;
  return jsonb_build_object('ok', true, 'salon', public._sz_vue(s.code, v_j));
end $$;

-- Jouer une carte de sa main. p_prise : les cartes du centre qu'elle ramasse (vide : la carte est posée au centre).
-- Le serveur vérifie tout : c'est le tour du joueur, il a la carte, la prise est l'une des prises permises, et une
-- carte qui peut prendre n'est pas posée. p_partie et p_coup : ce que le téléphone a sous les yeux ; s'il est en
-- retard, ou si la même carte part deux fois, rien n'est joué. « salon » : l'état à jour, renvoyé dans tous les cas.
create or replace function public.sz_jouer(p_code text, p_joueur text, p_partie int, p_coup int, p_carte int, p_prise int[]) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.sz_salons; m public.sz_membres; v_raison text; v_prise int[] := array(select x from unnest(coalesce(p_prise, '{}'::int[])) x order by x);
begin
  perform public._sz_temps(upper(btrim(coalesce(p_code, ''))));
  select * into s from public.sz_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into m from public.sz_membres where salon = s.code and joueur = left(coalesce(p_joueur, ''), 24);
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  v_raison := case when s.expire_le <= now() then 'ferme' when s.partie = 0 or s.phase is distinct from 'jeu' then 'pas_de_partie'
    when p_partie is distinct from s.partie or p_coup is distinct from s.coup then 'retard' when not m.joue or m.abandon or s.tour is distinct from m.siege then 'pas_ton_tour'
    when p_carte is null or not (p_carte = any(m.main)) then 'carte'
    when cardinality(v_prise) = 0 and exists (select 1 from public._sz_options(s.centre, p_carte)) then 'prise_obligatoire'
    when cardinality(v_prise) > 0 and not exists (select 1 from public._sz_options(s.centre, p_carte) o where o = v_prise) then 'prise' end;
  if v_raison is not null then return jsonb_build_object('ok', false, 'raison', v_raison, 'salon', public._sz_vue(s.code, m.joueur)); end if;
  perform public._sz_poser(s.code, p_carte, v_prise);
  update public.sz_membres set vu_le = now(), auto = false where salon = s.code and joueur = m.joueur;
  update public.sz_salons set expire_le = now() + interval '30 days' where code = s.code;
  perform public._sz_avancer(s.code);
  perform public._sz_prevenir(s.code, m.joueur, false);
  return jsonb_build_object('ok', true, 'salon', public._sz_vue(s.code, m.joueur));
end $$;

-- Après un décompte : donner la manche suivante (n'importe quel joueur de la partie qui n'a pas abandonné). p_manche :
-- la manche que le téléphone vient de voir finir (si deux joueurs la demandent en même temps, une seule manche est donnée).
create or replace function public.sz_suite(p_code text, p_joueur text, p_partie int, p_manche int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.sz_salons; m public.sz_membres;
begin
  perform public._sz_temps(upper(btrim(coalesce(p_code, ''))));
  select * into s from public.sz_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into m from public.sz_membres where salon = s.code and joueur = left(coalesce(p_joueur, ''), 24);
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.partie > 0 and s.partie = p_partie and s.phase = 'decompte' and s.manche = p_manche and s.expire_le > now() and m.joue and not m.abandon then
    perform public._sz_manche(s.code, null);
    update public.sz_membres set vu_le = now(), auto = false where salon = s.code and joueur = m.joueur;
    update public.sz_salons set expire_le = now() + interval '30 days' where code = s.code;
    perform public._sz_avancer(s.code);
    perform public._sz_prevenir(s.code, m.joueur, false);
  end if;
  return jsonb_build_object('ok', true, 'salon', public._sz_vue(s.code, m.joueur));
end $$;

-- Abandonner la partie en cours. S'il ne reste qu'un joueur, il gagne ; sinon la partie continue et le serveur joue
-- les cartes du joueur parti, tout de suite quand vient son tour.
create or replace function public.sz_abandonner(p_code text, p_joueur text, p_partie int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.sz_salons; m public.sz_membres;
begin
  perform public._sz_temps(upper(btrim(coalesce(p_code, ''))));
  select * into s from public.sz_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into m from public.sz_membres where salon = s.code and joueur = left(coalesce(p_joueur, ''), 24);
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.partie > 0 and s.partie = p_partie and s.gagnant is null and s.expire_le > now() and m.joue and not m.abandon then
    update public.sz_membres set abandon = true where salon = s.code and joueur = m.joueur;
    if (select count(*) from public.sz_membres where salon = s.code and joue and not abandon) < 2 then
      perform public._sz_finir_abandon(s.code);
    elsif s.phase = 'jeu' and s.tour = m.siege then
      perform public._sz_avancer(s.code);
      perform public._sz_prevenir(s.code, m.joueur, false);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'salon', public._sz_vue(s.code, m.joueur));
end $$;

-- État de la table, demandé toutes les secondes ou presque par un téléphone qui l'affiche. Être là vaut réponse à
-- l'invitation, et rend la main à un joueur dont le serveur jouait les tours (si c'est son tour, il a de nouveau tout
-- son délai).
create or replace function public.sz_etat(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, ''))); m public.sz_membres;
begin
  select * into m from public.sz_membres where salon = v_code and joueur = v_j;
  if found then
    update public.sz_membres set vu_le = now(), auto = false where salon = v_code and joueur = v_j;
    update public.amis_invitations set etat = 'acceptee' where vers = v_j and jeu = 'szpaki' and code = v_code and etat = 'envoyee';
    if m.auto then update public.sz_salons set tour_fin = now() + delai * interval '1 second' where code = v_code and partie > 0 and phase = 'jeu' and tour = m.siege; end if;
  end if;
  perform public._sz_temps(v_code);
  return public._sz_vue(v_code, v_j);
end $$;

-- ---------- Fonctions existantes, avec le jeu « szpaki » en plus ----------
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
  elsif p_jeu = 'couleur' then   -- « a_moi » : la manche attend que ce joueur se dise prêt ; « duree » : secondes de la course
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false),
        'a_moi', s.expire_le > now() and s.manche > 0 and s.gagnant is null and s.depart_le is null and coalesce(bool_or(m.joueur = p_joueur and not m.pret), false),
        'duree', public._pc_duree(s.format), 'format', s.format) into r
    from public.pc_salons s left join public.pc_membres m on m.salon = s.code where s.code = p_code group by s.code;
  elsif p_jeu = 'yams' then   -- « a_moi » : c'est le tour de ce joueur ; « duree » : secondes pour jouer un tour
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false),
        'a_moi', s.expire_le > now() and s.partie > 0 and s.gagnant is null and coalesce(bool_or(m.joueur = p_joueur and m.siege = s.tour), false), 'duree', s.delai) into r
    from public.ym_salons s left join public.ym_membres m on m.salon = s.code where s.code = p_code group by s.code;
  elsif p_jeu = 'szpaki' then   -- « a_moi » : c'est à ce joueur de jouer une carte ; « duree » : secondes pour jouer un tour
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false),
        'a_moi', s.expire_le > now() and s.partie > 0 and s.gagnant is null and s.phase = 'jeu' and coalesce(bool_or(m.joueur = p_joueur and m.joue and not m.abandon and m.siege = s.tour), false), 'duree', s.delai) into r
    from public.sz_salons s left join public.sz_membres m on m.salon = s.code where s.code = p_code group by s.code;
  end if;
  return coalesce(r, jsonb_build_object('ouvert', false, 'max', 0, 'nb', 0, 'membre', false));
end $$;
-- Bilan d'un salon, pour la carte et le total de la conversation. Dames, Passe-couleur et yams : parties finies, nulles comprises.
-- Szpaki : parties finies (il y a toujours un vainqueur).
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
  elsif p_jeu = 'couleur' then
    select s.manche - case when s.manche > 0 and s.gagnant is null then 1 else 0 end into v_n from public.pc_salons s where s.code = p_code;
    select jsonb_agg(jsonb_build_object('j', joueur, 'p', pseudo, 'v', victoires) order by victoires desc, pseudo) into v_scores from public.pc_membres where salon = p_code and parties > 0;
  elsif p_jeu = 'yams' then
    select s.partie - case when s.partie > 0 and s.gagnant is null then 1 else 0 end into v_n from public.ym_salons s where s.code = p_code;
    select jsonb_agg(jsonb_build_object('j', joueur, 'p', pseudo, 'v', victoires) order by victoires desc, pseudo) into v_scores from public.ym_membres where salon = p_code and parties > 0;
  elsif p_jeu = 'szpaki' then
    select s.partie - case when s.partie > 0 and s.gagnant is null then 1 else 0 end into v_n from public.sz_salons s where s.code = p_code;
    select jsonb_agg(jsonb_build_object('j', joueur, 'p', pseudo, 'v', victoires) order by victoires desc, pseudo) into v_scores from public.sz_membres where salon = p_code and parties > 0;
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
    when 'couleur' then exists (select 1 from public.pc_membres m join public.pc_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now())
    when 'yams' then exists (select 1 from public.ym_membres m join public.ym_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now())
    when 'szpaki' then exists (select 1 from public.sz_membres m join public.sz_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now())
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
-- puissance 4, de bataille navale, de dames et de Passe-couleur entre les deux se ferment, comme les tables de yams
-- et de Szpaki tenues par l'un des deux où l'autre est assis.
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
  update public.pc_salons s set expire_le = now() where s.expire_le > now()
    and exists (select 1 from public.pc_membres where salon = s.code and joueur = p_qui) and exists (select 1 from public.pc_membres where salon = s.code and joueur = p_cible);
  update public.ym_salons s set expire_le = now() where s.expire_le > now() and s.hote in (p_qui, p_cible)
    and exists (select 1 from public.ym_membres where salon = s.code and joueur = p_qui) and exists (select 1 from public.ym_membres where salon = s.code and joueur = p_cible);
  update public.sz_salons s set expire_le = now() where s.expire_le > now() and s.hote in (p_qui, p_cible)
    and exists (select 1 from public.sz_membres where salon = s.code and joueur = p_qui) and exists (select 1 from public.sz_membres where salon = s.code and joueur = p_cible);
end $$;

-- ---------- Droits : seules les fonctions sz_* sont appelables avec la clé publique ----------
-- (« create or replace » ne change pas les droits des quatre fonctions existantes.)
revoke all on function public._sz_options(int[], int), public._sz_donne(text), public._sz_manche(text, int[]), public._sz_compter(text, jsonb), public._sz_poser(text, int, int[]), public._sz_auto(text),
  public._sz_avancer(text), public._sz_debut(text, int), public._sz_finir_abandon(text), public._sz_temps(text), public._sz_vue(text, text), public._sz_prevenir(text, text, boolean) from public, anon, authenticated;
revoke all on function public.sz_creer(text, text, int, int, int), public.sz_rejoindre(text, text, text), public.sz_demarrer(text, text, int), public.sz_jouer(text, text, int, int, int, int[]),
  public.sz_suite(text, text, int, int), public.sz_abandonner(text, text, int), public.sz_etat(text, text) from public, authenticated;
grant execute on function public.sz_creer(text, text, int, int, int), public.sz_rejoindre(text, text, text), public.sz_demarrer(text, text, int), public.sz_jouer(text, text, int, int, int, int[]),
  public.sz_suite(text, text, int, int), public.sz_abandonner(text, text, int), public.sz_etat(text, text) to anon;

commit;
