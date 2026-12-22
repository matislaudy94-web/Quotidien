-- Quotidien — mini-jeu « Bataille navale » entre amis (22/12/2026).
--
-- Un duel (code de 6 caractères) : deux joueurs, une partie après l'autre. Dès que le second arrive, chacun place sa
-- flotte en secret ; les tirs commencent quand les deux flottes sont placées. Règles classiques, les mêmes que navale.js
-- (comparées par tests/test_navale_sql.js) : grille de 10 × 10, cinq navires (5, 4, 3, 3 et 2 cases) qui ne se touchent
-- jamais, même par un coin ; un tir chacun à tour de rôle ; le premier qui coule toute la flotte adverse gagne.
-- LA FLOTTE D'UN JOUEUR NE SORT JAMAIS D'ICI AVANT LA FIN DE LA PARTIE : son adversaire ne reçoit que le résultat de ses
-- propres tirs (à l'eau, touché, touché-coulé) et la position des navires qu'il a coulés (_bn_vue). Le serveur vérifie
-- chaque flotte (_bn_grille) et chaque tir (à qui le tour, case jamais visée). Contre le robot, tout se passe dans le
-- navigateur : rien ici.
-- Temps, choisi à la création du duel : sans chrono (chacun joue quand il veut, la partie attend 30 jours), ou 3, 5 ou
-- 10 minutes par joueur pour tous ses tirs. Le chrono d'un joueur ne tourne que pendant son tour, jamais pendant le
-- placement, et seulement après le premier tir de chacun. À zéro, il perd. C'est le serveur qui compte (_bn_temps).
-- Siège 0 : celui qui a créé le duel ; siège 1 : son adversaire. « premier » : le siège qui tire le premier dans la
-- partie en cours, tiré au sort à la première, puis à tour de rôle. Camp 0 : celui qui tire le premier.
-- Une case : ligne * 10 + colonne (A1 = 0, J10 = 99). Un tir : deux chiffres, colonne puis ligne. Un navire : la case
-- de sa proue puis « h » ou « v ». Une flotte : les cinq navires à la suite (15 caractères).
-- Quand un joueur rejoint, place sa flotte, tire ou relance et que son ami n'est pas sur le duel, l'ami reçoit une
-- invitation (bandeau).
--
-- Quatre fonctions existantes apprennent le jeu « navale » : _conv_salon et _conv_bilan (carte et résultats dans une
-- conversation), am_inviter, _amis_bloquer (un blocage ferme les duels entre les deux). Leur version de référence est
-- DÉSORMAIS ICI : rejouer sql/2026-12-21_amis_petits_chevaux.sql, sql/2026-12-22_conversations.sql,
-- sql/2026-12-22_puissance4.sql, sql/2026-12-22_derniere_carte.sql ou sql/2026-12-22_echecs.sql impose de rejouer ce
-- fichier ensuite. Les branches « echecs » de _conv_salon, _conv_bilan et am_inviter sont recopiées telles quelles de
-- sql/2026-12-22_echecs.sql (appliqué avant celui-ci) ; _amis_cible et am_signaler, que ce fichier-là redéfinit aussi,
-- ne sont pas touchées ici.
-- GARDE-FOU : ces quatre fonctions sont réécrites en entier par chaque nouveau jeu. Si la base connaît déjà un jeu que
-- ce fichier ne connaît pas (ajouté entre-temps par un autre fichier), ce fichier s'arrête sans rien changer, au lieu
-- d'effacer ce jeu des invitations et des conversations : il faut alors reporter ici les lignes de ce jeu.
-- Il peut être rejoué tel quel.
-- Tables illisibles avec la clé publique : tout passe par les fonctions bn_*. L'identifiant d'un joueur ne sort jamais.
-- Retour arrière : remettre les fonctions d'avant (_conv_salon, _conv_bilan, am_inviter : sql/2026-12-22_echecs.sql ;
-- _amis_bloquer : sql/2026-12-22_derniere_carte.sql), supprimer bn_* et _bn_*,
-- les lignes « navale » de conv_messages et amis_invitations, remettre les contraintes « jeu », puis supprimer les
-- tables bn_*. Reproduit par tests/navale_base.js.

begin;

-- Garde-fou : aucun jeu inconnu de ce fichier dans la base (voir plus haut).
do $$
declare v_def text; v_inconnus text;
begin
  for v_def in select pg_catalog.pg_get_constraintdef(c.oid) from pg_catalog.pg_constraint c where c.conname in ('amis_invitations_jeu_check', 'conv_messages_jeu_check') loop
    select string_agg(m[1], ', ') into v_inconnus from regexp_matches(v_def, '''([a-z0-9_]+)''', 'g') m where m[1] not in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale');
    if v_inconnus is not null then
      raise exception 'Bataille navale : la base connaît un jeu que ce fichier ne connaît pas (%). Reporter ce jeu dans _conv_salon, _conv_bilan, am_inviter, _amis_bloquer et les deux contraintes « jeu » de ce fichier avant de le rejouer.', v_inconnus;
    end if;
  end loop;
end $$;

create table if not exists public.bn_salons (
  code text primary key,
  nom text not null,
  hote text not null,
  max_membres int not null default 2,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '30 days',
  partie int not null default 0,             -- numéro de la partie ; 0 : l'adversaire n'est pas encore là
  flottes text[] not null default array[null, null]::text[],   -- flotte du siège 0, puis du siège 1 ; null : pas encore placée
  tirs text not null default '',             -- deux chiffres par tir (colonne puis ligne)
  premier int not null default 0,            -- siège qui tire le premier dans cette partie
  gagnant int,                               -- siège du vainqueur, null : partie en cours
  fin text,                                  -- 'abandon' ou 'temps' quand la partie ne s'est pas finie sur la grille
  duree int not null default 0,              -- secondes par joueur ; 0 : sans chrono
  restes int[] not null default '{0,0}',     -- millisecondes restantes du siège 0, puis du siège 1
  tour_depuis timestamptz                    -- le chrono de celui qui doit tirer tourne depuis ; null : arrêté
);
create table if not exists public.bn_membres (
  salon text not null references public.bn_salons(code) on delete cascade,
  joueur text not null,
  siege int not null check (siege in (0, 1)),
  pseudo text not null,
  vu_le timestamptz not null default now(),
  parties int not null default 0,
  victoires int not null default 0,
  primary key (salon, joueur),
  unique (salon, siege)
);
create index if not exists bn_membres_joueur on public.bn_membres (joueur);
create index if not exists bn_salons_hote on public.bn_salons (hote, cree_le);
alter table public.bn_salons enable row level security;
alter table public.bn_membres enable row level security;
revoke all on public.bn_salons, public.bn_membres from anon, authenticated;

alter table public.amis_invitations drop constraint if exists amis_invitations_jeu_check;
alter table public.amis_invitations add constraint amis_invitations_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale'));
alter table public.conv_messages drop constraint if exists conv_messages_jeu_check;
alter table public.conv_messages add constraint conv_messages_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale'));

-- ---------- Règles ----------
-- La grille d'une flotte : 100 entiers (indice : case + 1), 0 pour l'eau, 1 à 5 pour le navire qui occupe la case.
-- null si la flotte n'est pas valable : mal écrite, navire hors de la grille, navires qui se chevauchent ou se touchent.
create or replace function public._bn_grille(p_flotte text) returns int[]
language plpgsql immutable set search_path to '' as $$
declare g int[] := array_fill(0, array[100]); t int[] := array[5, 4, 3, 3, 2]; i int; k int; c int; l int; h boolean; c2 int; l2 int; dc int; dl int; cs int[]; x int;
begin
  if p_flotte is null or p_flotte !~ '^([0-9][0-9][hv]){5}$' then return null; end if;
  for i in 1 .. 5 loop
    c := substr(p_flotte, 3 * i - 2, 1)::int; l := substr(p_flotte, 3 * i - 1, 1)::int; h := substr(p_flotte, 3 * i, 1) = 'h';
    if (case when h then c else l end) + t[i] > 10 then return null; end if;
    cs := '{}';
    for k in 0 .. t[i] - 1 loop
      c2 := c + case when h then k else 0 end; l2 := l + case when h then 0 else k end;
      -- Ni sur un navire déjà posé, ni contre lui, coins compris. (Les cases de ce navire-ci ne sont inscrites qu'après.)
      for dl in -1 .. 1 loop for dc in -1 .. 1 loop
        if c2 + dc between 0 and 9 and l2 + dl between 0 and 9 and g[(l2 + dl) * 10 + c2 + dc + 1] <> 0 then return null; end if;
      end loop; end loop;
      cs := cs || (l2 * 10 + c2 + 1);
    end loop;
    foreach x in array cs loop g[x] := i; end loop;
  end loop;
  return g;
end $$;

-- Les cases visées par un camp, dans l'ordre (camp 0 : les tirs pairs, en comptant depuis 0).
create or replace function public._bn_cases(p_tirs text, p_camp int) returns int[]
language sql immutable set search_path to '' as $$
  select coalesce(array_agg(substr(p_tirs, 2 * k + 1, 1)::int + 10 * substr(p_tirs, 2 * k + 2, 1)::int order by k), '{}'::int[])
  from generate_series(0, length(p_tirs) / 2 - 1) k where k % 2 = p_camp
$$;

-- Ce que donnent des tirs sur une flotte : « res », une lettre par tir (e : à l'eau, t : touché, c : touché-coulé) ;
-- « coules », les navires coulés dans l'ordre ({i, pos}, i de 0 à 4) ; « perdu » : toute la flotte est coulée.
-- null si la flotte n'est pas valable ou si un tir est impossible (hors grille, case visée deux fois, tir après la fin).
create or replace function public._bn_subir(p_flotte text, p_cases int[]) returns jsonb
language plpgsql immutable set search_path to '' as $$
declare g int[] := public._bn_grille(p_flotte); reste int[] := array[5, 4, 3, 3, 2]; vus boolean[] := array_fill(false, array[100]); v_res text := ''; v_coules jsonb := '[]'::jsonb; n int := 0; x int; i int;
begin
  if g is null then return null; end if;
  foreach x in array coalesce(p_cases, '{}'::int[]) loop
    if x is null or x < 0 or x > 99 or vus[x + 1] or n = 5 then return null; end if;
    vus[x + 1] := true; i := g[x + 1];
    if i = 0 then v_res := v_res || 'e';
    else
      reste[i] := reste[i] - 1;
      if reste[i] > 0 then v_res := v_res || 't';
      else v_res := v_res || 'c'; n := n + 1; v_coules := v_coules || jsonb_build_object('i', i - 1, 'pos', substr(p_flotte, 3 * i - 2, 3)); end if;
    end if;
  end loop;
  return jsonb_build_object('res', v_res, 'coules', v_coules, 'perdu', n = 5);
end $$;

-- Ce qu'un joueur voit du duel. La partie n'est montrée qu'aux deux joueurs ; de la flotte d'en face, seulement le
-- résultat de ses propres tirs et les navires qu'il a coulés. « flotte_adverse » : seulement une fois la partie finie.
-- « gagnant » : 0 ou 1 (camp). « tirs » : tous les tirs, des deux camps (chacun voit où l'autre a visé).
create or replace function public._bn_vue(p_code text, p_joueur text) returns jsonb
language plpgsql stable set search_path to '' as $$
declare s public.bn_salons; moi public.bn_membres; v_partie jsonb := null; v_camp int; v_n int; v_mes jsonb; v_restes jsonb := null;
begin
  select * into s from public.bn_salons where code = p_code;
  if not found then return jsonb_build_object('existe', false); end if;
  select * into moi from public.bn_membres where salon = s.code and joueur = p_joueur;
  if s.partie > 0 and moi.joueur is not null then
    v_camp := (moi.siege + s.premier) % 2; v_n := length(s.tirs) / 2;
    if s.flottes[2 - moi.siege] is not null then v_mes := public._bn_subir(s.flottes[2 - moi.siege], public._bn_cases(s.tirs, v_camp)); end if;
    -- Temps restant du camp 0 puis du camp 1, à l'instant de la réponse ; « tourne » : le chrono de celui qui doit tirer avance.
    if s.duree > 0 then
      select jsonb_agg(greatest(0, s.restes[(c + s.premier) % 2 + 1] - case when s.tour_depuis is not null and c = v_n % 2
          then extract(epoch from now() - s.tour_depuis) * 1000 else 0 end)::int order by c) into v_restes from generate_series(0, 1) c;
    end if;
    v_partie := jsonb_build_object('numero', s.partie, 'flotte', s.flottes[moi.siege + 1], 'adverse_pret', s.flottes[2 - moi.siege] is not null,
      'tirs', s.tirs, 'mon_camp', v_camp, 'res', coalesce(v_mes ->> 'res', ''), 'coules', coalesce(v_mes -> 'coules', '[]'::jsonb),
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

-- Fin d'une partie : p_gagnant est un siège. p_fin : 'abandon', 'temps' ou null.
create or replace function public._bn_finir(p_code text, p_gagnant int, p_fin text) returns void
language sql set search_path to '' as $$
  update public.bn_salons set gagnant = p_gagnant, fin = p_fin, tour_depuis = null where code = p_code;
  update public.bn_membres set parties = parties + 1, victoires = victoires + case when siege = p_gagnant then 1 else 0 end where salon = p_code;
$$;

-- Le chrono de celui qui doit tirer est-il à zéro ? Si oui, il perd. (Le verrou évite de compter deux fois la même fin.)
create or replace function public._bn_temps(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.bn_salons; v_siege int;
begin
  select * into s from public.bn_salons where code = p_code and gagnant is null and tour_depuis + restes[(premier + length(tirs) / 2) % 2 + 1] * interval '1 millisecond' <= now() for update;
  if not found then return; end if;
  v_siege := (s.premier + length(s.tirs) / 2) % 2;
  update public.bn_salons set restes[v_siege + 1] = 0 where code = p_code;
  perform public._bn_finir(p_code, 1 - v_siege, 'temps');
end $$;

-- L'autre joueur n'est pas devant le duel : s'il est ami avec « de », le bandeau le prévient (une seule invitation à la
-- fois). Sans chrono, elle attend une semaine qu'il rouvre Quotidien ; avec un chrono, 10 minutes comme les autres.
create or replace function public._bn_prevenir(p_code text, p_de text) returns void
language plpgsql set search_path to '' as $$
declare v_vers text; v_duree int;
begin
  select m.joueur, s.duree into v_vers, v_duree from public.bn_membres m join public.bn_salons s on s.code = m.salon
  where m.salon = p_code and m.joueur <> p_de and m.vu_le < now() - interval '12 seconds';
  if not found or not public._conv_amis(p_de, v_vers) then return; end if;
  delete from public.amis_invitations where de = p_de and vers = v_vers and jeu = 'navale' and code = p_code;
  insert into public.amis_invitations (de, vers, jeu, code, expire_le) values (p_de, v_vers, 'navale', p_code, now() + case when v_duree = 0 then interval '7 days' else interval '10 minutes' end);
end $$;

-- ---------- Fonctions appelées par le jeu ----------
-- Créer un duel. p_duree : secondes par joueur (180, 300 ou 600), 0 pour jouer sans chrono.
create or replace function public.bn_creer(p_joueur text, p_pseudo text, p_duree int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); i int;
begin
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if coalesce(p_duree, 0) not in (0, 180, 300, 600) then return jsonb_build_object('ok', false, 'raison', 'duree'); end if;
  if (select count(*) from public.bn_salons where hote = v_j and cree_le > now() - interval '1 day') >= 40 then return jsonb_build_object('ok', false, 'raison', 'trop_de_salons'); end if;
  delete from public.bn_salons where expire_le < now() - interval '7 days';
  for i in 1..10 loop
    v_code := upper(translate(substr(md5(random()::text || clock_timestamp()::text), 1, 6), '01', 'KX'));
    exit when not exists (select 1 from public.bn_salons where code = v_code);
  end loop;
  insert into public.bn_salons (code, nom, hote, duree) values (v_code, 'Duel de ' || v_pseudo, v_j, coalesce(p_duree, 0));
  insert into public.bn_membres (salon, joueur, siege, pseudo) values (v_code, v_j, 0, v_pseudo);
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;

-- Rejoindre : la première partie s'ouvre aussitôt, par le placement des flottes.
create or replace function public.bn_rejoindre(p_code text, p_joueur text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bn_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo);
begin
  select * into s from public.bn_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if exists (select 1 from public.bn_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', true, 'deja', true); end if;
  if public._amis_bloque(s.hote, v_j) or public._amis_bloque(v_j, s.hote) then return jsonb_build_object('ok', false, 'raison', 'refuse'); end if;
  if exists (select 1 from public.bn_membres where salon = s.code and siege = 1) then return jsonb_build_object('ok', false, 'raison', 'complet'); end if;
  if exists (select 1 from public.bn_membres where salon = s.code and lower(pseudo) = lower(v_pseudo)) then return jsonb_build_object('ok', false, 'raison', 'pseudo_pris'); end if;
  insert into public.bn_membres (salon, joueur, siege, pseudo) values (s.code, v_j, 1, v_pseudo);
  update public.bn_salons set partie = 1, flottes = array[null, null]::text[], tirs = '', restes = array[duree * 1000, duree * 1000], premier = floor(random() * 2)::int, expire_le = now() + interval '30 days' where code = s.code;
  perform public._bn_prevenir(s.code, v_j);
  return jsonb_build_object('ok', true);
end $$;

-- Placer sa flotte, une fois par partie : elle ne se change plus ensuite. p_partie : la partie que le téléphone affiche.
-- Si le même envoi part deux fois, rien ne change. « salon » : l'état à jour, renvoyé dans tous les cas.
create or replace function public.bn_placer(p_code text, p_joueur text, p_partie int, p_flotte text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bn_salons; m public.bn_membres; v_raison text;
begin
  select * into s from public.bn_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into m from public.bn_membres where salon = s.code and joueur = left(coalesce(p_joueur, ''), 24);
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  v_raison := case when s.expire_le <= now() then 'ferme' when s.partie = 0 or s.gagnant is not null then 'pas_de_partie' when p_partie is distinct from s.partie then 'retard'
    when s.flottes[m.siege + 1] is not null then 'deja_placee' when public._bn_grille(p_flotte) is null then 'flotte' end;
  if v_raison is not null then return jsonb_build_object('ok', v_raison = 'deja_placee', 'raison', v_raison, 'salon', public._bn_vue(s.code, m.joueur)); end if;
  update public.bn_salons set flottes[m.siege + 1] = p_flotte, expire_le = now() + interval '30 days' where code = s.code;
  update public.bn_membres set vu_le = now() where salon = s.code and joueur = m.joueur;
  perform public._bn_prevenir(s.code, m.joueur);
  return jsonb_build_object('ok', true, 'salon', public._bn_vue(s.code, m.joueur));
end $$;

-- Tirer sur une case (0 à 99). p_partie et p_n (nombre de tirs déjà faits, les deux camps réunis) : ce que le téléphone
-- a sous les yeux. S'il est en retard, ou si le même tir part deux fois, rien n'est joué.
create or replace function public.bn_tirer(p_code text, p_joueur text, p_partie int, p_n int, p_case int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bn_salons; m public.bn_membres; v_n int; v_camp int; v_tirs text; v_raison text; v_restes int[]; v_res jsonb;
begin
  perform public._bn_temps(upper(btrim(coalesce(p_code, ''))));
  select * into s from public.bn_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into m from public.bn_membres where salon = s.code and joueur = left(coalesce(p_joueur, ''), 24);
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  v_n := length(s.tirs) / 2; v_camp := (m.siege + s.premier) % 2;
  v_raison := case when s.expire_le <= now() then 'ferme' when s.partie = 0 or s.gagnant is not null then 'pas_de_partie'
    when p_partie is distinct from s.partie or p_n is distinct from v_n then 'retard' when s.flottes[1] is null or s.flottes[2] is null then 'placement'
    when (s.premier + v_n) % 2 <> m.siege then 'pas_ton_tour'
    when p_case is null or p_case not between 0 and 99 or p_case = any(public._bn_cases(s.tirs, v_camp)) then 'case' end;
  if v_raison is not null then return jsonb_build_object('ok', false, 'raison', v_raison, 'salon', public._bn_vue(s.code, m.joueur)); end if;
  v_tirs := s.tirs || (p_case % 10)::text || (p_case / 10)::text;
  v_res := public._bn_subir(s.flottes[2 - m.siege], public._bn_cases(v_tirs, v_camp));
  v_restes := s.restes;
  if s.tour_depuis is not null then v_restes[m.siege + 1] := greatest(1, v_restes[m.siege + 1] - greatest(0, extract(epoch from now() - s.tour_depuis) * 1000)::int); end if;
  update public.bn_salons set tirs = v_tirs, restes = v_restes, tour_depuis = case when s.duree > 0 and v_n + 1 >= 2 then now() end, expire_le = now() + interval '30 days' where code = s.code;
  update public.bn_membres set vu_le = now() where salon = s.code and joueur = m.joueur;
  if (v_res ->> 'perdu')::boolean then perform public._bn_finir(s.code, m.siege, null); end if;
  perform public._bn_prevenir(s.code, m.joueur);
  return jsonb_build_object('ok', true, 'salon', public._bn_vue(s.code, m.joueur));
end $$;

-- Partie suivante, à la demande de l'un ou de l'autre ; l'autre joueur tire le premier, et chacun replace sa flotte.
-- p_partie : la partie finie que le téléphone affiche (si les deux touchent « Revanche » en même temps, une seule démarre).
create or replace function public.bn_rejouer(p_code text, p_joueur text, p_partie int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bn_salons; v_j text := left(coalesce(p_joueur, ''), 24);
begin
  select * into s from public.bn_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found or not exists (select 1 from public.bn_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme', 'salon', public._bn_vue(s.code, v_j)); end if;
  if s.gagnant is not null and s.partie = p_partie then
    update public.bn_salons set partie = partie + 1, flottes = array[null, null]::text[], tirs = '', premier = 1 - premier, gagnant = null, fin = null,
      restes = array[duree * 1000, duree * 1000], tour_depuis = null, expire_le = now() + interval '30 days' where code = s.code;
    perform public._bn_prevenir(s.code, v_j);
  end if;
  return jsonb_build_object('ok', true, 'salon', public._bn_vue(s.code, v_j));
end $$;

-- Abandonner la partie en cours (placement compris) : l'autre la gagne.
create or replace function public.bn_abandonner(p_code text, p_joueur text, p_partie int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bn_salons; m public.bn_membres;
begin
  perform public._bn_temps(upper(btrim(coalesce(p_code, ''))));
  select * into s from public.bn_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into m from public.bn_membres where salon = s.code and joueur = left(coalesce(p_joueur, ''), 24);
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.partie > 0 and s.partie = p_partie and s.gagnant is null and s.expire_le > now() then perform public._bn_finir(s.code, 1 - m.siege, 'abandon'); end if;
  return jsonb_build_object('ok', true, 'salon', public._bn_vue(s.code, m.joueur));
end $$;

-- État du duel, demandé toutes les secondes ou presque par un téléphone qui l'affiche. Être là vaut réponse à l'invitation.
create or replace function public.bn_etat(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, '')));
begin
  update public.bn_membres set vu_le = now() where salon = v_code and joueur = v_j;
  if found then update public.amis_invitations set etat = 'acceptee' where vers = v_j and jeu = 'navale' and code = v_code and etat = 'envoyee'; end if;
  perform public._bn_temps(v_code);
  return public._bn_vue(v_code, v_j);
end $$;

-- ---------- Fonctions existantes, avec le jeu « navale » en plus ----------
-- Le salon d'une carte de conversation. « a_moi » et « duree » : puissance 4, échecs et bataille navale (à ce joueur
-- de jouer, ou de placer sa flotte ; secondes par joueur).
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
  end if;
  return coalesce(r, jsonb_build_object('ouvert', false, 'max', 0, 'nb', 0, 'membre', false));
end $$;
-- Bilan d'un salon, pour la carte et le total de la conversation. Bataille navale : parties finies, gagnées par chacun.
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
-- puissance 4 et de bataille navale entre les deux se ferment.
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
end $$;

-- ---------- Droits : seules les fonctions bn_* sont appelables avec la clé publique ----------
-- (« create or replace » ne change pas les droits des quatre fonctions existantes.)
revoke all on function public._bn_grille(text), public._bn_cases(text, int), public._bn_subir(text, int[]), public._bn_vue(text, text), public._bn_finir(text, int, text), public._bn_temps(text),
  public._bn_prevenir(text, text) from public, anon, authenticated;
revoke all on function public.bn_creer(text, text, int), public.bn_rejoindre(text, text, text), public.bn_placer(text, text, int, text), public.bn_tirer(text, text, int, int, int),
  public.bn_rejouer(text, text, int), public.bn_abandonner(text, text, int), public.bn_etat(text, text) from public, authenticated;
grant execute on function public.bn_creer(text, text, int), public.bn_rejoindre(text, text, text), public.bn_placer(text, text, int, text), public.bn_tirer(text, text, int, int, int),
  public.bn_rejouer(text, text, int), public.bn_abandonner(text, text, int), public.bn_etat(text, text) to anon;

commit;
