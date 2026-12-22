-- Quotidien — mini-jeu « Petit bac » à plusieurs téléphones (21/12/2026).
--
-- ATTENTION : sur la base en service, ne pas rejouer ce fichier seul. La migration personnage_joueurs a ajouté l'avatar et
-- le temps des joueurs à b_etat et b_repondre ; ce fichier les retirerait. Voir aussi 2026-12-22_petit_bac_prets.sql.
--
-- Un salon (code de 6 caractères), 2 à 6 joueurs. Les joueurs choisissent ensemble les colonnes (3 à 8) ; l'hôte choisit
-- le nombre de manches (3, 5, 7 ou 10) et la durée, puis lance la partie. Chaque manche : une lettre tirée au sort, les
-- mêmes colonnes, un chrono. Le premier qui a tout rempli peut dire STOP (il reste alors 3 secondes à tout le monde).
--
-- Points (21/12/2026, tard le soir : plus aucune notation, tout est automatique) :
--   2 points pour une réponse que le joueur est seul à avoir donnée, 1 point si un autre joueur a la même
--   (comparaison sans accents, majuscules, article ni ponctuation), 0 si elle est vide ou ne commence pas par la lettre.
-- La machine ne sait pas si une réponse est juste : il n'existe aucune liste de bonnes réponses. Sur l'écran des
-- résultats, chaque joueur peut donc toucher une réponse d'un autre pour la contester : elle tombe à 0 si plus de la
-- moitié des AUTRES joueurs la contestent. Dans l'autre sens, une réponse hors lettre (faute de frappe) compte si plus
-- de la moitié des autres joueurs la touchent pour l'accorder. Sans rien toucher, la décision de départ reste.
-- (Versions précédentes, le 21/12/2026 : 10 ou 5 points ; puis notes de 1 à 3 données par les joueurs, anonymes.)
--
-- Déroulement d'une partie (21/12/2026, tard le soir) : la manche 1 est lancée par l'hôte ; les suivantes partent toutes seules,
-- 30 secondes après l'affichage des résultats, jusqu'au nombre de manches choisi. Il n'y a pas de tâche planifiée :
-- c'est le premier appel à b_etat après ce délai qui crée la manche (le salon est verrouillé, elle n'est créée qu'une
-- fois), à condition que 2 joueurs au moins soient en ligne. L'hôte peut la lancer sans attendre (b_lancer).
-- Les colonnes, les lettres jouables, la durée et le nombre de manches sont figés au lancement de la partie
-- (bac_salons.partie) ; le classement affiché est celui de la partie en cours.
--
-- Tables séparées de celles du test (aucun lien avec participants / evenements), illisibles avec la clé publique :
-- tout passe par les fonctions b_*. Le « joueur » est l'identifiant aléatoire du navigateur (comme pour le Défi) ;
-- il n'est jamais renvoyé aux autres joueurs, qui ne voient que les pseudos.
-- Les colonnes sont envoyées par le navigateur de l'hôte (banque bac.json) ; la lettre est tirée ici.
-- Colonnes communes : la liste est gardée dans bac_salons.themes (le nom date de la version où l'on cochait des thèmes) ;
-- tous les joueurs la voient et peuvent cocher ou décocher une colonne (b_reglages). Liste vide : les colonnes par défaut.
-- Tirage de la lettre : 6 secondes séparent la création de la manche du départ. Pendant ce temps le serveur donne
-- la lettre (pas les colonnes) pour que chaque téléphone anime le tirage et s'arrête au même moment.
-- Retour arrière : supprimer les fonctions b_* et _bac_*, puis les tables bac_* (aucune autre table n'en dépend).
-- Reproduit à l'identique par tests/serveur_test.js.
-- Depuis sql/2026-12-21_personnage_joueurs.sql : bac_membres a une colonne « avatar » et b_etat la renvoie pour chaque membre.
-- Le même fichier remplace aussi b_repondre et le classement de b_etat (temps de chaque joueur, pour départager les égalités).
-- La version en vigueur de b_etat est dans ce second fichier : le réappliquer après celui-ci.

begin;

create table if not exists public.bac_salons (
  code text primary key,
  nom text not null,
  hote text not null,
  max_membres int not null default 6,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '30 days'
);
create table if not exists public.bac_membres (
  salon text not null references public.bac_salons(code) on delete cascade,
  joueur text not null,
  pseudo text not null,
  rejoint_le timestamptz not null default now(),
  vu_le timestamptz not null default now(),
  primary key (salon, joueur)
);
create table if not exists public.bac_manches (
  id bigint generated always as identity primary key,
  salon text not null references public.bac_salons(code) on delete cascade,
  numero int not null,
  lettre text not null,
  categories jsonb not null,          -- [{id, nom}], dans l'ordre affiché
  duree_s int not null,
  lancee_le timestamptz not null default now(),
  demarre_le timestamptz not null,    -- fin du compte à rebours commun
  fin_le timestamptz not null,        -- fin de la saisie (avancée par un STOP)
  stop_par text,                      -- joueur qui a dit STOP
  close_le timestamptz,               -- votes clos, points figés
  unique (salon, numero)
);
create table if not exists public.bac_reponses (
  manche bigint not null references public.bac_manches(id) on delete cascade,
  joueur text not null,
  reponses jsonb not null default '[]'::jsonb,   -- une chaîne par catégorie
  pret boolean not null default false,           -- a fini de voter
  points jsonb,                                  -- figés à la clôture : un nombre par catégorie
  total numeric,                                 -- des demi-points sont possibles (réponse en double)
  maj_le timestamptz not null default now(),
  primary key (manche, joueur)
);
create table if not exists public.bac_votes (    -- une ligne = la note de « votant » pour la réponse de « cible » à la catégorie n
  manche bigint not null references public.bac_manches(id) on delete cascade,
  votant text not null,
  cible text not null,
  categorie int not null,
  note int not null default 0,                   -- 0 refusée, 2 bien, 3 très bien ; pas de ligne = 1 (moyen)
  primary key (manche, votant, cible, categorie)
);
-- Base créée avec la première version (une ligne = un refus) : la colonne est ajoutée, les refus existants restent des 0.
alter table public.bac_reponses alter column total type numeric;
alter table public.bac_salons add column if not exists themes jsonb not null default '[]'::jsonb;   -- colonnes choisies en commun : identifiants de catégories ([] = colonnes par défaut)
alter table public.bac_salons add column if not exists duree_s int not null default 90;            -- durée d'une manche, réglée par l'hôte
alter table public.bac_votes add column if not exists note int not null default 0;
-- Une ligne = un joueur a touché la réponse d'un autre : 0 = il la conteste (réponse qui commence par la lettre),
-- 1 = il l'accorde (réponse hors lettre). Pas de ligne : il laisse la décision de départ.
alter table public.bac_votes drop constraint if exists bac_votes_note_valide;
alter table public.bac_votes add constraint bac_votes_note_valide check (note between 0 and 3);
alter table public.bac_salons add column if not exists nb_manches int not null default 5;   -- nombre de manches d'une partie, réglé par l'hôte
alter table public.bac_salons add column if not exists partie jsonb;
alter table public.bac_membres add column if not exists pret boolean not null default false;   -- « Je suis prêt » avant une partie   -- partie en cours ou dernière partie : {debut, nb, categories, lettres, duree}
create index if not exists bac_manches_salon on public.bac_manches (salon, numero desc);

alter table public.bac_salons enable row level security;
alter table public.bac_membres enable row level security;
alter table public.bac_manches enable row level security;
alter table public.bac_reponses enable row level security;
alter table public.bac_votes enable row level security;
revoke all on public.bac_salons, public.bac_membres, public.bac_manches, public.bac_reponses, public.bac_votes from anon, authenticated;

-- ---------- Lecture d'une réponse (mêmes règles que bac.js) ----------
create or replace function public._bac_norme(t text) returns text
language sql immutable set search_path to '' as $$
  select btrim(regexp_replace(
    translate(replace(replace(lower(translate(coalesce(t, ''), 'ÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝŒÆ', 'àâäáãåçéèêëíìîïñóòôöõúùûüýœæ')), 'œ', 'oe'), 'æ', 'ae'),
      'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'),
    '[^a-z0-9]+', ' ', 'g'))
$$;
create or replace function public._bac_sans_article(n text) returns text
language sql immutable set search_path to '' as $$
  select case when regexp_replace(n, '^(le|la|les|l|un|une|des|du|de|d|the) ', '') = '' then n
              else regexp_replace(n, '^(le|la|les|l|un|une|des|du|de|d|the) ', '') end
$$;
create or replace function public._bac_cle(t text) returns text
language sql immutable set search_path to '' as $$
  select replace(public._bac_sans_article(public._bac_norme(t)), ' ', '')
$$;
create or replace function public._bac_commence(t text, p_lettre text) returns boolean
language sql immutable set search_path to '' as $$
  select public._bac_norme(t) <> '' and coalesce(p_lettre, '') <> '' and length(public._bac_cle(t)) >= 2
    and (left(public._bac_norme(t), 1) = lower(p_lettre) or left(public._bac_sans_article(public._bac_norme(t)), 1) = lower(p_lettre))
$$;

-- ---------- Phase d'une manche ----------
-- compte_a_rebours → jeu → collecte (3 s : les téléphones envoient leur copie) → terminee.
-- « a_clore » : la collecte est finie, la manche est close (points calculés) au prochain appel.
create or replace function public._bac_phase(p_manche bigint) returns text
language plpgsql stable set search_path to '' as $$
declare m public.bac_manches;
begin
  select * into m from public.bac_manches where id = p_manche;
  if not found then return null; end if;
  if m.close_le is not null then return 'terminee'; end if;
  if now() < m.demarre_le then return 'compte_a_rebours'; end if;
  if now() < m.fin_le then return 'jeu'; end if;
  if now() < m.fin_le + interval '3 seconds' then return 'collecte'; end if;
  return 'a_clore';
end $$;

-- ---------- Copies d'une manche : chaque réponse, son état et ses points ----------
-- auto : 'vide', 'court' (une lettre seule : pas un mot), 'lettre' (ne commence pas par la lettre) ou 'ok'.
-- 'court' se traite comme 'lettre' : 0 point au départ, les autres joueurs peuvent l'accorder.
-- « pour » : les autres joueurs qui acceptent la réponse. Elle commence par la lettre : tous sauf ceux qui la contestent.
-- Hors lettre : seulement ceux qui l'accordent. refuse : il faut plus de la moitié des autres joueurs pour changer la
-- décision de départ (acceptée si le mot commence par la lettre, refusée sinon).
-- doublon : un autre joueur a une réponse valide de même clé. Points : 2 seul, 1 en double, 0 si vide ou refusée.
drop function if exists public._bac_copies(bigint);   -- le type de « points » a changé (entier, puis décimal)
create or replace function public._bac_copies(p_manche bigint)
returns table (joueur text, cat int, texte text, auto text, refus int, refuse boolean, doublon boolean, points numeric)
language sql stable set search_path to '' as $$
  with m as (select lettre, jsonb_array_length(categories) as nb from public.bac_manches where id = p_manche),
  act as (select count(*)::int as nb from public.bac_reponses where manche = p_manche),
  rep as (
    select r.joueur, g.i as cat, btrim(coalesce(r.reponses ->> g.i, '')) as texte
    from public.bac_reponses r cross join m cross join lateral generate_series(0, m.nb - 1) as g(i)
    where r.manche = p_manche),
  a as (
    select rep.joueur, rep.cat, rep.texte, public._bac_cle(rep.texte) as cle,
      case when public._bac_norme(rep.texte) = '' then 'vide'
           when length(public._bac_cle(rep.texte)) < 2 then 'court'
           when public._bac_commence(rep.texte, (select lettre from m)) then 'ok' else 'lettre' end as auto,
      (select count(*)::int from public.bac_votes v where v.manche = p_manche and v.cible = rep.joueur and v.categorie = rep.cat and v.note = 0) as nb_contre,
      (select count(*)::int from public.bac_votes v where v.manche = p_manche and v.cible = rep.joueur and v.categorie = rep.cat and v.note >= 1) as nb_pour
    from rep),
  p as (select a.*, case a.auto when 'ok' then (select nb from act) - 1 - a.nb_contre when 'vide' then 0 else a.nb_pour end as pour from a),
  b as (select p.*, case when p.auto = 'vide' then 0 else greatest((select nb from act) - 1 - p.pour, 0) end as refus,
      case p.auto when 'ok' then ((select nb from act) - 1 - p.pour) * 2 > (select nb from act) - 1
                  when 'vide' then false else not (p.pour * 2 > (select nb from act) - 1) end as refuse
    from p),
  c as (select b.*, (b.auto <> 'vide' and not b.refuse) as valide,
          exists (select 1 from b b2 where b2.cat = b.cat and b2.joueur <> b.joueur and b2.auto <> 'vide' and not b2.refuse and b2.cle = b.cle) as meme
        from b)
  select c.joueur, c.cat, c.texte, c.auto, c.refus, c.refuse, (c.valide and c.meme) as doublon,
    case when not c.valide then 0::numeric when c.meme then 1::numeric else 2::numeric end as points
  from c
$$;

-- Jeton d'une réponse : c'est par lui qu'un joueur désigne la réponse qu'il touche (l'identifiant d'appareil de son
-- auteur, qui entre dans le calcul, n'est jamais envoyé aux autres joueurs).
create or replace function public._bac_jeton(p_manche bigint, p_joueur text, p_cat int) returns text
language sql immutable set search_path to '' as $$
  select substr(md5(p_manche::text || ':' || p_joueur || ':' || p_cat::text), 1, 12)
$$;


-- Totaux : écrit les points de chaque copie. Appelé à la clôture, puis à chaque réponse touchée par un joueur.
create or replace function public._bac_totaux(p_manche bigint) returns void
language sql set search_path to '' as $$
  update public.bac_reponses r set points = x.pts, total = x.tot
  from (select c.joueur, jsonb_agg(c.points order by c.cat) as pts, trim_scale(sum(c.points)) as tot from public._bac_copies(p_manche) c group by c.joueur) x
  where r.manche = p_manche and r.joueur = x.joueur
$$;
-- Clôture : calcule les points et ferme la manche. Sans effet si elle est déjà close.
create or replace function public._bac_cloturer(p_manche bigint) returns void
language plpgsql set search_path to '' as $$
declare m public.bac_manches;
begin
  select * into m from public.bac_manches where id = p_manche for update;
  if not found or m.close_le is not null then return; end if;
  perform public._bac_totaux(p_manche);
  update public.bac_manches set close_le = now() where id = p_manche;
end $$;
drop function if exists public._bac_vote_fini(bigint);   -- il n'y a plus de phase de notation (21/12/2026, tard le soir)

-- Nouvelle manche d'un salon. Tour de lettres : les lettres tombées depuis la dernière fois qu'une lettre est revenue.
-- On tire hors de ce tour ; si plus aucune lettre possible n'est neuve, un nouveau tour commence, sans reprendre la
-- lettre de la manche précédente. L'appelant tient le verrou du salon.
create or replace function public._bac_nouvelle_manche(p_salon text, p_categories jsonb, p_lettres text, p_duree int) returns int
language plpgsql set search_path to '' as $$
declare v_tour text := ''; v_l text; v_neuves text; v_lettre text; v_prec text; v_num int;
begin
  select numero, lettre into v_num, v_prec from public.bac_manches where salon = p_salon order by numero desc limit 1;
  for v_l in select lettre from public.bac_manches where salon = p_salon order by numero loop
    if position(v_l in v_tour) > 0 then v_tour := v_l; else v_tour := v_tour || v_l; end if;
  end loop;
  v_neuves := translate(p_lettres, v_tour, '');
  if length(v_neuves) < 1 then v_neuves := translate(p_lettres, coalesce(v_prec, ''), ''); end if;
  if length(v_neuves) < 1 then v_neuves := p_lettres; end if;
  v_lettre := substr(v_neuves, 1 + floor(random() * length(v_neuves))::int, 1);
  v_num := coalesce(v_num, 0) + 1;
  insert into public.bac_manches (salon, numero, lettre, categories, duree_s, demarre_le, fin_le)
  values (p_salon, v_num, v_lettre, p_categories, p_duree, now() + interval '6 seconds', now() + interval '6 seconds' + make_interval(secs => p_duree));
  return v_num;
end $$;

-- ---------- Salons ----------
create or replace function public.b_creer(p_joueur text, p_pseudo text, p_nom text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._defi_pseudo(p_pseudo); v_nom text := public._defi_pseudo(p_nom); i int;
begin
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if length(v_nom) < 1 then v_nom := 'Salon de ' || v_pseudo; end if;
  if (select count(*) from public.bac_salons where hote = v_j and cree_le > now() - interval '1 day') >= 20 then
    return jsonb_build_object('ok', false, 'raison', 'trop_de_salons'); end if;
  delete from public.bac_salons where expire_le < now() - interval '7 days';   -- ménage : réponses et votes partent avec
  for i in 1..10 loop
    v_code := upper(translate(substr(md5(random()::text || clock_timestamp()::text), 1, 6), '01', 'KX'));
    exit when not exists (select 1 from public.bac_salons where code = v_code);
  end loop;
  insert into public.bac_salons (code, nom, hote) values (v_code, left(v_nom, 24), v_j);
  insert into public.bac_membres (salon, joueur, pseudo) values (v_code, v_j, v_pseudo);
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;

create or replace function public.b_rejoindre(p_code text, p_joueur text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bac_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._defi_pseudo(p_pseudo);
begin
  select * into s from public.bac_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if exists (select 1 from public.bac_membres where salon = s.code and joueur = v_j) then
    if not exists (select 1 from public.bac_membres where salon = s.code and joueur <> v_j and lower(pseudo) = lower(v_pseudo)) then
      update public.bac_membres set pseudo = v_pseudo, vu_le = now() where salon = s.code and joueur = v_j;
    end if;
    return jsonb_build_object('ok', true, 'deja', true);
  end if;
  if (select count(*) from public.bac_membres where salon = s.code) >= s.max_membres then return jsonb_build_object('ok', false, 'raison', 'complet'); end if;
  if exists (select 1 from public.bac_membres where salon = s.code and lower(pseudo) = lower(v_pseudo)) then return jsonb_build_object('ok', false, 'raison', 'pseudo_pris'); end if;
  insert into public.bac_membres (salon, joueur, pseudo) values (s.code, v_j, v_pseudo);
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Lancer une partie (hôte) ----------
-- p_categories : [{id, nom}] (3 à 8), les colonnes choisies par les joueurs, lues par le navigateur de l'hôte dans bac.json.
-- p_lettres : lettres jouables avec ces colonnes ; la lettre de chaque manche est tirée ici.
-- Si une partie est en cours (entre deux manches), l'appel lance la manche suivante sans attendre le départ automatique,
-- avec les colonnes de la partie : les paramètres sont ignorés. Une partie restée plus de 10 minutes sans manche est
-- abandonnée : l'appel lance alors une nouvelle partie.
create or replace function public.b_lancer(p_code text, p_joueur text, p_categories jsonb, p_lettres text, p_duree int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bac_salons; m public.bac_manches; v_j text := left(coalesce(p_joueur, ''), 24); v_num int; v_cats jsonb; v_lettres text; v_duree int;
begin
  select * into s from public.bac_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.hote <> v_j then return jsonb_build_object('ok', false, 'raison', 'pas_hote'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if (select count(*) from public.bac_membres where salon = s.code) < 2 then return jsonb_build_object('ok', false, 'raison', 'seul'); end if;
  select * into m from public.bac_manches where salon = s.code order by numero desc limit 1;
  if m.id is not null and public._bac_phase(m.id) = 'a_clore' then
    perform public._bac_cloturer(m.id);
    select * into m from public.bac_manches where id = m.id;
  end if;
  if m.id is not null and public._bac_phase(m.id) <> 'terminee' then return jsonb_build_object('ok', false, 'raison', 'en_cours'); end if;
  if m.id is not null and s.partie is not null and m.numero >= (s.partie ->> 'debut')::int
     and m.numero < (s.partie ->> 'debut')::int + (s.partie ->> 'nb')::int - 1 and m.close_le > now() - interval '10 minutes' then
    v_num := public._bac_nouvelle_manche(s.code, s.partie -> 'categories', s.partie ->> 'lettres', (s.partie ->> 'duree')::int);
    return jsonb_build_object('ok', true, 'numero', v_num, 'suite', true);
  end if;
  if jsonb_typeof(p_categories) is distinct from 'array' or jsonb_array_length(p_categories) not between 3 and 8 then
    return jsonb_build_object('ok', false, 'raison', 'categories'); end if;
  select jsonb_agg(jsonb_build_object(
      'id', left(regexp_replace(coalesce(e.v ->> 'id', ''), '[^a-z0-9_]', '', 'g'), 24),
      'nom', left(regexp_replace(btrim(coalesce(e.v ->> 'nom', '')), '[<>"&]', '', 'g'), 60)) order by e.n)
    into v_cats from jsonb_array_elements(p_categories) with ordinality as e(v, n);
  if exists (select 1 from jsonb_array_elements(v_cats) x where length(x ->> 'nom') < 3) then return jsonb_build_object('ok', false, 'raison', 'categories'); end if;
  v_lettres := regexp_replace(upper(coalesce(p_lettres, '')), '[^A-Z]', '', 'g');
  if length(v_lettres) < 1 then return jsonb_build_object('ok', false, 'raison', 'lettres'); end if;
  v_duree := case when p_duree in (60, 90, 120) then p_duree else s.duree_s end;
  -- Une partie ne démarre pas sans les autres : il faut au moins un autre joueur en ligne, et que tous les autres joueurs
  -- en ligne aient touché « Je suis prêt » (l'hôte, lui, le dit en lançant).
  if not exists (select 1 from public.bac_membres where salon = s.code and joueur <> v_j and vu_le > now() - interval '12 seconds')
     or exists (select 1 from public.bac_membres where salon = s.code and joueur <> v_j and vu_le > now() - interval '12 seconds' and not pret) then
    return jsonb_build_object('ok', false, 'raison', 'pas_prets'); end if;
  update public.bac_membres set pret = false where salon = s.code;
  update public.bac_salons set partie = jsonb_build_object('debut', coalesce(m.numero, 0) + 1, 'nb', s.nb_manches, 'categories', v_cats, 'lettres', v_lettres, 'duree', v_duree)
    where code = s.code;
  v_num := public._bac_nouvelle_manche(s.code, v_cats, v_lettres, v_duree);
  return jsonb_build_object('ok', true, 'numero', v_num, 'manches', s.nb_manches);
end $$;

-- ---------- Enregistrer sa copie (pendant le jeu, et une dernière fois pendant la collecte) ----------
-- p_stop : le joueur dit STOP. Accepté seulement si toutes ses réponses commencent par la lettre ; il reste alors
-- 3 secondes à tout le monde (fin_le avancée).
-- Remplacée par sql/2026-12-21_personnage_joueurs.sql (« maj_le » ne change plus quand la copie renvoyée est la même).
create or replace function public.b_repondre(p_code text, p_joueur text, p_numero int, p_reponses jsonb, p_stop boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.bac_manches; v_moi public.bac_membres; v_j text := left(coalesce(p_joueur, ''), 24); v_phase text; v_nb int; v_rep jsonb; v_stop boolean := false;
begin
  select * into m from public.bac_manches where salon = upper(btrim(coalesce(p_code, ''))) and numero = p_numero for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into v_moi from public.bac_membres where salon = m.salon and joueur = v_j;
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if v_moi.rejoint_le > m.lancee_le then return jsonb_build_object('ok', false, 'raison', 'arrive_apres'); end if;
  v_phase := public._bac_phase(m.id);
  if v_phase = 'compte_a_rebours' then return jsonb_build_object('ok', false, 'raison', 'pas_encore'); end if;
  if v_phase not in ('jeu', 'collecte') then return jsonb_build_object('ok', false, 'raison', 'trop_tard'); end if;
  v_nb := jsonb_array_length(m.categories);
  select coalesce(jsonb_agg(left(btrim(regexp_replace(coalesce(case when jsonb_typeof(p_reponses) = 'array' then p_reponses ->> g.i end, ''), '[[:cntrl:]<>]', '', 'g')), 40) order by g.i), '[]'::jsonb)
    into v_rep from generate_series(0, v_nb - 1) as g(i);
  insert into public.bac_reponses (manche, joueur, reponses) values (m.id, v_j, v_rep)
  on conflict (manche, joueur) do update set reponses = excluded.reponses, maj_le = now();
  if coalesce(p_stop, false) and v_phase = 'jeu' and m.stop_par is null
     and not exists (select 1 from jsonb_array_elements_text(v_rep) x where not public._bac_commence(x, m.lettre)) then
    update public.bac_manches set stop_par = v_j, fin_le = least(fin_le, now() + interval '3 seconds') where id = m.id returning * into m;
    v_stop := true;
  end if;
  return jsonb_build_object('ok', true, 'stop', v_stop, 'fin_le', m.fin_le);
end $$;

-- ---------- Toucher la réponse d'un autre joueur, aux résultats (désignée par son jeton) ----------
-- p_note 0 : je la conteste ; 1 (ou plus) : je l'accorde. Une note égale à la décision de départ (1 si la réponse commence
-- par la lettre, 0 sinon) retire simplement ma ligne. Possible sur la dernière manche du salon, tant que la suivante
-- n'est pas partie, et au plus 10 minutes après la clôture. Les points sont recalculés aussitôt.
drop function if exists public.b_voter(text, text, int, text, int, boolean);   -- première version : refuser ou non
drop function if exists public.b_voter(text, text, int, text, int, int);       -- deuxième version : réponse désignée par le pseudo
create or replace function public.b_voter(p_code text, p_joueur text, p_numero int, p_jeton text, p_note int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.bac_manches; v_j text := left(coalesce(p_joueur, ''), 24); v_cible text; v_cat int; v_depart int; v_note int;
begin
  select * into m from public.bac_manches where salon = upper(btrim(coalesce(p_code, ''))) and numero = p_numero for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if public._bac_phase(m.id) <> 'terminee' then return jsonb_build_object('ok', false, 'raison', 'pas_encore'); end if;
  if m.close_le < now() - interval '10 minutes' or exists (select 1 from public.bac_manches x where x.salon = m.salon and x.numero > m.numero) then
    return jsonb_build_object('ok', false, 'raison', 'trop_tard'); end if;
  if not exists (select 1 from public.bac_reponses where manche = m.id and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_joueur'); end if;
  select r.joueur, g.i into v_cible, v_cat
    from public.bac_reponses r cross join generate_series(0, jsonb_array_length(m.categories) - 1) as g(i)
    where r.manche = m.id and public._bac_jeton(m.id, r.joueur, g.i) = coalesce(p_jeton, '') limit 1;
  if v_cible is null or v_cible = v_j then return jsonb_build_object('ok', false, 'raison', 'cible'); end if;
  if p_note is null or p_note < 0 or p_note > 3 then return jsonb_build_object('ok', false, 'raison', 'note'); end if;
  v_note := least(p_note, 1);
  select case when public._bac_commence(coalesce(r.reponses ->> v_cat, ''), m.lettre) then 1 else 0 end into v_depart
    from public.bac_reponses r where r.manche = m.id and r.joueur = v_cible;
  if v_note = v_depart then
    delete from public.bac_votes where manche = m.id and votant = v_j and cible = v_cible and categorie = v_cat;
  else
    insert into public.bac_votes (manche, votant, cible, categorie, note) values (m.id, v_j, v_cible, v_cat, v_note)
    on conflict (manche, votant, cible, categorie) do update set note = excluded.note;
  end if;
  perform public._bac_totaux(m.id);
  return jsonb_build_object('ok', true, 'note', v_note);
end $$;
drop function if exists public.b_pret(text, text, int);
-- ---------- « Je suis prêt » : chaque joueur le dit avant une partie (et peut se raviser) ----------
create or replace function public.b_pret(p_code text, p_joueur text, p_pret boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24);
begin
  update public.bac_membres set pret = coalesce(p_pret, false), vu_le = now()
    where salon = upper(btrim(coalesce(p_code, ''))) and joueur = v_j;
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  return jsonb_build_object('ok', true, 'pret', coalesce(p_pret, false));
end $$;     -- « j'ai fini de noter » : plus de phase de notation
drop function if exists public.b_cloturer(text, text);      -- « terminer la notation » (hôte) : idem

-- ---------- Réglages communs du salon ----------
-- Colonnes : n'importe quel joueur du salon peut en cocher ou en décocher une (p_theme = identifiant, p_actif), tout
-- effacer (p_theme = '') ou remplacer toute la liste (p_theme = identifiants séparés par des virgules). 8 au plus.
-- Durée d'une manche et nombre de manches : l'hôte seulement. Le salon est verrouillé le temps de l'appel, pour que
-- deux joueurs qui cochent en même temps ne s'écrasent pas.
drop function if exists public.b_reglages(text, text, text, boolean, int);   -- avant le nombre de manches
create or replace function public.b_reglages(p_code text, p_joueur text, p_theme text, p_actif boolean, p_duree int, p_manches int default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bac_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_t text; v_themes jsonb; v_duree int; v_manches int;
begin
  select * into s from public.bac_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if not exists (select 1 from public.bac_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  v_themes := s.themes; v_duree := s.duree_s; v_manches := s.nb_manches;
  if p_theme is not null then
    if btrim(p_theme) = '' then v_themes := '[]'::jsonb;
    elsif position(',' in p_theme) > 0 then
      select coalesce(jsonb_agg(x.id order by x.n), '[]'::jsonb) into v_themes
      from (select distinct on (y.id) y.id, y.n
            from (select left(regexp_replace(e.v, '[^a-z0-9_]', '', 'g'), 24) as id, e.n from unnest(string_to_array(p_theme, ',')) with ordinality as e(v, n)) y
            where y.id <> '' order by y.id, y.n) x;
      if jsonb_array_length(v_themes) > 8 then return jsonb_build_object('ok', false, 'raison', 'trop_de_themes'); end if;
    else
      v_t := left(regexp_replace(p_theme, '[^a-z0-9_]', '', 'g'), 24);
      if v_t = '' then return jsonb_build_object('ok', false, 'raison', 'theme'); end if;
      v_themes := v_themes - v_t;
      if coalesce(p_actif, true) then
        if jsonb_array_length(v_themes) >= 8 then return jsonb_build_object('ok', false, 'raison', 'trop_de_themes'); end if;
        v_themes := v_themes || to_jsonb(v_t);
      end if;
    end if;
  end if;
  if p_duree is not null then
    if s.hote <> v_j then return jsonb_build_object('ok', false, 'raison', 'pas_hote'); end if;
    if p_duree not in (60, 90, 120) then return jsonb_build_object('ok', false, 'raison', 'duree'); end if;
    v_duree := p_duree;
  end if;
  if p_manches is not null then
    if s.hote <> v_j then return jsonb_build_object('ok', false, 'raison', 'pas_hote'); end if;
    if p_manches not in (3, 5, 7, 10) then return jsonb_build_object('ok', false, 'raison', 'manches'); end if;
    v_manches := p_manches;
  end if;
  update public.bac_salons set themes = v_themes, duree_s = v_duree, nb_manches = v_manches where code = s.code;
  return jsonb_build_object('ok', true, 'reglages', jsonb_build_object('themes', v_themes, 'duree', v_duree, 'manches', v_manches));
end $$;

-- ---------- État du salon (appelé toutes les 1 à 2,5 secondes par chaque téléphone) ----------
-- Remplacée par sql/2026-12-21_personnage_joueurs.sql (même fonction, plus « avatar » dans chaque membre et « temps » dans le classement).
create or replace function public.b_etat(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bac_salons; m public.bac_manches; v_moi public.bac_membres; v_j text := left(coalesce(p_joueur, ''), 24);
  v_phase text; v_manche jsonb := null; v_participe boolean; v_copies jsonb; v_debut int := 1; v_nb int := 0; v_suite boolean := false;
begin
  select * into s from public.bac_salons where code = upper(btrim(coalesce(p_code, '')));
  if not found then return jsonb_build_object('existe', false); end if;
  update public.bac_membres set vu_le = now() where salon = s.code and joueur = v_j returning * into v_moi;
  if s.partie is not null then v_debut := (s.partie ->> 'debut')::int; v_nb := (s.partie ->> 'nb')::int; end if;
  select * into m from public.bac_manches where salon = s.code order by numero desc limit 1;
  if m.id is not null then
    v_phase := public._bac_phase(m.id);
    if v_phase = 'a_clore' then
      perform public._bac_cloturer(m.id);
      select * into m from public.bac_manches where id = m.id;
      v_phase := 'terminee';
    end if;
    -- La partie continue : la manche suivante part toute seule 30 secondes après les résultats, dès que 2 joueurs sont
    -- en ligne. Au bout de 10 minutes sans manche, la partie est abandonnée (elle est rendue comme « finie »).
    v_suite := v_phase = 'terminee' and s.partie is not null and m.numero >= v_debut and m.numero < v_debut + v_nb - 1
      and m.close_le > now() - interval '10 minutes';
    if v_suite and v_moi.joueur is not null and now() >= m.close_le + interval '30 seconds'
       and (select count(*) from public.bac_membres where salon = s.code and vu_le > now() - interval '12 seconds') >= 2 then
      perform 1 from public.bac_salons where code = s.code for update;
      if not exists (select 1 from public.bac_manches where salon = s.code and numero > m.numero) then
        perform public._bac_nouvelle_manche(s.code, s.partie -> 'categories', s.partie ->> 'lettres', (s.partie ->> 'duree')::int);
      end if;
      select * into m from public.bac_manches where salon = s.code order by numero desc limit 1;
      v_phase := public._bac_phase(m.id); v_suite := false;
    end if;
    v_participe := v_moi.joueur is not null and v_moi.rejoint_le <= m.lancee_le;
    v_manche := jsonb_build_object('numero', m.numero, 'phase', v_phase, 'demarre_le', m.demarre_le, 'fin_le', m.fin_le, 'duree_s', m.duree_s,
      'je_participe', v_participe, 'nb_categories', jsonb_array_length(m.categories), 'lettre', m.lettre);
    if v_phase <> 'compte_a_rebours' then
      v_manche := v_manche || jsonb_build_object('categories', m.categories,
        'stop_par', (select pseudo from public.bac_membres where salon = s.code and joueur = m.stop_par),
        'mes_reponses', (select reponses from public.bac_reponses where manche = m.id and joueur = v_j),
        'copies_rendues', (select count(*)::int from public.bac_reponses where manche = m.id));
    end if;
    if v_phase = 'terminee' then
      -- Résultats : toutes les copies, avec les noms. « touche » : j'ai touché cette réponse (contestée ou accordée).
      select coalesce(jsonb_agg(jsonb_build_object('pseudo', mb.pseudo, 'moi', mb.joueur = v_j, 'total', x.total,
          'reponses', x.reponses) order by mb.rejoint_le, mb.pseudo), '[]'::jsonb)
        into v_copies
      from public.bac_reponses r
      join public.bac_membres mb on mb.salon = s.code and mb.joueur = r.joueur
      join lateral (
        select trim_scale(sum(c.points)) as total, jsonb_agg(jsonb_build_object('texte', c.texte, 'auto', c.auto, 'refus', c.refus, 'refuse', c.refuse,
            'doublon', c.doublon, 'points', c.points, 'jeton', public._bac_jeton(m.id, c.joueur, c.cat),
            'touche', exists (select 1 from public.bac_votes v where v.manche = m.id and v.votant = v_j and v.cible = c.joueur and v.categorie = c.cat)) order by c.cat) as reponses
        from public._bac_copies(m.id) c where c.joueur = r.joueur) x on true
      where r.manche = m.id;
      v_manche := v_manche || jsonb_build_object('copies', v_copies,
        'contestable', m.close_le > now() - interval '10 minutes' and exists (select 1 from public.bac_reponses where manche = m.id and joueur = v_j),
        'suite_le', case when v_suite then m.close_le + interval '30 seconds' end);
    end if;
  end if;
  return jsonb_build_object('existe', true, 'code', s.code, 'nom', s.nom, 'ouvert', s.expire_le > now(), 'max_membres', s.max_membres,
    'maintenant', now(), 'membre', v_moi.joueur is not null, 'hote', s.hote = v_j,
    'reglages', jsonb_build_object('themes', s.themes, 'duree', s.duree_s, 'manches', s.nb_manches),
    'partie', case when s.partie is null or m.id is null or m.numero < v_debut then null else jsonb_build_object('nb', v_nb, 'manche', m.numero - v_debut + 1,
      'finie', v_phase = 'terminee' and not v_suite) end,
    'membres', (select coalesce(jsonb_agg(jsonb_build_object('pseudo', pseudo, 'hote', joueur = s.hote, 'moi', joueur = v_j,
        'en_ligne', vu_le > now() - interval '12 seconds', 'pret', pret) order by rejoint_le, pseudo), '[]'::jsonb) from public.bac_membres where salon = s.code),
    'manche', v_manche,
    'manches_jouees', (select count(*)::int from public.bac_manches where salon = s.code and close_le is not null and numero >= v_debut),
    'lettres_jouees', coalesce((select string_agg(lettre, '' order by numero) from public.bac_manches where salon = s.code), ''),
    'general', (select coalesce(jsonb_agg(jsonb_build_object('pseudo', g.pseudo, 'moi', g.moi, 'points', g.points, 'manches', g.manches, 'victoires', g.victoires)
        order by g.points desc, g.victoires desc, g.pseudo), '[]'::jsonb)
      from (select mb.pseudo, mb.joueur = v_j as moi, trim_scale(coalesce(sum(t.total), 0)) as points, count(t.total)::int as manches,
              (count(*) filter (where t.total > 0 and t.total = t.max_total))::int as victoires
            from public.bac_membres mb
            left join lateral (
              select r.total, (select max(r2.total) from public.bac_reponses r2 where r2.manche = r.manche) as max_total
              from public.bac_reponses r join public.bac_manches mm on mm.id = r.manche
              where mm.salon = s.code and mm.close_le is not null and mm.numero >= v_debut and r.joueur = mb.joueur) t on true
            where mb.salon = s.code group by mb.pseudo, mb.joueur) g));
end $$;

-- ---------- Droits : seules les fonctions b_* sont appelables avec la clé publique ----------
revoke all on function public._bac_jeton(bigint, text, int) from public, anon, authenticated;
revoke all on function public._bac_norme(text), public._bac_sans_article(text), public._bac_cle(text), public._bac_commence(text, text),
  public._bac_phase(bigint), public._bac_copies(bigint), public._bac_totaux(bigint), public._bac_cloturer(bigint),
  public._bac_nouvelle_manche(text, jsonb, text, int) from public, anon, authenticated;
revoke all on function public.b_creer(text, text, text), public.b_rejoindre(text, text, text), public.b_lancer(text, text, jsonb, text, int),
  public.b_repondre(text, text, int, jsonb, boolean), public.b_voter(text, text, int, text, int),
  public.b_etat(text, text), public.b_reglages(text, text, text, boolean, int, int), public.b_pret(text, text, boolean) from public, authenticated;
grant execute on function public.b_creer(text, text, text), public.b_rejoindre(text, text, text), public.b_lancer(text, text, jsonb, text, int),
  public.b_repondre(text, text, int, jsonb, boolean), public.b_voter(text, text, int, text, int),
  public.b_etat(text, text), public.b_reglages(text, text, text, boolean, int, int), public.b_pret(text, text, boolean) to anon;

commit;
