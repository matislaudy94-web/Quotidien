-- Poker (Texas Hold'em) entre amis : tables de 1 à 6 joueurs, chacun sur son téléphone, des robots pour compléter.
-- À exécuter en une fois, en DERNIER (après 2026-12-27_regles_navale_szpaki_bataille.sql). Rejouable sans rien perdre.
--
-- AUCUN ARGENT : les jetons sont fictifs, ne s'achètent pas, ne se gagnent pas et disparaissent avec la partie.
-- Le serveur mélange, distribue, garde les cartes secrètes, vérifie chaque geste et tient les chronos. Un téléphone ne
-- reçoit que ses deux cartes, celles du milieu déjà retournées et, à l'abattage, les mains montrées : jamais les cartes
-- des autres, celles à venir, ni la graine qui décide des robots.
-- Règles et robots : les mêmes que dans poker.js (expliqués là-bas), comparés coup par coup par tests/test_poker_sql.js.
-- Il n'y a pas de tâche de fond : la table avance quand un téléphone demande des nouvelles. Les robots (et les joueurs en
-- pause) jouent d'un seul coup ; les téléphones montrent ensuite chaque geste à son rythme, puis le chrono du joueur part.

begin;

create table if not exists public.pk_salons (
  code text primary key,
  nom text not null,
  hote text not null,
  max_membres int not null default 6,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '30 days',
  -- Réglages de l'hôte, modifiables hors partie.
  robots int not null default 0 check (robots between 0 and 5),
  vitesse text not null default 'normale' check (vitesse in ('rapide', 'normale', 'longue')),
  force int not null default 1 check (force between 0 and 2),
  -- La partie.
  partie int not null default 0,
  finies int not null default 0,
  etat jsonb,                                     -- un public._pk_jeu ; null avant la première partie
  sieges jsonb not null default '[]'::jsonb,      -- [{bot, pseudo, joueur}] dans l'ordre de la table
  journal jsonb not null default '[]'::jsonb,     -- les 90 derniers évènements
  tour_le timestamptz,                            -- départ du chrono du joueur qui doit parler
  suite_le timestamptz                            -- la main suivante est distribuée
);
create table if not exists public.pk_membres (
  salon text not null references public.pk_salons(code) on delete cascade,
  joueur text not null,
  pseudo text not null,
  rejoint_le timestamptz not null default now(),
  vu_le timestamptz not null default now(),
  pret boolean not null default false,
  auto boolean not null default false,            -- en pause : le serveur fait parole ou se couche à sa place
  parties int not null default 0,
  victoires int not null default 0,
  primary key (salon, joueur)
);
alter table public.pk_salons enable row level security;
alter table public.pk_membres enable row level security;
revoke all on public.pk_salons, public.pk_membres from public, anon, authenticated;

-- Les deux listes de jeux admis gagnent « poker », sans rien perdre de ce qu'elles contiennent.
do $$
declare v record; v_jeux text;
begin
  for v in select c.conname, c.conrelid::regclass::text as tab, pg_catalog.pg_get_constraintdef(c.oid) as def from pg_catalog.pg_constraint c where c.conname in ('amis_invitations_jeu_check', 'conv_messages_jeu_check') loop
    select string_agg(distinct quote_literal(m[1]), ', ') into v_jeux from regexp_matches(v.def || '''poker''', '''([a-z0-9_]+)''', 'g') m;
    execute format('alter table public.%I drop constraint %I', replace(v.tab, 'public.', ''), v.conname);
    execute format('alter table public.%I add constraint %I check (jeu in (%s))', replace(v.tab, 'public.', ''), v.conname, v_jeux);
  end loop;
end $$;

-- L'état d'une partie (E dans poker.js). Les tableaux commencent à 1 : le siège j est à la place j + 1. « evts » : ce qui
-- vient de se passer, vidé quand il est rangé au journal.
do $$ begin
  if to_regtype('public._pk_jeu') is null then
    create type public._pk_jeu as (nb int, vitesse text, humains boolean[], graine bigint, n int, main int, donneur int, niveau int, petite int, grosse int, etape int,
      jetons int[], c1 int[], c2 int[], reserve int[], tableau int[], mises int[], engage int[], couche boolean[], agi boolean[], tour int, haute int, relance int, relances int,
      montrees int[], quitte boolean[], places int[], dernier jsonb, champion int, evts jsonb);
  end if;
end $$;

-- =====================================================================================================================
-- Les règles (mêmes noms que dans poker.js)
-- =====================================================================================================================
create or replace function public._pk_force(c int) returns int language sql immutable set search_path to '' as $$ select case when c % 13 = 0 then 14 else c % 13 + 1 end $$;
create or replace function public._pk_vitesse(v text, p_mains boolean) returns int language sql immutable set search_path to '' as $$
  select case when p_mains then case v when 'rapide' then 4 when 'longue' then 10 else 6 end else case v when 'rapide' then 1000 when 'longue' then 5000 else 2000 end end $$;
create or replace function public._pk_melanger() returns int[] language sql volatile set search_path to '' as $$ select array_agg(c order by md5(gen_random_uuid()::text || c)) from generate_series(0, 51) c $$;
-- Hauteur d'une quinte dans une liste de hauteurs présentes (a[2..14] > 0), 0 sinon.
create or replace function public._pk_quinte(a int[]) returns int
language plpgsql immutable set search_path to '' as $$
declare h int; k int;
begin
  for h in reverse 14..5 loop
    k := 0;
    while k < 5 and a[case when h - k = 1 then 14 else h - k end] > 0 loop k := k + 1; end loop;
    if k = 5 then return h; end if;
  end loop;
  return 0;
end $$;
create or replace function public._pk_coder(p_cat int, h int[]) returns int
language sql immutable set search_path to '' as $$ select ((((p_cat * 16 + coalesce(h[1], 0)) * 16 + coalesce(h[2], 0)) * 16 + coalesce(h[3], 0)) * 16 + coalesce(h[4], 0)) * 16 + coalesce(h[5], 0) $$;
create or replace function public._pk_score(l int[]) returns int
language plpgsql immutable set search_path to '' as $$
declare nb int[] := array_fill(0, array[14]); cs int[] := array[0, 0, 0, 0]; fl int[]; c int; v int; f int := 0; h int; q int[] := '{}'; t int[] := '{}'; p int[] := '{}'; u int[] := '{}'; r int[] := '{}';
begin
  foreach c in array l loop v := public._pk_force(c); nb[v] := nb[v] + 1; cs[c / 13 + 1] := cs[c / 13 + 1] + 1; end loop;
  for v in 1..4 loop if cs[v] >= 5 then f := v; end if; end loop;
  if f > 0 then
    fl := array_fill(0, array[14]);
    foreach c in array l loop if c / 13 + 1 = f then fl[public._pk_force(c)] := 1; end if; end loop;
    h := public._pk_quinte(fl); if h > 0 then return public._pk_coder(8, array[h]); end if;
  end if;
  for v in reverse 14..2 loop
    if nb[v] >= 4 then q := q || v; end if; if nb[v] >= 3 then t := t || v; end if; if nb[v] >= 2 then p := p || v; end if; if nb[v] > 0 then u := u || v; end if;
  end loop;
  if cardinality(q) > 0 then return public._pk_coder(7, q[1] || (array_remove(u, q[1]))[1:1]); end if;
  if cardinality(t) > 0 and cardinality(p) > 1 then return public._pk_coder(6, t[1] || (array_remove(p, t[1]))[1:1]); end if;
  if f > 0 then for v in reverse 14..2 loop if fl[v] > 0 then r := r || v; end if; end loop; return public._pk_coder(5, r[1:5]); end if;
  h := public._pk_quinte(nb); if h > 0 then return public._pk_coder(4, array[h]); end if;
  if cardinality(t) > 0 then return public._pk_coder(3, t[1] || (array_remove(u, t[1]))[1:2]); end if;
  if cardinality(p) >= 2 then return public._pk_coder(2, p[1:2] || (array_remove(array_remove(u, p[1]), p[2]))[1:1]); end if;
  if cardinality(p) = 1 then return public._pk_coder(1, p[1] || (array_remove(u, p[1]))[1:3]); end if;
  return public._pk_coder(0, u[1:5]);
end $$;

create or replace function public._pk_vivant(e public._pk_jeu, j int) returns boolean language sql immutable set search_path to '' as $$ select e.jetons[j + 1] > 0 and not e.quitte[j + 1] $$;
create or replace function public._pk_parle(e public._pk_jeu, j int) returns boolean language sql immutable set search_path to '' as $$ select not e.couche[j + 1] and e.jetons[j + 1] > 0 $$;
create or replace function public._pk_pot(e public._pk_jeu) returns int language sql immutable set search_path to '' as $$ select coalesce(sum(x), 0)::int from unnest(e.engage) x $$;
create or replace function public._pk_noter(e public._pk_jeu, p_evt jsonb) returns public._pk_jeu
language plpgsql immutable set search_path to '' as $$ begin e.n := e.n + 1; e.evts := coalesce(e.evts, '[]'::jsonb) || jsonb_build_array(p_evt || jsonb_build_object('n', e.n)); return e; end $$;
create or replace function public._pk_payer(e public._pk_jeu, j int, m int) returns public._pk_jeu
language plpgsql immutable set search_path to '' as $$
declare x int := least(m, e.jetons[j + 1]);
begin e.jetons[j + 1] := e.jetons[j + 1] - x; e.mises[j + 1] := e.mises[j + 1] + x; e.engage[j + 1] := e.engage[j + 1] + x; return e; end $$;
-- Les cartes de tous, une paire par siège (null : pas de cartes).
create or replace function public._pk_mains(e public._pk_jeu) returns jsonb language sql immutable set search_path to '' as $$
  select jsonb_agg(case when e.c1[k] is not null then jsonb_build_array(e.c1[k], e.c2[k]) end order by k) from generate_series(1, e.nb) k $$;

create or replace function public._pk_nouvelle(p_nb int, p_vitesse text, p_humains boolean[], p_graine bigint, p_donneur int) returns public._pk_jeu
language plpgsql immutable set search_path to '' as $$
declare e public._pk_jeu; z int[] := array_fill(0, array[p_nb]);
begin
  e.nb := p_nb; e.vitesse := p_vitesse; e.humains := p_humains; e.graine := p_graine; e.n := 0; e.main := 0; e.donneur := p_donneur; e.niveau := 0; e.petite := 0; e.grosse := 0; e.etape := 4;
  e.jetons := array_fill(public._pk_vitesse(p_vitesse, false), array[p_nb]); e.c1 := array_fill(null::int, array[p_nb]); e.c2 := e.c1; e.reserve := '{}'; e.tableau := '{}'; e.mises := z; e.engage := z;
  e.couche := array_fill(true, array[p_nb]); e.agi := array_fill(false, array[p_nb]); e.tour := -1; e.haute := 0; e.relance := 0; e.relances := 0; e.montrees := '{}'; e.quitte := e.agi; e.places := z; e.evts := '[]'::jsonb;
  return e;
end $$;

-- Ceux qui n'ont plus de jetons sont classés ; puis la fin de la partie, s'il ne reste qu'un joueur ou que des robots.
create or replace function public._pk_sortir(e public._pk_jeu) returns public._pk_jeu
language plpgsql immutable set search_path to '' as $$
declare v_la int; v record; v_humain boolean; v_sorties int[]; k int := 0;
begin
  select count(*), coalesce(bool_or(e.humains[j + 1]), false) into v_la, v_humain from generate_series(0, e.nb - 1) j where public._pk_vivant(e, j);
  select coalesce(array_agg(j), '{}') into v_sorties from generate_series(0, e.nb - 1) j where not public._pk_vivant(e, j) and e.places[j + 1] = 0;
  for v in select j, v_la + 1 + (select count(*) from unnest(v_sorties) x where e.engage[x + 1] > e.engage[j + 1])::int as p from unnest(v_sorties) j order by j loop
    e.places[v.j + 1] := v.p; e := public._pk_noter(e, jsonb_build_object('t', 'sortie', 'j', v.j, 'place', v.p));
  end loop;
  if v_la > 1 and v_humain then return e; end if;
  for v in select j from generate_series(0, e.nb - 1) j where public._pk_vivant(e, j) order by e.jetons[j + 1] desc, j loop
    k := k + 1; e.places[v.j + 1] := k; if k = 1 then e.champion := v.j; end if;
  end loop;
  if e.champion is null then select j into e.champion from generate_series(0, e.nb - 1) j order by e.places[j + 1], j limit 1; end if;
  e.places[e.champion + 1] := 1;
  return public._pk_noter(e, jsonb_build_object('t', 'fin', 'champion', e.champion, 'places', to_jsonb(e.places)));
end $$;
-- Ce que personne n'a suivi revient à son joueur.
create or replace function public._pk_rendre(e public._pk_jeu) returns public._pk_jeu
language plpgsql immutable set search_path to '' as $$
declare v_j int; m int;
begin
  select j into v_j from generate_series(0, e.nb - 1) j where not e.couche[j + 1] order by e.engage[j + 1] desc, j limit 1;
  select e.engage[v_j + 1] - max(e.engage[j + 1]) into m from generate_series(0, e.nb - 1) j where j <> v_j;
  if m > 0 then
    e.engage[v_j + 1] := e.engage[v_j + 1] - m; e.mises[v_j + 1] := greatest(0, e.mises[v_j + 1] - m); e.jetons[v_j + 1] := e.jetons[v_j + 1] + m;
    e := public._pk_noter(e, jsonb_build_object('t', 'rendu', 'j', v_j, 'm', m));
  end if;
  return e;
end $$;
create or replace function public._pk_montrer(e public._pk_jeu) returns public._pk_jeu
language plpgsql immutable set search_path to '' as $$
begin
  if cardinality(e.montrees) > 0 then return e; end if;
  select array_agg(j order by j) into e.montrees from generate_series(0, e.nb - 1) j where not e.couche[j + 1];
  return public._pk_noter(e, jsonb_build_object('t', 'abattage', 'mains', (select jsonb_agg(case when not e.couche[k] then jsonb_build_array(e.c1[k], e.c2[k]) end order by k) from generate_series(1, e.nb) k)));
end $$;
create or replace function public._pk_conclure(e public._pk_jeu) returns public._pk_jeu
language plpgsql immutable set search_path to '' as $$
declare v_seul boolean; pts int[]; niv int[]; v_bas int := 0; h int; k int; m int; v_max int; g int[]; d int; j int; v_part int; v_reste int; x int; parts int[]; l jsonb := '[]'::jsonb;
begin
  if cardinality(e.montrees) = 0 then e := public._pk_rendre(e); end if;
  v_seul := cardinality(e.montrees) = 0;
  select array_agg(case when not v_seul and not e.couche[i] then public._pk_score(array[e.c1[i], e.c2[i]] || e.tableau) end order by i) into pts from generate_series(1, e.nb) i;
  select array_agg(distinct e.engage[i] order by e.engage[i]) into niv from generate_series(1, e.nb) i where not e.couche[i];
  for k in 1..cardinality(niv) loop
    h := niv[k];
    select sum(case when k = cardinality(niv) then greatest(0, y - v_bas) else least(y, h) - least(y, v_bas) end) into m from unnest(e.engage) y;
    v_bas := h; continue when m <= 0;
    select max(pts[i]) into v_max from generate_series(1, e.nb) i where not e.couche[i] and e.engage[i] >= h;
    g := '{}'; d := e.donneur;
    for i in 1..e.nb loop d := (d + 1) % e.nb; if not e.couche[d + 1] and e.engage[d + 1] >= h and (v_seul or pts[d + 1] = v_max) then g := g || d; end if; end loop;
    v_part := m / cardinality(g) / 10 * 10; v_reste := m - v_part * cardinality(g); parts := '{}';
    foreach j in array g loop x := v_part + least(10, v_reste); v_reste := v_reste - (x - v_part); e.jetons[j + 1] := e.jetons[j + 1] + x; parts := parts || x; end loop;
    l := l || jsonb_build_array(jsonb_build_object('m', m, 'g', to_jsonb(g), 'parts', to_jsonb(parts)));
  end loop;
  e.etape := 4; e.tour := -1; e.dernier := jsonb_build_object('pots', l, 'points', to_jsonb(pts), 'seul', v_seul);
  return public._pk_sortir(public._pk_noter(e, jsonb_build_object('t', 'gain') || e.dernier));
end $$;
create or replace function public._pk_rue(e public._pk_jeu) returns public._pk_jeu
language plpgsql immutable set search_path to '' as $$
declare k int := case when e.etape = 0 then 3 else 1 end; v int[] := e.reserve[1:k];
begin
  e.reserve := e.reserve[k + 1:]; e.etape := e.etape + 1; e.tableau := e.tableau || v;
  e.mises := array_fill(0, array[e.nb]); e.agi := array_fill(false, array[e.nb]); e.haute := 0; e.relance := e.grosse; e.relances := 0;
  return public._pk_noter(e, jsonb_build_object('t', 'rue', 'etape', e.etape, 'cartes', to_jsonb(v), 'pot', public._pk_pot(e)));
end $$;
-- À qui de parler, en partant du siège p_depart ? Sinon les cartes suivantes, ou la fin de la main.
create or replace function public._pk_suite(e public._pk_jeu, p_depart int) returns public._pk_jeu
language plpgsql immutable set search_path to '' as $$
declare v_la int; v_actifs int; v_un int; v_depart int := p_depart; v_ferme boolean; j int;
begin
  loop
    select count(*), count(*) filter (where e.jetons[i + 1] > 0), min(i) filter (where e.jetons[i + 1] > 0) into v_la, v_actifs, v_un from generate_series(0, e.nb - 1) i where not e.couche[i + 1];
    if v_la = 1 then return public._pk_conclure(e); end if;
    v_ferme := v_actifs = 1 and e.mises[v_un + 1] >= (select max(e.mises[i + 1]) from generate_series(0, e.nb - 1) i where not e.couche[i + 1] and i <> v_un);
    if not v_ferme then
      for k in 0..e.nb - 1 loop
        j := (v_depart + k) % e.nb;
        if public._pk_parle(e, j) and (not e.agi[j + 1] or e.mises[j + 1] < e.haute) then e.tour := j; return e; end if;
      end loop;
    end if;
    if v_actifs < 2 or e.etape = 3 then
      e := public._pk_montrer(public._pk_rendre(e));
      while e.etape < 3 loop e := public._pk_rue(e); end loop;
      return public._pk_conclure(e);
    end if;
    e := public._pk_rue(e); v_depart := e.donneur + 1;
  end loop;
end $$;
create or replace function public._pk_distribuer(e public._pk_jeu, p int[]) returns public._pk_jeu
language plpgsql immutable set search_path to '' as $$
declare v_l int; ordre int[] := '{}'; d int; v_avant int := e.niveau; pb int; gb int; mp int; mg int; b int[][] := '{{10,20},{20,40},{30,60},{50,100},{80,160},{120,240},{200,400},{300,600},{500,1000},{800,1600},{1200,2400},{2000,4000}}';
begin
  select count(*) into v_l from generate_series(0, e.nb - 1) j where public._pk_vivant(e, j);
  if e.etape <> 4 or e.champion is not null or v_l < 2 then return null; end if;
  e.main := e.main + 1; e.niveau := least(11, (e.main - 1) / public._pk_vitesse(e.vitesse, true)); e.petite := b[e.niveau + 1][1]; e.grosse := b[e.niveau + 1][2];
  if e.main > 1 then e.donneur := (e.donneur + 1) % e.nb; end if;
  while not public._pk_vivant(e, e.donneur) loop e.donneur := (e.donneur + 1) % e.nb; end loop;
  d := e.donneur;
  for k in 1..e.nb loop d := (d + 1) % e.nb; if public._pk_vivant(e, d) then ordre := ordre || d; end if; end loop;
  e.c1 := array_fill(null::int, array[e.nb]); e.c2 := e.c1; e.couche := array_fill(true, array[e.nb]);
  for k in 1..v_l loop d := ordre[k]; e.couche[d + 1] := false; e.c1[d + 1] := p[k]; e.c2[d + 1] := p[k + v_l]; end loop;
  e.reserve := p[2 * v_l + 1 : 2 * v_l + 5]; e.tableau := '{}'; e.montrees := '{}'; e.dernier := null;
  e.mises := array_fill(0, array[e.nb]); e.engage := e.mises; e.agi := array_fill(false, array[e.nb]); e.etape := 0; e.relances := 0;
  if v_l = 2 then pb := e.donneur; gb := ordre[1]; else pb := ordre[1]; gb := ordre[2]; end if;
  e := public._pk_payer(public._pk_payer(e, pb, e.petite), gb, e.grosse); mp := e.mises[pb + 1]; mg := e.mises[gb + 1];
  e.haute := e.grosse; e.relance := e.grosse;
  e := public._pk_noter(e, jsonb_build_object('t', 'donne', 'main', e.main, 'donneur', e.donneur, 'petite', e.petite, 'grosse', e.grosse, 'monte', e.niveau > v_avant, 'blindes', jsonb_build_array(jsonb_build_array(pb, mp), jsonb_build_array(gb, mg)), 'mains', public._pk_mains(e)));
  return public._pk_suite(e, gb + 1);
end $$;
-- Ce que peut faire le joueur du tour : [jetons pour suivre, relance minimale (total de sa mise, 0 : interdite), relance maximale].
create or replace function public._pk_choix(e public._pk_jeu) returns int[]
language sql immutable set search_path to '' as $$
  select array[least(e.jetons[e.tour + 1], greatest(0, x.manque)), case when x.ok then least(x.tout, e.haute + e.relance) else 0 end, x.tout]
  from (select e.haute - e.mises[e.tour + 1] as manque, e.mises[e.tour + 1] + e.jetons[e.tour + 1] as tout,
    e.jetons[e.tour + 1] > e.haute - e.mises[e.tour + 1] and (not e.agi[e.tour + 1] or e.haute - e.mises[e.tour + 1] >= e.relance)
      and exists (select 1 from generate_series(0, e.nb - 1) j where j <> e.tour and public._pk_parle(e, j)) as ok) x
$$;
-- Un geste du joueur du tour ; null s'il n'est pas permis.
create or replace function public._pk_agir(e public._pk_jeu, a text, m int) returns public._pk_jeu
language plpgsql immutable set search_path to '' as $$
declare j int := e.tour; c int[]; v_mis int := 0; v_quoi text := a;
begin
  if e.etape = 4 or j < 0 then return null; end if;
  c := public._pk_choix(e);
  if a = 'coucher' then e.couche[j + 1] := true;
  elsif a = 'parole' and c[1] = 0 then null;
  elsif a = 'suivre' and c[1] > 0 then v_mis := c[1]; e := public._pk_payer(e, j, v_mis);
  elsif a = 'relancer' and c[2] > 0 and m between c[2] and c[3] and (m = c[3] or m % 10 = 0) then
    if e.haute = 0 then v_quoi := 'miser'; end if;
    v_mis := m - e.mises[j + 1]; e := public._pk_payer(e, j, v_mis);
    if m - e.haute >= e.relance then e.relance := m - e.haute; end if;
    e.haute := m; e.relances := e.relances + 1;
  else return null; end if;
  e.agi[j + 1] := true;
  e := public._pk_noter(e, jsonb_build_object('t', 'mise', 'j', j, 'a', v_quoi, 'm', v_mis, 'total', e.mises[j + 1], 'tapis', a <> 'coucher' and e.jetons[j + 1] = 0));
  return public._pk_suite(e, j + 1);
end $$;
create or replace function public._pk_quitter(e public._pk_jeu, j int) returns public._pk_jeu
language plpgsql immutable set search_path to '' as $$
declare v_dedans boolean := e.etape < 4 and not e.couche[j + 1];
begin
  if e.champion is not null or e.quitte[j + 1] or e.places[j + 1] > 0 then return null; end if;
  e.quitte[j + 1] := true; e.jetons[j + 1] := 0; e.couche[j + 1] := true;
  e := public._pk_noter(e, jsonb_build_object('t', 'quitte', 'j', j));
  if e.etape = 4 then return public._pk_sortir(e); elsif v_dedans then return public._pk_suite(e, e.tour); end if;
  return e;
end $$;

-- ---------- Les robots ----------
create or replace function public._pk_de100(e public._pk_jeu, k int) returns int
language sql immutable set search_path to '' as $$ select ((((e.graine + 7919::bigint * e.n + 104729 * k) % 2147483647) * 48271 % 2147483647) * 48271 % 2147483647 % 100)::int $$;
create or replace function public._pk_jauge(e public._pk_jeu, j int) returns int
language plpgsql immutable set search_path to '' as $$
declare m int[] := array[e.c1[j + 1], e.c2[j + 1]]; t int[] := e.tableau; a int := greatest(public._pk_force(m[1]), public._pk_force(m[2])); b int := least(public._pk_force(m[1]), public._pk_force(m[2]));
  s int; cat int; st int; ct int; h1 int; ft int[]; haut int; f int; fc int; mx int; v_deux int; v_bonus int := 0; pres int[]; v_sorties int := 0; mc int; nt int := cardinality(e.tableau);
begin
  if nt = 0 then return case when a = b then 50 + (a - 2) * 35 / 12 else 22 + 2 * a + b + case when m[1] / 13 = m[2] / 13 then 3 else 0 end + case a - b when 1 then 2 when 2 then 1 else 0 end end; end if;
  s := public._pk_score(m || t); cat := s / 1048576; st := public._pk_score(t); ct := st / 1048576; h1 := s / 65536 % 16;
  select array_agg(public._pk_force(x) order by public._pk_force(x) desc) into ft from unnest(t) x; haut := ft[1];
  if s = st and nt = 5 then f := 18;
  elsif cat >= 6 then f := 97;
  elsif cat = 5 then
    select x / 13 into fc from unnest(m || t) x group by x / 13 having count(*) >= 5;
    select coalesce(max(public._pk_force(x)), 0) into mx from unnest(m) x where x / 13 = fc;
    f := case when (select count(*) from unnest(t) x where x / 13 = fc) >= 4 then 60 + 2 * mx else 90 end;
  elsif cat = 4 then f := 87;
  elsif cat = 3 then f := case when ct = 3 then 34 + a else 84 end;
  elsif cat = 2 then f := case when ct = 2 then 28 + a when ct = 1 then case when h1 = haut or (a = b and a > haut) then 66 else 56 end else 78 end;
  elsif cat = 1 then f := case when ct = 1 then 20 + a when a = b then case when a > haut then 74 when a > ft[2] then 56 else 48 end when h1 = haut then 60 + case when a = h1 then b else a end / 2 when h1 > ft[nt] then 52 else 46 end;
  else f := 10 + a; end if;
  if nt < 5 and cat < 4 then
    v_deux := case when nt = 3 then 2 else 1 end;
    if exists (select 1 from unnest(m || t) x group by x / 13 having count(*) = 4 and (m[1] / 13 = x / 13 or m[2] / 13 = x / 13)) then v_bonus := v_bonus + 8 * v_deux; end if;
    pres := array_fill(0, array[14]); foreach mx in array m || t loop pres[public._pk_force(mx)] := 1; end loop;
    for v in 2..14 loop if pres[v] = 0 then pres[v] := 1; if public._pk_quinte(pres) > 0 then v_sorties := v_sorties + 1; end if; pres[v] := 0; end if; end loop;
    v_bonus := v_bonus + case when v_sorties >= 2 then 6 * v_deux when v_sorties = 1 then 3 * v_deux else 0 end; f := least(92, f + v_bonus);
  end if;
  if cat < 5 then select max(q) into mc from (select count(*) as q from unnest(t) x group by x / 13) y; if mc >= 4 then f := f - 20; elsif mc = 3 then f := f - 6; end if; end if;
  return greatest(2, f);
end $$;
create or replace function public._pk_pari(e public._pk_jeu, c int[], p_pot int, p_part int) returns jsonb
language plpgsql immutable set search_path to '' as $$
declare m int := greatest(c[2], (e.haute + (p_pot + c[1]) * p_part / 100) / 10 * 10);
begin if m * 5 >= c[3] * 3 then m := c[3]; end if; return jsonb_build_object('a', 'relancer', 'm', least(m, c[3])); end $$;
create or replace function public._pk_decider(e public._pk_jeu, niv int) returns jsonb
language plpgsql immutable set search_path to '' as $$
declare j int := e.tour; c int[] := public._pk_choix(e); v_contre int; f int := public._pk_jauge(e, e.tour); v_pot int := public._pk_pot(e); r int := public._pk_de100(e, 1); r2 int := public._pk_de100(e, 2); v_bruit int := (array[16, 7, 3])[niv + 1];
  p int; rel boolean; v_cote int; v_poids int; v_besoin int;
begin
  select count(*) into v_contre from generate_series(0, e.nb - 1) x where x <> j and not e.couche[x + 1];
  p := f; for k in 2..v_contre loop p := p * (f + 150) / 250; end loop;
  p := greatest(1, least(99, p + r2 * (2 * v_bruit + 1) / 100 - v_bruit));
  rel := c[2] > 0 and e.relances < case when e.etape = 0 then 3 else 2 end + case when p >= 85 then 2 else 0 end;
  if c[1] = 0 then
    if rel and p >= (array[70, 62, 58])[niv + 1] and r < (array[55, 72, 82])[niv + 1] then return public._pk_pari(e, c, v_pot, case when p >= 80 then 70 else 50 end); end if;
    if rel and e.etape > 0 and p < 45 and r < (array[2, 7, 13])[niv + 1] and v_contre <= 2 then return public._pk_pari(e, c, v_pot, 55); end if;
    return '{"a":"parole","m":0}';
  end if;
  v_cote := 100 * c[1] / (v_pot + c[1]);
  if c[3] <= 8 * e.grosse and e.etape = 0 then
    if c[2] > 0 and p >= 54 then return jsonb_build_object('a', 'relancer', 'm', c[3]); end if;
    return case when p >= greatest(46, v_cote + 4) then '{"a":"suivre","m":0}'::jsonb else '{"a":"coucher","m":0}'::jsonb end;
  end if;
  v_poids := 100 * c[1] / (c[1] + e.jetons[j + 1] + 1);
  v_besoin := v_cote + (array[2, 6, 7])[niv + 1] + case when v_poids >= 60 then (array[8, 18, 22])[niv + 1] when v_poids >= 25 then (array[4, 10, 12])[niv + 1] when v_poids >= 10 then (array[0, 4, 5])[niv + 1] else 0 end + case when e.relances >= 2 then (array[0, 4, 6])[niv + 1] else 0 end;
  if rel and p >= (array[80, 73, 70])[niv + 1] and r < (array[45, 65, 75])[niv + 1] then return public._pk_pari(e, c, v_pot, case when p >= 85 then 85 else 65 end); end if;
  if rel and niv = 2 and e.etape > 0 and e.relances < 2 and v_contre = 1 and p < v_besoin and v_poids < 15 and r < 7 then return public._pk_pari(e, c, v_pot, 75); end if;
  return case when p >= v_besoin then '{"a":"suivre","m":0}'::jsonb else '{"a":"coucher","m":0}'::jsonb end;
end $$;

-- Temps que mettent les téléphones à montrer des évènements, en millisecondes (RYTHME et duree dans poker.js) ; « r » : le
-- temps que le robot fait semblant de réfléchir.
create or replace function public._pk_duree(p_evts jsonb) returns int
language sql immutable set search_path to '' as $$
  select coalesce(sum(coalesce((v ->> 'r')::int, 0) + case v ->> 't' when 'donne' then 1500 when 'mise' then case when (v ->> 'tapis')::boolean then 1500 when v ->> 'a' in ('coucher', 'parole') then 450 else 650 end
    when 'rue' then 1150 when 'rendu' then 500 when 'abattage' then 1100 when 'gain' then 1900 when 'sortie' then 700 when 'quitte' then 700 else 600 end), 0)::int from jsonb_array_elements(p_evts) v
$$;
-- Ce que le siège p_siege a le droit de voir de la partie (-1 : un spectateur), et d'un évènement.
create or replace function public._pk_vue_jeu(e public._pk_jeu, p_siege int) returns jsonb
language sql immutable set search_path to '' as $$
  select to_jsonb(e) - 'c1' - 'c2' - 'reserve' - 'graine' - 'evts' || jsonb_build_object('moi', p_siege, 'cartes',
    (select jsonb_agg(case when e.c1[k] is not null and (k - 1 = p_siege or k - 1 = any(e.montrees)) then jsonb_build_array(e.c1[k], e.c2[k]) end order by k) from generate_series(1, e.nb) k))
$$;
create or replace function public._pk_vue_evt(v jsonb, p_siege int) returns jsonb
language sql immutable set search_path to '' as $$
  select case when v ->> 't' <> 'donne' then v else v || jsonb_build_object('mains', (select jsonb_agg(case when x.o - 1 = p_siege or jsonb_typeof(x.c) = 'null' then x.c else '0'::jsonb end order by x.o) from jsonb_array_elements(v -> 'mains') with ordinality x(c, o))) end
$$;

-- =====================================================================================================================
-- La table
-- =====================================================================================================================
create or replace function public._pk_vue(p_code text, p_joueur text, p_vu int default 0) returns jsonb
language plpgsql stable set search_path to '' as $$
declare s public.pk_salons; e public._pk_jeu; v_membre boolean; v_siege int := -1; v_partie jsonb := null; v_reste int;
begin
  select * into s from public.pk_salons where code = p_code;
  if not found then return jsonb_build_object('existe', false); end if;
  v_membre := exists (select 1 from public.pk_membres where salon = s.code and joueur = p_joueur);
  if s.etat is not null and v_membre then
    e := jsonb_populate_record(null::public._pk_jeu, s.etat);
    select coalesce(min(x.o - 1), -1)::int into v_siege from jsonb_array_elements(s.sieges) with ordinality x(v, o) where x.v ->> 'joueur' = p_joueur;
    v_reste := extract(epoch from (case when e.etape = 4 then s.suite_le else s.tour_le + interval '30 seconds' end) - now()) * 1000;
    v_partie := jsonb_build_object('numero', s.partie, 'finie', e.champion is not null, 'etat', public._pk_vue_jeu(e, v_siege), 'reste_ms', case when e.champion is null then greatest(0, v_reste) end,
      'journal', (select coalesce(jsonb_agg(public._pk_vue_evt(x.v, v_siege) order by x.o), '[]'::jsonb) from jsonb_array_elements(s.journal) with ordinality x(v, o) where coalesce(p_vu, 0) > 0 and (x.v ->> 'n')::int > p_vu),
      'sieges', (select jsonb_agg(jsonb_build_object('pseudo', coalesce(m.pseudo, x.v ->> 'pseudo'), 'bot', (x.v ->> 'bot')::boolean, 'moi', x.o - 1 = v_siege, 'avatar', a.avatar,
          'en_ligne', (x.v ->> 'bot')::boolean or coalesce(m.vu_le > now() - interval '12 seconds', false), 'auto', coalesce(m.auto, false)) order by x.o)
        from jsonb_array_elements(s.sieges) with ordinality x(v, o) left join public.pk_membres m on m.salon = s.code and m.joueur = x.v ->> 'joueur' left join public.amis_profils a on a.joueur = m.joueur));
  end if;
  return jsonb_build_object('existe', true, 'code', s.code, 'nom', s.nom, 'ouvert', s.expire_le > now(), 'max_membres', s.max_membres, 'membre', v_membre, 'hote', s.hote = p_joueur,
    'en_cours', s.etat is not null and jsonb_typeof(s.etat -> 'champion') = 'null', 'reglages', jsonb_build_object('robots', s.robots, 'vitesse', s.vitesse, 'force', s.force),
    'membres', (select jsonb_agg(jsonb_build_object('pseudo', m.pseudo, 'moi', m.joueur = p_joueur, 'hote', m.joueur = s.hote, 'en_ligne', m.vu_le > now() - interval '12 seconds', 'avatar', a.avatar, 'pret', m.pret,
        'parties', m.parties, 'victoires', m.victoires) order by m.rejoint_le, m.pseudo) from public.pk_membres m left join public.amis_profils a on a.joueur = m.joueur where m.salon = s.code),
    'partie', v_partie, 'revanche', public._rv_vue('poker', s.code, p_joueur));
end $$;

-- Fait jouer les robots et les joueurs en pause, range les évènements et règle les horloges.
create or replace function public._pk_ranger(p_code text, p_e public._pk_jeu) returns void
language plpgsql set search_path to '' as $$
declare s public.pk_salons; e public._pk_jeu := p_e; f public._pk_jeu; g jsonb; v_bot boolean; v_n int; v_ms int; k int := 0; v_fin boolean;
begin
  select * into s from public.pk_salons where code = p_code;
  while e.etape < 4 and k < 300 loop
    k := k + 1; v_bot := (s.sieges -> e.tour ->> 'bot')::boolean;
    if not v_bot and exists (select 1 from public.pk_membres where salon = p_code and joueur = s.sieges -> e.tour ->> 'joueur' and not auto) then exit; end if;
    g := case when v_bot then public._pk_decider(e, s.force) when (public._pk_choix(e))[1] > 0 then '{"a":"coucher","m":0}'::jsonb else '{"a":"parole","m":0}'::jsonb end;
    v_n := jsonb_array_length(e.evts); v_ms := case when v_bot then 500 + 9 * public._pk_de100(e, 3) else 300 end;
    f := public._pk_agir(e, g ->> 'a', (g ->> 'm')::int); if f.nb is null then f := public._pk_agir(e, 'coucher', 0); end if;
    e := f; e.evts := jsonb_set(e.evts, array[v_n::text, 'r'], to_jsonb(v_ms));
  end loop;
  v_ms := public._pk_duree(e.evts); v_fin := e.champion is not null;
  update public.pk_salons set etat = to_jsonb(e) - 'evts', tour_le = now() + make_interval(secs => v_ms / 1000.0), expire_le = now() + interval '30 days', finies = finies + v_fin::int,
    suite_le = case when e.etape = 4 and not v_fin then now() + make_interval(secs => (v_ms + case when (e.dernier ->> 'seul')::boolean then 1500 else 5000 end) / 1000.0) end,
    journal = (select coalesce(jsonb_agg(x.v order by x.o), '[]'::jsonb) from (select t.v, t.o from jsonb_array_elements(s.journal || e.evts) with ordinality t(v, o) order by t.o desc limit 90) x)
    where code = p_code;
  if v_fin then
    update public.pk_membres m set parties = parties + 1, victoires = victoires + (m.joueur = coalesce(s.sieges -> e.champion ->> 'joueur', ''))::int
      where m.salon = p_code and exists (select 1 from jsonb_array_elements(s.sieges) x where x ->> 'joueur' = m.joueur);
    update public.pk_membres set pret = false, auto = false where salon = p_code;
  end if;
end $$;
-- Assez de monde pour jouer ? Les joueurs présents, plus les robots demandés par l'hôte.
create or replace function public._pk_assez(p_code text) returns boolean
language sql stable set search_path to '' as $$
  select count(m.joueur) > 0 and count(m.joueur) + max(s.robots) >= 2 from public.pk_salons s left join public.pk_membres m on m.salon = s.code and m.vu_le > now() - interval '12 seconds' where s.code = p_code
$$;
create or replace function public._pk_partie(p_code text) returns boolean
language plpgsql set search_path to '' as $$
declare v_sieges jsonb; v_nb int; e public._pk_jeu;
begin
  if not public._pk_assez(p_code) then return false; end if;
  -- Les places sont tirées au sort ; les robots portent des prénoms que personne n'a déjà à la table.
  select jsonb_agg(x.v order by x.h desc, random()), count(*) into v_sieges, v_nb from (
    select y.v, 0 as h from (
      (select jsonb_build_object('bot', false, 'pseudo', pseudo, 'joueur', joueur) as v, 1 as o from public.pk_membres where salon = p_code and vu_le > now() - interval '12 seconds')
      union all
      (select jsonb_build_object('bot', true, 'pseudo', n), 2 from unnest(array['Lola', 'Hugo', 'Stella', 'Marius', 'Nina', 'Oscar', 'Rita', 'Félix', 'Gina', 'Victor', 'Zoé', 'Basile']) n
        where not exists (select 1 from public.pk_membres where salon = p_code and lower(pseudo) = lower(n)) order by random() limit (select robots from public.pk_salons where code = p_code))
    ) y order by y.o limit 6) x;
  e := public._pk_nouvelle(v_nb, (select vitesse from public.pk_salons where code = p_code), (select array_agg(not (x.v ->> 'bot')::boolean order by x.o) from jsonb_array_elements(v_sieges) with ordinality x(v, o)),
    1 + floor(random() * 2147483645)::bigint, floor(random() * v_nb)::int);
  -- Le numéro des évènements ne revient jamais en arrière d'une partie à l'autre : les téléphones s'en servent pour savoir où ils en sont.
  select coalesce((etat ->> 'n')::int, 0) into e.n from public.pk_salons where code = p_code;
  update public.pk_membres set pret = false, auto = false where salon = p_code;
  update public.pk_salons set partie = partie + 1, sieges = v_sieges, journal = '[]'::jsonb where code = p_code;
  perform public._pk_ranger(p_code, public._pk_distribuer(e, public._pk_melanger()));
  return true;
end $$;
-- Faut-il faire avancer la table maintenant ?
create or replace function public._pk_du(s public.pk_salons) returns boolean
language sql stable set search_path to '' as $$
  select case when s.etat is null then public._pk_assez(s.code) and (select bool_and(pret) from public.pk_membres where salon = s.code and vu_le > now() - interval '12 seconds')
    when jsonb_typeof(s.etat -> 'champion') <> 'null' then false when (s.etat ->> 'etape')::int = 4 then s.suite_le <= now() else s.tour_le + interval '31 seconds' <= now() end
$$;
create or replace function public._pk_avancer(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.pk_salons; e public._pk_jeu;
begin
  select * into s from public.pk_salons where code = p_code for update;
  if not found or s.expire_le <= now() or not public._pk_du(s) then return; end if;
  if s.etat is null then perform public._pk_partie(p_code); return; end if;
  e := jsonb_populate_record(null::public._pk_jeu, s.etat); e.evts := '[]'::jsonb;
  if e.etape = 4 then e := public._pk_distribuer(e, public._pk_melanger());
  -- Personne n'a regardé la table depuis un moment : le chrono repart, au lieu de punir celui dont c'est le tour.
  elsif s.tour_le < now() - interval '90 seconds' then update public.pk_salons set tour_le = now() where code = p_code; return;
  else update public.pk_membres set auto = true where salon = p_code and joueur = s.sieges -> e.tour ->> 'joueur'; end if;
  perform public._pk_ranger(p_code, e);
end $$;
create or replace function public._pk_prevenir(p_code text, p_de text) returns void
language plpgsql set search_path to '' as $$
declare v_vers text;
begin
  for v_vers in select joueur from public.pk_membres where salon = p_code and joueur <> p_de and vu_le < now() - interval '12 seconds' loop
    if public._conv_amis(p_de, v_vers) then
      delete from public.amis_invitations where de = p_de and vers = v_vers and jeu = 'poker' and code = p_code;
      insert into public.amis_invitations (de, vers, jeu, code, expire_le) values (p_de, v_vers, 'poker', p_code, now() + interval '10 minutes');
    end if;
  end loop;
end $$;

-- ---------- Ce que le jeu appelle ----------
create or replace function public.pk_creer(p_joueur text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); i int;
begin
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if (select count(*) from public.pk_salons where hote = v_j and cree_le > now() - interval '1 day') >= 40 then return jsonb_build_object('ok', false, 'raison', 'trop_de_salons'); end if;
  delete from public.pk_salons where expire_le < now() - interval '7 days';
  for i in 1..10 loop
    v_code := upper(translate(substr(md5(random()::text || clock_timestamp()::text), 1, 6), '01', 'KX'));
    exit when not exists (select 1 from public.pk_salons where code = v_code);
  end loop;
  insert into public.pk_salons (code, nom, hote) values (v_code, 'Table de ' || v_pseudo, v_j);
  insert into public.pk_membres (salon, joueur, pseudo) values (v_code, v_j, v_pseudo);
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;
create or replace function public.pk_rejoindre(p_code text, p_joueur text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.pk_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo);
begin
  select * into s from public.pk_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if exists (select 1 from public.pk_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', true, 'deja', true); end if;
  if public._amis_bloque(s.hote, v_j) or public._amis_bloque(v_j, s.hote) then return jsonb_build_object('ok', false, 'raison', 'refuse'); end if;
  if (select count(*) from public.pk_membres where salon = s.code) >= s.max_membres then return jsonb_build_object('ok', false, 'raison', 'complet'); end if;
  if exists (select 1 from public.pk_membres where salon = s.code and lower(pseudo) = lower(v_pseudo)) then return jsonb_build_object('ok', false, 'raison', 'pseudo_pris'); end if;
  insert into public.pk_membres (salon, joueur, pseudo) values (s.code, v_j, v_pseudo);
  update public.pk_salons set expire_le = now() + interval '30 days' where code = s.code;
  if s.etat is null then perform public._pk_prevenir(s.code, v_j); end if;
  return jsonb_build_object('ok', true);
end $$;
create or replace function public.pk_reglages(p_code text, p_joueur text, p_reglages jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.pk_salons; v_j text := left(coalesce(p_joueur, ''), 24);
begin
  select * into s from public.pk_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.hote <> v_j then return jsonb_build_object('ok', false, 'raison', 'pas_hote'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if s.etat is not null and jsonb_typeof(s.etat -> 'champion') = 'null' then return jsonb_build_object('ok', false, 'raison', 'en_cours', 'salon', public._pk_vue(s.code, v_j)); end if;
  update public.pk_salons set robots = coalesce((p_reglages ->> 'robots')::int, robots), vitesse = coalesce(p_reglages ->> 'vitesse', vitesse), force = coalesce((p_reglages ->> 'force')::int, force) where code = s.code;
  delete from public.revanches where jeu = 'poker' and code = s.code;   -- règles changées : une revanche déjà acceptée est à accepter à nouveau
  return jsonb_build_object('ok', true, 'salon', public._pk_vue(s.code, v_j));
exception when check_violation or invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('ok', false, 'raison', 'reglages');
end $$;
create or replace function public.pk_pret(p_code text, p_joueur text, p_pret boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.pk_salons;
begin
  select * into s from public.pk_salons where code = v_code for update;
  if not found or not exists (select 1 from public.pk_membres where salon = v_code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme', 'salon', public._pk_vue(v_code, v_j)); end if;
  if s.etat is null then
    update public.pk_membres set pret = coalesce(p_pret, false), vu_le = now() where salon = v_code and joueur = v_j;
    perform public._pk_avancer(v_code);
    if exists (select 1 from public.pk_salons where code = v_code and partie > 0) then perform public._pk_prevenir(v_code, v_j); end if;
  end if;
  return jsonb_build_object('ok', true, 'salon', public._pk_vue(v_code, v_j));
end $$;
-- Un geste. p_n : le numéro du dernier évènement que le joueur a sous les yeux ; un geste parti d'un écran périmé ne compte pas.
create or replace function public.pk_jouer(p_code text, p_joueur text, p_n int, p_action text, p_montant int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.pk_salons; e public._pk_jeu; f public._pk_jeu; v_non text;
begin
  select * into s from public.pk_salons where code = v_code for update;
  if not found or not exists (select 1 from public.pk_membres where salon = v_code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  update public.pk_membres set vu_le = now() where salon = v_code and joueur = v_j;
  if s.expire_le <= now() then v_non := 'ferme';
  elsif s.etat is null then v_non := 'retard';
  else
    perform public._pk_avancer(v_code); select * into s from public.pk_salons where code = v_code;
    e := jsonb_populate_record(null::public._pk_jeu, s.etat); e.evts := '[]'::jsonb;
    if e.n is distinct from p_n or e.etape = 4 then v_non := 'retard';
    elsif s.sieges -> e.tour ->> 'joueur' is distinct from v_j then v_non := 'pas_ton_tour';
    else
      f := public._pk_agir(e, coalesce(p_action, ''), coalesce(p_montant, 0));
      if f.nb is null then v_non := 'mise';
      else update public.pk_membres set auto = false where salon = v_code and joueur = v_j; perform public._pk_ranger(v_code, f); end if;
    end if;
  end if;
  return jsonb_build_object('ok', v_non is null, 'raison', v_non, 'salon', public._pk_vue(v_code, v_j, p_n));
end $$;
-- Fin de la pause : le joueur reprend ses cartes en main.
create or replace function public.pk_revenir(p_code text, p_joueur text, p_vu int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24);
begin
  perform 1 from public.pk_salons where code = v_code for update;
  update public.pk_membres set auto = false, vu_le = now() where salon = v_code and joueur = v_j;
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  return jsonb_build_object('ok', true, 'salon', public._pk_vue(v_code, v_j, p_vu));
end $$;
-- Quitter la partie pour de bon : ses jetons sortent du jeu.
create or replace function public.pk_abandonner(p_code text, p_joueur text, p_vu int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.pk_salons; e public._pk_jeu; v_siege int;
begin
  select * into s from public.pk_salons where code = v_code for update;
  if not found or not exists (select 1 from public.pk_membres where salon = v_code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  select (x.o - 1)::int into v_siege from jsonb_array_elements(s.sieges) with ordinality x(v, o) where x.v ->> 'joueur' = v_j;
  if v_siege is not null and s.etat is not null and s.expire_le > now() then
    e := jsonb_populate_record(null::public._pk_jeu, s.etat); e.evts := '[]'::jsonb; e := public._pk_quitter(e, v_siege);
    if e.nb is not null then
      if e.etape = 4 and e.champion is null and (s.etat ->> 'etape')::int = 4 then   -- entre deux mains : la suivante reste à l'heure prévue
        update public.pk_salons set etat = to_jsonb(e) - 'evts', journal = journal || e.evts where code = v_code;
      else perform public._pk_ranger(v_code, e); end if;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'salon', public._pk_vue(v_code, v_j, p_vu));
end $$;
create or replace function public.pk_etat(p_code text, p_joueur text, p_vu int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, ''))); v_du boolean;
begin
  -- Toujours la table avant ses membres, comme les autres fonctions : sinon deux téléphones qui appellent en même temps se
  -- bloquent l'un l'autre. Quand rien n'est à faire avancer, la table n'est pas touchée.
  select public._pk_du(s) into v_du from public.pk_salons s where s.code = v_code;
  if v_du then perform 1 from public.pk_salons where code = v_code for update; end if;
  update public.pk_membres set vu_le = now() where salon = v_code and joueur = v_j;
  if found then update public.amis_invitations set etat = 'acceptee' where vers = v_j and jeu = 'poker' and code = v_code and etat = 'envoyee'; end if;
  if v_du then perform public._pk_avancer(v_code); end if;
  return public._pk_vue(v_code, v_j, p_vu);
end $$;
-- Appelée par rv_repondre quand tout le monde a accepté la revanche.
create or replace function public._pk_relancer(p_code text, p_joueur text, p_partie int) returns jsonb
language plpgsql set search_path to '' as $$
declare s public.pk_salons;
begin
  select * into s from public.pk_salons where code = p_code for update;
  if not found or s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if s.partie = p_partie and jsonb_typeof(s.etat -> 'champion') <> 'null' and not public._pk_partie(p_code) then return jsonb_build_object('ok', false, 'raison', 'seul'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Droits ----------
do $$
declare v record;
begin
  for v in select p.oid::regprocedure::text as f, p.proname like 'pk\_%' as publique from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'pk\_%' or p.proname like '\_pk\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', v.f);
    if v.publique then execute format('grant execute on function %s to anon', v.f); end if;
  end loop;
end $$;

-- ---------- Les fonctions communes apprennent le jeu « poker » ----------
do $patch$
declare v record; d text;
begin
  for v in select * from (values
    (1, '_conv_salon', $a$from public.fx_salons s left join public.fx_membres m on m.salon = s.code where s.code = p_code group by s.code;
$a$, $b$from public.fx_salons s left join public.fx_membres m on m.salon = s.code where s.code = p_code group by s.code;
  elsif p_jeu = 'poker' then
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false),
        'a_moi', s.expire_le > now() and coalesce((s.etat ->> 'etape')::int < 4 and s.sieges -> ((s.etat ->> 'tour')::int) ->> 'joueur' = p_joueur, false)) into r
    from public.pk_salons s left join public.pk_membres m on m.salon = s.code where s.code = p_code group by s.code;
$b$),
    (2, '_conv_bilan', $a$from public.fx_membres where salon = p_code and parties > 0;
$a$, $b$from public.fx_membres where salon = p_code and parties > 0;
  elsif p_jeu = 'poker' then
    select s.finies into v_n from public.pk_salons s where s.code = p_code;
    select jsonb_agg(jsonb_build_object('j', joueur, 'p', pseudo, 'v', victoires) order by victoires desc, pseudo) into v_scores from public.pk_membres where salon = p_code and parties > 0;
$b$),
    (3, 'am_inviter', $a$    when 'semblant' then exists$a$, $b$    when 'poker' then exists (select 1 from public.pk_membres m join public.pk_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now())
    when 'semblant' then exists$b$),
    (4, '_amis_bloquer', $a$and exists (select 1 from public.fx_membres where salon = s.code and joueur = p_cible);
$a$, $b$and exists (select 1 from public.fx_membres where salon = s.code and joueur = p_cible);
  update public.pk_salons s set expire_le = now() where s.expire_le > now() and s.hote in (p_qui, p_cible)
    and exists (select 1 from public.pk_membres where salon = s.code and joueur = p_qui) and exists (select 1 from public.pk_membres where salon = s.code and joueur = p_cible);
$b$),
    (5, '_amis_cible', $a$  elsif p_cible ->> 'jeu' = 'semblant' then$a$, $b$  elsif p_cible ->> 'jeu' = 'poker' then
    select pseudo into v_moi from public.pk_membres where salon = v_salon and joueur = p_joueur;
    if not found then return null; end if;
    select joueur, pseudo into v_cible, v_pseudo from public.pk_membres where salon = v_salon and lower(pseudo) = lower(btrim(coalesce(p_cible ->> 'pseudo', '')));
  elsif p_cible ->> 'jeu' = 'semblant' then$b$),
    (8, '_rv_salon', $a$    when 'semblant' then$a$, $b$    when 'poker' then v_table := 'pk_membres'; select jsonb_build_object('partie', partie, 'finie', coalesce(jsonb_typeof(etat -> 'champion') <> 'null', false), 'hote', hote, 'min', case when robots > 0 then 1 else 2 end) into r from public.pk_salons where code = p_code;
    when 'semblant' then$b$),
    (9, '_rv_etat', $a$ when 'semblant' then$a$, $b$ when 'poker' then public._pk_vue(p_code, p_joueur) when 'semblant' then$b$),
    (10, 'rv_repondre', $a$ when 'semblant' then public._fx_relancer$a$, $b$ when 'poker' then public._pk_relancer(v_code, v_j, p_partie::int) when 'semblant' then public._fx_relancer$b$),
    (11, 'rv_repondre', $a$ when 'semblant' then perform$a$, $b$ when 'poker' then perform public._pk_prevenir(v_code, v_j); when 'semblant' then perform$b$)
  ) t(n, f, a, b) order by n loop
    select pg_catalog.pg_get_functiondef(p.oid) into strict d from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = v.f;
    if position(v.b in d) > 0 then continue; end if;   -- déjà fait
    if (length(d) - length(replace(d, v.a, ''))) <> length(v.a) then raise exception 'Poker : texte attendu absent ou en double dans % (%). Rejouer sql/2026-12-26_coup_de_crayon.sql, puis ce fichier.', v.f, v.n; end if;
    execute replace(d, v.a, v.b);
  end loop;
end $patch$;

commit;
