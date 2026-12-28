-- Quotidien — jeu « Où ça ? », seul, chacun pour soi ou en équipes (28/12/2026).
--
-- Un lieu s'affiche (ville, monument ou pays entier). Chacun le place du doigt sur une carte sans noms, en 20 secondes. De 0 à 100 points,
-- selon la distance seulement : 100 × exp(-km / échelle), l'échelle étant de 2 000 km (monde), 500 (Europe) ou 200 (France).
-- Un pays : 0 km partout à l'intérieur, sinon la distance à sa frontière ou à sa côte.
-- Le dernier lieu compte double. La vitesse ne sert qu'à départager une égalité au total.
--
-- SECRETS. La position du lieu ne part qu'une fois le temps fini ou quand tout le monde a répondu ; le point des autres aussi
-- (celui des équipiers, à leur équipe seulement). La distance et les points sont calculés ici.
-- LES LIEUX NE SONT PAS ICI : le dépôt est public. La table est créée vide ; la liste est dans le dépôt privé
-- quotidien-contenu (ou_ca/), avec le fichier qui la charge et la source de chaque position. Sans elle, rien ne part.
--
-- « Camp » : ce qui joue et marque. Chacun pour soi, c'est un joueur (son siège) ; en équipes, une équipe (0 à 3). Dans une
-- équipe, chacun pose son point, que les autres voient ; un porte-parole, qui change à chaque lieu, valide le sien. Sans
-- validation à la fin du temps, son dernier point compte, à défaut celui d'un équipier.
-- Phases (ou_salons.phase) : attente → depart (« Prêt ? », une fois) → [question → resultat] … → fin.
-- Chaque question commence par une roulette de 3 secondes (les noms défilent et s'arrêtent sur le lieu) : phase_le est l'heure
-- où elle s'arrête. Le temps ne compte qu'à partir de là, et aucun point n'est accepté avant.
-- Pas de tâche planifiée : le premier appel après l'heure dite fait avancer d'une phase (_ou_avancer). Seul, il n'y a de
-- chrono que pour répondre : une partie quittée se reprend plus tard.
-- « pas » : numéro qui change à chaque phase ; un envoi fait sur un écran périmé est écarté.
--
-- Fonctions communes à tous les jeux : ce fichier AJOUTE « lieux » à la version en place, après avoir vérifié qu'il la
-- reconnaît (sinon il s'arrête sans rien changer). À passer après sql/2026-12-27_quiz_eclair.sql. Se rejoue tel quel.
-- Retour arrière : supprimer les lignes « lieux » de conv_messages, amis_invitations et revanches, rejouer
-- sql/2026-12-25_faux_semblant.sql et les fichiers suivants sauf celui-ci, puis supprimer ou_*, _ou_* et les tables.

begin;

-- ---------- Les lieux ----------
create table if not exists public.ou_lieux (
  id int primary key,
  nom text not null check (length(nom) between 2 and 40),
  pays text not null default '',                   -- ce qui est dit avec la réponse : « Portugal », « Agra, Inde »
  region text not null default '',                 -- la même chose sur la carte de France
  sorte text not null check (sorte in ('ville', 'monument', 'nature', 'pays')),
  lon double precision not null check (lon between -180 and 180),
  lat double precision not null check (lat between -60 and 84),
  monde int check (monde between 1 and 3),         -- niveau sur chaque carte, de 1 (facile) à 3 ; null : jamais sur cette carte
  europe int check (europe between 1 and 3),
  france int check (france between 1 and 3),
  actif boolean not null default true,
  code text,                                       -- un pays : son numéro ISO, pour que le téléphone montre sa forme (planispheres/pays.json)
  contour jsonb,                                   -- et cette même forme : [[lon, lat, lon, lat…], …], une liste par morceau
  check ((sorte = 'pays') = (contour is not null and code is not null))
);

-- ---------- Les salons ----------
create table if not exists public.ou_salons (
  code text primary key,
  nom text not null,
  hote text not null,
  solo boolean not null default false,
  max_membres int not null default 12,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '30 days',
  -- Réglages de l'hôte, modifiables hors partie.
  mode text not null default 'chacun' check (mode in ('chacun', 'equipes')),
  nb_equipes int not null default 2 check (nb_equipes between 2 and 4),
  carte text not null default 'monde' check (carte in ('monde', 'europe', 'france')),
  niveau text not null default 'facile' check (niveau in ('facile', 'moyen', 'difficile')),
  nb_lieux int not null default 5 check (nb_lieux in (5, 10, 15)),
  calme boolean not null default false,                               -- deux fois plus de temps
  -- Partie en cours. « manche » : le combientième lieu.
  partie int not null default 0,
  finies int not null default 0,
  manche int not null default 0,
  phase text not null default 'attente',
  phase_le timestamptz not null default now(),
  phase_fin timestamptz,                                              -- null : pas de limite de temps
  pas int not null default 0,
  lieu int,
  sortis int[] not null default '{}',                                 -- déjà sortis dans cette partie
  complete boolean not null default false
);
create table if not exists public.ou_membres (
  salon text not null references public.ou_salons(code) on delete cascade,
  joueur text not null,
  siege int not null,
  pseudo text not null,
  rejoint_le timestamptz not null default now(),
  vu_le timestamptz not null default now(),
  pret boolean not null default false,
  equipe int not null default 0,
  joue boolean not null default false,         -- est de la partie en cours
  camp int not null default 0,                 -- dans la partie en cours
  porte_le int not null default 0,             -- dernier lieu où il était porte-parole
  lon double precision, lat double precision,  -- le point qu'il propose, pas encore validé
  suite boolean not null default false,        -- a lu les résultats
  parties int not null default 0,
  victoires int not null default 0,
  primary key (salon, joueur),
  unique (salon, siege)
);
create table if not exists public.ou_camps (
  salon text not null references public.ou_salons(code) on delete cascade,
  camp int not null,
  porte int,                                   -- siège du porte-parole
  lon double precision, lat double precision,  -- la réponse
  repondu_le timestamptz,
  ms int,                                      -- temps mis pour répondre
  km double precision,                         -- distance au vrai lieu, connue à la fin du temps
  gain numeric(5, 1) not null default 0,
  points numeric(6, 1) not null default 0,
  temps int not null default 0,                -- temps total, pour départager une égalité (sans réponse : tout le temps permis)
  histo jsonb not null default '[]'::jsonb,
  primary key (salon, camp)
);
create table if not exists public.ou_vus (       -- lieux déjà joués par un appareil, pour ne pas les resservir
  joueur text not null,
  lieu int not null,
  vu_le timestamptz not null default now(),
  primary key (joueur, lieu)
);
alter table public.ou_lieux enable row level security;
alter table public.ou_salons enable row level security;
alter table public.ou_membres enable row level security;
alter table public.ou_camps enable row level security;
alter table public.ou_vus enable row level security;
revoke all on public.ou_lieux, public.ou_salons, public.ou_membres, public.ou_camps, public.ou_vus from public, anon, authenticated;

-- Les deux listes de jeux admis gagnent « lieux », sans rien perdre de ce qu'elles contiennent.
do $$
declare v record; v_jeux text;
begin
  for v in select c.conname, c.conrelid::regclass::text as tab, pg_catalog.pg_get_constraintdef(c.oid) as def from pg_catalog.pg_constraint c where c.conname in ('amis_invitations_jeu_check', 'conv_messages_jeu_check') loop
    select string_agg(distinct quote_literal(m[1]), ', ') into v_jeux from regexp_matches(v.def || '''lieux''', '''([a-z0-9_]+)''', 'g') m;
    execute format('alter table public.%I drop constraint %I', replace(v.tab, 'public.', ''), v.conname);
    execute format('alter table public.%I add constraint %I check (jeu in (%s))', replace(v.tab, 'public.', ''), v.conname, v_jeux);
  end loop;
end $$;

-- ---------- Distance et points ----------
-- À vol d'oiseau, en km. Même calcul que planisphere.js.
create or replace function public._ou_km(p_lon1 double precision, p_lat1 double precision, p_lon2 double precision, p_lat2 double precision) returns double precision
language sql immutable set search_path to '' as $$
  select 2 * 6371 * asin(least(1, sqrt(sin(radians(p_lat2 - p_lat1) / 2) ^ 2 + cos(radians(p_lat1)) * cos(radians(p_lat2)) * sin(radians(p_lon2 - p_lon1) / 2) ^ 2)))
$$;
-- Un pays : 0 à l'intérieur, sinon le plus court chemin jusqu'à son contour. (Un point dans une enclave est dehors.)
create or replace function public._ou_ecart(p_contour jsonb, p_lon double precision, p_lat double precision) returns double precision
language sql stable set search_path to '' as $$
  with n as (select r.i, c.o, c.v::text::double precision as v from jsonb_array_elements(p_contour) with ordinality as r(l, i), jsonb_array_elements(r.l) with ordinality as c(v, o)),
    p as (select i, (o + 1) / 2 as k, max(v) filter (where o % 2 = 1) as x, max(v) filter (where o % 2 = 0) as y from n group by i, (o + 1) / 2),
    s as (select x as x1, y as y1, coalesce(lead(x) over w, first_value(x) over w) as x2, coalesce(lead(y) over w, first_value(y) over w) as y2 from p window w as (partition by i order by k)),
    -- Vu du point : écarts en degrés, ceux de longitude ramenés au plus court et à l'échelle de sa latitude.
    e as (select *, (x1 - p_lon) - 360 * round((x1 - p_lon) / 360) as a, y1 - p_lat as b, x2 - x1 as dx, y2 - y1 as dy, cos(radians(p_lat)) ^ 2 as q from s),
    t as (select *, case when dx = 0 and dy = 0 then 0 else greatest(0, least(1, -(a * dx * q + b * dy) / nullif(dx * dx * q + dy * dy, 0))) end as z from e)
  select case when count(*) filter (where (y1 > p_lat) <> (y2 > p_lat) and p_lon < x1 + (p_lat - y1) / nullif(y2 - y1, 0) * (x2 - x1)) % 2 = 1 then 0
    else min(public._ou_km(p_lon, p_lat, x1 + coalesce(z, 0) * dx, y1 + coalesce(z, 0) * dy)) end from t
$$;
create or replace function public._ou_points(p_km double precision, p_carte text) returns numeric
language sql immutable set search_path to '' as $$
  select round((100 * exp(-greatest(p_km, 0) / case p_carte when 'monde' then 2000 when 'europe' then 500 else 200 end))::numeric, 1)
$$;
-- Le temps permis pour un lieu, en secondes.
create or replace function public._ou_duree(p_calme boolean) returns int
language sql immutable set search_path to '' as $$ select case when p_calme then 40 else 20 end $$;

-- ---------- Ce qu'un joueur voit ----------
-- Les lieux en service sur cette carte, avec leur niveau : 1 en facile, 1 et 2 en moyen, 2 et 3 en difficile.
create or replace function public._ou_tirables(p_carte text, p_niveau text) returns table (id int, n int, zone text)
language sql stable set search_path to '' as $$
  select x.id, x.n, x.zone from (select l.id, case p_carte when 'monde' then l.monde when 'europe' then l.europe else l.france end as n, case when l.sorte = 'pays' then l.nom when p_carte = 'france' then l.region else regexp_replace(l.pays, '^.*, ', '') end as zone from public.ou_lieux l where l.actif) x
  where x.n = any(case p_niveau when 'facile' then array[1] when 'moyen' then array[1, 2] else array[2, 3] end)
$$;
create or replace function public._ou_vue(p_code text, p_joueur text) returns jsonb
language plpgsql stable set search_path to '' as $$
declare s public.ou_salons; moi public.ou_membres; c public.ou_camps; l public.ou_lieux; v_manche jsonb := null; v_vu boolean; v_hors boolean; v_ou text;
begin
  select * into s from public.ou_salons where code = p_code;
  if not found then return jsonb_build_object('existe', false); end if;
  select * into moi from public.ou_membres where salon = s.code and joueur = p_joueur;
  v_hors := s.phase in ('attente', 'fin'); v_vu := s.phase in ('resultat', 'fin');
  if moi.joueur is not null and s.partie > 0 then
    select * into c from public.ou_camps where salon = s.code and camp = moi.camp and moi.joue;
    if s.phase in ('question', 'resultat') then select * into l from public.ou_lieux where id = s.lieu; end if;
    v_ou := nullif(case when s.carte = 'france' then l.region else l.pays end, '');
    v_manche := jsonb_build_object('phase', s.phase, 'pas', s.pas, 'manche', s.manche, 'nb_lieux', s.nb_lieux, 'double', s.manche = s.nb_lieux, 'je_joue', moi.joue, 'complete', s.phase = 'fin' and s.complete, 'carte', s.carte,
      'reste_ms', case when s.phase_fin is not null then greatest(0, extract(epoch from s.phase_fin - now()) * 1000)::int end,
      'tirage_ms', case when s.phase = 'question' then greatest(0, extract(epoch from s.phase_le - now()) * 1000)::int else 0 end,   -- la roulette tourne encore
      -- En facile, le pays est dit avec le nom. La position ne part qu'avec les résultats.
      'lieu', case when l.id is not null then jsonb_build_object('nom', l.nom, 'sorte', l.sorte, 'ou', case when s.phase = 'resultat' or (s.niveau = 'facile' and s.carte <> 'france') then v_ou end)
        || case when s.phase = 'resultat' then jsonb_strip_nulls(jsonb_build_object('lon', l.lon, 'lat', l.lat, 'code', l.code)) else '{}'::jsonb end end,
      'moi', case when c.camp is not null and not v_hors then jsonb_build_object('camp', c.camp, 'porte', c.porte, 'suite', moi.suite, 'repondu', c.repondu_le is not null, 'point', case when c.lon is not null then jsonb_build_object('lon', c.lon, 'lat', c.lat) end,
        'props', (select coalesce(jsonb_agg(jsonb_build_object('siege', m.siege, 'lon', m.lon, 'lat', m.lat) order by m.siege), '[]'::jsonb) from public.ou_membres m where m.salon = s.code and m.joue and m.camp = c.camp and m.lon is not null and s.mode = 'equipes')) end,
      'camps', (select coalesce(jsonb_agg(jsonb_build_object('camp', k.camp, 'points', k.points, 'temps', k.temps, 'repondu', k.repondu_le is not null)
          || case when v_vu then jsonb_build_object('lon', k.lon, 'lat', k.lat, 'km', round(k.km::numeric, 1), 'ms', k.ms, 'gain', k.gain) else '{}'::jsonb end
          || case when s.phase = 'fin' then jsonb_build_object('histo', k.histo) else '{}'::jsonb end order by k.camp), '[]'::jsonb) from public.ou_camps k where k.salon = s.code));
  end if;
  return jsonb_build_object('existe', true, 'code', s.code, 'nom', s.nom, 'solo', s.solo, 'ouvert', s.expire_le > now(), 'max_membres', case when s.solo then 1 else s.max_membres end, 'membre', moi.joueur is not null, 'hote', s.hote = p_joueur,
    'en_cours', not v_hors, 'reglages', jsonb_build_object('mode', s.mode, 'equipes', s.nb_equipes, 'carte', s.carte, 'niveau', s.niveau, 'lieux', s.nb_lieux, 'calme', s.calme),
    'membres', (select jsonb_agg(jsonb_build_object('siege', m.siege, 'pseudo', m.pseudo, 'moi', m.joueur = p_joueur, 'hote', m.joueur = s.hote, 'en_ligne', m.vu_le > now() - interval '12 seconds', 'avatar', p.avatar,
        'pret', m.pret, 'equipe', m.equipe, 'joue', m.joue, 'camp', m.camp, 'suite', m.suite, 'points', case when m.joue then k.points end, 'parties', m.parties, 'victoires', m.victoires) order by m.siege)
      from public.ou_membres m left join public.amis_profils p on p.joueur = m.joueur left join public.ou_camps k on k.salon = m.salon and k.camp = m.camp where m.salon = s.code),
    'partie', case when s.partie > 0 and moi.joueur is not null then jsonb_build_object('numero', s.partie, 'finie', s.phase = 'fin') end,
    'manche', v_manche, 'revanche', public._rv_vue('lieux', s.code, p_joueur));
end $$;

-- ---------- Le déroulement ----------
create or replace function public._ou_phase(p_code text, p_phase text, p_secondes int) returns void
language sql set search_path to '' as $$
  update public.ou_membres set lon = null, lat = null, suite = false where salon = p_code;
  update public.ou_salons set phase = p_phase, phase_le = now(), pas = pas + 1, phase_fin = now() + make_interval(secs => p_secondes), expire_le = now() + interval '30 days' where code = p_code
$$;
-- Le meilleur total gagne ; à égalité de points, le plus rapide en tout. Même temps à la milliseconde : victoire partagée.
create or replace function public._ou_finir(p_code text, p_complete boolean) returns void
language plpgsql set search_path to '' as $$
declare v public.ou_camps;
begin
  if p_complete then
    select * into v from public.ou_camps where salon = p_code order by points desc, temps limit 1;
    update public.ou_membres m set parties = m.parties + 1, victoires = m.victoires + case when k.points = v.points and k.temps = v.temps and v.points > 0 then 1 else 0 end
      from public.ou_camps k where m.salon = p_code and m.joue and k.salon = m.salon and k.camp = m.camp;
  end if;
  update public.ou_membres set pret = false where salon = p_code;
  update public.ou_salons set complete = p_complete, finies = finies + p_complete::int where code = p_code;
  perform public._ou_phase(p_code, 'fin', null);
end $$;
-- Le lieu suivant : jamais deux fois dans la partie ; neuf pour les joueurs d'abord, sinon le plus ancien ; du niveau attendu
-- (en moyen et en difficile, un lieu sur trois est du niveau d'en dessous) ; dans le pays (ou la région) le moins servi.
create or replace function public._ou_suivant(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.ou_salons; v_lieu int; v_cible int;
begin
  select * into s from public.ou_salons where code = p_code;
  if s.phase = 'resultat' and (s.manche >= s.nb_lieux or (not s.solo and (select count(distinct camp) from public.ou_membres where salon = p_code and joue and vu_le > now() - interval '30 seconds') < 2)) then
    perform public._ou_finir(p_code, s.manche >= s.nb_lieux); return;
  end if;
  v_cible := case s.niveau when 'facile' then 1 when 'moyen' then case when s.manche % 3 = 0 then 1 else 2 end else case when s.manche % 3 = 0 then 2 else 3 end end;
  with t as (select * from public._ou_tirables(s.carte, s.niveau)),
    vus as (select v.lieu, count(*) as nb, max(v.vu_le) as le from public.ou_vus v join public.ou_membres m on m.joueur = v.joueur where m.salon = p_code and m.joue group by v.lieu),
    zones as (select t.zone, count(*) as nb from t where t.id = any(s.sortis) group by t.zone)
  select t.id into v_lieu from t left join vus on vus.lieu = t.id left join zones z on z.zone = t.zone where not t.id = any(s.sortis)
    order by coalesce(vus.nb, 0), t.n <> v_cible, coalesce(z.nb, 0), vus.le nulls first, random() limit 1;
  if v_lieu is null then perform public._ou_finir(p_code, false); return; end if;   -- liste retirée en pleine partie
  insert into public.ou_vus (joueur, lieu) select joueur, v_lieu from public.ou_membres where salon = p_code and joue on conflict (joueur, lieu) do update set vu_le = now();
  update public.ou_camps k set lon = null, lat = null, repondu_le = null, ms = null, km = null, gain = 0,
    porte = (select m.siege from public.ou_membres m where m.salon = p_code and m.joue and m.camp = k.camp order by (m.vu_le > now() - interval '12 seconds') desc, m.porte_le, m.siege limit 1) where k.salon = p_code;
  update public.ou_membres m set porte_le = s.manche + 1 from public.ou_camps k where m.salon = p_code and k.salon = p_code and k.camp = m.camp and k.porte = m.siege;
  update public.ou_salons set manche = manche + 1, lieu = v_lieu, sortis = sortis || v_lieu where code = p_code;
  perform public._ou_phase(p_code, 'question', public._ou_duree(s.calme) + 3);
  update public.ou_salons set phase_le = phase_le + interval '3 seconds' where code = p_code;   -- la roulette
end $$;
-- Peut-on partir ? Seul : toujours. Sinon deux joueurs présents, et en équipes deux équipes représentées.
create or replace function public._ou_assez(p_code text) returns boolean
language sql stable set search_path to '' as $$
  select s.solo or (count(*) >= 2 and (s.mode = 'chacun' or count(distinct m.equipe) >= 2))
  from public.ou_salons s join public.ou_membres m on m.salon = s.code and m.vu_le > now() - interval '12 seconds' where s.code = p_code group by s.code
$$;
create or replace function public._ou_banque(p_code text) returns boolean
language sql stable set search_path to '' as $$
  select (select count(*) from public._ou_tirables(s.carte, s.niveau)) >= s.nb_lieux from public.ou_salons s where s.code = p_code
$$;
create or replace function public._ou_partie(p_code text) returns boolean
language plpgsql set search_path to '' as $$
declare s public.ou_salons;
begin
  select * into s from public.ou_salons where code = p_code;
  if not coalesce(public._ou_assez(p_code), false) or not coalesce(public._ou_banque(p_code), false) then return false; end if;
  update public.ou_membres set joue = vu_le > now() - interval '12 seconds', camp = case when s.mode = 'equipes' then equipe else siege end, pret = false, porte_le = 0 where salon = p_code;
  delete from public.ou_camps where salon = p_code;
  insert into public.ou_camps (salon, camp) select distinct salon, camp from public.ou_membres where salon = p_code and joue;
  update public.ou_salons set partie = partie + 1, manche = 0, complete = false, sortis = '{}', lieu = null where code = p_code;
  perform public._ou_phase(p_code, 'depart', 3);   -- « Prêt ? » : le temps que la carte arrive sur tous les téléphones
  return true;
end $$;
-- Fin du temps : les distances et les points d'un coup, et la vraie position montrée à tous.
create or replace function public._ou_corriger(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.ou_salons; l public.ou_lieux; v_max int;
begin
  select * into s from public.ou_salons where code = p_code; select * into l from public.ou_lieux where id = s.lieu; v_max := public._ou_duree(s.calme) * 1000;
  -- Personne n'a validé : le point du porte-parole, à défaut celui d'un équipier.
  update public.ou_camps k set lon = x.lon, lat = x.lat, repondu_le = now(), ms = v_max
    from (select distinct on (m.camp) m.camp, m.lon, m.lat from public.ou_membres m join public.ou_camps c on c.salon = m.salon and c.camp = m.camp where m.salon = p_code and m.joue and m.lon is not null order by m.camp, m.siege is distinct from c.porte, m.siege) x
    where k.salon = p_code and k.camp = x.camp and k.repondu_le is null;
  update public.ou_camps set km = case when l.contour is null then public._ou_km(lon, lat, l.lon, l.lat) else public._ou_ecart(l.contour, lon, lat) end where salon = p_code and repondu_le is not null;
  update public.ou_camps set gain = case when km is null then 0 else public._ou_points(km, s.carte) * case when s.manche = s.nb_lieux then 2 else 1 end end, temps = temps + coalesce(least(ms, v_max), v_max) where salon = p_code;
  update public.ou_camps set points = points + gain, histo = histo || jsonb_build_object('m', s.manche, 'n', l.nom, 'o', case when s.carte = 'france' then l.region else l.pays end, 'km', round(km::numeric, 1), 'p', gain, 'ms', ms) where salon = p_code;
  perform public._ou_phase(p_code, 'resultat', case when s.solo then null when s.calme then 25 else 15 end);
end $$;
-- Faut-il faire avancer la partie maintenant ? À la fin du temps, on laisse 1,5 seconde aux points partis au dernier moment.
create or replace function public._ou_du(s public.ou_salons) returns boolean
language sql stable set search_path to '' as $$
  select case when s.phase = 'fin' then false
    when s.phase = 'attente' then not s.solo and (select count(*) >= 2 and bool_and(pret) from public.ou_membres where salon = s.code and vu_le > now() - interval '12 seconds') and coalesce(public._ou_assez(s.code), false) and coalesce(public._ou_banque(s.code), false)
    when s.phase_fin + case when s.phase = 'question' then interval '1500 milliseconds' else interval '0' end <= now() then true
    when s.phase = 'depart' then false
    when s.phase = 'resultat' then (select coalesce(bool_or(suite), false) and coalesce(bool_and(suite) filter (where vu_le > now() - interval '12 seconds'), true) from public.ou_membres where salon = s.code and joue)
    else exists (select 1 from public.ou_camps where salon = s.code and repondu_le is not null)
      and not exists (select 1 from public.ou_camps k join public.ou_membres m on m.salon = k.salon and m.camp = k.camp and m.joue and m.vu_le > now() - interval '12 seconds' where k.salon = s.code and k.repondu_le is null) end
$$;
create or replace function public._ou_avancer(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.ou_salons;
begin
  select * into s from public.ou_salons where code = p_code;
  if not found or s.expire_le <= now() or not coalesce(public._ou_du(s), false) then return; end if;
  select * into s from public.ou_salons where code = p_code for update;
  if not coalesce(public._ou_du(s), false) then return; end if;
  if s.phase = 'attente' then perform public._ou_partie(p_code);
  elsif not s.solo and s.phase_fin < now() - interval '10 minutes' then perform public._ou_finir(p_code, false);   -- partie laissée en plan
  elsif s.phase = 'question' then perform public._ou_corriger(p_code);
  else perform public._ou_suivant(p_code); end if;
end $$;
create or replace function public._ou_prevenir(p_code text, p_de text) returns void
language plpgsql set search_path to '' as $$
declare v_vers text;
begin
  for v_vers in select joueur from public.ou_membres where salon = p_code and joueur <> p_de and vu_le < now() - interval '12 seconds' loop
    if public._conv_amis(p_de, v_vers) then
      delete from public.amis_invitations where de = p_de and vers = v_vers and jeu = 'lieux' and code = p_code;
      insert into public.amis_invitations (de, vers, jeu, code, expire_le) values (p_de, v_vers, 'lieux', p_code, now() + interval '10 minutes');
    end if;
  end loop;
end $$;

-- ---------- Ce que le jeu appelle ----------
-- Les réglages demandés ; en équipes, chacun est réparti quand le mode ou le nombre d'équipes change.
create or replace function public._ou_regler(p_code text, p jsonb) returns void
language plpgsql set search_path to '' as $$
declare a public.ou_salons; s public.ou_salons;
begin
  select * into a from public.ou_salons where code = p_code;
  update public.ou_salons set mode = case when solo then 'chacun' else coalesce(p ->> 'mode', mode) end, nb_equipes = coalesce((p ->> 'equipes')::int, nb_equipes), nb_lieux = coalesce((p ->> 'lieux')::int, nb_lieux),
    carte = coalesce(p ->> 'carte', carte), niveau = coalesce(p ->> 'niveau', niveau), calme = coalesce((p ->> 'calme')::boolean, calme) where code = p_code returning * into s;
  if s.mode = 'equipes' and (a.mode <> 'equipes' or a.nb_equipes <> s.nb_equipes) then
    update public.ou_membres m set equipe = (r.k - 1) % s.nb_equipes from (select joueur, row_number() over (order by siege) as k from public.ou_membres where salon = p_code) r where m.salon = p_code and m.joueur = r.joueur;
  end if;
end $$;
create or replace function public.ou_creer(p_joueur text, p_pseudo text, p_solo boolean default false, p_reglages jsonb default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); v_solo boolean := coalesce(p_solo, false); i int;
begin
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if (select count(*) from public.ou_salons where hote = v_j and cree_le > now() - interval '1 day') >= 60 then return jsonb_build_object('ok', false, 'raison', 'trop_de_salons'); end if;
  delete from public.ou_salons where expire_le < now() - interval '7 days';
  delete from public.ou_vus where vu_le < now() - interval '1 year';
  for i in 1..10 loop
    v_code := upper(translate(substr(md5(random()::text || clock_timestamp()::text), 1, 6), '01', 'KX'));
    exit when not exists (select 1 from public.ou_salons where code = v_code);
  end loop;
  insert into public.ou_salons (code, nom, hote, solo) values (v_code, case when v_solo then 'Partie seul' else 'Salon de ' || v_pseudo end, v_j, v_solo);
  insert into public.ou_membres (salon, joueur, siege, pseudo) values (v_code, v_j, 0, v_pseudo);
  if jsonb_typeof(p_reglages) = 'object' then perform public._ou_regler(v_code, p_reglages); end if;
  if v_solo then
    if not public._ou_partie(v_code) then delete from public.ou_salons where code = v_code; return jsonb_build_object('ok', false, 'raison', 'banque'); end if;
    return jsonb_build_object('ok', true, 'code', v_code, 'salon', public._ou_vue(v_code, v_j));
  end if;
  return jsonb_build_object('ok', true, 'code', v_code);
exception when check_violation or invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('ok', false, 'raison', 'reglages');
end $$;
create or replace function public.ou_rejoindre(p_code text, p_joueur text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.ou_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); v_cours boolean; v_siege int; v_equipe int := 0; v_camp int;
begin
  select * into s from public.ou_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if exists (select 1 from public.ou_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', true, 'deja', true); end if;
  if s.solo then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if public._amis_bloque(s.hote, v_j) or public._amis_bloque(v_j, s.hote) then return jsonb_build_object('ok', false, 'raison', 'refuse'); end if;
  if (select count(*) from public.ou_membres where salon = s.code) >= s.max_membres then return jsonb_build_object('ok', false, 'raison', 'complet'); end if;
  if exists (select 1 from public.ou_membres where salon = s.code and lower(pseudo) = lower(v_pseudo)) then return jsonb_build_object('ok', false, 'raison', 'pseudo_pris'); end if;
  v_cours := s.phase not in ('attente', 'fin');
  select min(k) into v_siege from generate_series(0, s.max_membres - 1) k where not exists (select 1 from public.ou_membres where salon = s.code and siege = k);
  if s.mode = 'equipes' then select k into v_equipe from generate_series(0, s.nb_equipes - 1) k order by (select count(*) from public.ou_membres where salon = s.code and equipe = k), k limit 1; end if;
  v_camp := case when s.mode = 'equipes' then v_equipe else v_siege end;
  insert into public.ou_membres (salon, joueur, siege, pseudo, equipe, joue, camp) values (s.code, v_j, v_siege, v_pseudo, v_equipe, v_cours, v_camp);
  -- Arrivé en pleine partie : il joue aussitôt, avec 0 point ou dans l'équipe la moins nombreuse.
  if v_cours then insert into public.ou_camps (salon, camp, porte, temps) values (s.code, v_camp, v_siege, greatest(0, s.manche - 1) * public._ou_duree(s.calme) * 1000) on conflict (salon, camp) do nothing; end if;
  update public.ou_salons set expire_le = now() + interval '30 days' where code = s.code;
  if s.phase = 'attente' then perform public._ou_prevenir(s.code, v_j); end if;
  return jsonb_build_object('ok', true);
end $$;
create or replace function public.ou_reglages(p_code text, p_joueur text, p_reglages jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.ou_salons; v_j text := left(coalesce(p_joueur, ''), 24);
begin
  select * into s from public.ou_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.hote <> v_j then return jsonb_build_object('ok', false, 'raison', 'pas_hote'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if s.phase not in ('attente', 'fin') then return jsonb_build_object('ok', false, 'raison', 'en_cours', 'salon', public._ou_vue(s.code, v_j)); end if;
  perform public._ou_regler(s.code, p_reglages);
  delete from public.revanches where jeu = 'lieux' and code = s.code;   -- règles changées : une revanche déjà acceptée est à accepter à nouveau
  return jsonb_build_object('ok', true, 'salon', public._ou_vue(s.code, v_j));
exception when check_violation or invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('ok', false, 'raison', 'reglages');
end $$;
create or replace function public.ou_equipe(p_code text, p_joueur text, p_equipe int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.ou_salons; v_j text := left(coalesce(p_joueur, ''), 24);
begin
  select * into s from public.ou_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found or not exists (select 1 from public.ou_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.phase not in ('attente', 'fin') then return jsonb_build_object('ok', false, 'raison', 'en_cours', 'salon', public._ou_vue(s.code, v_j)); end if;
  if s.mode <> 'equipes' or p_equipe is null or p_equipe not between 0 and s.nb_equipes - 1 then return jsonb_build_object('ok', false, 'raison', 'reglages'); end if;
  update public.ou_membres set equipe = p_equipe, vu_le = now() where salon = s.code and joueur = v_j;
  return jsonb_build_object('ok', true, 'salon', public._ou_vue(s.code, v_j));
end $$;
create or replace function public.ou_pret(p_code text, p_joueur text, p_pret boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.ou_salons;
begin
  select * into s from public.ou_salons where code = v_code for update;
  if not found or not exists (select 1 from public.ou_membres where salon = v_code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme', 'salon', public._ou_vue(v_code, v_j)); end if;
  if not coalesce(public._ou_banque(v_code), false) then return jsonb_build_object('ok', false, 'raison', 'banque', 'salon', public._ou_vue(v_code, v_j)); end if;
  if s.phase = 'attente' then
    update public.ou_membres set pret = coalesce(p_pret, false), vu_le = now() where salon = v_code and joueur = v_j;
    perform public._ou_avancer(v_code);
    if exists (select 1 from public.ou_salons where code = v_code and partie > 0) then perform public._ou_prevenir(v_code, v_j); end if;
  end if;
  return jsonb_build_object('ok', true, 'salon', public._ou_vue(v_code, v_j));
end $$;
-- Contrôles communs à un geste de jeu : membre, salon ouvert, partie remise à l'heure, écran à jour. null : le geste est
-- recevable. Si le porte-parole a disparu, celui qui fait le geste le remplace.
create or replace function public._ou_refuser(p_code text, p_joueur text, p_pas int, p_phases text[]) returns text
language plpgsql set search_path to '' as $$
declare s public.ou_salons; m public.ou_membres;
begin
  select * into s from public.ou_salons where code = p_code for update;
  if not found then return 'pas_membre'; end if;
  update public.ou_membres set vu_le = now() where salon = p_code and joueur = p_joueur returning * into m;
  if m.joueur is null then return 'pas_membre'; end if;
  if s.expire_le <= now() then return 'ferme'; end if;
  perform public._ou_avancer(p_code);
  select * into s from public.ou_salons where code = p_code;
  if s.pas is distinct from p_pas or not s.phase = any(p_phases) then return 'retard'; end if;
  if not m.joue then return 'pas_membre'; end if;
  update public.ou_camps k set porte = m.siege where k.salon = p_code and k.camp = m.camp and k.porte is distinct from m.siege
    and not exists (select 1 from public.ou_membres o where o.salon = p_code and o.siege = k.porte and o.joue and o.camp = k.camp and o.vu_le > now() - interval '12 seconds');
  return null;
end $$;
-- Poser son point. p_valider faux : une simple proposition, que l'équipe voit et qui compte si personne ne valide à temps.
-- Vrai : c'est la réponse du camp ; en équipes, seul le porte-parole le peut. p_ms : le temps mesuré par le téléphone depuis que
-- le lieu est affiché, pour qu'un réseau lent ne coûte rien ; jamais plus de 4 secondes en dessous de ce que voit le serveur.
create or replace function public.ou_placer(p_code text, p_joueur text, p_pas int, p_lon double precision, p_lat double precision, p_valider boolean, p_ms int default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.ou_salons; m public.ou_membres; c public.ou_camps; v_non text; v_ms int;
begin
  v_non := public._ou_refuser(v_code, v_j, p_pas, '{question}');
  if v_non is null then
    select * into s from public.ou_salons where code = v_code; select * into m from public.ou_membres where salon = v_code and joueur = v_j; select * into c from public.ou_camps where salon = v_code and camp = m.camp;
    v_non := case when c.repondu_le is not null then 'deja' when now() < s.phase_le then 'attends' when not coalesce(p_lon between -180 and 180 and p_lat between -85 and 85, false) then 'point' when coalesce(p_valider, false) and c.porte is distinct from m.siege then 'porte' end;
    if v_non is null and not coalesce(p_valider, false) then update public.ou_membres set lon = p_lon, lat = p_lat where salon = v_code and joueur = v_j;
    elsif v_non is null then
      v_ms := extract(epoch from now() - s.phase_le) * 1000;
      update public.ou_camps set lon = p_lon, lat = p_lat, repondu_le = now(), ms = case when p_ms between 0 and v_ms then greatest(p_ms, v_ms - 4000) else v_ms end where salon = v_code and camp = m.camp;
      perform public._ou_avancer(v_code);
    end if;
  end if;
  return jsonb_build_object('ok', v_non is null, 'raison', v_non, 'salon', public._ou_vue(v_code, v_j));
end $$;
create or replace function public.ou_suite(p_code text, p_joueur text, p_pas int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); v_non text;
begin
  v_non := public._ou_refuser(v_code, v_j, p_pas, '{resultat}');
  if v_non is null then update public.ou_membres set suite = true where salon = v_code and joueur = v_j; perform public._ou_avancer(v_code); end if;
  return jsonb_build_object('ok', v_non is null, 'raison', v_non, 'salon', public._ou_vue(v_code, v_j));
end $$;
create or replace function public.ou_abandonner(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.ou_salons; m public.ou_membres;
begin
  select * into s from public.ou_salons where code = v_code for update;
  select * into m from public.ou_membres where salon = v_code and joueur = v_j;
  if m.joueur is null then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le > now() and s.phase not in ('attente', 'fin') and m.joue then
    update public.ou_membres set joue = false, lon = null, lat = null where salon = v_code and joueur = v_j;
    if s.solo or (select count(distinct camp) from public.ou_membres where salon = v_code and joue) < 2 then perform public._ou_finir(v_code, false);
    else perform public._ou_avancer(v_code); end if;
  end if;
  return jsonb_build_object('ok', true, 'salon', public._ou_vue(v_code, v_j));
end $$;
create or replace function public.ou_etat(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, ''))); v_du boolean;
begin
  -- Toujours le salon avant ses membres, comme les autres fonctions : sinon deux téléphones qui appellent en même temps se
  -- bloquent l'un l'autre. Quand rien n'est à faire avancer, le salon n'est pas touché ; ce qui change ici attend l'appel suivant.
  select public._ou_du(s) into v_du from public.ou_salons s where s.code = v_code;
  if v_du then perform 1 from public.ou_salons where code = v_code for update; end if;
  update public.ou_membres set vu_le = now() where salon = v_code and joueur = v_j;
  if found then update public.amis_invitations set etat = 'acceptee' where vers = v_j and jeu = 'lieux' and code = v_code and etat = 'envoyee'; end if;
  if v_du then perform public._ou_avancer(v_code); end if;
  return public._ou_vue(v_code, v_j);
end $$;
-- Appelée par rv_repondre quand tout le monde a accepté la revanche.
create or replace function public._ou_relancer(p_code text, p_joueur text, p_partie int) returns jsonb
language plpgsql set search_path to '' as $$
declare s public.ou_salons;
begin
  select * into s from public.ou_salons where code = p_code for update;
  if not found or s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  update public.ou_membres set vu_le = now() where salon = p_code and joueur = p_joueur;
  if s.phase = 'fin' and s.partie = p_partie and not public._ou_partie(p_code) then return jsonb_build_object('ok', false, 'raison', 'seul'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Droits ----------
do $$
declare v record;
begin
  for v in select p.oid::regprocedure::text as f, p.proname not like '\_%' as publique from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'ou\_%' or p.proname like '\_ou\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', v.f);
    if v.publique then execute format('grant execute on function %s to anon', v.f); end if;
  end loop;
end $$;

-- ---------- Les fonctions communes apprennent le jeu « lieux » ----------
do $patch$
declare v record; d text;
begin
  for v in select * from (values
    (1, '_conv_salon', $a$from public.qz_salons s left join public.qz_membres m on m.salon = s.code where s.code = p_code and not s.solo group by s.code;
$a$, $b$from public.qz_salons s left join public.qz_membres m on m.salon = s.code where s.code = p_code and not s.solo group by s.code;
  elsif p_jeu = 'lieux' then
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false), 'a_moi', false) into r
    from public.ou_salons s left join public.ou_membres m on m.salon = s.code where s.code = p_code and not s.solo group by s.code;
$b$),
    (2, '_conv_bilan', $a$from public.qz_membres where salon = p_code and parties > 0;
$a$, $b$from public.qz_membres where salon = p_code and parties > 0;
  elsif p_jeu = 'lieux' then
    select s.finies into v_n from public.ou_salons s where s.code = p_code;
    select jsonb_agg(jsonb_build_object('j', joueur, 'p', pseudo, 'v', victoires) order by victoires desc, pseudo) into v_scores from public.ou_membres where salon = p_code and parties > 0;
$b$),
    (3, 'am_inviter', $a$    when 'quiz' then exists$a$, $b$    when 'lieux' then exists (select 1 from public.ou_membres m join public.ou_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now() and not s.solo)
    when 'quiz' then exists$b$),
    (4, '_amis_bloquer', $a$and exists (select 1 from public.qz_membres where salon = s.code and joueur = p_cible);
$a$, $b$and exists (select 1 from public.qz_membres where salon = s.code and joueur = p_cible);
  update public.ou_salons s set expire_le = now() where s.expire_le > now() and s.hote in (p_qui, p_cible)
    and exists (select 1 from public.ou_membres where salon = s.code and joueur = p_qui) and exists (select 1 from public.ou_membres where salon = s.code and joueur = p_cible);
$b$),
    (5, '_amis_cible', $a$  elsif p_cible ->> 'jeu' = 'quiz' then$a$, $b$  elsif p_cible ->> 'jeu' = 'lieux' then
    select pseudo into v_moi from public.ou_membres where salon = v_salon and joueur = p_joueur;
    if not found then return null; end if;
    select joueur, pseudo into v_cible, v_pseudo from public.ou_membres where salon = v_salon and lower(pseudo) = lower(btrim(coalesce(p_cible ->> 'pseudo', '')));
  elsif p_cible ->> 'jeu' = 'quiz' then$b$),
    (8, '_rv_salon', $a$    when 'quiz' then$a$, $b$    when 'lieux' then v_table := 'ou_membres'; select jsonb_build_object('partie', partie, 'finie', phase = 'fin', 'hote', hote, 'min', case when solo then 1 else 2 end) into r from public.ou_salons where code = p_code;
    when 'quiz' then$b$),
    (9, '_rv_etat', $a$ when 'quiz' then$a$, $b$ when 'lieux' then public._ou_vue(p_code, p_joueur) when 'quiz' then$b$),
    (10, 'rv_repondre', $a$ when 'quiz' then public._qz_relancer$a$, $b$ when 'lieux' then public._ou_relancer(v_code, v_j, p_partie::int) when 'quiz' then public._qz_relancer$b$),
    (11, 'rv_repondre', $a$ when 'quiz' then perform$a$, $b$ when 'lieux' then perform public._ou_prevenir(v_code, v_j); when 'quiz' then perform$b$)
  ) t(n, f, a, b) order by n loop
    select pg_catalog.pg_get_functiondef(p.oid) into strict d from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = v.f;
    if position(v.b in d) > 0 then continue; end if;   -- déjà fait
    if (length(d) - length(replace(d, v.a, ''))) <> length(v.a) then raise exception 'Où ça ? : texte attendu absent ou en double dans % (%). Rejouer sql/2026-12-27_quiz_eclair.sql, puis ce fichier.', v.f, v.n; end if;
    execute replace(d, v.a, v.b);
  end loop;
end $patch$;

commit;
