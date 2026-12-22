-- Quotidien — mini-jeu de cartes « Ultimo » en salon (22/12/2026 ; nommé « Dernière carte » à sa sortie, d'où ce fichier et le préfixe dc_).
--
-- Un salon (code de 6 caractères), 1 à 6 joueurs, des robots pour compléter la table. L'hôte choisit les règles et
-- lance la partie ; elle se joue en manches (1, 3, 5 ou 10 manches gagnées). Le serveur mélange, distribue et applique
-- les règles (fonctions _dc_*, mêmes règles que cartes.js, comparées coup par coup par tests/test_cartes_sql.js) :
-- un téléphone ne reçoit que SA main et le nombre de cartes des autres. La pioche, les mains des autres et la graine
-- ne sortent jamais d'ici ; le navigateur ne peut ni poser une carte qu'il n'a pas ni jouer hors de son tour.
-- Robots et joueurs absents : c'est le premier téléphone qui demande l'état (dc_etat) après le délai qui déclenche leur
-- coup, et la donne de la manche suivante. Un joueur qui laisse passer 2 tours de suite passe en pilote automatique.
-- Discussion et réactions : comme dans les salons de petits chevaux (même filtre des insultes, _tchat_masquer).
--
-- Sept fonctions existantes apprennent le jeu « cartes » : _conv_salon et _conv_bilan (carte et résultats dans une
-- conversation), am_inviter, _amis_bloquer, _amis_cible, am_demander et am_signaler (demander en ami, bloquer ou
-- signaler un joueur du salon). Leur version de référence est DÉSORMAIS ICI : rejouer un des fichiers
-- sql/2026-12-21_amis_petits_chevaux.sql, sql/2026-12-22_conversations.sql ou sql/2026-12-22_puissance4.sql impose de
-- rejouer ce fichier ensuite. Il peut être rejoué tel quel.
-- Tables illisibles avec la clé publique : tout passe par les fonctions dc_*. L'identifiant d'un joueur ne sort jamais.
-- Retour arrière : remettre les sept fonctions d'avant (les trois fichiers cités), supprimer dc_* et _dc_*, les lignes
-- « cartes » de conv_messages et amis_invitations, remettre les contraintes « jeu », puis supprimer les tables cartes_*.
-- Reproduit par tests/cartes_base.js (qui réutilise cartes.js pour les règles).

begin;

create table if not exists public.cartes_salons (
  code text primary key,
  nom text not null,
  hote text not null,
  max_membres int not null default 6,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '30 days',
  partie int not null default 0,             -- numéro de la dernière partie lancée
  annulees int not null default 0,           -- parties lancées puis abandonnées ou supprimées (hors bilan)
  etat jsonb,                                -- état de cette partie (voir cartes.js) ; null : aucune partie lancée
  sieges jsonb,                              -- [{bot, pseudo, joueur}] dans l'ordre de jeu ; « joueur » ne sort jamais
  journal jsonb not null default '[]'::jsonb, -- derniers événements, pour que chaque téléphone les anime
  lancee_le timestamptz,
  tour_le timestamptz,                       -- début de l'attente en cours
  agir_le timestamptz,                       -- pas de coup automatique avant cet instant (le temps des animations)
  suite_le timestamptz,                      -- manche finie : la suivante est distribuée à cet instant
  finie_le timestamptz
);
create table if not exists public.cartes_membres (
  salon text not null references public.cartes_salons(code) on delete cascade,
  joueur text not null,
  pseudo text not null,
  rejoint_le timestamptz not null default now(),
  vu_le timestamptz not null default now(),
  parties int not null default 0,
  victoires int not null default 0,
  manches int not null default 0,            -- manches gagnées, toutes parties confondues
  retards int not null default 0,            -- tours de suite joués à sa place
  auto boolean not null default false,       -- pilote automatique (absent, ou parti en cours de partie)
  reaction int,
  reaction_le timestamptz,
  primary key (salon, joueur)
);
create index if not exists cartes_membres_joueur on public.cartes_membres (joueur);
create index if not exists cartes_salons_hote on public.cartes_salons (hote, cree_le);
create table if not exists public.cartes_messages (
  id bigint generated always as identity primary key,
  salon text not null references public.cartes_salons(code) on delete cascade,
  joueur text not null,
  pseudo text not null,
  texte text not null,
  cree_le timestamptz not null default now()
);
create index if not exists cartes_messages_salon on public.cartes_messages (salon, id);
alter table public.cartes_salons enable row level security;
alter table public.cartes_membres enable row level security;
alter table public.cartes_messages enable row level security;
revoke all on public.cartes_salons, public.cartes_membres, public.cartes_messages from anon, authenticated;

alter table public.amis_invitations drop constraint if exists amis_invitations_jeu_check;
alter table public.amis_invitations add constraint amis_invitations_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes'));
alter table public.conv_messages drop constraint if exists conv_messages_jeu_check;
alter table public.conv_messages add constraint conv_messages_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes'));

-- =====================================================================================================================
-- Les règles (mêmes fonctions que cartes.js, sans accès aux tables)
-- =====================================================================================================================
-- Famille (0 à 3 ; 4 : joker) et valeur (0 à 9, 10 Blocage, 11 Demi-tour, 12 +2, 13 Joker, 14 Joker +4) d'une carte.
create or replace function public._dc_famille(c int) returns int
language sql immutable set search_path to '' as $$ select case when c < 100 then c / 25 else 4 end $$;
create or replace function public._dc_valeur(c int) returns int
language sql immutable set search_path to '' as $$
  select case when c >= 104 then 14 when c >= 100 then 13 when c % 25 = 0 then 0 when c % 25 <= 18 then (c % 25 - 1) % 9 + 1 when c % 25 <= 20 then 10 when c % 25 <= 22 then 11 else 12 end $$;
create or replace function public._dc_points(c int) returns int
language sql immutable set search_path to '' as $$
  select case when public._dc_valeur(c) <= 9 then public._dc_valeur(c) when public._dc_valeur(c) <= 12 then 20 else 50 end $$;
-- Une liste JSON de cartes, en tableau d'entiers (dans l'ordre).
create or replace function public._dc_liste(p jsonb) returns int[]
language sql immutable set search_path to '' as $$
  select coalesce(array_agg(t.v::int order by t.o), '{}'::int[]) from jsonb_array_elements_text(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality as t(v, o) $$;
create or replace function public._dc_points_main(p jsonb) returns int
language sql immutable set search_path to '' as $$ select coalesce(sum(public._dc_points(c)), 0)::int from unnest(public._dc_liste(p)) c $$;

-- Les règles d'une partie, remises en forme (valeurs par défaut : 7 cartes, 3 manches gagnées, annonce obligatoire).
create or replace function public._dc_regles(o jsonb) returns jsonb
language sql immutable set search_path to '' as $$
  select jsonb_build_object(
    'cumul', coalesce(jsonb_typeof(o -> 'cumul') = 'boolean' and (o ->> 'cumul')::boolean, false),
    'pioche', coalesce(jsonb_typeof(o -> 'pioche') = 'boolean' and (o ->> 'pioche')::boolean, false),
    'sept', coalesce(jsonb_typeof(o -> 'sept') = 'boolean' and (o ->> 'sept')::boolean, false),
    'annonce', not coalesce(jsonb_typeof(o -> 'annonce') = 'boolean' and not (o ->> 'annonce')::boolean, false),
    'main', case when jsonb_typeof(o -> 'main') = 'number' and o ->> 'main' in ('5', '7', '9') then (o ->> 'main')::int else 7 end,
    'but', case when jsonb_typeof(o -> 'but') = 'number' and o ->> 'but' in ('1', '3', '5', '10') then (o ->> 'but')::int else 3 end) $$;

-- Mélange reproductible (le même que cartes.js) : renvoie {liste, graine}.
create or replace function public._dc_melanger(p_liste int[], p_graine bigint) returns jsonb
language plpgsql immutable set search_path to '' as $$
declare a int[] := p_liste; g bigint := p_graine; n int := coalesce(cardinality(p_liste), 0); i int; k int; t int;
begin
  for i in reverse n - 1 .. 1 loop
    g := (g * 48271) % 2147483647; k := (g % (i + 1))::int;
    t := a[i + 1]; a[i + 1] := a[k + 1]; a[k + 1] := t;
  end loop;
  return jsonb_build_object('liste', to_jsonb(coalesce(a, '{}'::int[])), 'graine', g);
end $$;

-- La donne est-elle équilibrée ? (Entre deux mains : une carte spéciale d'écart au plus, un joker d'écart au plus.)
create or replace function public._dc_equilibre(p int[], p_nb int, p_main int) returns boolean
language sql immutable set search_path to '' as $$
  select max(x.sp) - min(x.sp) <= 1 and max(x.jk) - min(x.jk) <= 1
  from (select count(*) filter (where public._dc_valeur(p[k + 1]) >= 10) as sp, count(*) filter (where public._dc_valeur(p[k + 1]) >= 13) as jk
        from generate_series(0, p_nb * p_main - 1) k group by k % p_nb) x $$;
-- Rééquilibre un paquet mélangé (même calcul que cartes.js, fonction equilibrer) : jokers, puis cartes spéciales.
create or replace function public._dc_equilibrer(p_paquet int[], p_nb int, p_main int) returns int[]
language plpgsql immutable set search_path to '' as $$
declare p int[] := p_paquet; d int := p_paquet[108] % p_nb; v_passe int; v_tourne int; q int[]; k int; i int; v int; v_haut int; v_bas int; x int; y int; z int; t int;
begin
  for v_passe in 0 .. 1 loop
    for v_tourne in 1 .. 200 loop
      q := array_fill(0, array[p_nb]);
      for k in 0 .. p_nb * p_main - 1 loop
        v := public._dc_valeur(p[k + 1]);
        if (v_passe = 0 and v >= 13) or (v_passe = 1 and v >= 10) then q[k % p_nb + 1] := q[k % p_nb + 1] + 1; end if;
      end loop;
      v_haut := d; v_bas := d;
      for i in 1 .. p_nb - 1 loop
        k := (d + i) % p_nb;
        if q[k + 1] > q[v_haut + 1] then v_haut := k; end if;
        if q[k + 1] < q[v_bas + 1] then v_bas := k; end if;
      end loop;
      exit when q[v_haut + 1] - q[v_bas + 1] <= 1;
      x := -1; y := -1; z := -1;
      for k in 0 .. p_nb * p_main - 1 loop
        v := public._dc_valeur(p[k + 1]);
        if k % p_nb = v_haut and x < 0 and ((v_passe = 0 and v >= 13) or (v_passe = 1 and v >= 10 and v < 13)) then x := k; end if;
        if k % p_nb = v_bas and y < 0 and v <= 9 then y := k; end if;
        if k % p_nb = v_bas and z < 0 and v < 13 then z := k; end if;
      end loop;
      if y < 0 then y := z; end if;
      exit when x < 0 or y < 0;
      t := p[x + 1]; p[x + 1] := p[y + 1]; p[y + 1] := t;
    end loop;
  end loop;
  return p;
end $$;
-- Un paquet neuf : mélangé par le hasard du serveur, puis rééquilibré pour cette table.
create or replace function public._dc_paquet(p_nb int, p_main int) returns int[]
language sql volatile set search_path to '' as $$
  select public._dc_equilibrer((select array_agg(g order by random()) from generate_series(0, 107) g), p_nb, p_main) $$;

-- Ce que tout le monde voit de la partie : ni les mains, ni la pioche.
create or replace function public._dc_publique(e jsonb) returns jsonb
language sql immutable set search_path to '' as $$
  select jsonb_build_object('nbs', (select jsonb_agg(jsonb_array_length(t.m) order by t.o) from jsonb_array_elements(e -> 'mains') with ordinality as t(m, o)),
    'pioche', jsonb_array_length(e -> 'pioche'), 'dessus', e -> 'defausse' -> -1,
    'sous', case when jsonb_array_length(e -> 'defausse') > 1 then e -> 'defausse' -> -2 else 'null'::jsonb end,
    'famille', e -> 'famille', 'sens', e -> 'sens', 'tour', e -> 'tour', 'cumul', e -> 'cumul', 'piochee', jsonb_typeof(e -> 'piochee') <> 'null',
    'oubli', coalesce(e -> 'oubli', 'null'::jsonb), 'gagnant', e -> 'gagnant', 'champion', e -> 'champion', 'manche', e -> 'manche', 'premier', e -> 'premier', 'scores', e -> 'scores', 'points', e -> 'points') $$;
-- Ce qu'un siège voit : la partie publique, sa main, la carte qu'il vient de piocher. p_moi null : spectateur.
create or replace function public._dc_vue(e jsonb, p_moi int) returns jsonb
language sql immutable set search_path to '' as $$
  select public._dc_publique(e) || jsonb_build_object('nb', e -> 'nb', 'regles', e -> 'regles', 'n', e -> 'n',
    'main', case when p_moi is null then 'null'::jsonb else e -> 'mains' -> p_moi end,
    'ma_piochee', case when p_moi is not null and (e ->> 'tour')::int = p_moi then e -> 'piochee' else 'null'::jsonb end) $$;
-- Un événement tel qu'un siège le reçoit : des mains qui ont changé (« secret »), il ne reste que la sienne.
create or replace function public._dc_vue_evt(p_evt jsonb, p_moi int) returns jsonb
language sql immutable set search_path to '' as $$
  select p_evt || jsonb_build_object('secret', case when p_moi is not null and p_evt -> 'secret' ? p_moi::text
    then jsonb_build_object(p_moi::text, p_evt -> 'secret' -> p_moi::text) else '{}'::jsonb end) $$;
-- Termine un événement : numéro, vue publique, mains qui ont changé depuis « avant ». Renvoie {etat, evt}.
create or replace function public._dc_clore(p_avant jsonb, e jsonb, p_evt jsonb) returns jsonb
language plpgsql immutable set search_path to '' as $$
declare v_e jsonb := jsonb_set(e, '{n}', to_jsonb((p_avant ->> 'n')::int + 1));
begin
  return jsonb_build_object('etat', v_e, 'evt', p_evt || jsonb_build_object('n', v_e -> 'n', 'apres', public._dc_publique(v_e),
    'secret', (select coalesce(jsonb_object_agg((t.o - 1)::text, t.m), '{}'::jsonb) from jsonb_array_elements(v_e -> 'mains') with ordinality as t(m, o)
               where t.m is distinct from p_avant -> 'mains' -> ((t.o - 1)::int))));
end $$;

-- Nouvelle manche. o : {nb, regles, paquet, premier, graine} et, pour une manche qui suit, {manche, scores, points, n}.
create or replace function public._dc_donner(o jsonb) returns jsonb
language plpgsql immutable set search_path to '' as $$
declare v_nb int := greatest(2, least(6, (o ->> 'nb')::int)); r jsonb := public._dc_regles(o -> 'regles'); p int[] := public._dc_liste(o -> 'paquet');
  v_main int; v_mains jsonb := '[]'::jsonb; v_talon int[]; h int[]; k int; i int; v_premiere int; v_premier int; e jsonb;
begin
  v_main := (r ->> 'main')::int;
  for k in 0 .. v_nb - 1 loop
    select array_agg(p[x] order by x) into h from generate_series(1, v_nb * v_main) x where (x - 1) % v_nb = k;
    v_mains := v_mains || jsonb_build_array(to_jsonb(h));
  end loop;
  v_talon := p[v_nb * v_main + 1 : 108];
  select min(x) into i from generate_subscripts(v_talon, 1) x where public._dc_valeur(v_talon[x]) <= 9;
  v_premiere := v_talon[i]; v_talon := v_talon[1 : i - 1] || v_talon[i + 1 :];
  v_premier := ((coalesce((o ->> 'premier')::int, 0) % v_nb) + v_nb) % v_nb;
  e := jsonb_build_object('nb', v_nb, 'regles', r, 'mains', v_mains, 'pioche', to_jsonb(v_talon), 'defausse', jsonb_build_array(v_premiere),
    'famille', public._dc_famille(v_premiere), 'sens', 1, 'tour', v_premier, 'cumul', 0, 'piochee', null, 'passes', 0, 'oubli', null, 'gagnant', null, 'champion', null,
    'manche', coalesce((o ->> 'manche')::int, 1), 'premier', v_premier,
    'scores', coalesce(o -> 'scores', (select jsonb_agg(0) from generate_series(1, v_nb))), 'points', coalesce(o -> 'points', (select jsonb_agg(0) from generate_series(1, v_nb))),
    'graine', (o ->> 'graine')::bigint, 'n', 0);
  return public._dc_clore(jsonb_build_object('n', coalesce((o ->> 'n')::int, 0), 'mains', '[]'::jsonb), e, jsonb_build_object('t', 'donne', 'manche', e -> 'manche', 'premier', v_premier));
end $$;

-- La carte c se pose-t-elle maintenant, pour le joueur du tour ?
create or replace function public._dc_jouable(e jsonb, c int) returns boolean
language plpgsql immutable set search_path to '' as $$
declare v int := public._dc_valeur(c); vd int := public._dc_valeur((e -> 'defausse' ->> -1)::int);
begin
  if jsonb_typeof(e -> 'piochee') <> 'null' and c <> (e ->> 'piochee')::int then return false; end if;
  if (e ->> 'cumul')::int > 0 then return (e -> 'regles' ->> 'cumul')::boolean and v = vd; end if;
  if v >= 13 then return true; end if;
  return public._dc_famille(c) = (e ->> 'famille')::int or (vd < 13 and v = vd);
end $$;
-- Cartes que le joueur du tour peut poser (dans l'ordre de sa main).
create or replace function public._dc_coups(e jsonb) returns int[]
language sql immutable set search_path to '' as $$
  select case when jsonb_typeof(e -> 'gagnant') <> 'null' then '{}'::int[]
    else coalesce((select array_agg(t.v::int order by t.o) from jsonb_array_elements_text(e -> 'mains' -> ((e ->> 'tour')::int)) with ordinality as t(v, o) where public._dc_jouable(e, t.v::int)), '{}'::int[]) end $$;
create or replace function public._dc_suivant(e jsonb, p_j int, p_pas int) returns int
language sql immutable set search_path to '' as $$
  select (((p_j + (e ->> 'sens')::int * p_pas) % (e ->> 'nb')::int) + (e ->> 'nb')::int) % (e ->> 'nb')::int $$;

-- Le joueur p_j pioche p_nb cartes (moins s'il n'en reste pas) ; la défausse, sauf son dessus, redevient la pioche
-- quand celle-ci est vide. Renvoie {e, t} : l'état et le nombre de cartes tirées.
create or replace function public._dc_tirer(e jsonb, p_j int, p_nb int) returns jsonb
language plpgsql immutable set search_path to '' as $$
declare h int[] := public._dc_liste(e -> 'mains' -> p_j); pi int[] := public._dc_liste(e -> 'pioche'); de int[] := public._dc_liste(e -> 'defausse');
  g bigint := (e ->> 'graine')::bigint; t int := 0; m jsonb; n int; v_e jsonb;
begin
  while t < p_nb loop
    if cardinality(pi) = 0 and cardinality(de) > 1 then
      m := public._dc_melanger(de[1 : cardinality(de) - 1], g);
      pi := public._dc_liste(m -> 'liste'); g := (m ->> 'graine')::bigint; de := de[cardinality(de) : cardinality(de)];
    end if;
    n := cardinality(pi);
    exit when n = 0;
    h := h || pi[n]; pi := pi[1 : n - 1]; t := t + 1;
  end loop;
  v_e := e || jsonb_build_object('pioche', to_jsonb(pi), 'defausse', to_jsonb(de), 'graine', g);
  return jsonb_build_object('e', jsonb_set(v_e, array['mains', p_j::text], to_jsonb(h)), 't', t);
end $$;
-- Fin de manche : un point au gagnant, les cartes restées en main comptent contre leur joueur.
create or replace function public._dc_finir(e jsonb, p_j int) returns jsonb
language plpgsql immutable set search_path to '' as $$
declare v_e jsonb := e || jsonb_build_object('gagnant', p_j, 'cumul', 0, 'piochee', null);
begin
  v_e := jsonb_set(v_e, array['scores', p_j::text], to_jsonb((e -> 'scores' ->> p_j)::int + 1));
  v_e := jsonb_set(v_e, '{points}', (select jsonb_agg((e -> 'points' ->> ((t.o - 1)::int))::int + public._dc_points_main(t.m) order by t.o) from jsonb_array_elements(e -> 'mains') with ordinality as t(m, o)));
  if (v_e -> 'scores' ->> p_j)::int >= (e -> 'regles' ->> 'but')::int then v_e := jsonb_set(v_e, '{champion}', to_jsonb(p_j)); end if;
  return v_e;
end $$;

-- Poser une carte. p_choix : la famille demandée (joker) ou le joueur avec qui échanger (7, variante « sept »).
-- p_annonce : « Ultimo ! » dite en posant l'avant-dernière ; sans elle, le joueur peut être contré (_dc_contrer)
-- jusqu'au coup suivant. Renvoie {etat, evt}, ou null si le coup n'est pas permis.
create or replace function public._dc_jouer(p_etat jsonb, p_carte int, p_choix int, p_annonce boolean) returns jsonb
language plpgsql immutable set search_path to '' as $$
declare e jsonb := p_etat; j int := (p_etat ->> 'tour')::int; v int; v_nb int := (p_etat ->> 'nb')::int; h int[]; v_reste int; v_echange boolean; v_ronde boolean;
  v_sept boolean := (p_etat -> 'regles' ->> 'sept')::boolean; v_cumul boolean := (p_etat -> 'regles' ->> 'cumul')::boolean;
  evt jsonb; v_pas int := 1; v_cible int; q int; r jsonb; m jsonb; v_mains jsonb; k int;
begin
  if p_carte is null or jsonb_typeof(e -> 'gagnant') <> 'null' then return null; end if;
  h := public._dc_liste(e -> 'mains' -> j); v := public._dc_valeur(p_carte);
  if not (p_carte = any(h)) or not public._dc_jouable(e, p_carte) then return null; end if;
  v_reste := cardinality(h) - 1; v_echange := v_sept and v = 7 and v_reste > 0; v_ronde := v_sept and v = 0 and v_reste > 0;
  if v >= 13 and (p_choix is null or p_choix < 0 or p_choix > 3) then return null; end if;
  if v_echange and (p_choix is null or p_choix < 0 or p_choix >= v_nb or p_choix = j) then return null; end if;
  evt := jsonb_build_object('t', 'pose', 'j', j, 'carte', p_carte, 'effet', null, 'cible', null);
  e := jsonb_set(e, array['mains', j::text], to_jsonb(array_remove(h, p_carte)));
  e := e || jsonb_build_object('defausse', (e -> 'defausse') || to_jsonb(p_carte), 'famille', case when v >= 13 then p_choix else public._dc_famille(p_carte) end, 'piochee', null, 'passes', 0, 'oubli', null);
  if v_reste = 0 then
    e := public._dc_finir(e, j);
    return public._dc_clore(p_etat, e, evt || jsonb_build_object('fin', true, 'mains', e -> 'mains'));
  end if;
  if v = 10 then evt := evt || jsonb_build_object('effet', 'blocage', 'cible', public._dc_suivant(e, j, 1)); v_pas := 2;
  elsif v = 11 then
    e := jsonb_set(e, '{sens}', to_jsonb(-(e ->> 'sens')::int)); evt := evt || jsonb_build_object('effet', 'demi');
    if v_nb = 2 then v_pas := 2; end if;
  elsif v = 12 or v = 14 then
    q := case when v = 12 then 2 else 4 end; v_cible := public._dc_suivant(e, j, 1);
    evt := evt || jsonb_build_object('effet', case when v = 12 then 'plus2' else 'plus4' end, 'cible', v_cible);
    if v_cumul then e := jsonb_set(e, '{cumul}', to_jsonb((e ->> 'cumul')::int + q));
    else r := public._dc_tirer(e, v_cible, q); e := r -> 'e'; evt := evt || jsonb_build_object('tirees', r -> 't'); v_pas := 2; end if;
  elsif v = 13 then evt := evt || jsonb_build_object('effet', 'joker');
  elsif v_echange then
    evt := evt || jsonb_build_object('effet', 'echange', 'cible', p_choix);
    m := e -> 'mains' -> j; e := jsonb_set(e, array['mains', j::text], e -> 'mains' -> p_choix); e := jsonb_set(e, array['mains', p_choix::text], m);
  elsif v_ronde then
    evt := evt || jsonb_build_object('effet', 'ronde'); v_mains := e -> 'mains';
    for k in 0 .. v_nb - 1 loop e := jsonb_set(e, array['mains', public._dc_suivant(e, k, 1)::text], v_mains -> k); end loop;
  end if;
  if v_reste = 1 and not v_echange and not v_ronde then
    if (e -> 'regles' ->> 'annonce')::boolean and not coalesce(p_annonce, false) then e := jsonb_set(e, '{oubli}', to_jsonb(j)); evt := evt || jsonb_build_object('oubli', true);
    else evt := evt || jsonb_build_object('derniere', true); end if;
  end if;
  e := jsonb_set(e, '{tour}', to_jsonb(public._dc_suivant(e, j, v_pas)));
  return public._dc_clore(p_etat, e, evt);
end $$;

-- Piocher : les cartes en attente (variante « cumul »), sinon une carte (ou, variante « pioche », jusqu'à une carte
-- qui se pose). suite : "encaisse", "choix" (la carte tirée se pose : le joueur décide) ou "passe".
create or replace function public._dc_piocher(p_etat jsonb) returns jsonb
language plpgsql immutable set search_path to '' as $$
declare e jsonb := p_etat || jsonb_build_object('oubli', null); j int := (p_etat ->> 'tour')::int; v_nb int := (p_etat ->> 'nb')::int; r jsonb; v_tirees int := 0; v_bonne int := null; c int; g int; k int; a int; b int; evt jsonb;
begin
  if jsonb_typeof(e -> 'gagnant') <> 'null' or jsonb_typeof(e -> 'piochee') <> 'null' then return null; end if;
  if (e ->> 'cumul')::int > 0 then
    r := public._dc_tirer(e, j, (e ->> 'cumul')::int); e := (r -> 'e') || jsonb_build_object('cumul', 0, 'passes', 0);
    e := jsonb_set(e, '{tour}', to_jsonb(public._dc_suivant(e, j, 1)));
    return public._dc_clore(p_etat, e, jsonb_build_object('t', 'pioche', 'j', j, 'tirees', r -> 't', 'suite', 'encaisse'));
  end if;
  loop
    r := public._dc_tirer(e, j, 1);
    exit when (r ->> 't')::int = 0;
    e := r -> 'e'; v_tirees := v_tirees + 1; c := (e -> 'mains' -> j ->> -1)::int;
    if public._dc_jouable(e, c) then v_bonne := c; end if;
    exit when v_bonne is not null or not (e -> 'regles' ->> 'pioche')::boolean;
  end loop;
  e := jsonb_set(e, '{passes}', to_jsonb(case when v_tirees > 0 then 0 else (e ->> 'passes')::int + 1 end));
  evt := jsonb_build_object('t', 'pioche', 'j', j, 'tirees', v_tirees, 'suite', 'passe');
  if v_bonne is not null then e := jsonb_set(e, '{piochee}', to_jsonb(v_bonne)); evt := evt || jsonb_build_object('suite', 'choix');
  elsif (e ->> 'passes')::int >= v_nb then
    g := 0;
    for k in 1 .. v_nb - 1 loop
      a := public._dc_points_main(e -> 'mains' -> k); b := public._dc_points_main(e -> 'mains' -> g);
      if a < b or (a = b and jsonb_array_length(e -> 'mains' -> k) < jsonb_array_length(e -> 'mains' -> g)) then g := k; end if;
    end loop;
    e := public._dc_finir(e, g); evt := evt || jsonb_build_object('bloque', true, 'fin', true, 'mains', e -> 'mains');
  else e := jsonb_set(e, '{tour}', to_jsonb(public._dc_suivant(e, j, 1))); end if;
  return public._dc_clore(p_etat, e, evt);
end $$;
-- Garder la carte qu'on vient de piocher : le tour passe.
create or replace function public._dc_passer(p_etat jsonb) returns jsonb
language plpgsql immutable set search_path to '' as $$
declare j int := (p_etat ->> 'tour')::int;
begin
  if jsonb_typeof(p_etat -> 'gagnant') <> 'null' or jsonb_typeof(p_etat -> 'piochee') = 'null' then return null; end if;
  return public._dc_clore(p_etat, p_etat || jsonb_build_object('piochee', null, 'oubli', null, 'tour', public._dc_suivant(p_etat, j, 1)), jsonb_build_object('t', 'passe', 'j', j));
end $$;
-- « Ultimo ! » dite après coup par le joueur p_j, qui l'avait oubliée : plus personne ne peut le contrer.
create or replace function public._dc_annoncer(p_etat jsonb, p_j int) returns jsonb
language plpgsql immutable set search_path to '' as $$
begin
  if p_j is null or jsonb_typeof(p_etat -> 'gagnant') <> 'null' or coalesce(jsonb_typeof(p_etat -> 'oubli'), 'null') <> 'number' or (p_etat ->> 'oubli')::int <> p_j then return null; end if;
  return public._dc_clore(p_etat, p_etat || jsonb_build_object('oubli', null), jsonb_build_object('t', 'annonce', 'j', p_j));
end $$;
-- « Contre ! » dit par le joueur p_j : celui qui n'a pas annoncé sa dernière carte pioche 2 cartes. Le tour ne change pas.
create or replace function public._dc_contrer(p_etat jsonb, p_j int) returns jsonb
language plpgsql immutable set search_path to '' as $$
declare v_cible int; r jsonb;
begin
  if p_j is null or p_j < 0 or p_j >= (p_etat ->> 'nb')::int or jsonb_typeof(p_etat -> 'gagnant') <> 'null' or coalesce(jsonb_typeof(p_etat -> 'oubli'), 'null') <> 'number' then return null; end if;
  v_cible := (p_etat ->> 'oubli')::int;
  if v_cible = p_j then return null; end if;
  r := public._dc_tirer(p_etat || jsonb_build_object('oubli', null), v_cible, 2);
  return public._dc_clore(p_etat, r -> 'e', jsonb_build_object('t', 'contre', 'j', p_j, 'cible', v_cible, 'tirees', r -> 't'));
end $$;

-- Note d'une carte posable pour un robot (mêmes nombres que cartes.js).
create or replace function public._dc_noter(e jsonb, c int) returns int
language plpgsql immutable set search_path to '' as $$
declare j int := (e ->> 'tour')::int; v int := public._dc_valeur(c); h int[] := public._dc_liste(e -> 'mains' -> j); v_proche boolean; v_memes int; s int; v_mini int;
begin
  v_proche := jsonb_array_length(e -> 'mains' -> public._dc_suivant(e, j, 1)) <= 2;
  select count(*) into v_memes from unnest(h) x where x <> c and public._dc_famille(x) = public._dc_famille(c);
  s := case when v <= 9 then 100 + v + 3 * v_memes when v <= 12 then 130 + 3 * v_memes + case when v_proche then 200 else 0 end
    when v = 13 then 40 else 30 + case when v_proche then 400 else 0 end end;
  if (e -> 'regles' ->> 'sept')::boolean and cardinality(h) > 1 then
    if v = 7 then
      select min(jsonb_array_length(t.m)) into v_mini from jsonb_array_elements(e -> 'mains') with ordinality as t(m, o) where t.o - 1 <> j;
      s := s + case when v_mini < cardinality(h) - 1 then 250 else -90 end;
    end if;
    if v = 0 then s := s + case when jsonb_array_length(e -> 'mains' -> public._dc_suivant(e, j, -1)) < cardinality(h) - 1 then 250 else -90 end; end if;
  end if;
  return s;
end $$;
create or replace function public._dc_robot_annonce(e jsonb) returns boolean
language sql immutable set search_path to '' as $$ select ((e ->> 'graine')::bigint + 13 * (e ->> 'n')::int) % 8 <> 0 $$;
-- Un robot dont le tour arrive contre trois fois sur quatre le joueur qui n'a pas annoncé sa dernière carte.
create or replace function public._dc_robot_contre(e jsonb) returns boolean
language sql immutable set search_path to '' as $$ select (((e ->> 'graine')::bigint + 7 * (e ->> 'n')::int) / 8) % 4 <> 0 $$;
-- L'action du joueur du tour : {a: "jouer", carte, choix, annonce}, {a: "piocher"}, {a: "passer"} ou, pour un robot qui
-- surprend un joueur sans annonce, {a: "contrer", j} (il jouera ensuite). Le pilote automatique ne contre jamais.
create or replace function public._dc_choisir(e jsonb, p_bot boolean) returns jsonb
language plpgsql immutable set search_path to '' as $$
declare j int := (e ->> 'tour')::int; h int[]; v_possibles int[]; v_carte int; v_choix int := null; v int; f int; q int; v_mieux int := -1; v_mini int := 999; v_pas int; k int;
begin
  if jsonb_typeof(e -> 'gagnant') <> 'null' then return null; end if;
  if p_bot and coalesce(jsonb_typeof(e -> 'oubli'), 'null') = 'number' and (e ->> 'oubli')::int <> j and public._dc_robot_contre(e) then return jsonb_build_object('a', 'contrer', 'j', j); end if;
  h := public._dc_liste(e -> 'mains' -> j); v_possibles := public._dc_coups(e);
  if cardinality(v_possibles) = 0 then return jsonb_build_object('a', case when jsonb_typeof(e -> 'piochee') <> 'null' then 'passer' else 'piocher' end); end if;
  select x into v_carte from unnest(v_possibles) x order by public._dc_noter(e, x) desc, x limit 1;
  v := public._dc_valeur(v_carte);
  if v >= 13 then
    for f in 0 .. 3 loop
      select count(*) into q from unnest(h) x where x <> v_carte and public._dc_famille(x) = f;
      if q > v_mieux then v_mieux := q; v_choix := f; end if;
    end loop;
  elsif (e -> 'regles' ->> 'sept')::boolean and v = 7 and cardinality(h) > 1 then
    for v_pas in 1 .. (e ->> 'nb')::int - 1 loop
      k := public._dc_suivant(e, j, v_pas);
      if jsonb_array_length(e -> 'mains' -> k) < v_mini then v_mini := jsonb_array_length(e -> 'mains' -> k); v_choix := k; end if;
    end loop;
  end if;
  return jsonb_build_object('a', 'jouer', 'carte', v_carte, 'choix', v_choix, 'annonce', case when cardinality(h) = 2 then (case when p_bot then public._dc_robot_annonce(e) else true end) else false end);
end $$;
-- Applique une action : renvoie {etat, evt} ou null.
create or replace function public._dc_agir(e jsonb, p_action jsonb) returns jsonb
language sql immutable set search_path to '' as $$
  select case p_action ->> 'a'
    when 'jouer' then public._dc_jouer(e, case when jsonb_typeof(p_action -> 'carte') = 'number' then (p_action ->> 'carte')::numeric::int end,
      case when jsonb_typeof(p_action -> 'choix') = 'number' then (p_action ->> 'choix')::numeric::int end, coalesce(jsonb_typeof(p_action -> 'annonce') = 'boolean' and (p_action ->> 'annonce')::boolean, false))
    when 'piocher' then public._dc_piocher(e) when 'passer' then public._dc_passer(e)
    when 'annoncer' then public._dc_annoncer(e, case when jsonb_typeof(p_action -> 'j') = 'number' then (p_action ->> 'j')::numeric::int end)
    when 'contrer' then public._dc_contrer(e, case when jsonb_typeof(p_action -> 'j') = 'number' then (p_action ->> 'j')::numeric::int end) end $$;

-- Temps que mettent les téléphones à montrer des événements, en millisecondes (RYTHME et duree dans cartes.js).
create or replace function public._dc_duree(p_evts jsonb) returns int
language sql immutable set search_path to '' as $$
  select coalesce(sum(case v ->> 't' when 'donne' then 1500 when 'passe' then 350 when 'annonce' then 700 when 'contre' then 1100
    when 'pioche' then 380 + 130 * least((v ->> 'tirees')::int, 6) + case when v ? 'fin' then 900 else 0 end
    else 600 + case when jsonb_typeof(v -> 'effet') <> 'null' then 650 else 0 end + case when v ? 'oubli' then 2600 else 0 end + case when v ? 'fin' then 900 else 0 end end), 0)::int
  from jsonb_array_elements(p_evts) v $$;

-- =====================================================================================================================
-- Salons
-- =====================================================================================================================
-- Range des événements au journal (les 40 derniers) et règle les horloges : le chrono du joueur suivant part quand les
-- téléphones ont fini de montrer ces événements ; un robot attend un peu plus. Manche finie : la suivante dans 8 s ;
-- partie finie : les compteurs des joueurs.
create or replace function public._dc_ranger(p_code text, e jsonb, p_evts jsonb) returns void
language plpgsql set search_path to '' as $$
declare s public.cartes_salons; v_journal jsonb; v_duree int := public._dc_duree(p_evts); v_fin boolean := jsonb_typeof(e -> 'gagnant') <> 'null'; v_finie boolean := jsonb_typeof(e -> 'champion') <> 'null';
begin
  select * into s from public.cartes_salons where code = p_code;
  select coalesce(jsonb_agg(x.v order by x.o), '[]'::jsonb) into v_journal
  from (select t.v, t.o from jsonb_array_elements(s.journal || p_evts) with ordinality as t(v, o) order by t.o desc limit 40) x;
  update public.cartes_salons set etat = e, journal = v_journal, tour_le = now() + make_interval(secs => v_duree / 1000.0), agir_le = now() + make_interval(secs => (v_duree + 850) / 1000.0),
    suite_le = case when v_fin and not v_finie then now() + make_interval(secs => (v_duree + 8000) / 1000.0) end, finie_le = case when v_finie then now() end
  where code = p_code;
  if v_fin then
    update public.cartes_membres m set manches = m.manches + 1 where m.salon = p_code and m.joueur = s.sieges -> ((e ->> 'gagnant')::int) ->> 'joueur';
  end if;
  if v_finie then
    update public.cartes_membres m set parties = m.parties + 1, victoires = m.victoires + case when m.joueur = s.sieges -> ((e ->> 'champion')::int) ->> 'joueur' then 1 else 0 end, auto = false, retards = 0
    where m.salon = p_code and exists (select 1 from jsonb_array_elements(s.sieges) x where x ->> 'joueur' = m.joueur);
  end if;
end $$;
-- Une action sur la manche en cours. p_auto (robot, joueur absent) : le serveur choisit ; s'il pioche une carte qui se
-- pose, il la joue dans la foulée, et un robot qui vient de dire « Contre ! » joue ensuite. Renvoie false si l'action
-- demandée n'est pas permise.
create or replace function public._dc_appliquer(p_code text, p_action jsonb, p_auto boolean) returns boolean
language plpgsql set search_path to '' as $$
declare s public.cartes_salons; e jsonb; r jsonb; v_bot boolean; v_evts jsonb := '[]'::jsonb; v_suites int := 0;
begin
  select * into s from public.cartes_salons where code = p_code for update;
  if not found or s.etat is null or jsonb_typeof(s.etat -> 'gagnant') <> 'null' then return false; end if;
  e := s.etat; v_bot := coalesce((s.sieges -> ((e ->> 'tour')::int) ->> 'bot')::boolean, false);
  r := public._dc_agir(e, case when p_auto then public._dc_choisir(e, v_bot) else p_action end);
  if r is null then return false; end if;
  e := r -> 'etat'; v_evts := v_evts || jsonb_build_array(r -> 'evt');
  while p_auto and v_suites < 2 and (r -> 'evt' ->> 't' = 'contre' or (r -> 'evt' ->> 't' = 'pioche' and r -> 'evt' ->> 'suite' = 'choix')) loop
    v_suites := v_suites + 1;
    r := public._dc_agir(e, public._dc_choisir(e, v_bot));
    exit when r is null;
    e := r -> 'etat'; v_evts := v_evts || jsonb_build_array(r -> 'evt');
  end loop;
  perform public._dc_ranger(p_code, e, v_evts);
  return true;
end $$;
-- Distribue la manche suivante (le joueur d'après commence, les scores continuent).
create or replace function public._dc_manche_suivante(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.cartes_salons; e jsonb; r jsonb;
begin
  select * into s from public.cartes_salons where code = p_code for update;
  if not found or s.etat is null or jsonb_typeof(s.etat -> 'gagnant') = 'null' or jsonb_typeof(s.etat -> 'champion') <> 'null' or s.suite_le is null or now() < s.suite_le then return; end if;
  e := s.etat;
  r := public._dc_donner(jsonb_build_object('nb', e -> 'nb', 'regles', e -> 'regles', 'paquet', to_jsonb(public._dc_paquet((e ->> 'nb')::int, (e -> 'regles' ->> 'main')::int)),
    'premier', ((e ->> 'premier')::int + 1) % (e ->> 'nb')::int, 'graine', e -> 'graine', 'manche', (e ->> 'manche')::int + 1, 'scores', e -> 'scores', 'points', e -> 'points', 'n', e -> 'n'));
  perform public._dc_ranger(p_code, r -> 'etat', jsonb_build_array(r -> 'evt'));
end $$;
-- Partie abandonnée ou supprimée : elle garde son numéro mais ne compte pas dans le bilan des conversations.
create or replace function public._dc_annuler(p_code text) returns void
language sql set search_path to '' as $$
  update public.cartes_membres set auto = false, retards = 0 where salon = p_code;
  update public.cartes_salons set etat = null, sieges = '[]'::jsonb, journal = '[]'::jsonb, finie_le = null, suite_le = null, annulees = annulees + 1 where code = p_code;
$$;

-- Ce qu'un téléphone voit du salon. « joueur » (identifiant d'appareil) n'est jamais envoyé ; de la partie, il ne reçoit
-- que la vue de son siège, et du journal les événements plus récents que p_vu (ce qu'il a déjà montré).
create or replace function public._dc_vue_salon(p_code text, p_joueur text, p_vu int) returns jsonb
language plpgsql stable set search_path to '' as $$
declare s public.cartes_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_partie jsonb := null; v_membre boolean; v_siege int;
begin
  select * into s from public.cartes_salons where code = p_code;
  if not found then return jsonb_build_object('existe', false); end if;
  v_membre := exists (select 1 from public.cartes_membres where salon = s.code and joueur = v_j);
  if s.etat is not null then
    select (t.o - 1)::int into v_siege from jsonb_array_elements(s.sieges) with ordinality as t(v, o) where t.v ->> 'joueur' = v_j;
    v_partie := jsonb_build_object('numero', s.partie, 'etat', public._dc_vue(s.etat, v_siege), 'finie', s.finie_le is not null,
      'journal', (select coalesce(jsonb_agg(public._dc_vue_evt(t.v, v_siege) order by t.o), '[]'::jsonb) from jsonb_array_elements(s.journal) with ordinality as t(v, o) where (t.v ->> 'n')::int > coalesce(p_vu, 0)),
      'limite_le', s.tour_le + interval '30 seconds', 'suite_le', s.suite_le, 'mon_siege', v_siege,
      'sieges', (select jsonb_agg(jsonb_build_object('pseudo', coalesce(m.pseudo, t.v ->> 'pseudo'), 'bot', (t.v ->> 'bot')::boolean,
          'moi', coalesce(t.v ->> 'joueur' = v_j, false), 'en_ligne', (t.v ->> 'bot')::boolean or coalesce(m.vu_le > now() - interval '12 seconds', false),
          'auto', coalesce(m.auto, false) or (not (t.v ->> 'bot')::boolean and m.joueur is null),
          'reaction', case when m.reaction_le > now() - interval '6 seconds' and not public._amis_bloque(v_j, m.joueur) then jsonb_build_object('e', m.reaction, 't', (extract(epoch from m.reaction_le) * 1000)::bigint) end) order by t.o)
        from jsonb_array_elements(s.sieges) with ordinality as t(v, o)
        left join public.cartes_membres m on m.salon = s.code and m.joueur = t.v ->> 'joueur'));
  end if;
  return jsonb_build_object('existe', true, 'code', s.code, 'nom', s.nom, 'ouvert', s.expire_le > now(), 'max_membres', s.max_membres, 'maintenant', now(),
    'membre', v_membre, 'hote', s.hote = v_j,
    'tchat', case when v_membre then (select coalesce(max(id), 0) from public.cartes_messages where salon = s.code and not public._amis_bloque(v_j, joueur)) else 0 end,
    'membres', (select coalesce(jsonb_agg(jsonb_build_object('pseudo', m.pseudo, 'hote', m.joueur = s.hote, 'moi', m.joueur = v_j,
        'en_ligne', m.vu_le > now() - interval '12 seconds', 'parties', m.parties, 'victoires', m.victoires, 'manches', m.manches, 'avatar', a.avatar, 'bloque', public._amis_bloque(v_j, m.joueur),
        'lien', (select case when l.etat = 'ok' then 'ami' when l.a = v_j then 'envoyee' else 'recue' end from public.amis_liens l
                 where m.joueur <> v_j and least(l.a, l.b) = least(v_j, m.joueur) and greatest(l.a, l.b) = greatest(v_j, m.joueur)))
        order by m.rejoint_le, m.pseudo), '[]'::jsonb) from public.cartes_membres m left join public.amis_profils a on a.joueur = m.joueur where m.salon = s.code),
    'partie', v_partie);
end $$;

-- ---------- Fonctions appelées par le jeu ----------
create or replace function public.dc_creer(p_joueur text, p_pseudo text, p_nom text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); v_nom text := public._amis_pseudo(p_nom); i int;
begin
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if length(v_nom) < 1 then v_nom := 'Table de ' || v_pseudo; end if;
  if (select count(*) from public.cartes_salons where hote = v_j and cree_le > now() - interval '1 day') >= 40 then
    return jsonb_build_object('ok', false, 'raison', 'trop_de_salons'); end if;
  delete from public.cartes_salons where expire_le < now() - interval '7 days';
  for i in 1..10 loop
    v_code := upper(translate(substr(md5(random()::text || clock_timestamp()::text), 1, 6), '01', 'KX'));
    exit when not exists (select 1 from public.cartes_salons where code = v_code);
  end loop;
  insert into public.cartes_salons (code, nom, hote) values (v_code, left(v_nom, 24), v_j);
  insert into public.cartes_membres (salon, joueur, pseudo) values (v_code, v_j, v_pseudo);
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;

create or replace function public.dc_rejoindre(p_code text, p_joueur text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.cartes_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo);
begin
  select * into s from public.cartes_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if exists (select 1 from public.cartes_membres where salon = s.code and joueur = v_j) then
    update public.cartes_membres set vu_le = now() where salon = s.code and joueur = v_j;
    return jsonb_build_object('ok', true, 'deja', true);
  end if;
  if public._amis_bloque(s.hote, v_j) then return jsonb_build_object('ok', false, 'raison', 'refuse'); end if;
  if (select count(*) from public.cartes_membres where salon = s.code) >= s.max_membres then return jsonb_build_object('ok', false, 'raison', 'complet'); end if;
  if exists (select 1 from public.cartes_membres where salon = s.code and lower(pseudo) = lower(v_pseudo)) then return jsonb_build_object('ok', false, 'raison', 'pseudo_pris'); end if;
  insert into public.cartes_membres (salon, joueur, pseudo) values (s.code, v_j, v_pseudo);
  return jsonb_build_object('ok', true);
end $$;

-- Lancer une partie (hôte). p_total : nombre de joueurs autour de la table (2 à 6), les places libres vont à des robots
-- dont le navigateur de l'hôte propose les pseudos (p_bots). p_regles : voir _dc_regles.
create or replace function public.dc_lancer(p_code text, p_joueur text, p_total int, p_regles jsonb, p_bots jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.cartes_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_h int; v_total int; v_sieges jsonb := '[]'::jsonb; v_regles jsonb := public._dc_regles(p_regles);
  v_humains jsonb; i int; k int := 0; b int := 0; v_nom text; v_base text; r jsonb;
begin
  select * into s from public.cartes_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.hote <> v_j then return jsonb_build_object('ok', false, 'raison', 'pas_hote'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if s.etat is not null and jsonb_typeof(s.etat -> 'champion') = 'null' then return jsonb_build_object('ok', false, 'raison', 'en_cours'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('joueur', x.joueur, 'pseudo', x.pseudo) order by x.rejoint_le, x.pseudo), '[]'::jsonb) into v_humains
  from (select joueur, pseudo, rejoint_le from public.cartes_membres where salon = s.code order by rejoint_le, pseudo limit 6) x;
  v_h := jsonb_array_length(v_humains);
  v_total := least(6, greatest(2, v_h, coalesce(p_total, 2)));
  -- Les humains sont répartis autour de la table ; les robots prennent le reste.
  for i in 0 .. v_total - 1 loop
    if k < v_h and i = (k * v_total) / v_h then
      v_sieges := v_sieges || jsonb_build_array(jsonb_build_object('bot', false, 'pseudo', v_humains -> k ->> 'pseudo', 'joueur', v_humains -> k ->> 'joueur'));
      k := k + 1;
    else
      v_base := public._amis_pseudo(case when jsonb_typeof(p_bots) = 'array' then p_bots ->> b end);
      if length(v_base) < 2 then v_base := 'Robot ' || (b + 1); end if;
      v_nom := v_base;
      while exists (select 1 from jsonb_array_elements(v_sieges) x where lower(x ->> 'pseudo') = lower(v_nom))
         or exists (select 1 from jsonb_array_elements(v_humains) x where lower(x ->> 'pseudo') = lower(v_nom)) loop
        v_nom := left(v_base, 13) || (floor(random() * 900) + 100)::int;
      end loop;
      v_sieges := v_sieges || jsonb_build_array(jsonb_build_object('bot', true, 'pseudo', v_nom));
      b := b + 1;
    end if;
  end loop;
  r := public._dc_donner(jsonb_build_object('nb', v_total, 'regles', v_regles, 'paquet', to_jsonb(public._dc_paquet(v_total, (v_regles ->> 'main')::int)),
    'premier', floor(random() * v_total)::int, 'graine', 1 + floor(random() * 2147483646)::bigint));
  update public.cartes_salons set partie = partie + 1, sieges = v_sieges, journal = '[]'::jsonb, lancee_le = now(), finie_le = null, suite_le = null where code = s.code;
  update public.cartes_membres set auto = false, retards = 0 where salon = s.code;
  perform public._dc_ranger(s.code, r -> 'etat', jsonb_build_array(r -> 'evt'));
  return jsonb_build_object('ok', true, 'numero', s.partie + 1);
end $$;

-- Le joueur du tour agit : {a: "jouer", carte, choix, annonce}, {a: "piocher"} ou {a: "passer"}. Hors de son tour, un
-- joueur assis à la table peut dire {a: "annoncer"} (sa dernière carte, oubliée) ou {a: "contrer"} (celui qui ne l'a
-- pas annoncée) : son siège est retrouvé ici, jamais lu dans la demande. p_n : le numéro du
-- dernier événement que le téléphone a sous les yeux (s'il est en retard, ou si l'action part deux fois, rien n'est joué).
create or replace function public.dc_jouer(p_code text, p_joueur text, p_n int, p_action jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.cartes_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, ''))); v_raison text;
  v_hors boolean := coalesce(jsonb_typeof(p_action) = 'object' and p_action ->> 'a' in ('annoncer', 'contrer'), false); v_siege int; v_action jsonb := p_action;
begin
  select * into s from public.cartes_salons where code = v_code for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if v_hors and jsonb_typeof(s.sieges) = 'array' then
    select (t.o - 1)::int into v_siege from jsonb_array_elements(s.sieges) with ordinality as t(x, o) where t.x ->> 'joueur' = v_j order by t.o limit 1;
    v_action := jsonb_build_object('a', p_action ->> 'a', 'j', v_siege);
  end if;
  v_raison := case when s.etat is null or jsonb_typeof(s.etat -> 'gagnant') <> 'null' then 'pas_de_partie'
    when v_hors and v_siege is null then 'pas_ton_tour'
    when not v_hors and s.sieges -> ((s.etat ->> 'tour')::int) ->> 'joueur' is distinct from v_j then 'pas_ton_tour'
    when p_n is distinct from (s.etat ->> 'n')::int then 'retard' end;
  if v_raison is null and not public._dc_appliquer(v_code, v_action, false) then v_raison := 'coup'; end if;
  if v_raison is not null then return jsonb_build_object('ok', false, 'raison', v_raison, 'salon', public._dc_vue_salon(v_code, v_j, p_n)); end if;
  update public.cartes_membres set vu_le = now(), retards = 0, auto = false where salon = v_code and joueur = v_j;
  return jsonb_build_object('ok', true, 'salon', public._dc_vue_salon(v_code, v_j, p_n));
end $$;

-- Quitter : en cours de partie, le pilote automatique joue à sa place ; sinon il sort du salon (sauf l'hôte).
create or replace function public.dc_quitter(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.cartes_salons; v_j text := left(coalesce(p_joueur, ''), 24);
begin
  select * into s from public.cartes_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.etat is not null and jsonb_typeof(s.etat -> 'champion') = 'null' and exists (select 1 from jsonb_array_elements(s.sieges) x where x ->> 'joueur' = v_j) then
    update public.cartes_membres set auto = true where salon = s.code and joueur = v_j;
    return jsonb_build_object('ok', true, 'auto', true);
  end if;
  if s.hote <> v_j then delete from public.cartes_membres where salon = s.code and joueur = v_j; end if;
  return jsonb_build_object('ok', true);
end $$;
-- Reprendre la main après un passage en pilote automatique.
create or replace function public.dc_reprendre(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  update public.cartes_membres set auto = false, retards = 0, vu_le = now() where salon = upper(btrim(coalesce(p_code, ''))) and joueur = left(coalesce(p_joueur, ''), 24);
  return jsonb_build_object('ok', found);
end $$;
-- L'hôte supprime la partie en cours.
create or replace function public.dc_supprimer(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.cartes_salons;
begin
  select * into s from public.cartes_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.hote <> left(coalesce(p_joueur, ''), 24) then return jsonb_build_object('ok', false, 'raison', 'pas_hote'); end if;
  if s.etat is null or jsonb_typeof(s.etat -> 'champion') <> 'null' then return jsonb_build_object('ok', false, 'raison', 'pas_de_partie'); end if;
  perform public._dc_annuler(s.code);
  return jsonb_build_object('ok', true);
end $$;
-- Réaction rapide pendant une partie : un numéro d'emoji de 1 à 6 (la liste est dans index.html), une par seconde au plus.
create or replace function public.dc_reagir(p_code text, p_joueur text, p_reaction int) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if p_reaction is null or p_reaction < 1 or p_reaction > 6 then return jsonb_build_object('ok', false, 'raison', 'inconnue'); end if;
  update public.cartes_membres set reaction = p_reaction, reaction_le = now()
  where salon = upper(btrim(coalesce(p_code, ''))) and joueur = left(coalesce(p_joueur, ''), 24) and (reaction_le is null or reaction_le < now() - interval '1 second');
  return jsonb_build_object('ok', found);
end $$;

-- État du salon (appelé environ chaque seconde par chaque téléphone pendant une partie). p_vu : numéro du dernier
-- événement déjà reçu. Fait aussi avancer la partie : coup d'un robot, d'un joueur en pilote automatique ou d'un joueur
-- qui a dépassé son temps (30 secondes s'il est là, 8 s'il n'est plus sur l'écran du salon), donne de la manche suivante.
create or replace function public.dc_etat(p_code text, p_joueur text, p_vu int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.cartes_salons; mb public.cartes_membres; v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, '')));
  v_siege jsonb; v_du boolean := false; v_retard boolean := false; v_n text;
begin
  select * into s from public.cartes_salons where code = v_code;
  if not found then return jsonb_build_object('existe', false); end if;
  -- tour_le : heure du dernier coup. Sans aucun coup depuis 24 heures, la partie est abandonnée.
  if s.etat is not null and jsonb_typeof(s.etat -> 'champion') = 'null' and s.tour_le < now() - interval '24 hours' then
    select * into s from public.cartes_salons where code = v_code for update;
    if s.etat is not null and jsonb_typeof(s.etat -> 'champion') = 'null' and s.tour_le < now() - interval '24 hours' then perform public._dc_annuler(v_code); end if;
    select * into s from public.cartes_salons where code = v_code;
  end if;
  update public.cartes_membres set vu_le = now() where salon = v_code and joueur = v_j;
  if found then update public.amis_invitations set etat = 'acceptee' where vers = v_j and jeu = 'cartes' and code = v_code and etat = 'envoyee'; end if;
  if s.etat is not null and jsonb_typeof(s.etat -> 'gagnant') <> 'null' then
    if jsonb_typeof(s.etat -> 'champion') = 'null' and s.suite_le is not null and now() >= s.suite_le then perform public._dc_manche_suivante(v_code); end if;
  elsif s.etat is not null and now() >= s.agir_le then
    v_siege := s.sieges -> ((s.etat ->> 'tour')::int);
    if (v_siege ->> 'bot')::boolean then v_du := true;
    else
      select * into mb from public.cartes_membres where salon = v_code and joueur = v_siege ->> 'joueur';
      if not found or mb.auto then v_du := true;
      elsif now() >= s.tour_le + make_interval(secs => (case when mb.vu_le < now() - interval '12 seconds' then 8 else 30 end)) then v_du := true; v_retard := true; end if;
    end if;
    if v_du then
      v_n := s.etat ->> 'n';
      select * into s from public.cartes_salons where code = v_code for update;   -- un seul téléphone fait avancer la partie
      if s.etat ->> 'n' = v_n and now() >= s.agir_le then
        perform public._dc_appliquer(v_code, null, true);
        if v_retard then
          update public.cartes_membres set retards = retards + 1, auto = retards + 1 >= 2 where salon = v_code and joueur = v_siege ->> 'joueur';
        end if;
      end if;
    end if;
  end if;
  return public._dc_vue_salon(v_code, v_j, p_vu);
end $$;

-- Discussion du salon : 140 caractères, un message par seconde et 10 par demi-minute au plus, insultes masquées.
create or replace function public.dc_dire(p_code text, p_joueur text, p_texte text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, ''))); v_pseudo text; v_texte text; v_id bigint;
begin
  select pseudo into v_pseudo from public.cartes_membres where salon = v_code and joueur = v_j;
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  v_texte := left(btrim(regexp_replace(coalesce(p_texte, ''), '[[:space:][:cntrl:]]+', ' ', 'g')), 140);
  if v_texte = '' then return jsonb_build_object('ok', false, 'raison', 'vide'); end if;
  if exists (select 1 from public.cartes_messages where salon = v_code and joueur = v_j and cree_le > now() - interval '1 second') then
    return jsonb_build_object('ok', false, 'raison', 'trop_vite'); end if;
  if (select count(*) from public.cartes_messages where salon = v_code and joueur = v_j and cree_le > now() - interval '30 seconds') >= 10 then
    return jsonb_build_object('ok', false, 'raison', 'trop'); end if;
  insert into public.cartes_messages (salon, joueur, pseudo, texte) values (v_code, v_j, v_pseudo, public._tchat_masquer(v_texte)) returning id into v_id;
  delete from public.cartes_messages where salon = v_code
    and id < (select min(x.id) from (select id from public.cartes_messages where salon = v_code order by id desc limit 60) x);
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
create or replace function public.dc_messages(p_code text, p_joueur text, p_apres bigint) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, '')));
begin
  if not exists (select 1 from public.cartes_membres where salon = v_code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  return jsonb_build_object('ok', true, 'messages', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'pseudo', x.pseudo, 'moi', x.joueur = v_j, 'texte', x.texte,
      't', (extract(epoch from x.cree_le) * 1000)::bigint) order by x.id), '[]'::jsonb)
    from (select * from public.cartes_messages where salon = v_code and id > coalesce(p_apres, 0) and not public._amis_bloque(v_j, joueur) order by id desc limit 40) x));
end $$;

-- =====================================================================================================================
-- Fonctions existantes, avec le jeu « cartes » en plus
-- =====================================================================================================================
-- Le salon d'une carte de conversation. « a_moi » et « duree » : puissance 4 seulement (à ce joueur de jouer ; secondes par joueur).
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
  end if;
  return coalesce(r, jsonb_build_object('ouvert', false, 'max', 0, 'nb', 0, 'membre', false));
end $$;
-- Bilan d'un salon, pour la carte et le total de la conversation. Ultimo : parties finies, gagnées par chacun.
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
-- puissance 4 entre les deux se ferment.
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
end $$;
-- Qui est visé par un blocage ou un signalement : {lien}, {conversation, membre | message}, ou {salon, pseudo | message}.
-- Un salon est celui des petits chevaux, sauf {jeu: "cartes"} : une table de cartes.
create or replace function public._amis_cible(p_joueur text, p_cible jsonb) returns jsonb
language plpgsql stable set search_path to '' as $$
declare v_salon text := upper(btrim(coalesce(p_cible ->> 'salon', ''))); v_cible text; v_pseudo text; v_moi text;
begin
  if jsonb_typeof(p_cible -> 'lien') = 'number' then
    v_salon := null;
    select o.joueur, o.pseudo into v_cible, v_pseudo from public.amis_liens l join public.amis_profils o on o.joueur = case when l.a = p_joueur then l.b else l.a end
    where l.id = (p_cible ->> 'lien')::numeric::bigint and (l.a = p_joueur or l.b = p_joueur);
    select pseudo into v_moi from public.amis_profils where joueur = p_joueur;
  elsif jsonb_typeof(p_cible -> 'conversation') = 'number' then
    v_salon := null;
    select p.pseudo into v_moi from public.conv_membres m join public.amis_profils p on p.joueur = m.joueur where m.conversation = (p_cible ->> 'conversation')::numeric::bigint and m.joueur = p_joueur;
    if not found then return null; end if;
    if jsonb_typeof(p_cible -> 'message') = 'number' then
      select joueur, pseudo into v_cible, v_pseudo from public.conv_messages where conversation = (p_cible ->> 'conversation')::numeric::bigint and id = (p_cible ->> 'message')::numeric::bigint;
    else
      select m.joueur, p.pseudo into v_cible, v_pseudo from public.conv_membres m join public.amis_profils p on p.joueur = m.joueur
      where m.conversation = (p_cible ->> 'conversation')::numeric::bigint and m.id = (p_cible ->> 'membre')::numeric::bigint;
    end if;
  elsif p_cible ->> 'jeu' = 'cartes' then
    select pseudo into v_moi from public.cartes_membres where salon = v_salon and joueur = p_joueur;
    if not found then return null; end if;
    if jsonb_typeof(p_cible -> 'message') = 'number' then
      select joueur, pseudo into v_cible, v_pseudo from public.cartes_messages where salon = v_salon and id = (p_cible ->> 'message')::numeric::bigint;
    else
      select joueur, pseudo into v_cible, v_pseudo from public.cartes_membres where salon = v_salon and lower(pseudo) = lower(btrim(coalesce(p_cible ->> 'pseudo', '')));
    end if;
  else
    select pseudo into v_moi from public.chevaux_membres where salon = v_salon and joueur = p_joueur;
    if not found then return null; end if;
    if jsonb_typeof(p_cible -> 'message') = 'number' then
      select joueur, pseudo into v_cible, v_pseudo from public.chevaux_messages where salon = v_salon and id = (p_cible ->> 'message')::numeric::bigint;
    else
      select joueur, pseudo into v_cible, v_pseudo from public.chevaux_membres where salon = v_salon and lower(pseudo) = lower(btrim(coalesce(p_cible ->> 'pseudo', '')));
    end if;
  end if;
  if v_cible is null or v_cible = p_joueur then return null; end if;
  return jsonb_build_object('joueur', v_cible, 'pseudo', v_pseudo, 'salon', v_salon, 'mon_pseudo', coalesce(v_moi, ''));
end $$;
-- Demander en ami un joueur du même salon (petits chevaux ou table de cartes), désigné par son pseudo (unique dans le salon).
create or replace function public.am_demander(p_joueur text, p_salon text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_salon text := upper(btrim(coalesce(p_salon, ''))); v_cible text; l public.amis_liens;
begin
  if not exists (select 1 from public.amis_profils where joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'profil'); end if;
  if exists (select 1 from public.chevaux_membres where salon = v_salon and joueur = v_j) then
    select joueur into v_cible from public.chevaux_membres where salon = v_salon and joueur <> v_j and lower(pseudo) = lower(btrim(coalesce(p_pseudo, '')));
  elsif exists (select 1 from public.cartes_membres where salon = v_salon and joueur = v_j) then
    select joueur into v_cible from public.cartes_membres where salon = v_salon and joueur <> v_j and lower(pseudo) = lower(btrim(coalesce(p_pseudo, '')));
  else return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if v_cible is null then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if not exists (select 1 from public.amis_profils where joueur = v_cible) then return jsonb_build_object('ok', false, 'raison', 'sans_profil'); end if;
  if public._amis_bloque(v_j, v_cible) then return jsonb_build_object('ok', false, 'raison', 'bloque'); end if;
  if public._amis_bloque(v_cible, v_j) then return jsonb_build_object('ok', false, 'raison', 'refuse'); end if;
  select * into l from public.amis_liens where least(a, b) = least(v_j, v_cible) and greatest(a, b) = greatest(v_j, v_cible);
  if found then
    if l.etat = 'attente' and l.b = v_j then   -- il m'avait déjà demandé : c'est une acceptation
      update public.amis_liens set etat = 'ok' where id = l.id;
      return jsonb_build_object('ok', true, 'amis', true);
    end if;
    return jsonb_build_object('ok', true, 'deja', true, 'amis', l.etat = 'ok');
  end if;
  if (select count(*) from public.amis_liens where a = v_j and etat = 'attente') >= 30 then return jsonb_build_object('ok', false, 'raison', 'trop'); end if;
  if (select count(*) from public.amis_liens where a = v_j or b = v_j) >= 100 then return jsonb_build_object('ok', false, 'raison', 'trop'); end if;
  insert into public.amis_liens (a, b, etat) values (v_j, v_cible, 'attente');
  return jsonb_build_object('ok', true, 'amis', false);
end $$;
-- Signaler un joueur (et le bloquer si p_bloquer). Un signalement par joueur visé et par 24 heures, 20 par jour au plus.
create or replace function public.am_signaler(p_joueur text, p_cible jsonb, p_motif text, p_bloquer boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); c jsonb := public._amis_cible(v_j, p_cible); v_deja boolean;
begin
  if c is null then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if p_motif is null or p_motif not in ('insultes', 'pseudo', 'autre') then return jsonb_build_object('ok', false, 'raison', 'motif'); end if;
  v_deja := exists (select 1 from public.signalements where de = v_j and cible = c ->> 'joueur' and cree_le > now() - interval '1 day');
  if not v_deja then
    if (select count(*) from public.signalements where de = v_j and cree_le > now() - interval '1 day') >= 20 then return jsonb_build_object('ok', false, 'raison', 'trop'); end if;
    delete from public.signalements where cree_le < now() - interval '180 days';
    insert into public.signalements (de, de_pseudo, cible, pseudo, motif, salon, messages)
    values (v_j, c ->> 'mon_pseudo', c ->> 'joueur', c ->> 'pseudo', p_motif, c ->> 'salon',
      (select coalesce(jsonb_agg(x.texte order by x.id), '[]'::jsonb)
       from (select id, texte from (
               select id, texte from public.chevaux_messages where p_cible ->> 'jeu' is distinct from 'cartes' and salon = c ->> 'salon' and joueur = c ->> 'joueur'
               union all
               select id, texte from public.cartes_messages where p_cible ->> 'jeu' = 'cartes' and salon = c ->> 'salon' and joueur = c ->> 'joueur'
               union all   -- depuis une conversation : ses messages que celui qui signale a pu lire
               select x.id, x.texte from public.conv_messages x join public.conv_membres m on m.conversation = x.conversation and m.joueur = v_j and x.id > m.depuis
               where jsonb_typeof(p_cible -> 'conversation') = 'number' and x.conversation = (p_cible ->> 'conversation')::numeric::bigint and x.joueur = c ->> 'joueur' and x.genre = 'texte') y
             order by id desc limit 10) x));
  end if;
  if coalesce(p_bloquer, false) then perform public._amis_bloquer(v_j, c ->> 'joueur', c ->> 'pseudo'); end if;
  return jsonb_build_object('ok', true, 'pseudo', c ->> 'pseudo', 'deja', v_deja);
end $$;

-- ---------- Droits : seules les fonctions dc_* sont appelables avec la clé publique ----------
-- (« create or replace » ne change pas les droits des sept fonctions existantes.)
revoke all on function public._dc_famille(int), public._dc_valeur(int), public._dc_points(int), public._dc_liste(jsonb), public._dc_points_main(jsonb), public._dc_regles(jsonb),
  public._dc_melanger(int[], bigint), public._dc_equilibre(int[], int, int), public._dc_equilibrer(int[], int, int), public._dc_paquet(int, int), public._dc_publique(jsonb),
  public._dc_vue(jsonb, int), public._dc_vue_evt(jsonb, int), public._dc_clore(jsonb, jsonb, jsonb), public._dc_donner(jsonb), public._dc_jouable(jsonb, int), public._dc_coups(jsonb),
  public._dc_suivant(jsonb, int, int), public._dc_tirer(jsonb, int, int), public._dc_finir(jsonb, int), public._dc_jouer(jsonb, int, int, boolean), public._dc_piocher(jsonb),
  public._dc_passer(jsonb), public._dc_annoncer(jsonb, int), public._dc_contrer(jsonb, int), public._dc_noter(jsonb, int), public._dc_robot_annonce(jsonb), public._dc_robot_contre(jsonb), public._dc_choisir(jsonb, boolean), public._dc_agir(jsonb, jsonb), public._dc_duree(jsonb),
  public._dc_ranger(text, jsonb, jsonb), public._dc_appliquer(text, jsonb, boolean), public._dc_manche_suivante(text), public._dc_annuler(text), public._dc_vue_salon(text, text, int)
  from public, anon, authenticated;
revoke all on function public.dc_creer(text, text, text), public.dc_rejoindre(text, text, text), public.dc_lancer(text, text, int, jsonb, jsonb), public.dc_jouer(text, text, int, jsonb),
  public.dc_quitter(text, text), public.dc_reprendre(text, text), public.dc_supprimer(text, text), public.dc_reagir(text, text, int), public.dc_etat(text, text, int),
  public.dc_dire(text, text, text), public.dc_messages(text, text, bigint) from public, authenticated;
grant execute on function public.dc_creer(text, text, text), public.dc_rejoindre(text, text, text), public.dc_lancer(text, text, int, jsonb, jsonb), public.dc_jouer(text, text, int, jsonb),
  public.dc_quitter(text, text), public.dc_reprendre(text, text), public.dc_supprimer(text, text), public.dc_reagir(text, text, int), public.dc_etat(text, text, int),
  public.dc_dire(text, text, text), public.dc_messages(text, text, bigint) to anon;

commit;
