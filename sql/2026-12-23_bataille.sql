-- Quotidien — mini-jeu « Bataille » (le jeu de cartes) entre amis (23/12/2026).
--
-- Une table (code de 6 caractères) : 2 à 4 joueurs, une partie après l'autre (revanche). Le nombre de places et le jeu
-- de cartes (32 ou 52) sont choisis à la création ; la première partie commence dès que la table est pleine, ou plus
-- tôt si l'hôte le décide (au moins deux joueurs). On ne rejoint pas une table pendant une partie ; entre deux, oui,
-- s'il reste une place. Un joueur peut être assis à plusieurs tables à la fois.
-- Règles, les mêmes que bataille.js (comparées par tests/test_bataille_sql.js) : toutes les cartes sont distribuées face
-- cachée ; à chaque pli, chaque joueur encore en jeu retourne la carte du dessus de son tas, la plus forte (As, Roi,
-- Dame, Valet, 10 … 2 ; la couleur ne compte pas) ramasse tout. Plus fortes cartes égales : bataille entre ces joueurs
-- seulement, une carte face cachée puis une carte retournée, autant de fois qu'il le faut. Les cinq points validés par
-- le fondateur le 23/12/2026 s'appliquent tels quels : cartes gagnées mélangées sous le tas ; joueur en bataille à une
-- carte : il la retourne sans carte cachée, sans carte il perd la bataille ; tous à court de cartes : hors jeu, le pot
-- va au gagnant du pli suivant ; cartes en trop à 3 joueurs écartées ; 20 000 retournements au plus (le plus gros tas
-- gagne). Le dernier à avoir des cartes gagne.
-- C'EST LE SERVEUR QUI TIENT LES CARTES : il mélange, distribue et retourne (_bt_pli). Un téléphone ne connaît ni
-- l'ordre de son tas, ni celui des autres, ni la valeur d'une carte face cachée : il n'envoie que « je retourne ».
-- Un pli : chaque joueur attendu (tous ceux qui jouent ; en bataille, ceux de la bataille qui ont encore une carte)
-- touche « Retourner » (bt_retourner). Dès que tous l'ont fait, le serveur retourne les cartes. Celui qui ne l'a pas
-- fait au bout de 10 secondes passe en « pilote automatique » : le serveur retourne ses cartes sans l'attendre, jusqu'à
-- ce qu'il touche de nouveau « Retourner ». Quand plus personne n'est attendu (tous en pilote automatique), le serveur
-- retourne un pli toutes les 1,5 seconde, tant qu'un téléphone regarde la table. C'est le serveur qui compte, à chaque appel.
-- Siège 0 : celui qui a créé la table ; les autres dans l'ordre d'arrivée.
-- Abandonner : on est hors jeu pour cette partie, ses cartes sont remises en jeu (elles iront au gagnant du prochain
-- pli) ; s'il ne reste qu'un joueur, il gagne.
-- Quand un joueur arrive ou lance une partie et qu'un ami n'est pas devant la table, cet ami reçoit une invitation (bandeau).
--
-- Quatre fonctions existantes apprennent le jeu « bataille » : _conv_salon et _conv_bilan (carte et résultats dans une
-- conversation), am_inviter, _amis_bloquer (un blocage ferme les tables de l'un où l'autre est assis). Leur version de
-- référence est DÉSORMAIS ICI : rejouer sql/2026-12-21_amis_petits_chevaux.sql, sql/2026-12-22_conversations.sql,
-- sql/2026-12-22_puissance4.sql, sql/2026-12-22_derniere_carte.sql, sql/2026-12-22_echecs.sql,
-- sql/2026-12-22_bataille_navale.sql, sql/2026-12-23_dames.sql, sql/2026-12-23_passe_couleur.sql,
-- sql/2026-12-23_yams.sql ou sql/2026-12-23_szpaki.sql impose de rejouer ce fichier ensuite. Les branches des autres
-- jeux sont recopiées telles quelles de sql/2026-12-23_szpaki.sql (appliqué avant celui-ci).
-- GARDE-FOU : ces quatre fonctions sont réécrites en entier par chaque nouveau jeu. Si la base connaît déjà un jeu que
-- ce fichier ne connaît pas (ajouté entre-temps par un autre fichier), ce fichier s'arrête sans rien changer, au lieu
-- d'effacer ce jeu des invitations et des conversations : il faut alors reporter ici les lignes de ce jeu.
-- Il peut être rejoué tel quel.
-- Appliqué à la base le 24/12/2026 (migrations « bataille_1_tables », « bataille_2_tables_de_jeu », « bataille_3_fonctions_communes »).
-- Tables illisibles avec la clé publique : tout passe par les fonctions bt_*. L'identifiant d'un joueur ne sort jamais.
-- Retour arrière : remettre les quatre fonctions d'avant (sql/2026-12-23_szpaki.sql), supprimer bt_* et _bt_*, les lignes
-- « bataille » de conv_messages et amis_invitations, remettre les contraintes « jeu », puis supprimer les tables bt_*.
-- Reproduit par tests/bataille_base.js.

begin;

-- Garde-fou : aucun jeu inconnu de ce fichier dans la base (voir plus haut).
do $$
declare v_def text; v_inconnus text;
begin
  for v_def in select pg_catalog.pg_get_constraintdef(c.oid) from pg_catalog.pg_constraint c where c.conname in ('amis_invitations_jeu_check', 'conv_messages_jeu_check') loop
    select string_agg(m[1], ', ') into v_inconnus from regexp_matches(v_def, '''([a-z0-9_]+)''', 'g') m where m[1] not in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur', 'yams', 'szpaki', 'bataille');
    if v_inconnus is not null then
      raise exception 'Bataille : la base connaît un jeu que ce fichier ne connaît pas (%). Reporter ce jeu dans _conv_salon, _conv_bilan, am_inviter, _amis_bloquer et les deux contraintes « jeu » de ce fichier avant de le rejouer.', v_inconnus;
    end if;
  end loop;
end $$;

create table if not exists public.bt_salons (
  code text primary key,
  nom text not null,
  hote text not null,
  max_membres int not null default 2 check (max_membres between 2 and 4),
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '30 days',
  jeu int not null default 32 check (jeu in (32, 52)),   -- le jeu de cartes : 32 (du 7 à l'As) ou 52
  partie int not null default 0,             -- numéro de la partie ; 0 : pas encore commencée
  coup int not null default 0,               -- événements de la partie (un retournement ou un abandon) : écarte un envoi en double ou en retard
  tours int not null default 0,              -- retournements faits dans la partie
  batailles int not null default 0,          -- batailles déclarées dans la partie
  pot int[] not null default '{}',           -- les cartes posées, qui attendent leur gagnant
  lice int[] not null default '{}',          -- sièges des joueurs en bataille ; vide : pas de bataille
  sortis int[] not null default '{}',        -- sièges hors jeu (plus de cartes, ou abandon), dans l'ordre où ils sont sortis
  ecart int not null default 0,              -- cartes écartées à la distribution (3 joueurs)
  dernier jsonb,                             -- le dernier événement, pour que les téléphones le montrent (jamais la valeur d'une carte cachée)
  tour_fin timestamptz,                      -- heure limite du retournement en cours ; passée, le serveur retourne pour ceux qui manquent
  gagnant int,                               -- siège du vainqueur, -1 : partie nulle, null : partie en cours ou pas commencée
  fin text                                   -- 'cartes' (un joueur a tout ramassé), 'abandon', 'limite' ou 'nul'
);
create table if not exists public.bt_membres (
  salon text not null references public.bt_salons(code) on delete cascade,
  joueur text not null,
  siege int not null check (siege between 0 and 3),
  pseudo text not null,
  vu_le timestamptz not null default now(),
  parties int not null default 0,
  victoires int not null default 0,
  tas int[] not null default '{}',           -- ses cartes, celle du dessus en premier : ne sort jamais de la base
  joue boolean not null default false,       -- était à la table au début de la partie en cours (ou de la dernière)
  abandon boolean not null default false,    -- a abandonné cette partie
  pret boolean not null default false,       -- a touché « Retourner » pour le retournement en cours
  auto boolean not null default false,       -- pilote automatique : le serveur retourne ses cartes sans l'attendre, jusqu'à ce qu'il touche « Retourner »
  primary key (salon, joueur),
  unique (salon, siege)
);
create index if not exists bt_membres_joueur on public.bt_membres (joueur);
create index if not exists bt_salons_hote on public.bt_salons (hote, cree_le);
alter table public.bt_salons enable row level security;
alter table public.bt_membres enable row level security;
revoke all on public.bt_salons, public.bt_membres from anon, authenticated;

alter table public.amis_invitations drop constraint if exists amis_invitations_jeu_check;
alter table public.amis_invitations add constraint amis_invitations_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur', 'yams', 'szpaki', 'bataille'));
alter table public.conv_messages drop constraint if exists conv_messages_jeu_check;
alter table public.conv_messages add constraint conv_messages_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur', 'yams', 'szpaki', 'bataille'));

-- ---------- Cartes ----------
-- Une carte : 0 à 51 ; valeur = carte % 13 + 1 (1 : As … 13 : Roi). Sa force : l'As bat tout (14), puis Roi (13) … 2.
-- La même que « force » dans bataille.js (comparées par tests/test_bataille_sql.js, sur les 52 cartes).
create or replace function public._bt_force(p_carte int) returns int
language sql immutable set search_path to '' as $$
  select case when p_carte % 13 = 0 then 14 else p_carte % 13 + 1 end
$$;
-- Des cartes mélangées (les cartes gagnées, avant de passer sous le tas).
create or replace function public._bt_melanger(p_cartes int[]) returns int[]
language sql volatile set search_path to '' as $$
  select coalesce(array_agg(c order by random()), '{}'::int[]) from unnest(p_cartes) c
$$;
-- Un paquet mélangé : 52 cartes, ou les 32 cartes du 7 à l'As.
create or replace function public._bt_paquet(p_jeu int) returns int[]
language sql volatile set search_path to '' as $$
  select array_agg(c order by random()) from generate_series(0, 51) c where p_jeu <> 32 or public._bt_force(c) >= 7
$$;

-- ---------- Tables ----------
-- Ce qu'un joueur voit de la table. La partie n'est montrée qu'aux joueurs de la table ; les tas ne sortent jamais :
-- seulement leur taille. « reste_ms » : temps qu'il reste pour retourner, à l'instant de la réponse.
create or replace function public._bt_vue(p_code text, p_joueur text) returns jsonb
language sql stable set search_path to '' as $$
  select coalesce((select jsonb_build_object('existe', true, 'code', s.code, 'nom', s.nom, 'ouvert', s.expire_le > now(), 'max_membres', s.max_membres,
      'membre', moi.joueur is not null, 'hote', s.hote = p_joueur, 'jeu', s.jeu, 'en_cours', s.partie > 0 and s.gagnant is null,
      'membres', (select jsonb_agg(jsonb_build_object('pseudo', m.pseudo, 'hote', m.siege = 0, 'moi', m.joueur = p_joueur, 'siege', m.siege, 'en_ligne', m.vu_le > now() - interval '12 seconds',
          'parties', m.parties, 'victoires', m.victoires, 'avatar', a.avatar, 'joue', m.joue, 'abandon', m.abandon, 'auto', m.auto, 'pret', m.pret,
          'cartes', case when moi.joueur is not null then cardinality(m.tas) end) order by m.siege)
        from public.bt_membres m left join public.amis_profils a on a.joueur = m.joueur where m.salon = s.code),
      'partie', case when s.partie > 0 and moi.joueur is not null then jsonb_build_object('numero', s.partie, 'coup', s.coup, 'tours', s.tours, 'batailles', s.batailles, 'mon_siege', moi.siege,
          'pot', cardinality(s.pot), 'lice', to_jsonb(s.lice), 'sortis', to_jsonb(s.sortis), 'ecart', s.ecart, 'gagnant', s.gagnant, 'fin', s.fin, 'dernier', s.dernier,
          'reste_ms', case when s.gagnant is null then greatest(0, extract(epoch from s.tour_fin - now()) * 1000)::int end) end)
    from public.bt_salons s left join public.bt_membres moi on moi.salon = s.code and moi.joueur = p_joueur where s.code = p_code), jsonb_build_object('existe', false))
$$;

-- Les sièges attendus pour le prochain retournement : tous ceux qui jouent encore ; en bataille, ceux de la bataille
-- qui ont encore une carte (les autres la perdent).
create or replace function public._bt_attendus(p_code text) returns int[]
language sql stable set search_path to '' as $$
  select coalesce(array_agg(m.siege order by m.siege), '{}'::int[]) from public.bt_membres m join public.bt_salons s on s.code = m.salon
  where m.salon = p_code and m.joue and not (m.siege = any(s.sortis)) and cardinality(m.tas) > 0 and (cardinality(s.lice) = 0 or m.siege = any(s.lice))
$$;
-- L'heure limite du prochain retournement : 10 secondes si quelqu'un est attendu, 1,5 seconde si tous ceux qui
-- doivent retourner sont en pilote automatique (ou si personne ne peut plus continuer la bataille).
create or replace function public._bt_attendre(p_code text) returns void
language sql set search_path to '' as $$
  update public.bt_membres set pret = false where salon = p_code and pret;
  update public.bt_salons s set tour_fin = now() + case when exists (select 1 from public.bt_membres m where m.salon = s.code and not m.auto and m.siege = any(public._bt_attendus(s.code)))
    then interval '10 seconds' else interval '1500 milliseconds' end where s.code = p_code and s.gagnant is null;
$$;

-- Début d'une partie : tous ceux qui sont à la table jouent. Le paquet est mélangé et distribué une carte à la fois, en
-- commençant par le premier siège ; les cartes qui ne se partagent pas sont écartées.
create or replace function public._bt_debut(p_code text) returns void
language plpgsql set search_path to '' as $$
declare v_p int[]; v_n int; v_part int; m record;
begin
  select count(*) into v_n from public.bt_membres where salon = p_code;
  select public._bt_paquet(jeu) into v_p from public.bt_salons where code = p_code;
  v_part := cardinality(v_p) / v_n;
  for m in select joueur, (row_number() over (order by siege))::int - 1 as rang from public.bt_membres where salon = p_code loop
    update public.bt_membres set tas = (select array_agg(v_p[i] order by i) from generate_series(1, v_part * v_n) i where (i - 1) % v_n = m.rang),
      joue = true, abandon = false, pret = false, auto = false where salon = p_code and joueur = m.joueur;
  end loop;
  update public.bt_salons set partie = partie + 1, coup = 0, tours = 0, batailles = 0, pot = '{}', lice = '{}', sortis = '{}', ecart = cardinality(v_p) - v_part * v_n,
    dernier = null, gagnant = null, fin = null, expire_le = now() + interval '30 days' where code = p_code;
  perform public._bt_attendre(p_code);
end $$;

-- La partie est-elle finie ? Un seul joueur encore en jeu : il gagne et ramasse ce qui restait posé. Plus personne :
-- partie nulle. Trop de retournements (p_limite) : le plus gros tas gagne, nulle à égalité. Rend vrai si elle est finie.
create or replace function public._bt_finir(p_code text, p_fin text) returns boolean
language plpgsql set search_path to '' as $$
declare s public.bt_salons; v_restants int[]; v_gagnant int; v_fin text := p_fin; v_max int;
begin
  select * into s from public.bt_salons where code = p_code;
  select coalesce(array_agg(siege order by siege), '{}'::int[]) into v_restants from public.bt_membres where salon = p_code and joue and not (siege = any(s.sortis));
  if cardinality(v_restants) = 1 then
    v_gagnant := v_restants[1];
    update public.bt_membres set tas = tas || public._bt_melanger(s.pot) where salon = p_code and siege = v_gagnant;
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

-- Un retournement : chaque joueur attendu retourne sa carte (en bataille : une carte cachée d'abord, s'il lui en reste
-- deux). Le même déroulé que « retourner » dans bataille.js. « dernier » garde ce que les téléphones doivent montrer :
-- { coup, bataille, joue ([{ j, cachee (vrai ou faux, jamais la carte), carte }]), forfaits, fortes, egalite, gagnant,
-- butin (nombre de cartes ramassées), reste, elimines, fin }.
create or replace function public._bt_pli(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.bt_salons; m public.bt_membres; v_bataille boolean; v_joueurs int[]; v_forfaits int[] := '{}'; v_joue jsonb := '[]'::jsonb; v_fortes int[] := '{}';
  v_pot int[]; v_lice int[]; v_sortis int[]; v_elimines int[] := '{}'; v_gagnant int := null; v_egalite boolean := false; v_reste int := 0; v_butin int := 0; v_max int := 0; v_carte int; v_fin boolean; j int;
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
        v_carte := m.tas[2]; v_pot := v_pot || m.tas[1] || v_carte;
        update public.bt_membres set tas = tas[3:] where salon = p_code and siege = j;
        v_joue := v_joue || jsonb_build_object('j', j, 'cachee', true, 'carte', v_carte);
      else
        v_carte := m.tas[1]; v_pot := v_pot || v_carte;
        update public.bt_membres set tas = tas[2:] where salon = p_code and siege = j;
        v_joue := v_joue || jsonb_build_object('j', j, 'cachee', false, 'carte', v_carte);
      end if;
      if public._bt_force(v_carte) > v_max then v_max := public._bt_force(v_carte); v_fortes := array[j];
      elsif public._bt_force(v_carte) = v_max then v_fortes := v_fortes || j; end if;
    end loop;
    if cardinality(v_fortes) = 1 then v_gagnant := v_fortes[1]; v_lice := '{}';
    else v_egalite := true; v_lice := v_fortes; end if;
  end if;
  if v_gagnant is not null then
    v_butin := cardinality(v_pot);
    update public.bt_membres set tas = tas || public._bt_melanger(v_pot) where salon = p_code and siege = v_gagnant;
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

-- Faut-il retourner maintenant ? Oui si tous les joueurs attendus qui ne sont pas en pilote automatique ont touché
-- « Retourner », ou si l'heure limite est passée : ceux qui manquent passent alors en pilote automatique.
-- Un seul retournement par appel. (Le verrou évite de retourner deux fois le même pli.)
create or replace function public._bt_avancer(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.bt_salons; v_attendus int[]; v_manquent int; v_requis int;
begin
  select * into s from public.bt_salons where code = p_code and partie > 0 and gagnant is null and expire_le > now() for update;
  if not found then return; end if;
  v_attendus := public._bt_attendus(p_code);
  select count(*) filter (where not auto), count(*) filter (where not auto and not pret) into v_requis, v_manquent from public.bt_membres where salon = p_code and siege = any(v_attendus);
  if v_requis > 0 and v_manquent = 0 then perform public._bt_pli(p_code);
  elsif s.tour_fin <= now() then
    update public.bt_membres set auto = true where salon = p_code and siege = any(v_attendus) and not auto and not pret;
    perform public._bt_pli(p_code);
  end if;
end $$;

-- Prévenir par le bandeau ceux qui ne sont pas devant la table et qui sont amis avec « de » (quelqu'un arrive, une
-- partie commence). Une seule invitation à la fois par joueur ; elle attend 10 minutes, comme les autres.
create or replace function public._bt_prevenir(p_code text, p_de text) returns void
language plpgsql set search_path to '' as $$
declare v_vers text;
begin
  for v_vers in select m.joueur from public.bt_membres m where m.salon = p_code and m.joueur <> p_de and m.vu_le < now() - interval '12 seconds' loop
    if public._conv_amis(p_de, v_vers) then
      delete from public.amis_invitations where de = p_de and vers = v_vers and jeu = 'bataille' and code = p_code;
      insert into public.amis_invitations (de, vers, jeu, code, expire_le) values (p_de, v_vers, 'bataille', p_code, now() + interval '10 minutes');
    end if;
  end loop;
end $$;

-- ---------- Fonctions appelées par le jeu ----------
-- Créer une table. p_jeu : 32 ou 52 cartes. p_places : 2, 3 ou 4 joueurs.
create or replace function public.bt_creer(p_joueur text, p_pseudo text, p_jeu int, p_places int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); i int;
begin
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if p_jeu is null or p_jeu not in (32, 52) then return jsonb_build_object('ok', false, 'raison', 'jeu'); end if;
  if p_places is null or p_places not between 2 and 4 then return jsonb_build_object('ok', false, 'raison', 'places'); end if;
  if (select count(*) from public.bt_salons where hote = v_j and cree_le > now() - interval '1 day') >= 40 then return jsonb_build_object('ok', false, 'raison', 'trop_de_salons'); end if;
  delete from public.bt_salons where expire_le < now() - interval '7 days';
  for i in 1..10 loop
    v_code := upper(translate(substr(md5(random()::text || clock_timestamp()::text), 1, 6), '01', 'KX'));
    exit when not exists (select 1 from public.bt_salons where code = v_code);
  end loop;
  insert into public.bt_salons (code, nom, hote, jeu, max_membres) values (v_code, 'Table de ' || v_pseudo, v_j, p_jeu, p_places);
  insert into public.bt_membres (salon, joueur, siege, pseudo) values (v_code, v_j, 0, v_pseudo);
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;

-- Rejoindre une table (pas pendant une partie). Quand la table est pleine pour la première fois, la partie commence aussitôt.
create or replace function public.bt_rejoindre(p_code text, p_joueur text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bt_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); v_siege int;
begin
  select * into s from public.bt_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if exists (select 1 from public.bt_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', true, 'deja', true); end if;
  if public._amis_bloque(s.hote, v_j) or public._amis_bloque(v_j, s.hote) then return jsonb_build_object('ok', false, 'raison', 'refuse'); end if;
  if (select count(*) from public.bt_membres where salon = s.code) >= s.max_membres then return jsonb_build_object('ok', false, 'raison', 'complet'); end if;
  if s.partie > 0 and s.gagnant is null then return jsonb_build_object('ok', false, 'raison', 'en_cours'); end if;
  if exists (select 1 from public.bt_membres where salon = s.code and lower(pseudo) = lower(v_pseudo)) then return jsonb_build_object('ok', false, 'raison', 'pseudo_pris'); end if;
  select min(k) into v_siege from generate_series(0, 3) k where not exists (select 1 from public.bt_membres where salon = s.code and siege = k);
  insert into public.bt_membres (salon, joueur, siege, pseudo) values (s.code, v_j, v_siege, v_pseudo);
  update public.bt_salons set expire_le = now() + interval '30 days' where code = s.code;
  if s.partie = 0 and (select count(*) from public.bt_membres where salon = s.code) >= s.max_membres then perform public._bt_debut(s.code); end if;
  perform public._bt_prevenir(s.code, v_j);
  return jsonb_build_object('ok', true);
end $$;

-- Commencer une partie sans attendre que la table soit pleine (l'hôte seulement, pour la première), ou la suivante
-- (n'importe quel joueur : la revanche). Il faut être au moins deux. p_partie : la partie que le téléphone affiche, 0
-- avant la première (si deux joueurs touchent « Revanche » en même temps, une seule partie démarre).
create or replace function public.bt_demarrer(p_code text, p_joueur text, p_partie int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bt_salons; v_j text := left(coalesce(p_joueur, ''), 24);
begin
  select * into s from public.bt_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found or not exists (select 1 from public.bt_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme', 'salon', public._bt_vue(s.code, v_j)); end if;
  if s.partie = coalesce(p_partie, 0) and (s.partie = 0 or s.gagnant is not null) then
    if (select count(*) from public.bt_membres where salon = s.code) < 2 then return jsonb_build_object('ok', false, 'raison', 'seul', 'salon', public._bt_vue(s.code, v_j)); end if;
    if s.partie = 0 and s.hote <> v_j then return jsonb_build_object('ok', false, 'raison', 'hote', 'salon', public._bt_vue(s.code, v_j)); end if;
    perform public._bt_debut(s.code);
    update public.bt_membres set vu_le = now() where salon = s.code and joueur = v_j;
    perform public._bt_prevenir(s.code, v_j);
  end if;
  return jsonb_build_object('ok', true, 'salon', public._bt_vue(s.code, v_j));
end $$;

-- « Je retourne ma carte. » Le joueur reprend la main s'il était en pilote automatique. Dès que tous les joueurs
-- attendus l'ont dit, le serveur retourne les cartes. p_partie et p_coup : ce que le téléphone a sous les yeux ; s'il
-- est en retard, ou si la même demande part deux fois, rien n'est retourné. « salon » : l'état à jour, dans tous les cas.
create or replace function public.bt_retourner(p_code text, p_joueur text, p_partie int, p_coup int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bt_salons; m public.bt_membres; v_raison text; v_code text := upper(btrim(coalesce(p_code, '')));
begin
  select * into s from public.bt_salons where code = v_code for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into m from public.bt_membres where salon = s.code and joueur = left(coalesce(p_joueur, ''), 24);
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  update public.bt_membres set vu_le = now(), auto = false where salon = s.code and joueur = m.joueur;
  -- Il reprend la main : il retrouve son délai entier (sinon le serveur, qui retournait sans l'attendre, le reprendrait de vitesse).
  if m.auto and s.partie > 0 and s.gagnant is null and m.siege = any(public._bt_attendus(s.code)) then
    update public.bt_salons set tour_fin = now() + interval '10 seconds' where code = s.code;
  end if;
  v_raison := case when s.expire_le <= now() then 'ferme' when s.partie = 0 or s.gagnant is not null then 'pas_de_partie'
    when p_partie is distinct from s.partie or p_coup is distinct from s.coup then 'retard' when not (m.siege = any(public._bt_attendus(s.code))) then 'pas_toi' end;
  if v_raison is null then update public.bt_membres set pret = true where salon = s.code and joueur = m.joueur; end if;
  perform public._bt_avancer(s.code);
  if v_raison is not null then return jsonb_build_object('ok', false, 'raison', v_raison, 'salon', public._bt_vue(s.code, m.joueur)); end if;
  return jsonb_build_object('ok', true, 'salon', public._bt_vue(s.code, m.joueur));
end $$;

-- Abandonner la partie en cours : on est hors jeu, ses cartes sont remises en jeu (elles iront au gagnant du prochain
-- pli) ; s'il ne reste qu'un joueur, il gagne. Le même déroulé que « abandonner » dans bataille.js.
create or replace function public.bt_abandonner(p_code text, p_joueur text, p_partie int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bt_salons; m public.bt_membres; v_fin boolean;
begin
  select * into s from public.bt_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into m from public.bt_membres where salon = s.code and joueur = left(coalesce(p_joueur, ''), 24);
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.partie > 0 and s.partie = p_partie and s.gagnant is null and s.expire_le > now() and m.joue and not (m.siege = any(s.sortis)) then
    update public.bt_membres set tas = '{}', abandon = true, pret = false, vu_le = now() where salon = s.code and joueur = m.joueur;
    update public.bt_salons set coup = coup + 1, pot = pot || m.tas, sortis = sortis || m.siege, lice = array_remove(lice, m.siege) where code = s.code;
    v_fin := public._bt_finir(s.code, 'abandon');
    update public.bt_salons set dernier = jsonb_build_object('coup', coup, 'abandon', m.siege, 'cartes', cardinality(m.tas), 'elimines', jsonb_build_array(m.siege), 'fin', v_fin) where code = s.code;
    if not v_fin then perform public._bt_attendre(s.code); end if;
  end if;
  return jsonb_build_object('ok', true, 'salon', public._bt_vue(s.code, m.joueur));
end $$;

-- État de la table, demandé toutes les secondes ou presque par un téléphone qui l'affiche. Être là vaut réponse à
-- l'invitation. (Le pilote automatique ne s'arrête que quand le joueur touche « Retourner ».)
create or replace function public.bt_etat(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, '')));
begin
  if exists (select 1 from public.bt_membres where salon = v_code and joueur = v_j) then
    update public.bt_membres set vu_le = now() where salon = v_code and joueur = v_j;
    update public.amis_invitations set etat = 'acceptee' where vers = v_j and jeu = 'bataille' and code = v_code and etat = 'envoyee';
  end if;
  perform public._bt_avancer(v_code);
  return public._bt_vue(v_code, v_j);
end $$;

-- ---------- Fonctions existantes, avec le jeu « bataille » en plus ----------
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
  elsif p_jeu = 'bataille' then   -- « a_moi » : la partie attend que ce joueur retourne sa carte ; « duree » : secondes pour le faire
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false),
        'a_moi', s.expire_le > now() and s.partie > 0 and s.gagnant is null
          and coalesce(bool_or(m.joueur = p_joueur and m.joue and not m.pret and cardinality(m.tas) > 0 and not (m.siege = any(s.sortis)) and (cardinality(s.lice) = 0 or m.siege = any(s.lice))), false), 'duree', 10) into r
    from public.bt_salons s left join public.bt_membres m on m.salon = s.code where s.code = p_code group by s.code;
  end if;
  return coalesce(r, jsonb_build_object('ouvert', false, 'max', 0, 'nb', 0, 'membre', false));
end $$;
-- Bilan d'un salon, pour la carte et le total de la conversation. Dames, Passe-couleur, yams et bataille : parties finies, nulles comprises.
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
  elsif p_jeu = 'bataille' then
    select s.partie - case when s.partie > 0 and s.gagnant is null then 1 else 0 end into v_n from public.bt_salons s where s.code = p_code;
    select jsonb_agg(jsonb_build_object('j', joueur, 'p', pseudo, 'v', victoires) order by victoires desc, pseudo) into v_scores from public.bt_membres where salon = p_code and parties > 0;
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
    when 'bataille' then exists (select 1 from public.bt_membres m join public.bt_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now())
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
-- puissance 4, de bataille navale, de dames et de Passe-couleur entre les deux se ferment, comme les tables de yams,
-- de Szpaki et de bataille tenues par l'un des deux où l'autre est assis.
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
  update public.bt_salons s set expire_le = now() where s.expire_le > now() and s.hote in (p_qui, p_cible)
    and exists (select 1 from public.bt_membres where salon = s.code and joueur = p_qui) and exists (select 1 from public.bt_membres where salon = s.code and joueur = p_cible);
end $$;

-- ---------- Droits : seules les fonctions bt_* sont appelables avec la clé publique ----------
-- (« create or replace » ne change pas les droits des quatre fonctions existantes.)
revoke all on function public._bt_force(int), public._bt_melanger(int[]), public._bt_paquet(int), public._bt_vue(text, text), public._bt_attendus(text), public._bt_attendre(text), public._bt_debut(text),
  public._bt_finir(text, text), public._bt_pli(text), public._bt_avancer(text), public._bt_prevenir(text, text) from public, anon, authenticated;
revoke all on function public.bt_creer(text, text, int, int), public.bt_rejoindre(text, text, text), public.bt_demarrer(text, text, int), public.bt_retourner(text, text, int, int),
  public.bt_abandonner(text, text, int), public.bt_etat(text, text) from public, authenticated;
grant execute on function public.bt_creer(text, text, int, int), public.bt_rejoindre(text, text, text), public.bt_demarrer(text, text, int), public.bt_retourner(text, text, int, int),
  public.bt_abandonner(text, text, int), public.bt_etat(text, text) to anon;

commit;
