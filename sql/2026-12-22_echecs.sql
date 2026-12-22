-- Quotidien — mini-jeu « Échecs » entre amis : duels et mini-tournois (22/12/2026).
--
-- Un salon (code de 6 caractères) est un DUEL (deux joueurs, une partie après l'autre, les couleurs s'inversent à chaque
-- revanche) ou un TOURNOI (3 à 8 joueurs, chacun rencontre tous les autres une fois, classement général à la fin).
-- Temps, choisi à la création : sans chrono (chacun joue quand il veut, le salon attend 30 jours), ou 1, 3, 5, 10, 15 ou
-- 20 minutes par joueur pour toute la partie. C'est le serveur qui compte (_ec_temps, à chaque appel) : fermer
-- l'application n'arrête pas le chrono. En duel, il ne part qu'après le premier coup de chacun. En tournoi au chrono, les
-- parties se jouent ronde par ronde, toutes en même temps, et le chrono des blancs part 10 secondes après le début de
-- la ronde (un absent perd au temps : le tournoi ne reste pas bloqué). Sans chrono, toutes les parties du tournoi sont
-- ouvertes dès le départ.
-- Le serveur vérifie chaque coup : à qui le tour, coup permis, échec, roque, prise en passant, promotion, mat, pat,
-- matériel insuffisant, 50 coups, triple répétition (_ec_legaux, _ec_apres, _ec_issue : mêmes règles que echecs.js,
-- comparées position par position par tests/test_echecs_sql.js). Contre un robot, tout se passe dans le navigateur : rien ici.
-- Une position est écrite en FEN ; une case est numérotée de 0 (a8) à 63 (h1) ; un coup s'écrit « e2e4 », « e7e8q ».
-- Camp 0 : les blancs, camp 1 : les noirs. Classement d'un tournoi : points (victoire 1, nulle ½), puis départage
-- (pour chaque adversaire battu, ses points ; la moitié pour une nulle), puis nombre de victoires.
--
-- Cinq fonctions existantes apprennent le jeu « echecs » : _conv_salon et _conv_bilan (carte et résultats dans une
-- conversation), am_inviter, _amis_cible et am_signaler (signaler ou bloquer un joueur depuis la discussion d'un salon).
-- Leur version de référence est DÉSORMAIS ICI : rejouer un fichier SQL plus ancien qui les définit impose de rejouer
-- ce fichier ensuite. _amis_bloquer n'est pas touchée : un duel entre deux joueurs dont l'un a bloqué l'autre est vu
-- comme fermé (_ec_ouvert). Le fichier peut être rejoué tel quel.
-- Tables illisibles avec la clé publique : tout passe par les fonctions ec_*. L'identifiant d'un joueur ne sort jamais.
-- Retour arrière : remettre les cinq fonctions d'avant (sql/2026-12-22_derniere_carte.sql), supprimer ec_* et _ec_*,
-- les lignes « echecs » de conv_messages et amis_invitations, remettre les contraintes « jeu », puis supprimer les
-- tables echecs_*. Reproduit par tests/echecs_base.js.

begin;

create table if not exists public.echecs_salons (
  code text primary key,
  nom text not null,
  hote text not null,
  genre text not null default 'duel' check (genre in ('duel', 'tournoi')),
  max_membres int not null default 2,
  duree int not null default 0,              -- secondes par joueur ; 0 : sans chrono
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '30 days',
  tournoi int not null default 0,            -- numéro du tournoi en cours ou du dernier fini ; 0 : aucun (toujours 0 pour un duel)
  ronde int not null default 0,              -- duel : numéro de la partie ; tournoi : les parties jusqu'à cette ronde sont ouvertes
  rondes int not null default 0,             -- nombre de rondes du tournoi
  fini_le timestamptz                        -- fin du tournoi en cours
);
create table if not exists public.echecs_membres (
  salon text not null references public.echecs_salons(code) on delete cascade,
  joueur text not null,
  pseudo text not null,
  rejoint_le timestamptz not null default now(),
  vu_le timestamptz not null default now(),
  parties int not null default 0,            -- parties finies dans ce salon
  victoires int not null default 0,
  nulles int not null default 0,
  titres int not null default 0,             -- tournois gagnés dans ce salon
  tournoi int not null default 0,            -- dernier tournoi auquel il est inscrit
  forfait boolean not null default false,    -- a quitté le tournoi en cours
  primary key (salon, joueur)
);
create table if not exists public.echecs_parties (
  id bigint generated always as identity primary key,
  salon text not null references public.echecs_salons(code) on delete cascade,
  tournoi int not null default 0,
  ronde int not null default 1,
  blanc text not null,
  noir text not null,
  coups text not null default '',
  n int not null default 0,                  -- nombre de coups joués ; pair : aux blancs
  fen text not null default 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  positions text[] not null default array['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -'],   -- depuis la dernière prise ou le dernier coup de pion
  gagnant int,                               -- 0 blancs, 1 noirs, 2 nulle, 3 annulée, null : en cours ou pas commencée
  fin text,                                  -- mat, pat, materiel, cinquante, repetition, accord, abandon, temps, forfait, annulee
  restes int[] not null default '{0,0}',     -- millisecondes restantes des blancs, puis des noirs
  tour_depuis timestamptz,                   -- le chrono de celui qui doit jouer tourne depuis ; null : arrêté
  nulle_par int,                             -- camp qui propose la nulle
  nulle_n int[] not null default '{-2,-2}',  -- à quel coup chaque camp l'a proposée pour la dernière fois
  fin_le timestamptz
);
create table if not exists public.echecs_messages (
  id bigint generated always as identity primary key,
  salon text not null references public.echecs_salons(code) on delete cascade,
  joueur text not null,
  pseudo text not null,
  texte text not null,
  cree_le timestamptz not null default now()
);
create index if not exists echecs_membres_joueur on public.echecs_membres (joueur);
create index if not exists echecs_salons_hote on public.echecs_salons (hote, cree_le);
create index if not exists echecs_parties_salon on public.echecs_parties (salon, tournoi, ronde);
create index if not exists echecs_messages_salon on public.echecs_messages (salon, id);
alter table public.echecs_salons enable row level security;
alter table public.echecs_membres enable row level security;
alter table public.echecs_parties enable row level security;
alter table public.echecs_messages enable row level security;
revoke all on public.echecs_salons, public.echecs_membres, public.echecs_parties, public.echecs_messages from anon, authenticated;

alter table public.amis_invitations drop constraint if exists amis_invitations_jeu_check;
alter table public.amis_invitations add constraint amis_invitations_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs'));
alter table public.conv_messages drop constraint if exists conv_messages_jeu_check;
alter table public.conv_messages add constraint conv_messages_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs'));

-- =====================================================================================================================
-- Règles (les mêmes que echecs.js)
-- =====================================================================================================================
create or replace function public._ec_case(p text) returns int
language sql immutable set search_path to '' as $$ select (ascii(substr(p, 1, 1)) - 97) + 8 * (8 - substr(p, 2, 1)::int) $$;
create or replace function public._ec_nom(x int) returns text
language sql immutable set search_path to '' as $$ select chr(97 + x % 8) || (8 - x / 8)::text $$;
-- Le plateau d'un FEN, étalé sur 64 caractères (« . » : case vide), et l'inverse.
create or replace function public._ec_plateau(p text) returns text
language sql immutable set search_path to '' as $$
  select replace(replace(replace(replace(replace(replace(replace(replace(replace(p, '/', ''), '8', '........'), '7', '.......'), '6', '......'), '5', '.....'), '4', '....'), '3', '...'), '2', '..'), '1', '.')
$$;
create or replace function public._ec_serrer(b text) returns text
language sql immutable set search_path to '' as $$
  select string_agg(replace(replace(replace(replace(replace(replace(replace(replace(substr(b, r * 8 + 1, 8), '........', '8'), '.......', '7'), '......', '6'), '.....', '5'), '....', '4'), '...', '3'), '..', '2'), '.', '1'), '/' order by r)
  from generate_series(0, 7) r
$$;
-- La case x est-elle attaquée par les blancs (p_blanc) ou par les noirs ?
create or replace function public._ec_attaquee(b text, x int, p_blanc boolean) returns boolean
language plpgsql immutable set search_path to '' as $$
declare l int := x / 8; c int := x % 8; rr int; cc int; i int; k int; q text; d int[];
  v_p text := case when p_blanc then 'P' else 'p' end; v_n text := case when p_blanc then 'N' else 'n' end; v_b text := case when p_blanc then 'B' else 'b' end;
  v_r text := case when p_blanc then 'R' else 'r' end; v_q text := case when p_blanc then 'Q' else 'q' end; v_k text := case when p_blanc then 'K' else 'k' end;
  dl constant int[] := array[-1, 1, 0, 0, -1, -1, 1, 1]; dc constant int[] := array[0, 0, -1, 1, -1, 1, -1, 1];
begin
  rr := l + case when p_blanc then 1 else -1 end;   -- un pion blanc prend vers le haut : il est une rangée plus bas
  if rr between 0 and 7 then
    if c > 0 and substr(b, rr * 8 + c, 1) = v_p then return true; end if;
    if c < 7 and substr(b, rr * 8 + c + 2, 1) = v_p then return true; end if;
  end if;
  foreach d slice 1 in array array[[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]] loop
    rr := l + d[1]; cc := c + d[2];
    if rr between 0 and 7 and cc between 0 and 7 and substr(b, rr * 8 + cc + 1, 1) = v_n then return true; end if;
  end loop;
  for k in 1 .. 8 loop
    for i in 1 .. 7 loop
      rr := l + dl[k] * i; cc := c + dc[k] * i;
      exit when rr not between 0 and 7 or cc not between 0 and 7;
      q := substr(b, rr * 8 + cc + 1, 1);
      continue when q = '.';
      if q = v_q or q = (case when k <= 4 then v_r else v_b end) or (i = 1 and q = v_k) then return true; end if;
      exit;
    end loop;
  end loop;
  return false;
end $$;
-- Le plateau après un coup (déjà vérifié). p_promo : la pièce qui remplace le pion, sinon null.
create or replace function public._ec_bouger(b text, x int, a int, p_promo text) returns text
language plpgsql immutable set search_path to '' as $$
declare p text := substr(b, x + 1, 1); r text;
begin
  r := overlay(b placing '.' from x + 1 for 1);
  -- Prise en passant : un pion qui change de colonne pour une case vide.
  if lower(p) = 'p' and (a - x) % 8 <> 0 and substr(b, a + 1, 1) = '.' then r := overlay(r placing '.' from a + (case when p = 'P' then 8 else -8 end) + 1 for 1); end if;
  if lower(p) = 'k' and a - x = 2 then r := overlay(overlay(r placing '.' from x + 4 for 1) placing substr(b, x + 4, 1) from x + 2 for 1);
  elsif lower(p) = 'k' and x - a = 2 then r := overlay(overlay(r placing '.' from x - 3 for 1) placing substr(b, x - 3, 1) from x for 1);
  end if;
  return overlay(r placing coalesce(p_promo, p) from a + 1 for 1);
end $$;
-- Les coups permis d'une position. p_de : seulement ceux qui partent de cette case ; p_un : s'arrêter au premier trouvé.
create or replace function public._ec_legaux(p_fen text, p_de int default null, p_un boolean default false) returns text[]
language plpgsql immutable set search_path to '' as $$
declare f text[] := string_to_array(p_fen, ' '); b text := public._ec_plateau(f[1]); v_blanc boolean := f[2] = 'w'; v_roq text := f[3];
  v_ep int := case when f[4] = '-' then -1 else public._ec_case(f[4]) end;
  r text[] := '{}'; x int; p text; t text; l int; c int; a int; q text; d int[]; k int; i int; rr int; cc int; v_cibles int[]; v_pas int; b2 text; v_nom text;
  dl constant int[] := array[-1, 1, 0, 0, -1, -1, 1, 1]; dc constant int[] := array[0, 0, -1, 1, -1, 1, -1, 1];
begin
  for x in coalesce(p_de, 0) .. coalesce(p_de, 63) loop
    p := substr(b, x + 1, 1);
    continue when p = '.' or (p = upper(p)) <> v_blanc;
    t := lower(p); l := x / 8; c := x % 8; v_cibles := '{}';
    if t = 'p' then
      v_pas := case when v_blanc then -8 else 8 end; a := x + v_pas;
      if substr(b, a + 1, 1) = '.' then
        v_cibles := v_cibles || a;
        if l = (case when v_blanc then 6 else 1 end) and substr(b, a + v_pas + 1, 1) = '.' then v_cibles := v_cibles || (a + v_pas); end if;
      end if;
      foreach k in array array[-1, 1] loop
        continue when c + k < 0 or c + k > 7;
        a := x + v_pas + k; q := substr(b, a + 1, 1);
        if (q <> '.' and (q = upper(q)) <> v_blanc) or a = v_ep then v_cibles := v_cibles || a; end if;
      end loop;
    elsif t in ('n', 'k') then
      foreach d slice 1 in array (case when t = 'n' then array[[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]
                                  else array[[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]] end) loop
        rr := l + d[1]; cc := c + d[2];
        continue when rr not between 0 and 7 or cc not between 0 and 7;
        a := rr * 8 + cc; q := substr(b, a + 1, 1);
        if q = '.' or (q = upper(q)) <> v_blanc then v_cibles := v_cibles || a; end if;
      end loop;
      -- Roque : le droit existe encore, les cases entre le roi et la tour sont vides, le roi n'est pas en échec et ne
      -- traverse aucune case attaquée.
      if t = 'k' and x = (case when v_blanc then 60 else 4 end) then
        if position((case when v_blanc then 'K' else 'k' end) in v_roq) > 0 and substr(b, x + 2, 2) = '..'
          and not public._ec_attaquee(b, x, not v_blanc) and not public._ec_attaquee(b, x + 1, not v_blanc) and not public._ec_attaquee(b, x + 2, not v_blanc) then v_cibles := v_cibles || (x + 2); end if;
        if position((case when v_blanc then 'Q' else 'q' end) in v_roq) > 0 and substr(b, x - 2, 3) = '...'
          and not public._ec_attaquee(b, x, not v_blanc) and not public._ec_attaquee(b, x - 1, not v_blanc) and not public._ec_attaquee(b, x - 2, not v_blanc) then v_cibles := v_cibles || (x - 2); end if;
      end if;
    else
      for k in (case when t = 'b' then 5 else 1 end) .. (case when t = 'r' then 4 else 8 end) loop
        for i in 1 .. 7 loop
          rr := l + dl[k] * i; cc := c + dc[k] * i;
          exit when rr not between 0 and 7 or cc not between 0 and 7;
          a := rr * 8 + cc; q := substr(b, a + 1, 1);
          if q = '.' then v_cibles := v_cibles || a; continue; end if;
          if (q = upper(q)) <> v_blanc then v_cibles := v_cibles || a; end if;
          exit;
        end loop;
      end loop;
    end if;
    -- Un coup n'est permis que s'il ne laisse pas son propre roi en échec.
    foreach a in array v_cibles loop
      b2 := public._ec_bouger(b, x, a, null);
      continue when public._ec_attaquee(b2, position((case when v_blanc then 'K' else 'k' end) in b2) - 1, not v_blanc);
      v_nom := public._ec_nom(x) || public._ec_nom(a);
      if t = 'p' and a / 8 in (0, 7) then r := r || array[v_nom || 'q', v_nom || 'r', v_nom || 'b', v_nom || 'n']; else r := r || v_nom; end if;
      if p_un then return r; end if;
    end loop;
  end loop;
  return r;
end $$;
-- La position (FEN) après un coup permis.
create or replace function public._ec_apres(p_fen text, p_coup text) returns text
language plpgsql immutable set search_path to '' as $$
declare f text[] := string_to_array(p_fen, ' '); b text := public._ec_plateau(f[1]); v_blanc boolean := f[2] = 'w'; v_roq text := f[3];
  x int := public._ec_case(substr(p_coup, 1, 2)); a int := public._ec_case(substr(p_coup, 3, 2)); p text := substr(b, x + 1, 1); v_promo text := nullif(substr(p_coup, 5, 1), '');
  v_prise boolean; b2 text; v_ep text := '-'; v_adv text := case when v_blanc then 'p' else 'P' end;
begin
  v_prise := substr(b, a + 1, 1) <> '.' or (lower(p) = 'p' and (a - x) % 8 <> 0);
  b2 := public._ec_bouger(b, x, a, case when v_promo is null then null when v_blanc then upper(v_promo) else v_promo end);
  -- Droits de roque perdus quand le roi ou une tour quitte sa case, ou quand une tour y est prise.
  if x = 60 or a = 60 then v_roq := translate(v_roq, 'KQ', ''); end if;
  if x = 4 or a = 4 then v_roq := translate(v_roq, 'kq', ''); end if;
  if x = 63 or a = 63 then v_roq := replace(v_roq, 'K', ''); end if;
  if x = 56 or a = 56 then v_roq := replace(v_roq, 'Q', ''); end if;
  if x = 7 or a = 7 then v_roq := replace(v_roq, 'k', ''); end if;
  if x = 0 or a = 0 then v_roq := replace(v_roq, 'q', ''); end if;
  if v_roq = '' then v_roq := '-'; end if;
  -- La prise en passant n'est notée que si un pion adverse est à côté du pion qui vient d'avancer de deux cases.
  if lower(p) = 'p' and abs(a - x) = 16 and ((a % 8 > 0 and substr(b2, a, 1) = v_adv) or (a % 8 < 7 and substr(b2, a + 2, 1) = v_adv)) then v_ep := public._ec_nom((x + a) / 2); end if;
  return public._ec_serrer(b2) || (case when v_blanc then ' b ' else ' w ' end) || v_roq || ' ' || v_ep || ' '
    || (case when lower(p) = 'p' or v_prise then 0 else f[5]::int + 1 end)::text || ' ' || (f[6]::int + case when v_blanc then 0 else 1 end)::text;
end $$;
-- Où en est une position : 'mat', 'pat', 'materiel' (plus personne ne peut mater), 'cinquante' (50 coups sans prise ni
-- coup de pion), null (la partie continue). La triple répétition se compte à part, dans ec_jouer.
create or replace function public._ec_issue(p_fen text) returns text
language plpgsql immutable set search_path to '' as $$
declare f text[] := string_to_array(p_fen, ' '); b text := public._ec_plateau(f[1]); v_blanc boolean := f[2] = 'w'; v_pieces text; v_clairs int := 0; x int;
begin
  if cardinality(public._ec_legaux(p_fen, null, true)) = 0 then
    return case when public._ec_attaquee(b, position((case when v_blanc then 'K' else 'k' end) in b) - 1, not v_blanc) then 'mat' else 'pat' end;
  end if;
  v_pieces := translate(b, '.Kk', '');
  if v_pieces !~ '[PpRrQq]' and (length(v_pieces) <= 1 or v_pieces !~ '[Nn]') then
    if length(v_pieces) <= 1 then return 'materiel'; end if;
    for x in 0 .. 63 loop if substr(b, x + 1, 1) in ('B', 'b') and (x / 8 + x) % 2 = 0 then v_clairs := v_clairs + 1; end if; end loop;
    if v_clairs = 0 or v_clairs = length(v_pieces) then return 'materiel'; end if;
  end if;
  if f[5]::int >= 100 then return 'cinquante'; end if;
  return null;
end $$;
-- Ce camp n'a-t-il plus que son roi ? (Il ne peut alors pas gagner au temps : la partie est nulle.)
create or replace function public._ec_roi_seul(p_fen text, p_camp int) returns boolean
language sql immutable set search_path to '' as $$
  select translate(split_part(p_fen, ' ', 1), '/12345678' || case when p_camp = 0 then 'pnbrqkK' else 'PNBRQKk' end, '') = ''
$$;

-- =====================================================================================================================
-- Salons, parties, tournois
-- =====================================================================================================================
-- Millisecondes écoulées depuis un instant (0 s'il est dans le futur : la ronde n'a pas encore commencé).
create or replace function public._ec_ecoule(p_depuis timestamptz) returns int
language sql stable set search_path to '' as $$ select greatest(0, extract(epoch from now() - p_depuis) * 1000)::int $$;
-- Le salon est-il ouvert ? Un duel entre deux joueurs dont l'un a bloqué l'autre est fermé.
create or replace function public._ec_ouvert(p_code text) returns boolean
language sql stable set search_path to '' as $$
  select coalesce((select s.expire_le > now() and not (s.genre = 'duel' and exists (select 1 from public.echecs_membres a join public.echecs_membres b on b.salon = a.salon and b.joueur <> a.joueur
      where a.salon = s.code and public._amis_bloque(a.joueur, b.joueur))) from public.echecs_salons s where s.code = p_code), false)
$$;
-- Classement du tournoi p_tournoi : points doublés (victoire 2, nulle 1), départage, victoires.
create or replace function public._ec_classement(p_code text, p_tournoi int, p_joueur text) returns jsonb
language sql stable set search_path to '' as $$
  with g as (select blanc, noir, gagnant from public.echecs_parties where salon = p_code and tournoi = p_tournoi and gagnant in (0, 1, 2)),
    r as (select blanc as j, noir as adv, case gagnant when 0 then 2 when 2 then 1 else 0 end as s from g
          union all select noir, blanc, case gagnant when 1 then 2 when 2 then 1 else 0 end from g),
    pts as (select m.joueur as j, m.pseudo, m.forfait, coalesce(sum(r.s), 0)::int as p, count(r.j)::int as joues,
              (count(*) filter (where r.s = 2))::int as v, (count(*) filter (where r.s = 1))::int as n, (count(*) filter (where r.s = 0))::int as d
            from public.echecs_membres m left join r on r.j = m.joueur where m.salon = p_code and m.tournoi = p_tournoi and p_tournoi > 0 group by m.joueur, m.pseudo, m.forfait),
    sb as (select r.j, sum(r.s * o.p)::int as sb from r join pts o on o.j = r.adv group by r.j),
    c as (select pts.*, coalesce(sb.sb, 0) as sb, rank() over (order by pts.p desc, coalesce(sb.sb, 0) desc, pts.v desc) as rang from pts left join sb on sb.j = pts.j)
  select coalesce(jsonb_agg(jsonb_build_object('pseudo', c.pseudo, 'moi', c.j = p_joueur, 'rang', c.rang, 'points', c.p::numeric / 2, 'depart', c.sb::numeric / 4,
    'joues', c.joues, 'v', c.v, 'n', c.n, 'd', c.d, 'forfait', c.forfait, 'avatar', a.avatar) order by c.rang, c.pseudo), '[]'::jsonb)
  from c left join public.amis_profils a on a.joueur = c.j
$$;
-- Ce qu'un membre du salon voit d'une partie. « mon_camp » : null pour un spectateur du tournoi.
create or replace function public._ec_vue_partie(p_id bigint, p_joueur text) returns jsonb
language sql stable set search_path to '' as $$
  select jsonb_build_object('id', g.id, 'tournoi', g.tournoi, 'ronde', g.ronde, 'coups', g.coups, 'blanc', mb.pseudo, 'noir', mn.pseudo,
    'mon_camp', case when g.blanc = p_joueur then 0 when g.noir = p_joueur then 1 end, 'gagnant', g.gagnant, 'fin', g.fin, 'ouverte', g.ronde <= s.ronde, 'nulle', g.nulle_par,
    -- Temps restant des blancs puis des noirs, à l'instant de la réponse ; « tourne » : le chrono de celui qui doit jouer avance.
    'restes', case when s.duree > 0 then jsonb_build_array(greatest(0, g.restes[1] - case when g.tour_depuis is not null and g.n % 2 = 0 then public._ec_ecoule(g.tour_depuis) else 0 end),
                                                           greatest(0, g.restes[2] - case when g.tour_depuis is not null and g.n % 2 = 1 then public._ec_ecoule(g.tour_depuis) else 0 end)) end,
    'tourne', g.tour_depuis is not null and g.tour_depuis <= now(),
    'depart_dans', case when g.tour_depuis > now() then (extract(epoch from g.tour_depuis - now()) * 1000)::int end)
  from public.echecs_parties g join public.echecs_salons s on s.code = g.salon
    left join public.echecs_membres mb on mb.salon = g.salon and mb.joueur = g.blanc left join public.echecs_membres mn on mn.salon = g.salon and mn.joueur = g.noir
  where g.id = p_id
$$;
-- Ce qu'un joueur voit du salon. Les parties ne sont montrées qu'aux membres. p_partie : la partie à détailler ; sans
-- elle, la partie en cours d'un duel (un tournoi ne détaille rien : la liste des parties suffit à sa page).
create or replace function public._ec_vue(p_code text, p_joueur text, p_partie bigint) returns jsonb
language plpgsql stable set search_path to '' as $$
declare s public.echecs_salons; v_membre boolean; v_id bigint; v_tournoi jsonb := null;
begin
  select * into s from public.echecs_salons where code = p_code;
  if not found then return jsonb_build_object('existe', false); end if;
  v_membre := exists (select 1 from public.echecs_membres where salon = s.code and joueur = p_joueur);
  if v_membre then
    select g.id into v_id from public.echecs_parties g where g.salon = s.code and g.tournoi = s.tournoi
      and (g.id = p_partie or (p_partie is null and s.genre = 'duel')) order by (g.id = p_partie) desc nulls last, g.ronde desc limit 1;
    if s.genre = 'tournoi' and s.tournoi > 0 then
      v_tournoi := jsonb_build_object('numero', s.tournoi, 'ronde', s.ronde, 'rondes', s.rondes, 'fini', s.fini_le is not null,
        'classement', public._ec_classement(s.code, s.tournoi, p_joueur),
        'parties', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'ronde', g.ronde, 'blanc', mb.pseudo, 'noir', mn.pseudo, 'gagnant', g.gagnant, 'fin', g.fin, 'n', g.n,
            'ouverte', g.ronde <= s.ronde, 'mienne', p_joueur in (g.blanc, g.noir),
            'a_moi', g.gagnant is null and g.ronde <= s.ronde and p_joueur = case when g.n % 2 = 0 then g.blanc else g.noir end) order by g.ronde, g.id), '[]'::jsonb)
          from public.echecs_parties g left join public.echecs_membres mb on mb.salon = g.salon and mb.joueur = g.blanc left join public.echecs_membres mn on mn.salon = g.salon and mn.joueur = g.noir
          where g.salon = s.code and g.tournoi = s.tournoi));
    end if;
  end if;
  return jsonb_build_object('existe', true, 'code', s.code, 'nom', s.nom, 'genre', s.genre, 'ouvert', public._ec_ouvert(s.code), 'max_membres', s.max_membres, 'duree', s.duree,
    'membre', v_membre, 'hote', s.hote = p_joueur,
    'tchat', case when v_membre then (select coalesce(max(id), 0) from public.echecs_messages where salon = s.code and not public._amis_bloque(p_joueur, joueur)) else 0 end,
    'membres', (select coalesce(jsonb_agg(jsonb_build_object('pseudo', m.pseudo, 'hote', m.joueur = s.hote, 'moi', m.joueur = p_joueur, 'en_ligne', m.vu_le > now() - interval '12 seconds',
        'parties', m.parties, 'victoires', m.victoires, 'nulles', m.nulles, 'titres', m.titres, 'avatar', a.avatar, 'bloque', public._amis_bloque(p_joueur, m.joueur)) order by m.rejoint_le, m.pseudo), '[]'::jsonb)
      from public.echecs_membres m left join public.amis_profils a on a.joueur = m.joueur where m.salon = s.code),
    'tournoi', v_tournoi, 'partie', case when v_id is not null then public._ec_vue_partie(v_id, p_joueur) end);
end $$;

-- L'autre joueur d'une partie n'est pas devant le salon : s'il est ami avec « de », le bandeau le prévient (une seule
-- invitation à la fois). Sans chrono, elle attend une semaine qu'il rouvre Quotidien ; avec un chrono, 10 minutes.
create or replace function public._ec_prevenir(p_code text, p_de text, p_vers text) returns void
language plpgsql set search_path to '' as $$
declare v_duree int;
begin
  select s.duree into v_duree from public.echecs_membres m join public.echecs_salons s on s.code = m.salon
  where m.salon = p_code and m.joueur = p_vers and m.joueur <> p_de and m.vu_le < now() - interval '12 seconds';
  if not found or not public._conv_amis(p_de, p_vers) then return; end if;
  delete from public.amis_invitations where de = p_de and vers = p_vers and jeu = 'echecs' and code = p_code;
  insert into public.amis_invitations (de, vers, jeu, code, expire_le) values (p_de, p_vers, 'echecs', p_code, now() + case when v_duree = 0 then interval '7 days' else interval '10 minutes' end);
end $$;

-- Tournoi : ouvrir la ronde suivante quand toutes les parties ouvertes sont finies, et clore le tournoi après la
-- dernière. Le vainqueur (les premiers, à égalité parfaite) gagne un titre. Sans effet pour un duel.
create or replace function public._ec_ronde(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.echecs_salons; g record;
begin
  select * into s from public.echecs_salons where code = p_code for update;
  if not found or s.genre <> 'tournoi' or s.tournoi = 0 or s.fini_le is not null then return; end if;
  loop
    exit when exists (select 1 from public.echecs_parties where salon = s.code and tournoi = s.tournoi and ronde <= s.ronde and gagnant is null);
    if s.ronde >= s.rondes then
      update public.echecs_salons set fini_le = now() where code = s.code;
      update public.echecs_membres m set titres = titres + 1 where m.salon = s.code
        and m.pseudo in (select x ->> 'pseudo' from jsonb_array_elements(public._ec_classement(s.code, s.tournoi, null)) x where (x ->> 'rang')::int = 1 and (x ->> 'points')::numeric > 0);
      return;
    end if;
    s.ronde := s.ronde + 1;
    update public.echecs_salons set ronde = s.ronde where code = s.code;
    update public.echecs_parties set tour_depuis = now() + interval '10 seconds' where salon = s.code and tournoi = s.tournoi and ronde = s.ronde and gagnant is null and s.duree > 0;
    for g in select blanc, noir from public.echecs_parties where salon = s.code and tournoi = s.tournoi and ronde = s.ronde and gagnant is null loop
      perform public._ec_prevenir(s.code, g.noir, g.blanc); perform public._ec_prevenir(s.code, g.blanc, g.noir);
    end loop;
  end loop;
end $$;
-- Fin d'une partie : p_gagnant est un camp (0 blancs, 1 noirs), 2 (nulle) ou 3 (annulée, elle ne compte pas).
create or replace function public._ec_finir(p_id bigint, p_gagnant int, p_fin text) returns void
language plpgsql set search_path to '' as $$
declare g public.echecs_parties;
begin
  update public.echecs_parties set gagnant = p_gagnant, fin = p_fin, tour_depuis = null, nulle_par = null, fin_le = now() where id = p_id and gagnant is null returning * into g;
  if not found then return; end if;
  if p_gagnant in (0, 1, 2) then
    update public.echecs_membres set parties = parties + 1, nulles = nulles + case when p_gagnant = 2 then 1 else 0 end,
      victoires = victoires + case when (joueur = g.blanc and p_gagnant = 0) or (joueur = g.noir and p_gagnant = 1) then 1 else 0 end
    where salon = g.salon and joueur in (g.blanc, g.noir);
  end if;
  if g.tournoi > 0 then perform public._ec_ronde(g.salon); end if;
end $$;
-- Les chronos à zéro : celui qui devait jouer perd, sauf si l'autre n'a plus que son roi (nulle). Le salon est verrouillé
-- d'abord, comme dans toutes les fonctions qui écrivent : jamais deux fins comptées, jamais d'attente croisée.
create or replace function public._ec_temps(p_code text) returns void
language plpgsql set search_path to '' as $$
declare g public.echecs_parties; v_camp int;
begin
  if not exists (select 1 from public.echecs_parties where salon = p_code and gagnant is null and tour_depuis + restes[n % 2 + 1] * interval '1 millisecond' <= now()) then return; end if;
  perform 1 from public.echecs_salons where code = p_code for update;
  for g in select * from public.echecs_parties where salon = p_code and gagnant is null and tour_depuis + restes[n % 2 + 1] * interval '1 millisecond' <= now() order by id for update loop
    v_camp := g.n % 2;
    update public.echecs_parties set restes[v_camp + 1] = 0 where id = g.id;
    perform public._ec_finir(g.id, case when public._ec_roi_seul(g.fen, 1 - v_camp) then 2 else 1 - v_camp end, 'temps');
  end loop;
end $$;
-- Une nouvelle partie de duel : p_blanc a les blancs.
create or replace function public._ec_partie_duel(p_code text, p_blanc text) returns void
language plpgsql set search_path to '' as $$
declare s public.echecs_salons; v_noir text;
begin
  select * into s from public.echecs_salons where code = p_code;
  select joueur into v_noir from public.echecs_membres where salon = p_code and joueur <> p_blanc limit 1;
  insert into public.echecs_parties (salon, tournoi, ronde, blanc, noir, restes) values (p_code, 0, s.ronde + 1, p_blanc, v_noir, array[s.duree * 1000, s.duree * 1000]);
  update public.echecs_salons set ronde = ronde + 1, expire_le = now() + interval '30 days' where code = p_code;
end $$;

-- =====================================================================================================================
-- Fonctions appelées par le jeu
-- =====================================================================================================================
-- Créer un salon. p_duree : secondes par joueur (60, 180, 300, 600, 900 ou 1200), 0 pour jouer sans chrono.
-- p_genre : 'duel' (2 joueurs) ou 'tournoi' (3 à 8 joueurs, lancé par l'hôte).
create or replace function public.ec_creer(p_joueur text, p_pseudo text, p_duree int, p_genre text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); v_genre text := coalesce(p_genre, 'duel'); i int;
begin
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if coalesce(p_duree, 0) not in (0, 60, 180, 300, 600, 900, 1200) then return jsonb_build_object('ok', false, 'raison', 'duree'); end if;
  if v_genre not in ('duel', 'tournoi') then return jsonb_build_object('ok', false, 'raison', 'genre'); end if;
  if (select count(*) from public.echecs_salons where hote = v_j and cree_le > now() - interval '1 day') >= 40 then return jsonb_build_object('ok', false, 'raison', 'trop_de_salons'); end if;
  delete from public.echecs_salons where expire_le < now() - interval '7 days';
  for i in 1..10 loop
    v_code := upper(translate(substr(md5(random()::text || clock_timestamp()::text), 1, 6), '01', 'KX'));
    exit when not exists (select 1 from public.echecs_salons where code = v_code);
  end loop;
  insert into public.echecs_salons (code, nom, hote, genre, max_membres, duree)
  values (v_code, (case when v_genre = 'duel' then 'Duel de ' else 'Tournoi de ' end) || v_pseudo, v_j, v_genre, case when v_genre = 'duel' then 2 else 8 end, coalesce(p_duree, 0));
  insert into public.echecs_membres (salon, joueur, pseudo) values (v_code, v_j, v_pseudo);
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;

-- Rejoindre. Duel : la première partie commence aussitôt, les couleurs sont tirées au sort. Tournoi : on attend que
-- l'hôte le lance ; celui qui arrive pendant un tournoi jouera le suivant.
create or replace function public.ec_rejoindre(p_code text, p_joueur text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.echecs_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo);
begin
  select * into s from public.echecs_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if exists (select 1 from public.echecs_membres where salon = s.code and joueur = v_j) then
    update public.echecs_membres set vu_le = now() where salon = s.code and joueur = v_j;
    return jsonb_build_object('ok', true, 'deja', true, 'genre', s.genre);
  end if;
  if public._amis_bloque(s.hote, v_j) or (s.genre = 'duel' and public._amis_bloque(v_j, s.hote)) then return jsonb_build_object('ok', false, 'raison', 'refuse'); end if;
  if (select count(*) from public.echecs_membres where salon = s.code) >= s.max_membres then return jsonb_build_object('ok', false, 'raison', 'complet'); end if;
  if exists (select 1 from public.echecs_membres where salon = s.code and lower(pseudo) = lower(v_pseudo)) then return jsonb_build_object('ok', false, 'raison', 'pseudo_pris'); end if;
  insert into public.echecs_membres (salon, joueur, pseudo) values (s.code, v_j, v_pseudo);
  update public.echecs_salons set expire_le = now() + interval '30 days' where code = s.code;
  if s.genre = 'duel' then
    perform public._ec_partie_duel(s.code, case when random() < 0.5 then s.hote else v_j end);
    perform public._ec_prevenir(s.code, v_j, s.hote);
  end if;
  return jsonb_build_object('ok', true, 'genre', s.genre);
end $$;

-- Lancer le tournoi (hôte) avec tous les joueurs présents dans le salon : 3 à 8. Chacun rencontre tous les autres une
-- fois ; l'ordre des joueurs est tiré au sort, les couleurs s'équilibrent (table tournante : à chaque ronde un joueur
-- reste en place et les autres tournent ; avec un nombre impair, l'un d'eux se repose à chaque ronde).
create or replace function public.ec_lancer(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.echecs_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_l text[]; n int; m int; r int; k int; a int; b int; v_blanc_a boolean;
begin
  perform public._ec_temps(upper(btrim(coalesce(p_code, ''))));
  select * into s from public.echecs_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.hote <> v_j then return jsonb_build_object('ok', false, 'raison', 'pas_hote'); end if;
  if s.genre <> 'tournoi' then return jsonb_build_object('ok', false, 'raison', 'genre'); end if;
  if not public._ec_ouvert(s.code) then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if s.tournoi > 0 and s.fini_le is null then return jsonb_build_object('ok', false, 'raison', 'en_cours'); end if;
  select array_agg(joueur order by random()) into v_l from public.echecs_membres where salon = s.code;
  n := cardinality(v_l);
  if n < 3 then return jsonb_build_object('ok', false, 'raison', 'pas_assez'); end if;
  m := n + n % 2;
  update public.echecs_salons set tournoi = tournoi + 1, ronde = 0, rondes = m - 1, fini_le = null, expire_le = now() + interval '30 days' where code = s.code;
  update public.echecs_membres set tournoi = s.tournoi + 1, forfait = false where salon = s.code;
  for r in 0 .. m - 2 loop
    for k in 0 .. m / 2 - 1 loop
      if k = 0 then a := r; b := m - 1; v_blanc_a := r % 2 = 0; else a := (r + k) % (m - 1); b := (r - k + m - 1) % (m - 1); v_blanc_a := k % 2 = 1; end if;
      continue when a >= n or b >= n;
      insert into public.echecs_parties (salon, tournoi, ronde, blanc, noir, restes)
      values (s.code, s.tournoi + 1, r + 1, v_l[(case when v_blanc_a then a else b end) + 1], v_l[(case when v_blanc_a then b else a end) + 1], array[s.duree * 1000, s.duree * 1000]);
    end loop;
  end loop;
  -- Sans chrono, toutes les rondes sont ouvertes d'un coup ; au chrono, _ec_ronde ouvre la première.
  if s.duree = 0 then update public.echecs_salons set ronde = m - 1 where code = s.code; end if;
  perform public._ec_ronde(s.code);
  return jsonb_build_object('ok', true, 'salon', public._ec_vue(s.code, v_j, null));
end $$;

-- Jouer un coup. p_partie : la partie ; p_n : le nombre de coups déjà joués que le téléphone a sous les yeux. S'il est
-- en retard, ou si le même coup part deux fois, rien n'est joué. « salon » : l'état à jour, renvoyé dans tous les cas.
create or replace function public.ec_jouer(p_code text, p_joueur text, p_partie bigint, p_n int, p_coup text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.echecs_salons; g public.echecs_parties; v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, '')));
  v_camp int; v_raison text; v_fen text; v_cle text; v_pos text[]; v_issue text; v_restes int[];
begin
  perform public._ec_temps(v_code);
  select * into s from public.echecs_salons where code = v_code for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if not exists (select 1 from public.echecs_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  select * into g from public.echecs_parties where id = p_partie and salon = s.code for update;
  v_camp := case when g.blanc = v_j then 0 when g.noir = v_j then 1 end;
  v_raison := case when not public._ec_ouvert(s.code) then 'ferme' when g.id is null or g.gagnant is not null or g.ronde > s.ronde then 'pas_de_partie'
    when v_camp is null then 'pas_ta_partie' when p_n is distinct from g.n then 'retard' when g.n % 2 <> v_camp then 'pas_ton_tour'
    when coalesce(p_coup, '') !~ '^[a-h][1-8][a-h][1-8][nbrq]?$' then 'coup' end;
  if v_raison is null and not (p_coup = any(public._ec_legaux(g.fen, public._ec_case(p_coup), false))) then v_raison := 'coup'; end if;
  if v_raison is not null then return jsonb_build_object('ok', false, 'raison', v_raison, 'salon', public._ec_vue(s.code, v_j, p_partie)); end if;
  v_fen := public._ec_apres(g.fen, p_coup); v_cle := array_to_string((string_to_array(v_fen, ' '))[1:4], ' ');
  v_pos := case when split_part(v_fen, ' ', 5) = '0' then array[v_cle] else g.positions || v_cle end;
  v_issue := public._ec_issue(v_fen);
  if v_issue is null and (select count(*) from unnest(v_pos) k where k = v_cle) >= 3 then v_issue := 'repetition'; end if;
  v_restes := g.restes;
  if g.tour_depuis is not null then v_restes[v_camp + 1] := greatest(1, v_restes[v_camp + 1] - public._ec_ecoule(g.tour_depuis)); end if;
  -- Duel : le chrono ne part qu'après le premier coup de chacun. Tournoi : il tourne dès le début de la ronde.
  update public.echecs_parties set coups = case when g.coups = '' then p_coup else g.coups || ' ' || p_coup end, n = g.n + 1, fen = v_fen, positions = v_pos, restes = v_restes, nulle_par = null,
    tour_depuis = case when s.duree > 0 and (g.tournoi > 0 or g.n + 1 >= 2) then now() end where id = g.id;
  update public.echecs_salons set expire_le = now() + interval '30 days' where code = s.code;
  update public.echecs_membres set vu_le = now() where salon = s.code and joueur = v_j;
  if v_issue is not null then perform public._ec_finir(g.id, case when v_issue = 'mat' then v_camp else 2 end, v_issue); end if;
  perform public._ec_prevenir(s.code, v_j, case when v_camp = 0 then g.noir else g.blanc end);
  return jsonb_build_object('ok', true, 'salon', public._ec_vue(s.code, v_j, p_partie));
end $$;

-- Proposer la nulle, l'accepter ou la refuser (p_action : 'proposer', 'accepter', 'refuser'). Une proposition tombe dès
-- qu'un coup est joué ; chaque joueur ne peut la refaire qu'après un coup de chacun.
create or replace function public.ec_nulle(p_code text, p_joueur text, p_partie bigint, p_action text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.echecs_salons; g public.echecs_parties; v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, ''))); v_camp int;
begin
  perform public._ec_temps(v_code);
  select * into s from public.echecs_salons where code = v_code for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into g from public.echecs_parties where id = p_partie and salon = s.code for update;
  v_camp := case when g.blanc = v_j then 0 when g.noir = v_j then 1 end;
  if v_camp is null then return jsonb_build_object('ok', false, 'raison', 'pas_ta_partie'); end if;
  if g.gagnant is not null or g.ronde > s.ronde or not public._ec_ouvert(s.code) then return jsonb_build_object('ok', false, 'raison', 'pas_de_partie', 'salon', public._ec_vue(s.code, v_j, p_partie)); end if;
  if p_action = 'accepter' or (p_action = 'proposer' and g.nulle_par = 1 - v_camp) then
    if g.nulle_par = 1 - v_camp then perform public._ec_finir(g.id, 2, 'accord'); end if;
  elsif p_action = 'refuser' then
    update public.echecs_parties set nulle_par = null where id = g.id;
  elsif p_action = 'proposer' then
    if g.nulle_par is null and g.n - g.nulle_n[v_camp + 1] < 2 then return jsonb_build_object('ok', false, 'raison', 'trop_tot', 'salon', public._ec_vue(s.code, v_j, p_partie)); end if;
    if g.nulle_par is null then
      update public.echecs_parties set nulle_par = v_camp, nulle_n[v_camp + 1] = g.n where id = g.id;
      perform public._ec_prevenir(s.code, v_j, case when v_camp = 0 then g.noir else g.blanc end);
    end if;
  else return jsonb_build_object('ok', false, 'raison', 'action');
  end if;
  return jsonb_build_object('ok', true, 'salon', public._ec_vue(s.code, v_j, p_partie));
end $$;

-- Abandonner une partie en cours : l'autre la gagne.
create or replace function public.ec_abandonner(p_code text, p_joueur text, p_partie bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.echecs_salons; g public.echecs_parties; v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, ''))); v_camp int;
begin
  perform public._ec_temps(v_code);
  select * into s from public.echecs_salons where code = v_code for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into g from public.echecs_parties where id = p_partie and salon = s.code for update;
  v_camp := case when g.blanc = v_j then 0 when g.noir = v_j then 1 end;
  if v_camp is null then return jsonb_build_object('ok', false, 'raison', 'pas_ta_partie'); end if;
  if g.gagnant is null and g.ronde <= s.ronde and public._ec_ouvert(s.code) then perform public._ec_finir(g.id, 1 - v_camp, 'abandon'); end if;
  return jsonb_build_object('ok', true, 'salon', public._ec_vue(s.code, v_j, p_partie));
end $$;

-- Duel : partie suivante, à la demande de l'un ou de l'autre ; les couleurs s'inversent. p_partie : la partie finie que
-- le téléphone affiche (si les deux touchent « Revanche » en même temps, une seule partie démarre).
create or replace function public.ec_rejouer(p_code text, p_joueur text, p_partie bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.echecs_salons; g public.echecs_parties; v_j text := left(coalesce(p_joueur, ''), 24);
begin
  select * into s from public.echecs_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found or not exists (select 1 from public.echecs_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.genre <> 'duel' then return jsonb_build_object('ok', false, 'raison', 'genre'); end if;
  if not public._ec_ouvert(s.code) then return jsonb_build_object('ok', false, 'raison', 'ferme', 'salon', public._ec_vue(s.code, v_j, null)); end if;
  select * into g from public.echecs_parties where salon = s.code and tournoi = 0 and ronde = s.ronde;
  if found and g.gagnant is not null and g.id = p_partie then
    perform public._ec_partie_duel(s.code, g.noir);
    perform public._ec_prevenir(s.code, v_j, case when g.blanc = v_j then g.noir else g.blanc end);
  end if;
  return jsonb_build_object('ok', true, 'salon', public._ec_vue(s.code, v_j, null));
end $$;

-- Quitter un tournoi. Pendant le tournoi : forfait, toutes ses parties non finies sont perdues (il reste au classement).
-- Avant ou après : il sort du salon (sauf l'hôte). Un duel ne se quitte pas : on abandonne la partie.
create or replace function public.ec_quitter(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.echecs_salons; g public.echecs_parties; v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, '')));
begin
  perform public._ec_temps(v_code);
  select * into s from public.echecs_salons where code = v_code for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.genre <> 'tournoi' then return jsonb_build_object('ok', false, 'raison', 'genre'); end if;
  if s.tournoi > 0 and s.fini_le is null and exists (select 1 from public.echecs_membres where salon = s.code and joueur = v_j and tournoi = s.tournoi) then
    update public.echecs_membres set forfait = true where salon = s.code and joueur = v_j;
    for g in select * from public.echecs_parties where salon = s.code and tournoi = s.tournoi and gagnant is null and v_j in (blanc, noir) order by id for update loop
      perform public._ec_finir(g.id, case when g.blanc = v_j then 1 else 0 end, 'forfait');
    end loop;
    perform public._ec_ronde(s.code);
    return jsonb_build_object('ok', true, 'forfait', true);
  end if;
  if s.hote <> v_j then delete from public.echecs_membres where salon = s.code and joueur = v_j; end if;
  return jsonb_build_object('ok', true);
end $$;

-- L'hôte termine le tournoi tout de suite : les parties non finies sont annulées (elles ne comptent pas), le classement
-- est arrêté. Sert quand un joueur ne revient pas dans un tournoi sans chrono.
create or replace function public.ec_clore(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.echecs_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, '')));
begin
  perform public._ec_temps(v_code);
  select * into s from public.echecs_salons where code = v_code for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.hote <> v_j then return jsonb_build_object('ok', false, 'raison', 'pas_hote'); end if;
  if s.genre <> 'tournoi' or s.tournoi = 0 or s.fini_le is not null then return jsonb_build_object('ok', false, 'raison', 'pas_de_tournoi'); end if;
  update public.echecs_parties set gagnant = 3, fin = 'annulee', tour_depuis = null, nulle_par = null, fin_le = now() where salon = s.code and tournoi = s.tournoi and gagnant is null;
  perform public._ec_ronde(s.code);
  return jsonb_build_object('ok', true, 'salon', public._ec_vue(s.code, v_j, null));
end $$;

-- État du salon, demandé toutes les secondes ou presque par un téléphone qui l'affiche. p_partie : la partie regardée.
-- Être là vaut réponse à l'invitation. Fait aussi tomber les chronos à zéro.
create or replace function public.ec_etat(p_code text, p_joueur text, p_partie bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, '')));
begin
  update public.echecs_membres set vu_le = now() where salon = v_code and joueur = v_j;
  if found then update public.amis_invitations set etat = 'acceptee' where vers = v_j and jeu = 'echecs' and code = v_code and etat = 'envoyee'; end if;
  perform public._ec_temps(v_code);
  return public._ec_vue(v_code, v_j, p_partie);
end $$;

-- Discussion du salon (les deux joueurs d'un duel, tous les joueurs d'un tournoi) : 140 caractères, un message par
-- seconde et 10 par demi-minute au plus, insultes masquées par le serveur (même filtre que les autres jeux).
create or replace function public.ec_dire(p_code text, p_joueur text, p_texte text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, ''))); v_pseudo text; v_texte text; v_id bigint;
begin
  select pseudo into v_pseudo from public.echecs_membres where salon = v_code and joueur = v_j;
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  v_texte := left(btrim(regexp_replace(coalesce(p_texte, ''), '[[:space:][:cntrl:]]+', ' ', 'g')), 140);
  if v_texte = '' then return jsonb_build_object('ok', false, 'raison', 'vide'); end if;
  if exists (select 1 from public.echecs_messages where salon = v_code and joueur = v_j and cree_le > now() - interval '1 second') then
    return jsonb_build_object('ok', false, 'raison', 'trop_vite'); end if;
  if (select count(*) from public.echecs_messages where salon = v_code and joueur = v_j and cree_le > now() - interval '30 seconds') >= 10 then
    return jsonb_build_object('ok', false, 'raison', 'trop'); end if;
  insert into public.echecs_messages (salon, joueur, pseudo, texte) values (v_code, v_j, v_pseudo, public._tchat_masquer(v_texte)) returning id into v_id;
  delete from public.echecs_messages where salon = v_code
    and id < (select min(x.id) from (select id from public.echecs_messages where salon = v_code order by id desc limit 60) x);
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
create or replace function public.ec_messages(p_code text, p_joueur text, p_apres bigint) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, '')));
begin
  if not exists (select 1 from public.echecs_membres where salon = v_code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  return jsonb_build_object('ok', true, 'messages', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'pseudo', x.pseudo, 'moi', x.joueur = v_j, 'texte', x.texte,
      't', (extract(epoch from x.cree_le) * 1000)::bigint) order by x.id), '[]'::jsonb)
    from (select * from public.echecs_messages where salon = v_code and id > coalesce(p_apres, 0) and not public._amis_bloque(v_j, joueur) order by id desc limit 40) x));
end $$;

-- =====================================================================================================================
-- Fonctions existantes, avec le jeu « echecs » en plus
-- =====================================================================================================================
-- Le salon d'une carte de conversation. « a_moi » et « duree » : puissance 4 et échecs (à ce joueur de jouer ; secondes
-- par joueur). « tournoi » : échecs seulement.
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
  end if;
  return coalesce(r, jsonb_build_object('ouvert', false, 'max', 0, 'nb', 0, 'membre', false));
end $$;
-- Bilan d'un salon, pour la carte et le total de la conversation. Échecs : parties finies (nulles comprises, annulées
-- exclues), gagnées par chacun.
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
-- Qui est visé par un blocage ou un signalement : {lien}, {conversation, membre | message}, ou {salon, pseudo | message}.
-- Un salon est celui des petits chevaux, sauf {jeu: "cartes"} (une table de cartes) et {jeu: "echecs"} (un salon d'échecs).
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
  elsif p_cible ->> 'jeu' = 'echecs' then
    select pseudo into v_moi from public.echecs_membres where salon = v_salon and joueur = p_joueur;
    if not found then return null; end if;
    if jsonb_typeof(p_cible -> 'message') = 'number' then
      select joueur, pseudo into v_cible, v_pseudo from public.echecs_messages where salon = v_salon and id = (p_cible ->> 'message')::numeric::bigint;
    else
      select joueur, pseudo into v_cible, v_pseudo from public.echecs_membres where salon = v_salon and lower(pseudo) = lower(btrim(coalesce(p_cible ->> 'pseudo', '')));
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
               select id, texte from public.chevaux_messages where coalesce(p_cible ->> 'jeu', '') not in ('cartes', 'echecs') and salon = c ->> 'salon' and joueur = c ->> 'joueur'
               union all
               select id, texte from public.cartes_messages where p_cible ->> 'jeu' = 'cartes' and salon = c ->> 'salon' and joueur = c ->> 'joueur'
               union all
               select id, texte from public.echecs_messages where p_cible ->> 'jeu' = 'echecs' and salon = c ->> 'salon' and joueur = c ->> 'joueur'
               union all   -- depuis une conversation : ses messages que celui qui signale a pu lire
               select x.id, x.texte from public.conv_messages x join public.conv_membres m on m.conversation = x.conversation and m.joueur = v_j and x.id > m.depuis
               where jsonb_typeof(p_cible -> 'conversation') = 'number' and x.conversation = (p_cible ->> 'conversation')::numeric::bigint and x.joueur = c ->> 'joueur' and x.genre = 'texte') y
             order by id desc limit 10) x));
  end if;
  if coalesce(p_bloquer, false) then perform public._amis_bloquer(v_j, c ->> 'joueur', c ->> 'pseudo'); end if;
  return jsonb_build_object('ok', true, 'pseudo', c ->> 'pseudo', 'deja', v_deja);
end $$;

-- ---------- Droits : seules les fonctions ec_* sont appelables avec la clé publique ----------
-- (« create or replace » ne change pas les droits des cinq fonctions existantes.)
revoke all on function public._ec_case(text), public._ec_nom(int), public._ec_plateau(text), public._ec_serrer(text), public._ec_attaquee(text, int, boolean), public._ec_bouger(text, int, int, text),
  public._ec_legaux(text, int, boolean), public._ec_apres(text, text), public._ec_issue(text), public._ec_roi_seul(text, int), public._ec_ecoule(timestamptz), public._ec_ouvert(text),
  public._ec_classement(text, int, text), public._ec_vue_partie(bigint, text), public._ec_vue(text, text, bigint), public._ec_prevenir(text, text, text), public._ec_ronde(text),
  public._ec_finir(bigint, int, text), public._ec_temps(text), public._ec_partie_duel(text, text) from public, anon, authenticated;
revoke all on function public.ec_creer(text, text, int, text), public.ec_rejoindre(text, text, text), public.ec_lancer(text, text), public.ec_jouer(text, text, bigint, int, text),
  public.ec_nulle(text, text, bigint, text), public.ec_abandonner(text, text, bigint), public.ec_rejouer(text, text, bigint), public.ec_quitter(text, text), public.ec_clore(text, text),
  public.ec_etat(text, text, bigint), public.ec_dire(text, text, text), public.ec_messages(text, text, bigint) from public, authenticated;
grant execute on function public.ec_creer(text, text, int, text), public.ec_rejoindre(text, text, text), public.ec_lancer(text, text), public.ec_jouer(text, text, bigint, int, text),
  public.ec_nulle(text, text, bigint, text), public.ec_abandonner(text, text, bigint), public.ec_rejouer(text, text, bigint), public.ec_quitter(text, text), public.ec_clore(text, text),
  public.ec_etat(text, text, bigint), public.ec_dire(text, text, text), public.ec_messages(text, text, bigint) to anon;

commit;
