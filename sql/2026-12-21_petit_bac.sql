-- Quotidien — mini-jeu « Petit bac » à plusieurs téléphones (21/12/2026).
--
-- Un salon (code de 6 caractères), 2 à 6 joueurs, des manches lancées par l'hôte : une lettre, 5 catégories, un chrono.
-- Le premier qui a tout rempli peut dire STOP (il reste alors 3 secondes à tout le monde). Ensuite les joueurs notent
-- les réponses des autres : 0 = refusée, 1 = moyen (mot courant), 2 = bien, 3 = très bien (mot recherché).
-- Sans note d'un joueur, c'est 1. Une réponse est refusée si plus de la moitié des AUTRES joueurs la refusent.
-- Points d'une réponse valide : moyenne des notes des autres joueurs qui ne l'ont pas refusée, arrondie (1 à 3) ;
-- un demi-point (0,5) si un autre joueur a donné la même réponse : toujours moins qu'une réponse trouvée seul ;
-- 0 si elle est vide, refusée, ou hors lettre et non accordée par les joueurs (voir plus bas).
-- (Notes de 1 à 3 depuis le 21/12/2026 au soir ; la première version donnait 10 ou 5 points, sans notes.)
-- Réponse hors lettre (21/12/2026 au soir) : elle n'est plus perdue d'office. Les autres joueurs peuvent l'accorder
-- (faute de frappe, mot mal écrit) en lui donnant une note : elle compte si plus de la moitié d'entre eux le font.
-- Sans rien faire, elle reste à 0. Règle commune aux deux cas : il faut plus de la moitié des autres joueurs pour
-- changer la décision de départ (acceptée si le mot commence par la lettre, refusée sinon).
-- Notation anonyme : pendant la notation, le serveur n'envoie pas l'auteur des réponses des autres joueurs, seulement
-- un jeton par réponse, et les range dans un ordre différent à chaque catégorie. Les noms sont donnés aux résultats.
--
-- Tables séparées de celles du test (aucun lien avec participants / evenements), illisibles avec la clé publique :
-- tout passe par les fonctions b_*. Le « joueur » est l'identifiant aléatoire du navigateur (comme pour le Défi) ;
-- il n'est jamais renvoyé aux autres joueurs, qui ne voient que les pseudos.
-- Les catégories sont envoyées par le navigateur de l'hôte (banque bac.json) ; la lettre est tirée ici.
-- Thèmes communs (21/12/2026) : la liste des thèmes du salon est gardée ici, tous les joueurs la voient et peuvent
-- cocher ou décocher un thème (b_reglages) ; seul l'hôte règle la durée et lance la manche.
-- Tirage de la lettre (21/12/2026) : 6 secondes séparent le lancement du départ. Pendant ce temps le serveur donne
-- la lettre (pas les catégories) pour que chaque téléphone anime le tirage et s'arrête au même moment.
-- Retour arrière : supprimer les fonctions b_* et _bac_*, puis les tables bac_* (aucune autre table n'en dépend).
-- Reproduit à l'identique par tests/serveur_test.js.
-- Depuis sql/2026-12-21_personnage_joueurs.sql : bac_membres a une colonne « avatar » et b_etat la renvoie pour chaque membre.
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
alter table public.bac_salons add column if not exists themes jsonb not null default '[]'::jsonb;   -- thèmes choisis en commun ([] = tout mélanger)
alter table public.bac_salons add column if not exists duree_s int not null default 90;            -- durée d'une manche, réglée par l'hôte
alter table public.bac_votes add column if not exists note int not null default 0;
-- Une ligne n'existe que si la note diffère de la note de départ : 1 pour une réponse qui commence par la lettre,
-- 0 pour une réponse hors lettre (pour laquelle un 1 doit donc pouvoir être écrit).
alter table public.bac_votes drop constraint if exists bac_votes_note_valide;
alter table public.bac_votes add constraint bac_votes_note_valide check (note between 0 and 3);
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
  select public._bac_norme(t) <> '' and coalesce(p_lettre, '') <> ''
    and (left(public._bac_norme(t), 1) = lower(p_lettre) or left(public._bac_sans_article(public._bac_norme(t)), 1) = lower(p_lettre))
$$;

-- ---------- Phase d'une manche ----------
-- compte_a_rebours → jeu → collecte (3 s : les téléphones envoient leur copie) → vote (5 min au plus) → terminee.
-- « a_clore » : le délai de vote est dépassé, la manche doit être close au prochain appel.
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
  if now() < m.fin_le + interval '3 seconds' + interval '5 minutes' then return 'vote'; end if;
  return 'a_clore';
end $$;

-- ---------- Copies d'une manche : chaque réponse, son état et ses points ----------
-- auto : 'vide', 'lettre' (ne commence pas par la lettre) ou 'ok'. refuse : plus de la moitié des autres joueurs actifs
-- ont refusé. doublon : un autre joueur a une réponse valide de même clé (0,5 point, quelles que soient les notes).
-- points d'une réponse valide et unique : moyenne arrondie (1,5 → 2 ; 2,5 → 3) des notes des autres joueurs qui ne
-- l'ont pas refusée, un joueur sans note comptant pour 1.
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
           when public._bac_commence(rep.texte, (select lettre from m)) then 'ok' else 'lettre' end as auto,
      (select count(*)::int from public.bac_votes v where v.manche = p_manche and v.cible = rep.joueur and v.categorie = rep.cat and v.note = 0) as nb_faux,
      (select count(*)::int from public.bac_votes v where v.manche = p_manche and v.cible = rep.joueur and v.categorie = rep.cat and v.note >= 1) as nb_notes,
      (select coalesce(sum(v.note), 0)::int from public.bac_votes v where v.manche = p_manche and v.cible = rep.joueur and v.categorie = rep.cat and v.note >= 1) as somme_notes
    from rep),
  -- « pour » : les autres joueurs qui acceptent la réponse ; « somme » : le total de leurs notes.
  -- Réponse qui commence par la lettre : ceux qui ne disent rien l'acceptent avec la note 1.
  -- Réponse hors lettre : ceux qui ne disent rien la refusent ; seuls ceux qui lui donnent une note l'acceptent.
  p as (select a.*,
      case a.auto when 'ok' then (select nb from act) - 1 - a.nb_faux when 'lettre' then a.nb_notes else 0 end as pour,
      case a.auto when 'ok' then a.somme_notes + ((select nb from act) - 1 - a.nb_faux - a.nb_notes) when 'lettre' then a.somme_notes else 0 end as somme
    from a),
  b as (select p.*, case when p.auto = 'vide' then 0 else greatest((select nb from act) - 1 - p.pour, 0) end as refus,
      case p.auto when 'ok' then ((select nb from act) - 1 - p.pour) * 2 > (select nb from act) - 1
                  when 'lettre' then not (p.pour * 2 > (select nb from act) - 1) else false end as refuse
    from p),
  c as (select b.*, (b.auto <> 'vide' and not b.refuse) as valide,
          exists (select 1 from b b2 where b2.cat = b.cat and b2.joueur <> b.joueur and b2.auto <> 'vide' and not b2.refuse and b2.cle = b.cle) as meme
        from b)
  select c.joueur, c.cat, c.texte, c.auto, c.refus, c.refuse, (c.valide and c.meme) as doublon,
    case when not c.valide then 0::numeric when c.meme then 0.5
         when c.pour <= 0 then 1::numeric
         else round(c.somme::numeric / c.pour) end as points
  from c
$$;

-- Jeton d'une réponse pendant la notation anonyme : ne dit pas qui l'a écrite (l'identifiant d'appareil qui entre dans
-- le calcul n'est jamais envoyé aux autres joueurs) et change à chaque manche et à chaque catégorie.
create or replace function public._bac_jeton(p_manche bigint, p_joueur text, p_cat int) returns text
language sql immutable set search_path to '' as $$
  select substr(md5(p_manche::text || ':' || p_joueur || ':' || p_cat::text), 1, 12)
$$;

-- Clôture : fige les points de chaque copie. Sans effet si la manche est déjà close.
create or replace function public._bac_cloturer(p_manche bigint) returns void
language plpgsql set search_path to '' as $$
declare m public.bac_manches;
begin
  select * into m from public.bac_manches where id = p_manche for update;
  if not found or m.close_le is not null then return; end if;
  update public.bac_reponses r set points = x.pts, total = x.tot
  from (select c.joueur, jsonb_agg(c.points order by c.cat) as pts, trim_scale(sum(c.points)) as tot from public._bac_copies(p_manche) c group by c.joueur) x
  where r.manche = p_manche and r.joueur = x.joueur;
  update public.bac_manches set close_le = now() where id = p_manche;
end $$;

-- Le vote est fini quand il n'y a personne pour voter (0 ou 1 copie) ou que tous les joueurs actifs ont fini.
create or replace function public._bac_vote_fini(p_manche bigint) returns boolean
language sql stable set search_path to '' as $$
  select count(*) <= 1 or bool_and(pret) from public.bac_reponses where manche = p_manche
$$;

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

-- ---------- Lancer une manche (hôte) ----------
-- p_categories : [{id, nom}] (3 à 6), tirées par le navigateur de l'hôte dans bac.json. p_lettres : lettres jouables avec
-- ces catégories ; la lettre est tirée ici, parmi celles que le salon n'a pas encore jouées s'il en reste.
create or replace function public.b_lancer(p_code text, p_joueur text, p_categories jsonb, p_lettres text, p_duree int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bac_salons; m public.bac_manches; v_j text := left(coalesce(p_joueur, ''), 24); v_num int; v_cats jsonb; v_lettres text; v_neuves text; v_lettre text; v_duree int; v_tour text := ''; v_l text;
begin
  select * into s from public.bac_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.hote <> v_j then return jsonb_build_object('ok', false, 'raison', 'pas_hote'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if (select count(*) from public.bac_membres where salon = s.code) < 2 then return jsonb_build_object('ok', false, 'raison', 'seul'); end if;
  select * into m from public.bac_manches where salon = s.code order by numero desc limit 1;
  if m.id is not null and public._bac_phase(m.id) = 'a_clore' then perform public._bac_cloturer(m.id); end if;
  if m.id is not null and public._bac_phase(m.id) <> 'terminee' then return jsonb_build_object('ok', false, 'raison', 'en_cours'); end if;
  if jsonb_typeof(p_categories) is distinct from 'array' or jsonb_array_length(p_categories) not between 3 and 6 then
    return jsonb_build_object('ok', false, 'raison', 'categories'); end if;
  select jsonb_agg(jsonb_build_object(
      'id', left(regexp_replace(coalesce(e.v ->> 'id', ''), '[^a-z0-9_]', '', 'g'), 24),
      'nom', left(regexp_replace(btrim(coalesce(e.v ->> 'nom', '')), '[<>"&]', '', 'g'), 60)) order by e.n)
    into v_cats from jsonb_array_elements(p_categories) with ordinality as e(v, n);
  if exists (select 1 from jsonb_array_elements(v_cats) x where length(x ->> 'nom') < 3) then return jsonb_build_object('ok', false, 'raison', 'categories'); end if;
  v_lettres := regexp_replace(upper(coalesce(p_lettres, '')), '[^A-Z]', '', 'g');
  if length(v_lettres) < 1 then return jsonb_build_object('ok', false, 'raison', 'lettres'); end if;
  -- Tour de lettres : les lettres tombées depuis la dernière fois qu'une lettre est revenue. On tire hors de ce tour ;
  -- si plus aucune lettre possible n'est neuve, un nouveau tour commence, sans reprendre la lettre de la manche précédente.
  for v_l in select lettre from public.bac_manches where salon = s.code order by numero loop
    if position(v_l in v_tour) > 0 then v_tour := v_l; else v_tour := v_tour || v_l; end if;
  end loop;
  v_neuves := translate(v_lettres, v_tour, '');
  if length(v_neuves) < 1 then v_neuves := translate(v_lettres, coalesce(m.lettre, ''), ''); end if;
  if length(v_neuves) < 1 then v_neuves := v_lettres; end if;
  v_lettre := substr(v_neuves, 1 + floor(random() * length(v_neuves))::int, 1);
  v_duree := case when p_duree in (60, 90, 120) then p_duree else s.duree_s end;
  v_num := coalesce(m.numero, 0) + 1;
  insert into public.bac_manches (salon, numero, lettre, categories, duree_s, demarre_le, fin_le)
  values (s.code, v_num, v_lettre, v_cats, v_duree, now() + interval '6 seconds', now() + interval '6 seconds' + make_interval(secs => v_duree));
  return jsonb_build_object('ok', true, 'numero', v_num);
end $$;

-- ---------- Enregistrer sa copie (pendant le jeu, et une dernière fois pendant la collecte) ----------
-- p_stop : le joueur dit STOP. Accepté seulement si toutes ses réponses commencent par la lettre ; il reste alors
-- 3 secondes à tout le monde (fin_le avancée).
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

-- ---------- Voter : noter une réponse anonyme, désignée par son jeton (0 refusée, 1 moyen, 2 bien, 3 très bien) ----------
drop function if exists public.b_voter(text, text, int, text, int, boolean);   -- première version : refuser ou non
drop function if exists public.b_voter(text, text, int, text, int, int);       -- deuxième version : réponse désignée par le pseudo
create or replace function public.b_voter(p_code text, p_joueur text, p_numero int, p_jeton text, p_note int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.bac_manches; v_j text := left(coalesce(p_joueur, ''), 24); v_cible text; v_cat int; v_depart int;
begin
  select * into m from public.bac_manches where salon = upper(btrim(coalesce(p_code, ''))) and numero = p_numero for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if public._bac_phase(m.id) <> 'vote' then return jsonb_build_object('ok', false, 'raison', 'pas_de_vote'); end if;
  if not exists (select 1 from public.bac_reponses where manche = m.id and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_joueur'); end if;
  select r.joueur, g.i into v_cible, v_cat
    from public.bac_reponses r cross join generate_series(0, jsonb_array_length(m.categories) - 1) as g(i)
    where r.manche = m.id and public._bac_jeton(m.id, r.joueur, g.i) = coalesce(p_jeton, '') limit 1;
  if v_cible is null or v_cible = v_j then return jsonb_build_object('ok', false, 'raison', 'cible'); end if;
  if p_note is null or p_note < 0 or p_note > 3 then return jsonb_build_object('ok', false, 'raison', 'note'); end if;
  -- Note de départ : 1 si la réponse commence par la lettre, 0 sinon. Une note égale à la note de départ ne laisse pas de ligne.
  select case when public._bac_commence(coalesce(r.reponses ->> v_cat, ''), m.lettre) then 1 else 0 end into v_depart
    from public.bac_reponses r where r.manche = m.id and r.joueur = v_cible;
  if p_note = v_depart then
    delete from public.bac_votes where manche = m.id and votant = v_j and cible = v_cible and categorie = v_cat;
  else
    insert into public.bac_votes (manche, votant, cible, categorie, note) values (m.id, v_j, v_cible, v_cat, p_note)
    on conflict (manche, votant, cible, categorie) do update set note = excluded.note;
  end if;
  return jsonb_build_object('ok', true, 'note', p_note);
end $$;

-- « J'ai fini de voter ». Quand tous les joueurs actifs ont fini, la manche est close.
create or replace function public.b_pret(p_code text, p_joueur text, p_numero int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.bac_manches; v_j text := left(coalesce(p_joueur, ''), 24);
begin
  select * into m from public.bac_manches where salon = upper(btrim(coalesce(p_code, ''))) and numero = p_numero for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if public._bac_phase(m.id) <> 'vote' then return jsonb_build_object('ok', false, 'raison', 'pas_de_vote'); end if;
  update public.bac_reponses set pret = true where manche = m.id and joueur = v_j;
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_joueur'); end if;
  if public._bac_vote_fini(m.id) then perform public._bac_cloturer(m.id); return jsonb_build_object('ok', true, 'close', true); end if;
  return jsonb_build_object('ok', true, 'close', false);
end $$;

-- L'hôte clôt les votes sans attendre tout le monde.
create or replace function public.b_cloturer(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bac_salons; m public.bac_manches;
begin
  select * into s from public.bac_salons where code = upper(btrim(coalesce(p_code, '')));
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.hote <> left(coalesce(p_joueur, ''), 24) then return jsonb_build_object('ok', false, 'raison', 'pas_hote'); end if;
  select * into m from public.bac_manches where salon = s.code order by numero desc limit 1;
  if m.id is null or public._bac_phase(m.id) not in ('vote', 'a_clore') then return jsonb_build_object('ok', false, 'raison', 'rien_a_clore'); end if;
  perform public._bac_cloturer(m.id);
  return jsonb_build_object('ok', true);
end $$;

-- ---------- État du salon (appelé toutes les 1 à 2,5 secondes par chaque téléphone) ----------
-- Réglages communs du salon. Un thème : n'importe quel joueur du salon peut le cocher ou le décocher (p_theme = '' : tout mélanger).
-- La durée : l'hôte seulement. Le salon est verrouillé le temps de l'appel, pour que deux joueurs qui cochent en même temps ne s'écrasent pas.
create or replace function public.b_reglages(p_code text, p_joueur text, p_theme text, p_actif boolean, p_duree int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bac_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_t text; v_themes jsonb; v_duree int;
begin
  select * into s from public.bac_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if not exists (select 1 from public.bac_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  v_themes := s.themes; v_duree := s.duree_s;
  if p_theme is not null then
    if btrim(p_theme) = '' then v_themes := '[]'::jsonb;
    else
      v_t := left(regexp_replace(p_theme, '[^a-z0-9_]', '', 'g'), 24);
      if v_t = '' then return jsonb_build_object('ok', false, 'raison', 'theme'); end if;
      v_themes := v_themes - v_t;
      if coalesce(p_actif, true) then
        if jsonb_array_length(v_themes) >= 60 then return jsonb_build_object('ok', false, 'raison', 'trop_de_themes'); end if;
        v_themes := v_themes || to_jsonb(v_t);
      end if;
    end if;
  end if;
  if p_duree is not null then
    if s.hote <> v_j then return jsonb_build_object('ok', false, 'raison', 'pas_hote'); end if;
    if p_duree not in (60, 90, 120) then return jsonb_build_object('ok', false, 'raison', 'duree'); end if;
    v_duree := p_duree;
  end if;
  update public.bac_salons set themes = v_themes, duree_s = v_duree where code = s.code;
  return jsonb_build_object('ok', true, 'reglages', jsonb_build_object('themes', v_themes, 'duree', v_duree));
end $$;

-- Remplacée par sql/2026-12-21_personnage_joueurs.sql (même fonction, plus « avatar » dans chaque membre).
create or replace function public.b_etat(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bac_salons; m public.bac_manches; v_moi public.bac_membres; v_j text := left(coalesce(p_joueur, ''), 24);
  v_phase text; v_manche jsonb := null; v_participe boolean; v_copies jsonb;
begin
  select * into s from public.bac_salons where code = upper(btrim(coalesce(p_code, '')));
  if not found then return jsonb_build_object('existe', false); end if;
  update public.bac_membres set vu_le = now() where salon = s.code and joueur = v_j returning * into v_moi;
  select * into m from public.bac_manches where salon = s.code order by numero desc limit 1;
  if m.id is not null then
    v_phase := public._bac_phase(m.id);
    if v_phase = 'a_clore' or (v_phase = 'vote' and public._bac_vote_fini(m.id)) then
      perform public._bac_cloturer(m.id);
      select * into m from public.bac_manches where id = m.id;
      v_phase := 'terminee';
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
    if v_phase = 'vote' then
      -- Notation anonyme : qui a fini de noter, ma propre copie, et les réponses des autres sans leur auteur.
      v_manche := v_manche || jsonb_build_object(
        'votants', (select coalesce(jsonb_agg(jsonb_build_object('pseudo', mb.pseudo, 'moi', mb.joueur = v_j, 'pret', r.pret) order by mb.rejoint_le, mb.pseudo), '[]'::jsonb)
          from public.bac_reponses r join public.bac_membres mb on mb.salon = s.code and mb.joueur = r.joueur where r.manche = m.id),
        'ma_copie', case when exists (select 1 from public.bac_reponses r where r.manche = m.id and r.joueur = v_j) then
          (select jsonb_build_object('total', trim_scale(sum(c.points)), 'reponses', jsonb_agg(jsonb_build_object('texte', c.texte, 'auto', c.auto, 'refus', c.refus,
              'refuse', c.refuse, 'doublon', c.doublon, 'points', c.points) order by c.cat))
           from public._bac_copies(m.id) c where c.joueur = v_j) end,
        'a_noter', (select coalesce(jsonb_agg(x.liste order by x.cat), '[]'::jsonb) from (
          select g.i as cat, coalesce((
            select jsonb_agg(jsonb_build_object('jeton', public._bac_jeton(m.id, c.joueur, c.cat), 'texte', c.texte, 'auto', c.auto, 'refus', c.refus, 'refuse', c.refuse,
                'doublon', c.doublon, 'ma_note', coalesce((select v.note from public.bac_votes v where v.manche = m.id and v.votant = v_j and v.cible = c.joueur and v.categorie = c.cat), case when c.auto = 'ok' then 1 else 0 end))
              order by public._bac_jeton(m.id, c.joueur, c.cat))
            from public._bac_copies(m.id) c where c.cat = g.i and c.joueur <> v_j and c.auto <> 'vide'), '[]'::jsonb) as liste
          from generate_series(0, jsonb_array_length(m.categories) - 1) as g(i)) x),
        'vote_fin_le', m.fin_le + interval '3 seconds' + interval '5 minutes');
    end if;
    if v_phase = 'terminee' then
      select coalesce(jsonb_agg(jsonb_build_object('pseudo', mb.pseudo, 'moi', mb.joueur = v_j, 'pret', r.pret, 'total', x.total,
          'reponses', x.reponses) order by mb.rejoint_le, mb.pseudo), '[]'::jsonb)
        into v_copies
      from public.bac_reponses r
      join public.bac_membres mb on mb.salon = s.code and mb.joueur = r.joueur
      join lateral (
        select trim_scale(sum(c.points)) as total, jsonb_agg(jsonb_build_object('texte', c.texte, 'auto', c.auto, 'refus', c.refus, 'refuse', c.refuse,
            'doublon', c.doublon, 'points', c.points) order by c.cat) as reponses
        from public._bac_copies(m.id) c where c.joueur = r.joueur) x on true
      where r.manche = m.id;
      v_manche := v_manche || jsonb_build_object('copies', v_copies, 'vote_fin_le', m.fin_le + interval '3 seconds' + interval '5 minutes');
    end if;
  end if;
  return jsonb_build_object('existe', true, 'code', s.code, 'nom', s.nom, 'ouvert', s.expire_le > now(), 'max_membres', s.max_membres,
    'maintenant', now(), 'membre', v_moi.joueur is not null, 'hote', s.hote = v_j,
    'reglages', jsonb_build_object('themes', s.themes, 'duree', s.duree_s),
    'membres', (select coalesce(jsonb_agg(jsonb_build_object('pseudo', pseudo, 'hote', joueur = s.hote, 'moi', joueur = v_j,
        'en_ligne', vu_le > now() - interval '12 seconds') order by rejoint_le, pseudo), '[]'::jsonb) from public.bac_membres where salon = s.code),
    'manche', v_manche,
    'manches_jouees', (select count(*)::int from public.bac_manches where salon = s.code and close_le is not null),
    'lettres_jouees', coalesce((select string_agg(lettre, '' order by numero) from public.bac_manches where salon = s.code), ''),
    'categories_jouees', coalesce((select jsonb_agg(distinct e.v ->> 'id') from public.bac_manches mm cross join lateral jsonb_array_elements(mm.categories) as e(v) where mm.salon = s.code), '[]'::jsonb),
    'general', (select coalesce(jsonb_agg(jsonb_build_object('pseudo', g.pseudo, 'moi', g.moi, 'points', g.points, 'manches', g.manches, 'victoires', g.victoires)
        order by g.points desc, g.victoires desc, g.pseudo), '[]'::jsonb)
      from (select mb.pseudo, mb.joueur = v_j as moi, trim_scale(coalesce(sum(t.total), 0)) as points, count(t.total)::int as manches,
              (count(*) filter (where t.total > 0 and t.total = t.max_total))::int as victoires
            from public.bac_membres mb
            left join lateral (
              select r.total, (select max(r2.total) from public.bac_reponses r2 where r2.manche = r.manche) as max_total
              from public.bac_reponses r join public.bac_manches mm on mm.id = r.manche
              where mm.salon = s.code and mm.close_le is not null and r.joueur = mb.joueur) t on true
            where mb.salon = s.code group by mb.pseudo, mb.joueur) g));
end $$;

-- ---------- Droits : seules les fonctions b_* sont appelables avec la clé publique ----------
revoke all on function public._bac_jeton(bigint, text, int) from public, anon, authenticated;
revoke all on function public._bac_norme(text), public._bac_sans_article(text), public._bac_cle(text), public._bac_commence(text, text),
  public._bac_phase(bigint), public._bac_copies(bigint), public._bac_cloturer(bigint), public._bac_vote_fini(bigint) from public, anon, authenticated;
revoke all on function public.b_creer(text, text, text), public.b_rejoindre(text, text, text), public.b_lancer(text, text, jsonb, text, int),
  public.b_repondre(text, text, int, jsonb, boolean), public.b_voter(text, text, int, text, int), public.b_pret(text, text, int),
  public.b_cloturer(text, text), public.b_etat(text, text), public.b_reglages(text, text, text, boolean, int) from public, authenticated;
grant execute on function public.b_creer(text, text, text), public.b_rejoindre(text, text, text), public.b_lancer(text, text, jsonb, text, int),
  public.b_repondre(text, text, int, jsonb, boolean), public.b_voter(text, text, int, text, int), public.b_pret(text, text, int),
  public.b_cloturer(text, text), public.b_etat(text, text), public.b_reglages(text, text, text, boolean, int) to anon;

commit;
