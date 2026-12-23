-- Quotidien — mini-jeu « Yams » entre amis (23/12/2026).
--
-- Une table (code de 6 caractères) : 2 à 4 joueurs, une partie après l'autre. Le nombre de places est choisi à la
-- création ; la première partie commence dès que la table est pleine, ou plus tôt si l'hôte le décide (au moins deux
-- joueurs). On ne rejoint pas une table pendant une partie ; entre deux parties, oui, s'il reste une place.
-- Règles, les mêmes que yams.js (le compte des points est comparé par tests/test_yams_sql.js) : cinq dés, treize tours
-- chacun ; à son tour, trois lancers au plus (on garde les dés qu'on veut entre deux lancers), puis on note les dés dans
-- une case vide de sa grille (0 point si les dés n'y correspondent pas). As à Six : somme des dés de cette valeur, et 35
-- points de bonus si ces six cases atteignent 63 ; Brelan et Carré : total des dés ; Full 25 ; Petite suite 30 ; Grande
-- suite 40 ; Yams 50 ; Chance : total des dés. Le plus grand total gagne ; à égalité en tête, personne ne gagne.
-- C'EST LE SERVEUR QUI LANCE LES DÉS (_ym_des) et qui compte les points (_ym_points) : un téléphone ne peut ni choisir
-- ses dés, ni noter autre chose que ce qu'ils valent, ni jouer hors de son tour.
-- Contre le robot, tout se passe dans le navigateur : rien ici.
-- Une case : 0 à 12 (As, Deux, Trois, Quatre, Cinq, Six, Brelan, Carré, Full, Petite suite, Grande suite, Yams, Chance).
-- Une grille : 13 nombres, -1 pour une case vide.
-- Rythme, choisi à la création : tranquille (3 jours pour jouer son tour, on joue quand on veut), en direct (60 secondes
-- par tour) ou éclair (30 secondes). Délai passé : le serveur joue le tour à la place du joueur (_ym_temps : il lance
-- si besoin, puis note là où les dés rapportent le plus), et ses tours suivants passent en 5 secondes tant qu'il n'est
-- pas revenu devant la table. C'est le serveur qui compte, à chaque appel.
-- Siège 0 : celui qui a créé la table ; les autres dans l'ordre d'arrivée. « premier » : le siège qui commence la partie,
-- tiré au sort à la première, puis à tour de rôle.
-- Abandonner : on ne joue plus cette partie, elle continue entre les autres ; s'il n'en reste qu'un, il la gagne.
-- Quand un joueur arrive, lance une partie ou finit son tour et qu'un ami n'est pas devant la table, cet ami reçoit une
-- invitation (bandeau).
--
-- Quatre fonctions existantes apprennent le jeu « yams » : _conv_salon et _conv_bilan (carte et résultats dans une
-- conversation), am_inviter, _amis_bloquer (un blocage ferme les tables de l'un où l'autre est assis). Leur version de
-- référence est DÉSORMAIS ICI : rejouer sql/2026-12-21_amis_petits_chevaux.sql, sql/2026-12-22_conversations.sql,
-- sql/2026-12-22_puissance4.sql, sql/2026-12-22_derniere_carte.sql, sql/2026-12-22_echecs.sql,
-- sql/2026-12-22_bataille_navale.sql, sql/2026-12-23_dames.sql ou sql/2026-12-23_passe_couleur.sql impose de rejouer ce
-- fichier ensuite. Les branches des autres jeux sont recopiées telles quelles de sql/2026-12-23_passe_couleur.sql
-- (appliqué avant celui-ci).
-- GARDE-FOU : ces quatre fonctions sont réécrites en entier par chaque nouveau jeu. Si la base connaît déjà un jeu que
-- ce fichier ne connaît pas (ajouté entre-temps par un autre fichier), ce fichier s'arrête sans rien changer, au lieu
-- d'effacer ce jeu des invitations et des conversations : il faut alors reporter ici les lignes de ce jeu.
-- Il peut être rejoué tel quel.
-- Tables illisibles avec la clé publique : tout passe par les fonctions ym_*. L'identifiant d'un joueur ne sort jamais.
-- Retour arrière : remettre les quatre fonctions d'avant (sql/2026-12-23_passe_couleur.sql), supprimer ym_* et _ym_*,
-- les lignes « yams » de conv_messages et amis_invitations, remettre les contraintes « jeu », puis supprimer les
-- tables ym_*. Reproduit par tests/yams_base.js.

begin;

-- Garde-fou : aucun jeu inconnu de ce fichier dans la base (voir plus haut).
do $$
declare v_def text; v_inconnus text;
begin
  for v_def in select pg_catalog.pg_get_constraintdef(c.oid) from pg_catalog.pg_constraint c where c.conname in ('amis_invitations_jeu_check', 'conv_messages_jeu_check') loop
    select string_agg(m[1], ', ') into v_inconnus from regexp_matches(v_def, '''([a-z0-9_]+)''', 'g') m where m[1] not in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur', 'yams');
    if v_inconnus is not null then
      raise exception 'Yams : la base connaît un jeu que ce fichier ne connaît pas (%). Reporter ce jeu dans _conv_salon, _conv_bilan, am_inviter, _amis_bloquer et les deux contraintes « jeu » de ce fichier avant de le rejouer.', v_inconnus;
    end if;
  end loop;
end $$;

create table if not exists public.ym_salons (
  code text primary key,
  nom text not null,
  hote text not null,
  max_membres int not null default 2 check (max_membres between 2 and 4),
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '30 days',
  delai int not null default 259200,         -- secondes pour jouer son tour : 259200 (tranquille, 3 jours), 60 (en direct) ou 30 (éclair)
  partie int not null default 0,             -- numéro de la partie ; 0 : pas encore commencée
  premier int not null default 0,            -- siège qui a commencé cette partie
  tour int,                                  -- siège de celui qui joue ; null : pas de partie en cours
  des int[] not null default '{}',           -- les cinq dés du tour ; vide : pas encore lancés
  lancers int not null default 0,            -- lancers faits dans ce tour (0 à 3)
  coup int not null default 0,               -- actions faites dans la partie (un lancer ou une case notée) : écarte un envoi en double ou en retard
  tour_fin timestamptz,                      -- heure limite du tour ; passée, le serveur joue pour ce joueur
  gagnant int,                               -- siège du vainqueur, -1 : égalité en tête, null : partie en cours ou pas commencée
  fin text                                   -- 'grille' (toutes les cases sont remplies) ou 'abandon'
);
create table if not exists public.ym_membres (
  salon text not null references public.ym_salons(code) on delete cascade,
  joueur text not null,
  siege int not null check (siege between 0 and 3),
  pseudo text not null,
  vu_le timestamptz not null default now(),
  parties int not null default 0,
  victoires int not null default 0,
  grille int[] not null default '{-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1}',   -- points des 13 cases, -1 : case vide
  joue boolean not null default false,       -- était à la table au début de la partie en cours (ou de la dernière)
  abandon boolean not null default false,    -- a abandonné cette partie : on ne lui donne plus la main
  auto boolean not null default false,       -- son dernier tour a été joué par le serveur : les suivants passent en 5 secondes, jusqu'à son retour
  primary key (salon, joueur),
  unique (salon, siege)
);
create index if not exists ym_membres_joueur on public.ym_membres (joueur);
create index if not exists ym_salons_hote on public.ym_salons (hote, cree_le);
alter table public.ym_salons enable row level security;
alter table public.ym_membres enable row level security;
revoke all on public.ym_salons, public.ym_membres from anon, authenticated;

alter table public.amis_invitations drop constraint if exists amis_invitations_jeu_check;
alter table public.amis_invitations add constraint amis_invitations_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur', 'yams'));
alter table public.conv_messages drop constraint if exists conv_messages_jeu_check;
alter table public.conv_messages add constraint conv_messages_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur', 'yams'));

-- ---------- Points ----------
-- Points de cinq dés dans une case (0 à 12, dans l'ordre de CASES dans yams.js). Les mêmes règles que « points » dans
-- yams.js (comparées par tests/test_yams_sql.js, sur tous les lancers possibles).
create or replace function public._ym_points(p_des int[], p_case int) returns int
language sql immutable set search_path to '' as $$
  with d as (select v, count(*)::int as n from unnest(p_des) v group by v),
       s as (select coalesce(sum(v * n), 0)::int as total, coalesce(max(n), 0) as maxi, count(*)::int as faces from d)
  select case
    when p_case between 0 and 5 then coalesce((select v * n from d where v = p_case + 1), 0)
    when p_case = 6 then case when s.maxi >= 3 then s.total else 0 end
    when p_case = 7 then case when s.maxi >= 4 then s.total else 0 end
    when p_case = 8 then case when s.maxi = 3 and s.faces = 2 then 25 else 0 end
    when p_case = 9 then case when (select count(*) from d where v between 1 and 4) = 4 or (select count(*) from d where v between 2 and 5) = 4 or (select count(*) from d where v between 3 and 6) = 4 then 30 else 0 end
    when p_case = 10 then case when s.faces = 5 and (select count(*) from d where v in (1, 6)) < 2 then 40 else 0 end
    when p_case = 11 then case when s.maxi = 5 then 50 else 0 end
    when p_case = 12 then s.total
    else 0 end
  from s
$$;
-- Total d'une grille : les cases remplies, plus 35 si les six premières atteignent 63.
create or replace function public._ym_total(p_grille int[]) returns int
language sql immutable set search_path to '' as $$
  select coalesce(sum(greatest(x, 0)), 0)::int + case when coalesce(sum(greatest(x, 0)) filter (where i <= 6), 0) >= 63 then 35 else 0 end
  from unnest(p_grille) with ordinality as u(x, i)
$$;
-- Les dés après un lancer : ceux qu'on garde (« 1 » dans p_garder, à la même place) restent, les autres sont tirés.
-- Sans dés (premier lancer du tour), les cinq sont tirés.
create or replace function public._ym_des(p_des int[], p_garder text) returns int[]
language sql volatile set search_path to '' as $$
  select array_agg(case when cardinality(p_des) = 5 and substr(p_garder, i, 1) = '1' then p_des[i] else 1 + floor(random() * 6)::int end order by i) from generate_series(1, 5) i
$$;

-- ---------- Tables ----------
-- Ce qu'un joueur voit de la table. Les grilles et la partie ne sont montrées qu'aux joueurs de la table.
-- « reste_ms » : temps qu'il reste à celui qui joue, à l'instant de la réponse.
create or replace function public._ym_vue(p_code text, p_joueur text) returns jsonb
language sql stable set search_path to '' as $$
  select coalesce((select jsonb_build_object('existe', true, 'code', s.code, 'nom', s.nom, 'ouvert', s.expire_le > now(), 'max_membres', s.max_membres,
      'membre', moi.joueur is not null, 'hote', s.hote = p_joueur, 'delai', s.delai, 'en_cours', s.partie > 0 and s.gagnant is null,
      'membres', (select jsonb_agg(jsonb_build_object('pseudo', m.pseudo, 'hote', m.siege = 0, 'moi', m.joueur = p_joueur, 'siege', m.siege, 'en_ligne', m.vu_le > now() - interval '12 seconds',
          'parties', m.parties, 'victoires', m.victoires, 'avatar', a.avatar, 'joue', m.joue, 'abandon', m.abandon, 'auto', m.auto,
          'grille', case when moi.joueur is not null then to_jsonb(m.grille) end, 'total', case when moi.joueur is not null then public._ym_total(m.grille) end) order by m.siege)
        from public.ym_membres m left join public.amis_profils a on a.joueur = m.joueur where m.salon = s.code),
      'partie', case when s.partie > 0 and moi.joueur is not null then jsonb_build_object('numero', s.partie, 'coup', s.coup, 'mon_siege', moi.siege, 'tour', s.tour,
          'des', to_jsonb(s.des), 'lancers', s.lancers, 'gagnant', s.gagnant, 'fin', s.fin,
          'reste_ms', case when s.gagnant is null then greatest(0, extract(epoch from s.tour_fin - now()) * 1000)::int end) end)
    from public.ym_salons s left join public.ym_membres moi on moi.salon = s.code and moi.joueur = p_joueur where s.code = p_code), jsonb_build_object('existe', false))
$$;

-- Début d'une partie : tous ceux qui sont à la table jouent, grilles vides. p_premier : le siège qui commence.
create or replace function public._ym_debut(p_code text, p_premier int) returns void
language sql set search_path to '' as $$
  update public.ym_membres set grille = array_fill(-1, array[13]), joue = true, abandon = false, auto = false where salon = p_code;
  update public.ym_salons set partie = partie + 1, premier = p_premier, tour = p_premier, des = '{}', lancers = 0, coup = 0, gagnant = null, fin = null,
    tour_fin = now() + delai * interval '1 second', expire_le = now() + interval '30 days' where code = p_code;
$$;

-- Fin d'une partie : le plus grand total parmi ceux qui n'ont pas abandonné gagne ; à égalité en tête, personne (-1).
create or replace function public._ym_finir(p_code text, p_fin text) returns void
language plpgsql set search_path to '' as $$
declare v_max int; v_nb int; v_gagnant int;
begin
  select max(public._ym_total(grille)) into v_max from public.ym_membres where salon = p_code and joue and not abandon;
  select count(*), min(siege) into v_nb, v_gagnant from public.ym_membres where salon = p_code and joue and not abandon and public._ym_total(grille) = v_max;
  update public.ym_salons set gagnant = case when v_nb = 1 then v_gagnant else -1 end, fin = p_fin, tour = null, des = '{}', lancers = 0, tour_fin = null where code = p_code;
  update public.ym_membres set parties = parties + 1, victoires = victoires + case when v_nb = 1 and siege = v_gagnant then 1 else 0 end where salon = p_code and joue;
end $$;

-- Au joueur suivant : le prochain siège, en tournant, qui joue encore et dont la grille n'est pas pleine. S'il ne reste
-- qu'un joueur (les autres ont abandonné), ou si toutes les grilles sont pleines, la partie est finie.
-- Un joueur dont le serveur a joué le dernier tour n'a que 5 secondes : on ne l'attend pas à chaque tour.
create or replace function public._ym_suivant(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.ym_salons; v_siege int; v_auto boolean;
begin
  select * into s from public.ym_salons where code = p_code;
  if (select count(*) from public.ym_membres where salon = p_code and joue and not abandon) < 2 then perform public._ym_finir(p_code, 'abandon'); return; end if;
  select m.siege, m.auto into v_siege, v_auto from public.ym_membres m where m.salon = p_code and m.joue and not m.abandon and -1 = any(m.grille)
  order by (m.siege - s.tour + 3) % 4 limit 1;
  if v_siege is null then perform public._ym_finir(p_code, 'grille'); return; end if;
  update public.ym_salons set tour = v_siege, des = '{}', lancers = 0, tour_fin = now() + case when v_auto then interval '5 seconds' else delai * interval '1 second' end where code = p_code;
end $$;

-- Le délai du tour est-il passé ? Si oui, le serveur joue pour ce joueur : il lance les dés s'ils ne l'ont pas été,
-- puis note là où ils rapportent le plus (à égalité, la première case). (Le verrou évite de jouer deux fois le même tour.)
create or replace function public._ym_temps(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.ym_salons; m public.ym_membres; v_des int[]; v_case int;
begin
  select * into s from public.ym_salons where code = p_code and partie > 0 and gagnant is null and tour_fin <= now() and expire_le > now() for update;
  if not found then return; end if;
  select * into m from public.ym_membres where salon = p_code and siege = s.tour;
  v_des := case when s.lancers = 0 then public._ym_des('{}', '') else s.des end;
  select k into v_case from generate_series(0, 12) k where m.grille[k + 1] < 0 order by public._ym_points(v_des, k) desc, k limit 1;
  update public.ym_membres set grille[v_case + 1] = public._ym_points(v_des, v_case), auto = true where salon = p_code and joueur = m.joueur;
  update public.ym_salons set coup = coup + 1 where code = p_code;
  perform public._ym_suivant(p_code);
end $$;

-- Prévenir par le bandeau ceux qui ne sont pas devant la table et qui sont amis avec « de » : celui dont c'est le tour,
-- ou tous (p_tous : quelqu'un arrive, une partie commence). Une seule invitation à la fois par joueur. En partie
-- tranquille elle attend une semaine qu'il rouvre Quotidien ; sinon 10 minutes, comme les autres.
create or replace function public._ym_prevenir(p_code text, p_de text, p_tous boolean) returns void
language plpgsql set search_path to '' as $$
declare s public.ym_salons; v_vers text;
begin
  select * into s from public.ym_salons where code = p_code;
  for v_vers in select m.joueur from public.ym_membres m where m.salon = p_code and m.joueur <> p_de and m.vu_le < now() - interval '12 seconds' and (p_tous or m.siege = s.tour) loop
    if public._conv_amis(p_de, v_vers) then
      delete from public.amis_invitations where de = p_de and vers = v_vers and jeu = 'yams' and code = p_code;
      insert into public.amis_invitations (de, vers, jeu, code, expire_le) values (p_de, v_vers, 'yams', p_code, now() + case when s.delai > 3600 then interval '7 days' else interval '10 minutes' end);
    end if;
  end loop;
end $$;

-- ---------- Fonctions appelées par le jeu ----------
-- Créer une table. p_delai : secondes pour jouer son tour (259200 : tranquille ; 60 : en direct ; 30 : éclair).
-- p_places : 2, 3 ou 4 joueurs.
create or replace function public.ym_creer(p_joueur text, p_pseudo text, p_delai int, p_places int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); i int;
begin
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if p_delai is null or p_delai not in (259200, 60, 30) then return jsonb_build_object('ok', false, 'raison', 'delai'); end if;
  if p_places is null or p_places not between 2 and 4 then return jsonb_build_object('ok', false, 'raison', 'places'); end if;
  if (select count(*) from public.ym_salons where hote = v_j and cree_le > now() - interval '1 day') >= 40 then return jsonb_build_object('ok', false, 'raison', 'trop_de_salons'); end if;
  delete from public.ym_salons where expire_le < now() - interval '7 days';
  for i in 1..10 loop
    v_code := upper(translate(substr(md5(random()::text || clock_timestamp()::text), 1, 6), '01', 'KX'));
    exit when not exists (select 1 from public.ym_salons where code = v_code);
  end loop;
  insert into public.ym_salons (code, nom, hote, delai, max_membres) values (v_code, 'Table de ' || v_pseudo, v_j, p_delai, p_places);
  insert into public.ym_membres (salon, joueur, siege, pseudo) values (v_code, v_j, 0, v_pseudo);
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;

-- Rejoindre une table (pas pendant une partie). Quand la table est pleine pour la première fois, la partie commence
-- aussitôt ; celui qui commence est tiré au sort.
create or replace function public.ym_rejoindre(p_code text, p_joueur text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.ym_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); v_siege int;
begin
  select * into s from public.ym_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if exists (select 1 from public.ym_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', true, 'deja', true); end if;
  if public._amis_bloque(s.hote, v_j) or public._amis_bloque(v_j, s.hote) then return jsonb_build_object('ok', false, 'raison', 'refuse'); end if;
  if (select count(*) from public.ym_membres where salon = s.code) >= s.max_membres then return jsonb_build_object('ok', false, 'raison', 'complet'); end if;
  if s.partie > 0 and s.gagnant is null then return jsonb_build_object('ok', false, 'raison', 'en_cours'); end if;
  if exists (select 1 from public.ym_membres where salon = s.code and lower(pseudo) = lower(v_pseudo)) then return jsonb_build_object('ok', false, 'raison', 'pseudo_pris'); end if;
  select min(k) into v_siege from generate_series(0, 3) k where not exists (select 1 from public.ym_membres where salon = s.code and siege = k);
  insert into public.ym_membres (salon, joueur, siege, pseudo) values (s.code, v_j, v_siege, v_pseudo);
  update public.ym_salons set expire_le = now() + interval '30 days' where code = s.code;
  if s.partie = 0 and (select count(*) from public.ym_membres where salon = s.code) >= s.max_membres then
    perform public._ym_debut(s.code, (select siege from public.ym_membres where salon = s.code order by random() limit 1));
  end if;
  perform public._ym_prevenir(s.code, v_j, true);
  return jsonb_build_object('ok', true);
end $$;

-- Commencer une partie sans attendre que la table soit pleine (l'hôte seulement, pour la première), ou la suivante
-- (n'importe quel joueur ; un autre siège commence). Il faut être au moins deux. p_partie : la partie que le téléphone
-- affiche, 0 avant la première (si deux joueurs touchent « Revanche » en même temps, une seule partie démarre).
create or replace function public.ym_demarrer(p_code text, p_joueur text, p_partie int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.ym_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_premier int;
begin
  perform public._ym_temps(upper(btrim(coalesce(p_code, ''))));
  select * into s from public.ym_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found or not exists (select 1 from public.ym_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme', 'salon', public._ym_vue(s.code, v_j)); end if;
  if s.partie = coalesce(p_partie, 0) and (s.partie = 0 or s.gagnant is not null) then
    if (select count(*) from public.ym_membres where salon = s.code) < 2 then return jsonb_build_object('ok', false, 'raison', 'seul', 'salon', public._ym_vue(s.code, v_j)); end if;
    if s.partie = 0 and s.hote <> v_j then return jsonb_build_object('ok', false, 'raison', 'hote', 'salon', public._ym_vue(s.code, v_j)); end if;
    if s.partie = 0 then select siege into v_premier from public.ym_membres where salon = s.code order by random() limit 1;
    else select siege into v_premier from public.ym_membres where salon = s.code order by (siege - s.premier + 3) % 4 limit 1; end if;
    perform public._ym_debut(s.code, v_premier);
    perform public._ym_prevenir(s.code, v_j, true);
  end if;
  return jsonb_build_object('ok', true, 'salon', public._ym_vue(s.code, v_j));
end $$;

-- Lancer les dés : les cinq au premier lancer du tour, puis seulement ceux qu'on ne garde pas (p_garder : cinq
-- caractères, « 1 » pour un dé gardé, dans l'ordre des dés), trois lancers au plus. C'est le serveur qui tire les dés.
-- p_partie et p_coup : ce que le téléphone a sous les yeux. S'il est en retard, ou si le même lancer part deux fois,
-- rien n'est lancé. « salon » : l'état à jour, renvoyé dans tous les cas.
create or replace function public.ym_lancer(p_code text, p_joueur text, p_partie int, p_coup int, p_garder text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.ym_salons; m public.ym_membres; v_raison text;
begin
  perform public._ym_temps(upper(btrim(coalesce(p_code, ''))));
  select * into s from public.ym_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into m from public.ym_membres where salon = s.code and joueur = left(coalesce(p_joueur, ''), 24);
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  v_raison := case when s.expire_le <= now() then 'ferme' when s.partie = 0 or s.gagnant is not null then 'pas_de_partie'
    when p_partie is distinct from s.partie or p_coup is distinct from s.coup then 'retard' when s.tour <> m.siege then 'pas_ton_tour'
    when s.lancers >= 3 then 'lancers' when s.lancers > 0 and coalesce(p_garder, '') !~ '^[01]{5}$' then 'garder' end;
  if v_raison is not null then return jsonb_build_object('ok', false, 'raison', v_raison, 'salon', public._ym_vue(s.code, m.joueur)); end if;
  update public.ym_salons set des = public._ym_des(s.des, p_garder), lancers = s.lancers + 1, coup = s.coup + 1, expire_le = now() + interval '30 days' where code = s.code;
  update public.ym_membres set vu_le = now(), auto = false where salon = s.code and joueur = m.joueur;
  return jsonb_build_object('ok', true, 'salon', public._ym_vue(s.code, m.joueur));
end $$;

-- Noter les dés dans une case vide de sa grille (0 à 12) : le serveur compte les points, puis passe au joueur suivant.
create or replace function public.ym_noter(p_code text, p_joueur text, p_partie int, p_coup int, p_case int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.ym_salons; m public.ym_membres; v_raison text;
begin
  perform public._ym_temps(upper(btrim(coalesce(p_code, ''))));
  select * into s from public.ym_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into m from public.ym_membres where salon = s.code and joueur = left(coalesce(p_joueur, ''), 24);
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  v_raison := case when s.expire_le <= now() then 'ferme' when s.partie = 0 or s.gagnant is not null then 'pas_de_partie'
    when p_partie is distinct from s.partie or p_coup is distinct from s.coup then 'retard' when s.tour <> m.siege then 'pas_ton_tour'
    when s.lancers = 0 then 'pas_lance' when p_case is null or p_case not between 0 and 12 or m.grille[p_case + 1] >= 0 then 'case' end;
  if v_raison is not null then return jsonb_build_object('ok', false, 'raison', v_raison, 'salon', public._ym_vue(s.code, m.joueur)); end if;
  update public.ym_membres set grille[p_case + 1] = public._ym_points(s.des, p_case), vu_le = now(), auto = false where salon = s.code and joueur = m.joueur;
  update public.ym_salons set coup = s.coup + 1, expire_le = now() + interval '30 days' where code = s.code;
  perform public._ym_suivant(s.code);
  perform public._ym_prevenir(s.code, m.joueur, false);
  return jsonb_build_object('ok', true, 'salon', public._ym_vue(s.code, m.joueur));
end $$;

-- Abandonner la partie en cours : on ne joue plus, la partie continue entre les autres ; s'il n'en reste qu'un, il gagne.
create or replace function public.ym_abandonner(p_code text, p_joueur text, p_partie int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.ym_salons; m public.ym_membres;
begin
  perform public._ym_temps(upper(btrim(coalesce(p_code, ''))));
  select * into s from public.ym_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into m from public.ym_membres where salon = s.code and joueur = left(coalesce(p_joueur, ''), 24);
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.partie > 0 and s.partie = p_partie and s.gagnant is null and s.expire_le > now() and m.joue and not m.abandon then
    update public.ym_membres set abandon = true where salon = s.code and joueur = m.joueur;
    if s.tour = m.siege or (select count(*) from public.ym_membres where salon = s.code and joue and not abandon) < 2 then
      perform public._ym_suivant(s.code);
      perform public._ym_prevenir(s.code, m.joueur, false);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'salon', public._ym_vue(s.code, m.joueur));
end $$;

-- État de la table, demandé toutes les secondes ou presque par un téléphone qui l'affiche. Être là vaut réponse à
-- l'invitation, et rend la main à un joueur dont le serveur jouait les tours (si c'est son tour, il a de nouveau tout
-- son délai).
create or replace function public.ym_etat(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, ''))); m public.ym_membres;
begin
  select * into m from public.ym_membres where salon = v_code and joueur = v_j;
  if found then
    update public.ym_membres set vu_le = now(), auto = false where salon = v_code and joueur = v_j;
    update public.amis_invitations set etat = 'acceptee' where vers = v_j and jeu = 'yams' and code = v_code and etat = 'envoyee';
    if m.auto then update public.ym_salons set tour_fin = now() + delai * interval '1 second' where code = v_code and partie > 0 and gagnant is null and tour = m.siege; end if;
  end if;
  perform public._ym_temps(v_code);
  return public._ym_vue(v_code, v_j);
end $$;

-- ---------- Fonctions existantes, avec le jeu « yams » en plus ----------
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
  end if;
  return coalesce(r, jsonb_build_object('ouvert', false, 'max', 0, 'nb', 0, 'membre', false));
end $$;
-- Bilan d'un salon, pour la carte et le total de la conversation. Dames, Passe-couleur et yams : parties finies, nulles comprises.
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
-- tenues par l'un des deux où l'autre est assis.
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
end $$;

-- ---------- Droits : seules les fonctions ym_* sont appelables avec la clé publique ----------
-- (« create or replace » ne change pas les droits des quatre fonctions existantes.)
revoke all on function public._ym_points(int[], int), public._ym_total(int[]), public._ym_des(int[], text), public._ym_vue(text, text), public._ym_debut(text, int), public._ym_finir(text, text),
  public._ym_suivant(text), public._ym_temps(text), public._ym_prevenir(text, text, boolean) from public, anon, authenticated;
revoke all on function public.ym_creer(text, text, int, int), public.ym_rejoindre(text, text, text), public.ym_demarrer(text, text, int), public.ym_lancer(text, text, int, int, text),
  public.ym_noter(text, text, int, int, int), public.ym_abandonner(text, text, int), public.ym_etat(text, text) from public, authenticated;
grant execute on function public.ym_creer(text, text, int, int), public.ym_rejoindre(text, text, text), public.ym_demarrer(text, text, int), public.ym_lancer(text, text, int, int, text),
  public.ym_noter(text, text, int, int, int), public.ym_abandonner(text, text, int), public.ym_etat(text, text) to anon;

commit;
