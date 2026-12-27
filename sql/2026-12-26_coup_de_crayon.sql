-- Quotidien — jeu « Coup de crayon » entre amis (26/12/2026).
--
-- Un salon (code de 6 caractères), 2 à 8 joueurs. Chacun dessine à son tour, une ou deux fois : le dessinateur choisit un
-- mot parmi trois, a 80 secondes pour le dessiner, et les autres tapent leurs réponses.
--
-- SECRETS. Le mot n'est envoyé qu'au dessinateur, à ceux qui l'ont trouvé, et à tous une fois le dessin fini ; les trois
-- mots proposés, qu'au dessinateur. Les autres reçoivent le nombre de lettres, puis une ou deux lettres vers la fin. Une
-- réponse presque bonne n'est montrée qu'à son auteur et à ceux qui connaissent déjà le mot.
-- LA BANQUE DE MOTS N'EST PAS ICI : le dépôt est public. La table cr_mots est créée vide ; les mots sont dans le dépôt
-- privé quotidien-contenu (coup_de_crayon/), avec le fichier qui les charge. Sans eux, aucune partie ne part.
--
-- Phases (cr_salons.phase) : attente → [choix (15 s) → dessin (80 s) → revele (8 s)] → … → fin.
-- Pas de tâche planifiée : le premier appel après l'heure dite fait avancer la partie d'une phase (_cr_avancer).
-- « pas » : numéro qui change à chaque phase ; un envoi fait sur un écran périmé est écarté.
-- LE DESSIN : une suite numérotée d'opérations (cr_traits, voir crayon.js). Il voyage par le direct ; le dessinateur en
-- dépose ici une copie toutes les 3 secondes, lue par ceux à qui il en manque un bout. Seul le dernier dessin est gardé.
-- Un joueur peut arriver en cours de partie : il devine aussitôt et dessine dans le tour en cours.
--
-- Fonctions communes à tous les jeux : ce fichier ne les recopie pas, il AJOUTE le jeu « crayon » à la version en place,
-- après avoir vérifié qu'il la reconnaît (sinon il s'arrête sans rien changer). Rejouer le fichier d'un autre jeu les
-- remet sans « crayon » : rejouer alors celui de Faux-semblant, puis celui-ci.
-- À passer après sql/2026-12-25_faux_semblant.sql. Se rejoue tel quel.
-- Retour arrière : rejouer sql/2026-12-25_faux_semblant.sql (après avoir supprimé les lignes « crayon » de conv_messages,
-- amis_invitations et revanches, et remis les contraintes « jeu »), puis supprimer cr_*, _cr_* et les tables cr_*.

begin;

create table if not exists public.cr_mots (       -- la banque
  id int primary key,
  mot text not null check (length(mot) between 2 and 24),
  autres text[] not null default '{}',            -- réponses acceptées aussi (vélo : bicyclette)
  niveau int not null check (niveau between 1 and 3)
);
create table if not exists public.cr_salons (
  code text primary key,
  nom text not null,
  hote text not null,
  max_membres int not null default 8,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '30 days',
  -- Réglages de l'hôte, modifiables hors partie.
  niveau int not null default 0 check (niveau between 0 and 3),       -- 0 : un mot de chaque niveau
  nb_tours int not null default 1 check (nb_tours in (1, 2)),         -- dessins par joueur
  -- Partie et dessin en cours.
  partie int not null default 0,
  finies int not null default 0,                                      -- parties allées au bout
  tour int not null default 0,
  dessin int not null default 0,                                      -- numéro du dessin dans le salon ; ne revient jamais en arrière
  phase text not null default 'attente',
  phase_le timestamptz not null default now(),
  phase_fin timestamptz,
  pas int not null default 0,
  dessinateur int,                                                    -- siège
  choix int[],                                                        -- les trois mots proposés (cr_mots.id)
  mot text, autres text[],
  aides int[] not null default '{}',                                  -- places des lettres montrées vers la fin
  nb_traits int not null default 0,                                   -- opérations déposées pour ce dessin
  poids int not null default 0,                                       -- leur taille totale
  complete boolean not null default false,                            -- la dernière partie est allée au bout
  vues int[] not null default '{}'                                    -- mots déjà proposés dans ce salon
);
create table if not exists public.cr_membres (
  salon text not null references public.cr_salons(code) on delete cascade,
  joueur text not null,
  siege int not null,
  pseudo text not null,
  rejoint_le timestamptz not null default now(),
  vu_le timestamptz not null default now(),
  pret boolean not null default false,
  joue boolean not null default false,         -- est de la partie en cours
  rang int not null default 0,                 -- place dans l'ordre des dessinateurs
  dessins int not null default 0,              -- dessins faits dans la partie
  trouve int,                                  -- 1 pour le premier à trouver ce dessin, 2 pour le deuxième…
  gain int not null default 0,                 -- sur ce dessin
  points int not null default 0,               -- dans la partie
  parties int not null default 0,
  victoires int not null default 0,
  primary key (salon, joueur),
  unique (salon, siege)
);
create table if not exists public.cr_traits (    -- le dessin en cours
  salon text not null references public.cr_salons(code) on delete cascade,
  n int not null,
  op jsonb not null,
  primary key (salon, n)
);
create table if not exists public.cr_essais (    -- les réponses (les 60 dernières du salon)
  id bigint generated always as identity primary key,
  salon text not null references public.cr_salons(code) on delete cascade,
  dessin int not null,
  joueur text not null,
  pseudo text not null,
  texte text,                                  -- null : la bonne réponse, jamais écrite
  sorte text not null check (sorte in ('non', 'proche', 'trouve')),
  cree_le timestamptz not null default now()
);
create index if not exists cr_essais_salon on public.cr_essais (salon, id);
alter table public.cr_mots enable row level security;
alter table public.cr_salons enable row level security;
alter table public.cr_membres enable row level security;
alter table public.cr_traits enable row level security;
alter table public.cr_essais enable row level security;
revoke all on public.cr_mots, public.cr_salons, public.cr_membres, public.cr_traits, public.cr_essais from public, anon, authenticated;

-- Les deux listes de jeux admis gagnent « crayon », sans rien perdre de ce qu'elles contiennent.
do $$
declare v record; v_jeux text;
begin
  for v in select c.conname, c.conrelid::regclass::text as tab, pg_catalog.pg_get_constraintdef(c.oid) as def from pg_catalog.pg_constraint c where c.conname in ('amis_invitations_jeu_check', 'conv_messages_jeu_check') loop
    select string_agg(distinct quote_literal(m[1]), ', ') into v_jeux from regexp_matches(v.def || '''crayon''', '''([a-z0-9_]+)''', 'g') m;
    execute format('alter table public.%I drop constraint %I', replace(v.tab, 'public.', ''), v.conname);
    execute format('alter table public.%I add constraint %I check (jeu in (%s))', replace(v.tab, 'public.', ''), v.conname, v_jeux);
  end loop;
end $$;

-- ---------- Juger une réponse ----------
-- Nombre de lettres à changer, ajouter ou enlever pour passer de a à b.
create or replace function public._cr_ecart(a text, b text) returns int
language plpgsql immutable set search_path to '' as $$
declare la int := length(a); lb int := length(b); p int[]; c int[]; i int; j int;
begin
  p := array(select generate_series(0, lb));
  for i in 1..la loop
    c := array[i];
    for j in 1..lb loop c := c || least(p[j + 1] + 1, c[j] + 1, p[j] + case when substr(a, i, 1) = substr(b, j, 1) then 0 else 1 end); end loop;
    p := c;
  end loop;
  return p[lb + 1];
end $$;
-- 'trouve' (accents, majuscules, article, pluriel et une petite faute dans un mot long pardonnés, comme au petit bac),
-- 'proche' (à une lettre près, deux si le mot en a 7 ; ou l'un contient l'autre), 'non', ou 'vide'.
create or replace function public._cr_juger(t text, p_mot text, p_autres text[]) returns text
language plpgsql immutable set search_path to '' as $$
declare v text := public._bac_cle(t); m text; k text; v_proche boolean := false;
begin
  if v = '' then return 'vide'; end if;
  foreach m in array array[p_mot] || coalesce(p_autres, '{}') loop
    if public._bac_meme(t, m, '') then return 'trouve'; end if;
    k := public._bac_cle(m);
    if length(k) >= 4 and length(v) >= 3 and (abs(length(v) - length(k)) <= 2 and public._cr_ecart(v, k) <= case when length(k) >= 7 then 2 else 1 end) then v_proche := true; end if;
    if (length(k) >= 4 and position(k in v) > 0) or (length(v) >= 4 and position(v in k) > 0) then v_proche := true; end if;
  end loop;
  return case when v_proche then 'proche' else 'non' end;
end $$;
-- Le mot en cases : « _ » pour une lettre cachée ; espaces, traits d'union et apostrophes restent, comme les lettres montrées.
create or replace function public._cr_cases(p_mot text, p_vues int[]) returns text
language sql immutable set search_path to '' as $$
  select string_agg(case when c.l in (' ', '-', '''', '’') or c.n = any(p_vues) then c.l else '_' end, '' order by c.n) from regexp_split_to_table(p_mot, '') with ordinality c(l, n)
$$;
-- Une opération de dessin bien formée ; mêmes règles que opOk dans crayon.js.
create or replace function public._cr_points_ok(p jsonb) returns boolean
language sql immutable set search_path to '' as $$
  select case when jsonb_typeof(p) = 'array' then jsonb_array_length(p) between 2 and 400 and jsonb_array_length(p) % 2 = 0
    and (select bool_and(case when jsonb_typeof(x.v) = 'number' and x.v::text ~ '^[0-9]{1,3}$' then x.v::text::int <= case when x.n % 2 = 1 then 800 else 600 end else false end) from jsonb_array_elements(p) with ordinality x(v, n)) else false end
$$;
create or replace function public._cr_op_ok(o jsonb) returns boolean
language sql immutable set search_path to '' as $$
  select case when jsonb_typeof(o) <> 'array' then false when o in ('["a"]'::jsonb, '["v"]'::jsonb) then true
    when o ->> 0 = 's' and jsonb_array_length(o) = 2 then public._cr_points_ok(o -> 1)
    when o ->> 0 = 't' and jsonb_array_length(o) = 4 then (o -> 1)::text ~ '^[0-8]$' and (o -> 2)::text ~ '^[0-2]$' and public._cr_points_ok(o -> 3) else false end
$$;

-- ---------- Ce qu'un joueur voit ----------
create or replace function public._cr_vue(p_code text, p_joueur text) returns jsonb
language plpgsql stable set search_path to '' as $$
declare s public.cr_salons; moi public.cr_membres; v_sait boolean; v_reste int; v_manche jsonb := null;
begin
  select * into s from public.cr_salons where code = p_code;
  if not found then return jsonb_build_object('existe', false); end if;
  select * into moi from public.cr_membres where salon = s.code and joueur = p_joueur;
  if moi.joueur is not null and s.partie > 0 then
    v_reste := case when s.phase_fin is not null then greatest(0, extract(epoch from s.phase_fin - now()) * 1000)::int end;
    v_sait := s.phase in ('revele', 'fin') or (s.phase = 'dessin' and (moi.siege = s.dessinateur or moi.trouve is not null));
    v_manche := jsonb_build_object('phase', s.phase, 'pas', s.pas, 'tour', s.tour, 'nb_tours', s.nb_tours, 'dessin', s.dessin, 'dessinateur', s.dessinateur, 'reste_ms', v_reste, 'je_joue', moi.joue,
      'choix', case when s.phase = 'choix' and moi.siege = s.dessinateur then (select jsonb_agg(jsonb_build_object('mot', m.mot, 'niveau', m.niveau) order by c.n) from unnest(s.choix) with ordinality c(id, n) join public.cr_mots m on m.id = c.id) end,
      'mot', case when v_sait then s.mot end,
      'cases', case when s.phase = 'dessin' then public._cr_cases(s.mot, s.aides[1:case when v_reste <= 15000 then 2 when v_reste <= 30000 then 1 else 0 end]) end,
      'traits', s.nb_traits, 'complete', s.phase = 'fin' and s.complete,
      'essais', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'pseudo', x.pseudo, 'moi', x.joueur = p_joueur, 'texte', x.texte, 'sorte', x.sorte) order by x.id), '[]'::jsonb)
        from (select * from public.cr_essais e where e.salon = s.code and e.dessin = s.dessin and (e.sorte <> 'proche' or v_sait or e.joueur = p_joueur) and not public._amis_bloque(p_joueur, e.joueur) order by e.id desc limit 30) x));
  end if;
  return jsonb_build_object('existe', true, 'code', s.code, 'nom', s.nom, 'ouvert', s.expire_le > now(), 'max_membres', s.max_membres, 'membre', moi.joueur is not null, 'hote', s.hote = p_joueur,
    'en_cours', s.phase not in ('attente', 'fin'), 'reglages', jsonb_build_object('niveau', s.niveau, 'tours', s.nb_tours),
    'membres', (select jsonb_agg(jsonb_build_object('siege', m.siege, 'pseudo', m.pseudo, 'moi', m.joueur = p_joueur, 'hote', m.joueur = s.hote, 'en_ligne', m.vu_le > now() - interval '12 seconds', 'avatar', p.avatar,
        'pret', m.pret, 'joue', m.joue, 'dessine', s.phase in ('choix', 'dessin', 'revele') and m.siege = s.dessinateur, 'trouve', m.trouve, 'gain', m.gain, 'points', m.points, 'parties', m.parties, 'victoires', m.victoires) order by m.siege)
      from public.cr_membres m left join public.amis_profils p on p.joueur = m.joueur where m.salon = s.code),
    'partie', case when s.partie > 0 and moi.joueur is not null then jsonb_build_object('numero', s.partie, 'finie', s.phase = 'fin') end,
    'manche', v_manche, 'revanche', public._rv_vue('crayon', s.code, p_joueur));
end $$;

-- ---------- Le déroulement ----------
create or replace function public._cr_phase(p_code text, p_phase text, p_secondes int) returns void
language sql set search_path to '' as $$
  update public.cr_salons set phase = p_phase, phase_le = now(), pas = pas + 1, phase_fin = now() + make_interval(secs => p_secondes) where code = p_code
$$;
create or replace function public._cr_finir(p_code text, p_complete boolean) returns void
language plpgsql set search_path to '' as $$
declare v_max int;
begin
  if p_complete then
    select max(points) into v_max from public.cr_membres where salon = p_code and joue;
    update public.cr_membres set parties = parties + 1, victoires = victoires + case when points = v_max and v_max > 0 then 1 else 0 end where salon = p_code and joue;
  end if;
  update public.cr_membres set pret = false where salon = p_code;
  update public.cr_salons set complete = p_complete, finies = finies + p_complete::int where code = p_code;
  perform public._cr_phase(p_code, 'fin', null);
end $$;
-- Trois mots pour le dessinateur : un de chaque niveau, ou trois du niveau choisi ; jamais déjà proposés dans ce salon tant
-- qu'il en reste.
create or replace function public._cr_tirer(p_code text) returns int[]
language plpgsql set search_path to '' as $$
declare s public.cr_salons; v int[]; i int; v_id int;
begin
  select * into s from public.cr_salons where code = p_code;
  for i in 1..3 loop
    select id into v_id from public.cr_mots where not id = any(coalesce(v, '{}')) order by (niveau = case when s.niveau = 0 then i else s.niveau end) desc, (id = any(s.vues)), random() limit 1;
    if v_id is not null then v := v || v_id; end if;
  end loop;
  return v;
end $$;
-- Le dessin suivant : le premier joueur présent qui n'a pas encore dessiné dans ce tour ; sinon, le tour suivant ; sinon, la fin.
create or replace function public._cr_suivant(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.cr_salons; v_siege int; v_choix int[];
begin
  select * into s from public.cr_salons where code = p_code;
  if (select count(*) from public.cr_membres where salon = p_code and joue and vu_le > now() - interval '30 seconds') < 2 then perform public._cr_finir(p_code, false); return; end if;
  loop
    select siege into v_siege from public.cr_membres where salon = p_code and joue and dessins < s.tour and vu_le > now() - interval '30 seconds' order by rang limit 1;
    exit when v_siege is not null;
    if s.tour >= s.nb_tours then perform public._cr_finir(p_code, true); return; end if;
    update public.cr_membres set dessins = greatest(dessins, s.tour) where salon = p_code;   -- un absent a passé son tour
    s.tour := s.tour + 1;
  end loop;
  v_choix := public._cr_tirer(p_code);
  delete from public.cr_traits where salon = p_code;
  update public.cr_membres set trouve = null, gain = 0, dessins = dessins + (siege = v_siege)::int where salon = p_code;
  update public.cr_salons set tour = s.tour, dessin = dessin + 1, dessinateur = v_siege, choix = v_choix, mot = null, autres = null, aides = '{}', nb_traits = 0, poids = 0,
    vues = (select coalesce(array_agg(x), '{}') from unnest(vues || v_choix) x where cardinality(vues) < (select count(*) from public.cr_mots) or x = any(v_choix)), expire_le = now() + interval '30 days' where code = p_code;
  perform public._cr_phase(p_code, 'choix', 15);
end $$;
create or replace function public._cr_partie(p_code text) returns boolean
language plpgsql set search_path to '' as $$
begin
  if (select count(*) from public.cr_membres where salon = p_code and vu_le > now() - interval '12 seconds') < 2 or (select count(*) from public.cr_mots) < 3 then return false; end if;
  update public.cr_salons set partie = partie + 1, tour = 1, complete = false where code = p_code;
  update public.cr_membres m set joue = m.vu_le > now() - interval '12 seconds', pret = false, points = 0, gain = 0, trouve = null, dessins = 0, rang = r.k
    from (select joueur, row_number() over (order by random()) as k from public.cr_membres where salon = p_code) r where m.salon = p_code and m.joueur = r.joueur;
  perform public._cr_suivant(p_code);
  return true;
end $$;
create or replace function public._cr_choisir(p_code text, p_k int) returns void
language plpgsql set search_path to '' as $$
declare m public.cr_mots; v_aides int[]; n int;
begin
  select * into m from public.cr_mots where id = (select choix[p_k] from public.cr_salons where code = p_code);
  -- Une lettre montrée à 30 secondes de la fin dès 4 lettres, une deuxième à 15 secondes dès 6.
  select array_agg(x.n::int order by random()), count(*) into v_aides, n from regexp_split_to_table(m.mot, '') with ordinality x(l, n) where x.l not in (' ', '-', '''', '’');
  update public.cr_salons set mot = m.mot, autres = m.autres, aides = v_aides[1:case when n >= 6 then 2 when n >= 4 then 1 else 0 end] where code = p_code;
  perform public._cr_phase(p_code, 'dessin', 80);
end $$;
-- Fin du dessin : le mot est montré. Le dessinateur gagne jusqu'à 80 points, selon la part de joueurs qui ont trouvé.
create or replace function public._cr_reveler(p_code text) returns void
language plpgsql set search_path to '' as $$
declare v_trouve int; v_tous int; v_siege int;
begin
  select dessinateur into v_siege from public.cr_salons where code = p_code;
  select count(*) filter (where trouve is not null), count(*) into v_trouve, v_tous from public.cr_membres where salon = p_code and siege <> v_siege and (trouve is not null or (joue and vu_le > now() - interval '30 seconds'));
  update public.cr_membres set gain = case when v_tous > 0 then round(80.0 * v_trouve / v_tous)::int else 0 end where salon = p_code and siege = v_siege and joue;
  update public.cr_membres set points = points + gain where salon = p_code and siege = v_siege and joue;
  perform public._cr_phase(p_code, 'revele', 8);
end $$;
-- Faut-il faire avancer la partie maintenant ?
create or replace function public._cr_du(s public.cr_salons) returns boolean
language sql stable set search_path to '' as $$
  select case s.phase when 'fin' then false
    when 'attente' then (select count(*) >= 2 and bool_and(pret) from public.cr_membres where salon = s.code and vu_le > now() - interval '12 seconds')
    else s.phase_fin <= now() or (s.phase = 'dessin' and (
      exists (select 1 from public.cr_membres where salon = s.code and siege = s.dessinateur and (not joue or vu_le < now() - interval '20 seconds'))
      or (exists (select 1 from public.cr_membres where salon = s.code and trouve is not null)
        and not exists (select 1 from public.cr_membres where salon = s.code and joue and siege <> s.dessinateur and trouve is null and vu_le > now() - interval '12 seconds')))) end
$$;
create or replace function public._cr_avancer(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.cr_salons;
begin
  select * into s from public.cr_salons where code = p_code;
  if not found or s.expire_le <= now() or not public._cr_du(s) then return; end if;
  select * into s from public.cr_salons where code = p_code for update;
  if not public._cr_du(s) then return; end if;
  if s.phase = 'attente' then perform public._cr_partie(p_code);
  elsif s.phase_fin < now() - interval '10 minutes' then perform public._cr_finir(p_code, false);   -- partie laissée en plan
  elsif s.phase = 'choix' then
    if exists (select 1 from public.cr_membres where salon = p_code and siege = s.dessinateur and joue and vu_le > now() - interval '12 seconds') then perform public._cr_choisir(p_code, 1); else perform public._cr_suivant(p_code); end if;
  elsif s.phase = 'dessin' then perform public._cr_reveler(p_code);
  else perform public._cr_suivant(p_code); end if;
end $$;
create or replace function public._cr_prevenir(p_code text, p_de text) returns void
language plpgsql set search_path to '' as $$
declare v_vers text;
begin
  for v_vers in select joueur from public.cr_membres where salon = p_code and joueur <> p_de and vu_le < now() - interval '12 seconds' loop
    if public._conv_amis(p_de, v_vers) then
      delete from public.amis_invitations where de = p_de and vers = v_vers and jeu = 'crayon' and code = p_code;
      insert into public.amis_invitations (de, vers, jeu, code, expire_le) values (p_de, v_vers, 'crayon', p_code, now() + interval '10 minutes');
    end if;
  end loop;
end $$;

-- ---------- Ce que le jeu appelle ----------
create or replace function public.cr_creer(p_joueur text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); i int;
begin
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if (select count(*) from public.cr_salons where hote = v_j and cree_le > now() - interval '1 day') >= 40 then return jsonb_build_object('ok', false, 'raison', 'trop_de_salons'); end if;
  delete from public.cr_salons where expire_le < now() - interval '7 days';
  for i in 1..10 loop
    v_code := upper(translate(substr(md5(random()::text || clock_timestamp()::text), 1, 6), '01', 'KX'));
    exit when not exists (select 1 from public.cr_salons where code = v_code);
  end loop;
  insert into public.cr_salons (code, nom, hote) values (v_code, 'Salon de ' || v_pseudo, v_j);
  insert into public.cr_membres (salon, joueur, siege, pseudo) values (v_code, v_j, 0, v_pseudo);
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;
create or replace function public.cr_rejoindre(p_code text, p_joueur text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.cr_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); v_cours boolean;
begin
  select * into s from public.cr_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if exists (select 1 from public.cr_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', true, 'deja', true); end if;
  if public._amis_bloque(s.hote, v_j) or public._amis_bloque(v_j, s.hote) then return jsonb_build_object('ok', false, 'raison', 'refuse'); end if;
  if (select count(*) from public.cr_membres where salon = s.code) >= s.max_membres then return jsonb_build_object('ok', false, 'raison', 'complet'); end if;
  if exists (select 1 from public.cr_membres where salon = s.code and lower(pseudo) = lower(v_pseudo)) then return jsonb_build_object('ok', false, 'raison', 'pseudo_pris'); end if;
  v_cours := s.phase not in ('attente', 'fin');
  insert into public.cr_membres (salon, joueur, siege, pseudo, joue, dessins, rang)
    select s.code, v_j, min(k), v_pseudo, v_cours, greatest(s.tour - 1, 0), (select coalesce(max(rang), 0) + 1 from public.cr_membres where salon = s.code)
    from generate_series(0, s.max_membres - 1) k where not exists (select 1 from public.cr_membres where salon = s.code and siege = k);
  update public.cr_salons set expire_le = now() + interval '30 days' where code = s.code;
  if s.phase = 'attente' then perform public._cr_prevenir(s.code, v_j); end if;
  return jsonb_build_object('ok', true);
end $$;
create or replace function public.cr_reglages(p_code text, p_joueur text, p_reglages jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.cr_salons; v_j text := left(coalesce(p_joueur, ''), 24);
begin
  select * into s from public.cr_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.hote <> v_j then return jsonb_build_object('ok', false, 'raison', 'pas_hote'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if s.phase not in ('attente', 'fin') then return jsonb_build_object('ok', false, 'raison', 'en_cours', 'salon', public._cr_vue(s.code, v_j)); end if;
  update public.cr_salons set niveau = coalesce((p_reglages ->> 'niveau')::int, niveau), nb_tours = coalesce((p_reglages ->> 'tours')::int, nb_tours) where code = s.code;
  delete from public.revanches where jeu = 'crayon' and code = s.code;   -- règles changées : une revanche déjà acceptée est à accepter à nouveau
  return jsonb_build_object('ok', true, 'salon', public._cr_vue(s.code, v_j));
exception when check_violation or invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('ok', false, 'raison', 'reglages');
end $$;
create or replace function public.cr_pret(p_code text, p_joueur text, p_pret boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.cr_salons;
begin
  select * into s from public.cr_salons where code = v_code for update;
  if not found or not exists (select 1 from public.cr_membres where salon = v_code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme', 'salon', public._cr_vue(v_code, v_j)); end if;
  if (select count(*) from public.cr_mots) < 3 then return jsonb_build_object('ok', false, 'raison', 'banque', 'salon', public._cr_vue(v_code, v_j)); end if;
  if s.phase = 'attente' then
    update public.cr_membres set pret = coalesce(p_pret, false), vu_le = now() where salon = v_code and joueur = v_j;
    perform public._cr_avancer(v_code);
    if exists (select 1 from public.cr_salons where code = v_code and partie > 0) then perform public._cr_prevenir(v_code, v_j); end if;
  end if;
  return jsonb_build_object('ok', true, 'salon', public._cr_vue(v_code, v_j));
end $$;
-- Contrôles communs à un geste de jeu : membre, salon ouvert, partie remise à l'heure, écran à jour. null : le geste est recevable.
create or replace function public._cr_refuser(p_code text, p_joueur text, p_pas int, p_phase text) returns text
language plpgsql set search_path to '' as $$
declare s public.cr_salons;
begin
  select * into s from public.cr_salons where code = p_code for update;
  if not found or not exists (select 1 from public.cr_membres where salon = p_code and joueur = p_joueur) then return 'pas_membre'; end if;
  if s.expire_le <= now() then return 'ferme'; end if;
  update public.cr_membres set vu_le = now() where salon = p_code and joueur = p_joueur;
  perform public._cr_avancer(p_code);
  select * into s from public.cr_salons where code = p_code;
  return case when s.pas is distinct from p_pas or s.phase <> p_phase then 'retard' end;
end $$;
create or replace function public.cr_choisir(p_code text, p_joueur text, p_pas int, p_choix int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); v_non text;
begin
  v_non := public._cr_refuser(v_code, v_j, p_pas, 'choix');
  if v_non is null and not exists (select 1 from public.cr_salons s join public.cr_membres m on m.salon = s.code and m.siege = s.dessinateur where s.code = v_code and m.joueur = v_j) then v_non := 'pas_ton_tour'; end if;
  if v_non is null and (p_choix is null or p_choix not between 0 and 2) then v_non := 'choix'; end if;
  if v_non is null then perform public._cr_choisir(v_code, p_choix + 1); end if;
  return jsonb_build_object('ok', v_non is null, 'raison', v_non, 'salon', public._cr_vue(v_code, v_j));
end $$;
-- La copie du dessin. p_de : numéro de la première opération envoyée. Rend le nombre d'opérations gardées ; un envoi reçu
-- deux fois ne compte qu'une fois, un envoi qui laisserait un trou n'est pas pris. Acceptée encore pendant « revele » : la
-- dernière copie part à la fin du chrono.
create or replace function public.cr_tracer(p_code text, p_joueur text, p_dessin int, p_de int, p_ops jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.cr_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_nb int; v_poids int;
begin
  select * into s from public.cr_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found or not exists (select 1 from public.cr_membres where salon = s.code and joueur = v_j and siege = s.dessinateur) then return jsonb_build_object('ok', false, 'raison', 'pas_ton_tour'); end if;
  if s.dessin is distinct from p_dessin or s.phase not in ('dessin', 'revele') then return jsonb_build_object('ok', false, 'raison', 'retard'); end if;
  if jsonb_typeof(p_ops) is distinct from 'array' or p_de is null or p_de < 0 or p_de > s.nb_traits then return jsonb_build_object('ok', false, 'raison', 'trou', 'n', s.nb_traits); end if;
  if jsonb_array_length(p_ops) > 100 or exists (select 1 from jsonb_array_elements(p_ops) o where not public._cr_op_ok(o)) then return jsonb_build_object('ok', false, 'raison', 'trait', 'n', s.nb_traits); end if;
  select greatest(s.nb_traits, p_de + jsonb_array_length(p_ops)), s.poids + coalesce(sum(length(o.v::text)) filter (where p_de + o.n - 1 >= s.nb_traits), 0) into v_nb, v_poids from jsonb_array_elements(p_ops) with ordinality o(v, n);
  if v_nb > 2000 or v_poids > 600000 then return jsonb_build_object('ok', false, 'raison', 'plein', 'n', s.nb_traits); end if;
  insert into public.cr_traits (salon, n, op) select s.code, p_de + o.n - 1, o.v from jsonb_array_elements(p_ops) with ordinality o(v, n) where p_de + o.n - 1 >= s.nb_traits;
  update public.cr_salons set nb_traits = v_nb, poids = v_poids where code = s.code;
  update public.cr_membres set vu_le = now() where salon = s.code and joueur = v_j;
  return jsonb_build_object('ok', true, 'n', v_nb);
end $$;
create or replace function public.cr_dessin(p_code text, p_joueur text, p_dessin int, p_de int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.cr_salons; v_de int := greatest(coalesce(p_de, 0), 0);
begin
  select * into s from public.cr_salons where code = upper(btrim(coalesce(p_code, '')));
  if not found or not exists (select 1 from public.cr_membres where salon = s.code and joueur = left(coalesce(p_joueur, ''), 24)) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.dessin is distinct from p_dessin then return jsonb_build_object('ok', false, 'raison', 'retard'); end if;
  return jsonb_build_object('ok', true, 'de', v_de, 'ops', (select coalesce(jsonb_agg(op order by n), '[]'::jsonb) from public.cr_traits where salon = s.code and n >= v_de));
end $$;
create or replace function public.cr_essayer(p_code text, p_joueur text, p_pas int, p_texte text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.cr_salons; m public.cr_membres; v_non text; v_texte text; v text;
begin
  v_non := public._cr_refuser(v_code, v_j, p_pas, 'dessin');
  if v_non is null then
    select * into s from public.cr_salons where code = v_code; select * into m from public.cr_membres where salon = v_code and joueur = v_j;
    v_texte := left(btrim(regexp_replace(coalesce(p_texte, ''), '[[:space:][:cntrl:]<>]+', ' ', 'g')), 40);
    v := public._cr_juger(v_texte, s.mot, s.autres);
    v_non := case when not m.joue then 'pas_membre' when m.siege = s.dessinateur then 'dessinateur' when m.trouve is not null then 'trouve' when v = 'vide' then 'vide'
      when (select count(*) from public.cr_essais where salon = v_code and joueur = v_j and cree_le > now() - interval '10 seconds') >= 12 then 'trop' end;
    if v_non is null then
      insert into public.cr_essais (salon, dessin, joueur, pseudo, texte, sorte) values (v_code, s.dessin, v_j, m.pseudo, case when v <> 'trouve' then public._tchat_masquer(v_texte) end, v);
      delete from public.cr_essais where salon = v_code and id < (select min(x.id) from (select id from public.cr_essais where salon = v_code order by id desc limit 60) x);
      if v = 'trouve' then
        -- De 100 points pour une réponse immédiate à 50 au dernier moment.
        update public.cr_membres set trouve = (select count(*) + 1 from public.cr_membres where salon = v_code and trouve is not null), gain = g.n, points = points + g.n
          from (select 50 + ceil(50 * least(1, greatest(0, extract(epoch from s.phase_fin - now()) / 80)))::int as n) g where salon = v_code and joueur = v_j;
        perform public._cr_avancer(v_code);
      end if;
    end if;
  end if;
  return jsonb_build_object('ok', v_non is null, 'raison', v_non, 'verdict', case when v_non is null then v end, 'salon', public._cr_vue(v_code, v_j));
end $$;
create or replace function public.cr_abandonner(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.cr_salons; m public.cr_membres;
begin
  select * into s from public.cr_salons where code = v_code for update;
  select * into m from public.cr_membres where salon = v_code and joueur = v_j;
  if m.joueur is null then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le > now() and s.phase not in ('attente', 'fin') and m.joue then
    update public.cr_membres set joue = false where salon = v_code and joueur = v_j;
    if (select count(*) from public.cr_membres where salon = v_code and joue) < 2 then perform public._cr_finir(v_code, false);
    elsif s.phase = 'choix' and s.dessinateur = m.siege then perform public._cr_suivant(v_code);
    else perform public._cr_avancer(v_code); end if;
  end if;
  return jsonb_build_object('ok', true, 'salon', public._cr_vue(v_code, v_j));
end $$;
create or replace function public.cr_etat(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, ''))); v_du boolean;
begin
  -- Toujours le salon avant ses membres, comme les autres fonctions : sinon deux téléphones qui appellent en même temps se
  -- bloquent l'un l'autre. Quand rien n'est à faire avancer, le salon n'est pas touché ; ce qui change ici attend l'appel suivant.
  select public._cr_du(s) into v_du from public.cr_salons s where s.code = v_code;
  if v_du then perform 1 from public.cr_salons where code = v_code for update; end if;
  update public.cr_membres set vu_le = now() where salon = v_code and joueur = v_j;
  if found then update public.amis_invitations set etat = 'acceptee' where vers = v_j and jeu = 'crayon' and code = v_code and etat = 'envoyee'; end if;
  if v_du then perform public._cr_avancer(v_code); end if;
  return public._cr_vue(v_code, v_j);
end $$;
-- Appelée par rv_repondre quand tout le monde a accepté la revanche.
create or replace function public._cr_relancer(p_code text, p_joueur text, p_partie int) returns jsonb
language plpgsql set search_path to '' as $$
declare s public.cr_salons;
begin
  select * into s from public.cr_salons where code = p_code for update;
  if not found or s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if s.phase = 'fin' and s.partie = p_partie and not public._cr_partie(p_code) then return jsonb_build_object('ok', false, 'raison', 'seul'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Droits ----------
do $$
declare v record;
begin
  for v in select p.oid::regprocedure::text as f, p.proname like 'cr\_%' as publique from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'cr\_%' or p.proname like '\_cr\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', v.f);
    if v.publique then execute format('grant execute on function %s to anon', v.f); end if;
  end loop;
end $$;

-- ---------- Les fonctions communes apprennent le jeu « crayon » ----------
do $patch$
declare v record; d text;
begin
  for v in select * from (values
    (1, '_conv_salon', $a$from public.fx_salons s left join public.fx_membres m on m.salon = s.code where s.code = p_code group by s.code;
$a$, $b$from public.fx_salons s left join public.fx_membres m on m.salon = s.code where s.code = p_code group by s.code;
  elsif p_jeu = 'crayon' then   -- « a_moi » : c'est à ce joueur de choisir son mot
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false),
        'a_moi', s.expire_le > now() and coalesce(bool_or(m.joueur = p_joueur and s.phase = 'choix' and s.dessinateur = m.siege), false)) into r
    from public.cr_salons s left join public.cr_membres m on m.salon = s.code where s.code = p_code group by s.code;
$b$),
    (2, '_conv_bilan', $a$from public.fx_membres where salon = p_code and parties > 0;
$a$, $b$from public.fx_membres where salon = p_code and parties > 0;
  elsif p_jeu = 'crayon' then
    select s.finies into v_n from public.cr_salons s where s.code = p_code;
    select jsonb_agg(jsonb_build_object('j', joueur, 'p', pseudo, 'v', victoires) order by victoires desc, pseudo) into v_scores from public.cr_membres where salon = p_code and parties > 0;
$b$),
    (3, 'am_inviter', $a$    when 'semblant' then exists$a$, $b$    when 'crayon' then exists (select 1 from public.cr_membres m join public.cr_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now())
    when 'semblant' then exists$b$),
    (4, '_amis_bloquer', $a$and exists (select 1 from public.fx_membres where salon = s.code and joueur = p_cible);
$a$, $b$and exists (select 1 from public.fx_membres where salon = s.code and joueur = p_cible);
  update public.cr_salons s set expire_le = now() where s.expire_le > now() and s.hote in (p_qui, p_cible)
    and exists (select 1 from public.cr_membres where salon = s.code and joueur = p_qui) and exists (select 1 from public.cr_membres where salon = s.code and joueur = p_cible);
$b$),
    (5, '_amis_cible', $a$  elsif p_cible ->> 'jeu' = 'semblant' then$a$, $b$  elsif p_cible ->> 'jeu' = 'crayon' then
    select pseudo into v_moi from public.cr_membres where salon = v_salon and joueur = p_joueur;
    if not found then return null; end if;
    select joueur, pseudo into v_cible, v_pseudo from public.cr_membres where salon = v_salon and lower(pseudo) = lower(btrim(coalesce(p_cible ->> 'pseudo', '')));
  elsif p_cible ->> 'jeu' = 'semblant' then$b$),
    (6, 'am_signaler', $a$not in ('cartes', 'echecs', 'semblant')$a$, $b$not in ('cartes', 'echecs', 'semblant', 'crayon')$b$),
    (7, 'am_signaler', $a$               union all   -- depuis une conversation$a$, $b$               union all
               select id, texte from public.cr_essais where p_cible ->> 'jeu' = 'crayon' and texte is not null and salon = c ->> 'salon' and joueur = c ->> 'joueur'
               union all   -- depuis une conversation$b$),
    (8, '_rv_salon', $a$    when 'semblant' then$a$, $b$    when 'crayon' then v_table := 'cr_membres'; select jsonb_build_object('partie', partie, 'finie', phase = 'fin', 'hote', hote, 'min', 2) into r from public.cr_salons where code = p_code;
    when 'semblant' then$b$),
    (9, '_rv_etat', $a$ when 'semblant' then$a$, $b$ when 'crayon' then public._cr_vue(p_code, p_joueur) when 'semblant' then$b$),
    (10, 'rv_repondre', $a$ when 'semblant' then public._fx_relancer$a$, $b$ when 'crayon' then public._cr_relancer(v_code, v_j, p_partie::int) when 'semblant' then public._fx_relancer$b$),
    (11, 'rv_repondre', $a$ when 'semblant' then perform$a$, $b$ when 'crayon' then perform public._cr_prevenir(v_code, v_j); when 'semblant' then perform$b$)
  ) t(n, f, a, b) order by n loop
    select pg_catalog.pg_get_functiondef(p.oid) into strict d from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = v.f;
    -- Jusqu'au 27/12/2026, il fallait être trois : une base installée avant cette date passe à deux.
    if v.n = 8 and position(replace(v.b, '''min'', 2)', '''min'', 3)') in d) > 0 then execute replace(d, replace(v.b, '''min'', 2)', '''min'', 3)'), v.b); continue; end if;
    if position(v.b in d) > 0 then continue; end if;   -- déjà fait
    if (length(d) - length(replace(d, v.a, ''))) <> length(v.a) then raise exception 'Coup de crayon : texte attendu absent ou en double dans % (%). Rejouer sql/2026-12-25_faux_semblant.sql, puis ce fichier.', v.f, v.n; end if;
    execute replace(d, v.a, v.b);
  end loop;
end $patch$;

commit;
