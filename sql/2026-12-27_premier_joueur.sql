-- QUI COMMENCE (27/12/2026) : entre les mêmes joueurs, ce n'est plus toujours la même personne qui commence, même d'une
-- table à l'autre. Une seule règle pour huit jeux : commence celui qui n'a pas commencé depuis le plus longtemps.
-- Avant : la première partie d'une table était tirée au sort (deux tables de suite pouvaient donner la main au même), Ultimo
-- et les petits chevaux tiraient au sort à chaque partie, et Szpaki oubliait les manches (deux manches jouées à deux, et le
-- même joueur commençait deux fois de suite).
-- Jeux : puissance (4), navale, dames, yams, szpaki, chevaux, cartes (Ultimo), echecs (duels : les blancs). Au poker, c'est
-- le donneur de la première main.
-- Le fichier ne recopie aucune fonction de jeu : les six premiers passent par un déclencheur posé sur la table des salons,
-- les autres voient seulement leur tirage au sort remplacé. Se rejoue tel quel. À passer après tous les fichiers des jeux.
-- Retour arrière : drop function public._premier_salon() cascade; drop function public._premier_manche() cascade; puis rejouer
-- 2026-12-22_derniere_carte.sql, 2026-12-22_echecs.sql, 2026-12-24_revanche_acceptee.sql et les fichiers suivants.
begin;

create table if not exists public.premiers (
  jeu text not null,
  groupe text not null,                       -- les joueurs de la table, triés ; les robots y sont « robot 1 », « robot 2 »…
  joueur text not null,                       -- identifiant (ne sort jamais)
  vu_le timestamptz not null default clock_timestamp(),   -- la dernière fois qu'il a commencé
  primary key (jeu, groupe, joueur)
);
create index if not exists premiers_vu on public.premiers (vu_le);
alter table public.premiers enable row level security;
revoke all on public.premiers from public, anon, authenticated;

create or replace function public._premier_groupe(p_joueurs text[]) returns text
language sql immutable set search_path to '' as $$ select string_agg(x, '|' order by x collate "C") from unnest(p_joueurs) x $$;

-- Ce joueur vient de commencer.
create or replace function public._premier_noter(p_jeu text, p_joueurs text[], p_joueur text) returns void
language sql set search_path to '' as $$
  insert into public.premiers (jeu, groupe, joueur, vu_le) select p_jeu, public._premier_groupe(p_joueurs), p_joueur, clock_timestamp() where p_joueur is not null and cardinality(p_joueurs) > 1
    on conflict (jeu, groupe, joueur) do update set vu_le = excluded.vu_le;
$$;

-- À qui de commencer : son rang dans p_joueurs (l'ordre des sièges), à partir de 0. Ceux qui n'ont jamais commencé
-- passent d'abord, dans l'ordre des sièges après le dernier qui l'a fait ; au tout début, c'est le hasard.
create or replace function public._premier(p_jeu text, p_joueurs text[]) returns int
language plpgsql set search_path to '' as $$
declare v_groupe text := public._premier_groupe(p_joueurs); v_nb int := cardinality(p_joueurs); v_dernier int; r int;
begin
  if coalesce(v_nb, 0) < 2 then return 0; end if;
  delete from public.premiers where ctid in (select x.ctid from public.premiers x where x.vu_le < now() - interval '60 days' limit 50 for update skip locked);
  select array_position(p_joueurs, joueur) - 1 into v_dernier from public.premiers where jeu = p_jeu and groupe = v_groupe order by vu_le desc limit 1;
  select (u.o - 1)::int into r from unnest(p_joueurs) with ordinality u(j, o)
    left join public.premiers x on x.jeu = p_jeu and x.groupe = v_groupe and x.joueur = u.j
    order by x.vu_le nulls first, case when v_dernier is null then random() else (u.o - 2 - v_dernier + v_nb) % v_nb end limit 1;
  perform public._premier_noter(p_jeu, p_joueurs, p_joueurs[r + 1]);
  return r;
end $$;

-- Les joueurs d'une liste de sièges ([{bot, pseudo, joueur}]) : les robots n'ont pas d'identifiant, ils portent un numéro.
create or replace function public._premier_sieges(p_sieges jsonb) returns text[]
language sql immutable set search_path to '' as $$
  select array_agg(coalesce(y.v ->> 'joueur', 'robot ' || y.k) order by y.o)
  from (select x.v, x.o, count(*) filter (where x.v ->> 'joueur' is null) over (order by x.o) as k from jsonb_array_elements(p_sieges) with ordinality x(v, o)) y
$$;

-- Une partie démarre (le numéro de partie du salon avance) : le siège qui commence est remplacé par celui dont c'est le
-- tour. Arguments : le jeu, sa table de membres, la colonne du siège qui commence.
create or replace function public._premier_salon() returns trigger
language plpgsql set search_path to '' as $$
declare v_j text[]; v_s int[]; v_avant int; v_siege int;
begin
  if tg_argv[0] = 'chevaux' then
    if jsonb_typeof(new.etat) = 'object' and jsonb_array_length(new.sieges) > 1 then
      new.etat := jsonb_set(new.etat, '{tour}', to_jsonb(public._premier('chevaux', public._premier_sieges(new.sieges)))); end if;
    return new;
  end if;
  execute format('select array_agg(joueur order by siege), array_agg(siege order by siege) from public.%I where salon = $1', tg_argv[1]) into v_j, v_s using new.code;
  if coalesce(cardinality(v_j), 0) < 2 then return new; end if;
  -- Une table d'avant ce fichier : celui qui a commencé la partie d'avant compte aussi.
  if old.partie > 0 and not exists (select 1 from public.premiers where jeu = tg_argv[0] and groupe = public._premier_groupe(v_j)) then
    v_avant := (to_jsonb(old) ->> tg_argv[2])::int;
    if tg_argv[0] = 'szpaki' then v_avant := (v_avant + greatest(1, (to_jsonb(old) ->> 'manche')::int) - 1) % greatest(1, (to_jsonb(old) ->> 'nb')::int); end if;
    perform public._premier_noter(tg_argv[0], v_j, v_j[array_position(v_s, v_avant)]);
  end if;
  v_siege := v_s[public._premier(tg_argv[0], v_j) + 1];
  new := jsonb_populate_record(new, jsonb_build_object(tg_argv[2], v_siege) || case when tg_argv[0] = 'yams' then jsonb_build_object('tour', v_siege) else '{}'::jsonb end);
  return new;
end $$;

-- Szpaki et Ultimo : le premier joueur change aussi à chaque manche. Celui de la dernière manche ne commence pas la partie d'après.
create or replace function public._premier_manche() returns trigger
language plpgsql set search_path to '' as $$
declare v_j text[];
begin
  if tg_argv[0] = 'cartes' then
    v_j := public._premier_sieges(new.sieges); perform public._premier_noter('cartes', v_j, v_j[(new.etat ->> 'premier')::int + 1]);
  else
    select array_agg(joueur order by siege) into v_j from public.sz_membres where salon = new.code;
    perform public._premier_noter('szpaki', v_j, v_j[(new.premier0 + new.manche - 1) % new.nb + 1]);
  end if;
  return null;
end $$;

drop trigger if exists premier_partie on public.p4_salons;
create trigger premier_partie before update on public.p4_salons for each row when (new.partie > old.partie) execute function public._premier_salon('puissance', 'p4_membres', 'premier');
drop trigger if exists premier_partie on public.bn_salons;
create trigger premier_partie before update on public.bn_salons for each row when (new.partie > old.partie) execute function public._premier_salon('navale', 'bn_membres', 'premier');
drop trigger if exists premier_partie on public.dm_salons;
create trigger premier_partie before update on public.dm_salons for each row when (new.partie > old.partie) execute function public._premier_salon('dames', 'dm_membres', 'premier');
drop trigger if exists premier_partie on public.ym_salons;
create trigger premier_partie before update on public.ym_salons for each row when (new.partie > old.partie) execute function public._premier_salon('yams', 'ym_membres', 'premier');
drop trigger if exists premier_partie on public.sz_salons;
create trigger premier_partie before update on public.sz_salons for each row when (new.partie > old.partie) execute function public._premier_salon('szpaki', 'sz_membres', 'premier0');
drop trigger if exists premier_partie on public.chevaux_salons;
create trigger premier_partie before update on public.chevaux_salons for each row when (new.partie > old.partie) execute function public._premier_salon('chevaux');
drop trigger if exists premier_manche on public.sz_salons;
create trigger premier_manche after update on public.sz_salons for each row when (new.manche > 1 and new.manche > old.manche) execute function public._premier_manche('szpaki');
drop trigger if exists premier_manche on public.cartes_salons;
create trigger premier_manche after update on public.cartes_salons for each row when ((new.etat ->> 'manche')::int > 1 and new.etat ->> 'manche' is distinct from old.etat ->> 'manche') execute function public._premier_manche('cartes');

-- Ultimo, échecs et poker : le tirage au sort laisse sa place. La fonction en base est relue, un seul endroit change.
do $patch$
declare v text[]; d text; v_oid oid;
begin
  foreach v slice 1 in array array[
    ['public._dc_relancer(text, text, int, jsonb, jsonb)', '''premier'', floor(random() * v_total)::int', '''premier'', public._premier(''cartes'', public._premier_sieges(v_sieges))'],
    ['public.ec_rejoindre(text, text, text)', 'case when random() < 0.5 then s.hote else v_j end', '(array[s.hote, v_j])[public._premier(''echecs'', array[s.hote, v_j]) + 1]'],
    ['public._ec_relancer(text, text, bigint)', '_ec_partie_duel(s.code, g.noir)', '_ec_partie_duel(s.code, (array[g.noir, g.blanc])[public._premier(''echecs'', array[g.noir, g.blanc]) + 1])'],
    ['public._pk_partie(text)', 'floor(random() * v_nb)::int)', 'public._premier(''poker'', public._premier_sieges(v_sieges)))']]
  loop
    v_oid := to_regprocedure(v[1]); if v_oid is null then raise exception 'fonction absente : %', v[1]; end if;
    d := pg_get_functiondef(v_oid);
    if position(v[3] in d) = 0 then
      if (length(d) - length(replace(d, v[2], ''))) <> length(v[2]) then raise exception 'texte attendu introuvable dans %', v[1]; end if;
      execute replace(d, v[2], v[3]);
    end if;
  end loop;
end $patch$;

revoke all on function public._premier_groupe(text[]), public._premier_noter(text, text[], text), public._premier(text, text[]), public._premier_sieges(jsonb), public._premier_salon(), public._premier_manche() from public, anon, authenticated;

commit;
