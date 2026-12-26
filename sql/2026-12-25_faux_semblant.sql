-- Quotidien — jeu « Faux-semblant » entre amis (25/12/2026).
--
-- Un salon (code de 6 caractères), 3 à 10 joueurs, une partie de plusieurs manches. À chaque manche, les Initiés ont tous
-- le même mot, le Décalé un mot proche, le Sans-Mot rien. Chacun donne un indice, on discute, on vote en secret ; le plus
-- désigné sort et son rôle est montré. Règles communes avec semblant.js (répartition, indice refusé), comparées par
-- tests/test_semblant_sql.js.
--
-- SECRETS. Un téléphone ne reçoit que le mot de son joueur. Seul le Sans-Mot apprend son rôle ; un Décalé reçoit
-- exactement la même réponse qu'un Initié (même forme, mêmes refus). Le rôle d'un autre n'est donné qu'à sa sortie, les
-- deux mots et tous les rôles à la fin de la manche. Les votes ne sont donnés qu'au dépouillement ; d'ici là, on sait
-- seulement qui a voté. L'essai raté d'un Sans-Mot est gardé pour la fin : il renseignerait les joueurs encore en jeu.
-- LA BANQUE DE MOTS N'EST PAS ICI : le dépôt est public. La table fx_mots est créée vide ; les paires sont dans le dépôt
-- privé quotidien-contenu (faux_semblant/), avec le fichier qui les charge. Sans elles, aucune partie ne part.
--
-- Phases (fx_salons.phase) : attente → [mots → indices → discussion → vote → (devine) → sortie → indices…] → resultat →
-- manche suivante… → fin. Mode « table » : on parle à voix haute, « parole » remplace mots, indices et discussion, rien
-- n'est chronométré et c'est le meneur (l'hôte, ou le premier joueur présent s'il s'absente) qui fait avancer.
-- Pas de tâche planifiée : le premier appel après l'heure dite fait avancer la manche d'une phase (_fx_avancer).
-- « pas » : numéro qui change à chaque phase et à chaque joueur ; un envoi fait sur un écran périmé est écarté.
-- Absent : passé une fois son temps sans être là, un joueur n'a plus que 10 secondes, et le vote ne l'attend plus.
--
-- Fonctions existantes qui apprennent le jeu « semblant » : _conv_salon, _conv_bilan, am_inviter, _amis_bloquer
-- (recopiées de sql/2026-12-23_bataille.sql), _amis_cible, am_signaler (de sql/2026-12-22_echecs.sql), _rv_salon, _rv_pret,
-- _rv_etat, rv_repondre (de sql/2026-12-24_revanche_acceptee.sql). Leur version de référence est DÉSORMAIS ICI : rejouer
-- l'un de ces fichiers, ou celui d'un jeu plus ancien, impose de rejouer celui-ci ensuite.
-- GARDE-FOU : si la base connaît un jeu que ce fichier ne connaît pas, il s'arrête sans rien changer.
-- « crayon » (Coup de crayon, 26/12/2026) est admis par les contraintes ; ce jeu ajoute lui-même ses lignes aux fonctions
-- communes : après avoir rejoué ce fichier-ci, rejouer sql/2026-12-26_coup_de_crayon.sql.
-- À passer après tous les autres fichiers de jeux, le petit bac (lecture des mots _bac_*) et la revanche. Se rejoue tel quel.
-- Retour arrière : rejouer les fonctions communes des trois fichiers ci-dessus, supprimer fx_* et _fx_*, les lignes
-- « semblant » de conv_messages, amis_invitations et revanches, remettre les contraintes « jeu », puis les tables fx_*.

begin;

do $$
declare v_def text; v_inconnus text;
begin
  for v_def in select pg_catalog.pg_get_constraintdef(c.oid) from pg_catalog.pg_constraint c where c.conname in ('amis_invitations_jeu_check', 'conv_messages_jeu_check') loop
    select string_agg(m[1], ', ') into v_inconnus from regexp_matches(v_def, '''([a-z0-9_]+)''', 'g') m where m[1] not in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur', 'yams', 'szpaki', 'bataille', 'semblant', 'crayon');
    if v_inconnus is not null then
      raise exception 'Faux-semblant : la base connaît un jeu que ce fichier ne connaît pas (%). Reporter ce jeu dans les fonctions communes et les deux contraintes « jeu » de ce fichier avant de le rejouer.', v_inconnus;
    end if;
  end loop;
end $$;

create table if not exists public.fx_mots (      -- la banque : deux mots proches, connus de tous
  id int primary key,
  a text not null,
  b text not null,
  niveau int not null check (niveau between 1 and 3)
);
create table if not exists public.fx_salons (
  code text primary key,
  nom text not null,
  hote text not null,
  max_membres int not null default 10,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '30 days',
  -- Réglages de l'hôte, modifiables hors partie.
  mode text not null default 'distance' check (mode in ('distance', 'table')),
  niveau int not null default 0 check (niveau between 0 and 3),        -- 0 : tous les niveaux
  nb_manches int not null default 3 check (nb_manches in (1, 3, 5, 10)),
  decales int, sansmots int,                                           -- null : répartition conseillée
  -- Partie et manche en cours.
  partie int not null default 0,
  finies int not null default 0,                                       -- parties allées au bout
  manche int not null default 0,                                       -- dans la partie
  phase text not null default 'attente',
  phase_le timestamptz not null default now(),
  phase_fin timestamptz,                                               -- null : pas de chrono
  pas int not null default 0,
  tour int not null default 0,
  ordre int[] not null default '{}',                                   -- sièges, dans l'ordre de parole de ce tour
  courant int,                                                         -- siège qui donne son indice
  scrutin int not null default 0,                                      -- 1 : vote ; 2 : nouveau vote entre ex æquo
  candidats int[],                                                     -- null : tous les joueurs en jeu
  sans_sortie int not null default 0,                                  -- tours de suite sans sortie
  dernier jsonb,                                                       -- ce qui vient d'arriver (dépouillement, sortie)
  devineur int,
  essai text,
  issue text,                                                          -- 'inities', 'infiltres' ou 'sansmot'
  mot_inities text, mot_decales text,
  vues int[] not null default '{}'                                     -- paires déjà sorties dans ce salon
);
create table if not exists public.fx_membres (
  salon text not null references public.fx_salons(code) on delete cascade,
  joueur text not null,
  siege int not null,
  pseudo text not null,
  rejoint_le timestamptz not null default now(),
  vu_le timestamptz not null default now(),
  pret boolean not null default false,         -- prêt à jouer (salon), ou prêt à voter (discussion)
  joue boolean not null default false,         -- joue la manche en cours
  role int not null default 0,                 -- 0 Initié, 1 Décalé, 2 Sans-Mot
  rang int not null default 0,                 -- place dans l'ordre de parole de la manche
  sorti int,                                   -- tour de sa sortie ; null : en jeu
  sorti_par text,                              -- 'vote', 'sort' ou 'abandon'
  vote int,
  auto boolean not null default false,         -- absent : ses tours sont écourtés
  points int not null default 0,               -- dans la partie
  gain int not null default 0,                 -- à la dernière manche
  jouees int not null default 0,               -- manches jouées dans la partie
  parties int not null default 0,
  victoires int not null default 0,
  primary key (salon, joueur),
  unique (salon, siege)
);
create table if not exists public.fx_indices (   -- indices de la manche en cours
  id bigint generated always as identity primary key,
  salon text not null references public.fx_salons(code) on delete cascade,
  tour int not null,
  siege int not null,
  texte text                                   -- null : temps écoulé
);
create table if not exists public.fx_messages (  -- discussion de la partie (les 60 derniers du salon)
  id bigint generated always as identity primary key,
  salon text not null references public.fx_salons(code) on delete cascade,
  joueur text not null,
  pseudo text not null,
  texte text not null,
  manche int not null,                         -- « partie * 100 + manche » : seuls ceux de la manche sont montrés
  cree_le timestamptz not null default now()
);
create index if not exists fx_indices_salon on public.fx_indices (salon, id);
create index if not exists fx_messages_salon on public.fx_messages (salon, id);
alter table public.fx_mots enable row level security;
alter table public.fx_salons enable row level security;
alter table public.fx_membres enable row level security;
alter table public.fx_indices enable row level security;
alter table public.fx_messages enable row level security;
revoke all on public.fx_mots, public.fx_salons, public.fx_membres, public.fx_indices, public.fx_messages from public, anon, authenticated;

alter table public.amis_invitations drop constraint if exists amis_invitations_jeu_check;
alter table public.amis_invitations add constraint amis_invitations_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur', 'yams', 'szpaki', 'bataille', 'semblant', 'crayon'));
alter table public.conv_messages drop constraint if exists conv_messages_jeu_check;
alter table public.conv_messages add constraint conv_messages_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur', 'yams', 'szpaki', 'bataille', 'semblant', 'crayon'));

-- ---------- Règles communes avec semblant.js ----------
-- [Initiés, Décalés, Sans-Mot] pour n joueurs. Une répartition choisie qui ne va pas pour n (aucun infiltré, ou pas plus
-- d'Initiés que d'infiltrés) laisse la place à celle conseillée.
create or replace function public._fx_repartition(n int, p_decales int, p_sansmots int) returns int[]
language sql immutable set search_path to '' as $$
  select case when p_decales >= 0 and p_sansmots >= 0 and p_decales + p_sansmots >= 1 and n - p_decales - p_sansmots > p_decales + p_sansmots
    then array[n - p_decales - p_sansmots, p_decales, p_sansmots]
    else case n when 3 then array[2, 1, 0] when 4 then array[3, 1, 0] when 5 then array[3, 1, 1] when 6 then array[4, 1, 1] when 7 then array[4, 2, 1]
      when 8 then array[5, 2, 1] when 9 then array[6, 2, 1] when 10 then array[6, 3, 1] end end
$$;
-- Un texte lu sans accents, majuscules ni pluriel, mot par mot.
create or replace function public._fx_tige(t text) returns text
language sql immutable set search_path to '' as $$
  select coalesce(string_agg(regexp_replace(w.m, '^(.{3,})[sx]$', '\1'), ' ' order by w.n), '') from unnest(string_to_array(public._bac_norme(t), ' ')) with ordinality as w(m, n)
$$;
create or replace function public._fx_cle(t text) returns text
language sql immutable set search_path to '' as $$ select replace(public._fx_tige(public._bac_sans_article(public._bac_norme(t))), ' ', '') $$;
-- Le texte contient-il le mot ? Dès 4 lettres, où qu'il soit ; plus court, seulement en mot entier (« riz », « horizon »).
create or replace function public._fx_contient(t text, p_mot text) returns boolean
language sql immutable set search_path to '' as $$
  select public._bac_norme(p_mot) <> '' and ((length(replace(public._bac_norme(p_mot), ' ', '')) >= 4 and position(public._bac_norme(p_mot) in public._bac_norme(t)) > 0)
    or position(' ' || public._fx_tige(p_mot) || ' ' in ' ' || public._fx_tige(t) || ' ') > 0 or public._fx_cle(t) = public._fx_cle(p_mot))
$$;
-- Pourquoi un indice est refusé : 'vide', 'long', 'mot' (contient le mot du joueur), 'deja' (déjà donné) ; null s'il est bon.
create or replace function public._fx_refus(t text, p_mot text, p_deja text[]) returns text
language sql immutable set search_path to '' as $$
  select case when public._fx_cle(t) = '' then 'vide' when length(t) > 30 or cardinality(string_to_array(public._bac_norme(t), ' ')) > 4 then 'long'
    when public._fx_contient(t, coalesce(p_mot, '')) then 'mot'
    when exists (select 1 from unnest(p_deja) d where public._fx_cle(d) = public._fx_cle(t)) then 'deja' end
$$;

-- ---------- Ce qu'un joueur voit ----------
create or replace function public._fx_en_cours(p_phase text) returns boolean language sql immutable set search_path to '' as $$ select p_phase not in ('attente', 'fin') $$;
create or replace function public._fx_meneur(p_code text) returns int
language sql stable set search_path to '' as $$
  select m.siege from public.fx_membres m join public.fx_salons s on s.code = m.salon where m.salon = p_code
  order by (m.vu_le > now() - interval '20 seconds') desc, (m.joueur = s.hote) desc, m.siege limit 1
$$;
create or replace function public._fx_vue(p_code text, p_joueur text) returns jsonb
language plpgsql stable set search_path to '' as $$
declare s public.fx_salons; moi public.fx_membres; v_nb int; v_clos boolean; v_meneur int; v_rep int[]; v_manche jsonb := null;
begin
  select * into s from public.fx_salons where code = p_code;
  if not found then return jsonb_build_object('existe', false); end if;
  select * into moi from public.fx_membres where salon = s.code and joueur = p_joueur;
  select count(*) into v_nb from public.fx_membres where salon = s.code;
  v_clos := s.phase in ('resultat', 'fin'); v_meneur := public._fx_meneur(s.code); v_rep := public._fx_repartition(greatest(v_nb, 3), s.decales, s.sansmots);
  if moi.joueur is not null and s.partie > 0 then
    v_manche := jsonb_build_object('numero', s.manche, 'nb', s.nb_manches, 'phase', s.phase, 'pas', s.pas, 'tour', s.tour, 'courant', s.courant, 'ordre', to_jsonb(s.ordre),
      'reste_ms', case when s.phase_fin is not null then greatest(0, extract(epoch from s.phase_fin - now()) * 1000)::int end,
      'je_joue', moi.joue, 'sans_mot', moi.joue and moi.role = 2,
      'mot', case when not moi.joue then null when moi.role = 0 then s.mot_inities when moi.role = 1 then s.mot_decales end,
      'repartition', (select jsonb_build_array(count(*) filter (where role = 0), count(*) filter (where role = 1), count(*) filter (where role = 2)) from public.fx_membres where salon = s.code and joue),
      'indices', (select coalesce(jsonb_agg(jsonb_build_object('tour', i.tour, 'siege', i.siege, 'texte', i.texte) order by i.id), '[]'::jsonb) from public.fx_indices i where i.salon = s.code),
      'messages', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'pseudo', x.pseudo, 'moi', x.joueur = p_joueur, 'texte', x.texte) order by x.id), '[]'::jsonb)
        from public.fx_messages x where x.salon = s.code and x.manche = s.partie * 100 + s.manche and not public._amis_bloque(p_joueur, x.joueur)),
      'scrutin', s.scrutin, 'candidats', to_jsonb(s.candidats), 'mon_vote', case when s.phase = 'vote' then moi.vote end, 'devineur', s.devineur, 'dernier', s.dernier,
      'issue', case when v_clos then s.issue end, 'essai', case when v_clos then s.essai end,
      'mots', case when v_clos and s.issue is not null then jsonb_build_array(s.mot_inities, s.mot_decales) end);
  end if;
  return jsonb_build_object('existe', true, 'code', s.code, 'nom', s.nom, 'ouvert', s.expire_le > now(), 'max_membres', s.max_membres, 'membre', moi.joueur is not null, 'hote', s.hote = p_joueur,
    'meneur', moi.siege is not null and moi.siege = v_meneur, 'en_cours', public._fx_en_cours(s.phase),
    'reglages', jsonb_build_object('mode', s.mode, 'niveau', s.niveau, 'manches', s.nb_manches, 'repartition', to_jsonb(v_rep), 'choisie', s.decales is not null and v_rep[2] = s.decales and v_rep[3] = s.sansmots),
    'membres', (select jsonb_agg(jsonb_build_object('siege', m.siege, 'pseudo', m.pseudo, 'moi', m.joueur = p_joueur, 'hote', m.joueur = s.hote, 'en_ligne', m.vu_le > now() - interval '12 seconds', 'avatar', p.avatar,
        'meneur', m.siege = v_meneur, 'pret', m.pret, 'joue', m.joue, 'sorti', m.sorti, 'sorti_par', m.sorti_par, 'role', case when m.joue and (m.sorti is not null or (v_clos and s.issue is not null)) then m.role end,
        'a_vote', s.phase = 'vote' and m.vote is not null, 'points', m.points, 'gain', case when v_clos then m.gain end, 'jouees', m.jouees, 'parties', m.parties, 'victoires', m.victoires) order by m.siege)
      from public.fx_membres m left join public.amis_profils p on p.joueur = m.joueur where m.salon = s.code),
    'partie', case when s.partie > 0 and moi.joueur is not null then jsonb_build_object('numero', s.partie, 'finie', s.phase = 'fin') end,
    'manche', v_manche, 'revanche', public._rv_vue('semblant', s.code, p_joueur));
end $$;

-- ---------- Déroulement (l'appelant tient le verrou du salon) ----------
create or replace function public._fx_phase(p_code text, p_phase text, p_secondes int) returns void
language sql set search_path to '' as $$
  update public.fx_salons set phase = p_phase, phase_le = now(), pas = pas + 1, phase_fin = case when mode = 'distance' and p_secondes is not null then now() + make_interval(secs => p_secondes) end where code = p_code
$$;
-- Le joueur suivant de ce tour, ou la discussion quand tout le monde est passé. p_apres : place, dans l'ordre, du dernier passé.
create or replace function public._fx_parler(p_code text, p_apres int) returns void
language plpgsql set search_path to '' as $$
declare s public.fx_salons; v_siege int; v_auto boolean;
begin
  select * into s from public.fx_salons where code = p_code;
  select m.siege, m.auto into v_siege, v_auto from unnest(s.ordre) with ordinality o(siege, n) join public.fx_membres m on m.salon = p_code and m.siege = o.siege
    where o.n > p_apres and m.joue and m.sorti is null order by o.n limit 1;
  update public.fx_salons set courant = v_siege where code = p_code;
  if v_siege is null then
    update public.fx_membres set pret = false where salon = p_code;
    perform public._fx_phase(p_code, 'discussion', 90);
  else perform public._fx_phase(p_code, 'indices', case when v_auto then 10 else 45 end); end if;
end $$;
-- Un nouveau tour : l'ordre de la manche, décalé d'un joueur à chaque tour.
create or replace function public._fx_tour(p_code text) returns void
language plpgsql set search_path to '' as $$
declare v_mode text;
begin
  update public.fx_salons s set tour = s.tour + 1, scrutin = 0, candidats = null, courant = null, devineur = null,
    ordre = (select array_agg(m.siege order by (m.rang - s.tour + 100 * x.nb) % x.nb) from public.fx_membres m, (select count(*)::int as nb from public.fx_membres where salon = p_code and joue) x where m.salon = p_code and m.joue and m.sorti is null)
    where code = p_code returning mode into v_mode;
  if v_mode = 'table' then perform public._fx_phase(p_code, 'parole', null); else perform public._fx_parler(p_code, 0); end if;
end $$;
-- Une manche : ceux qui sont là jouent (3 au moins, sinon faux). Paire, côté, rôles et ordre de parole sont tirés ici.
create or replace function public._fx_manche(p_code text, p_presence int) returns boolean
language plpgsql set search_path to '' as $$
declare s public.fx_salons; v_sieges int[]; v_roles int[]; r int[]; n int; p public.fx_mots; v_envers boolean := random() < 0.5; v_rang int[];
begin
  select * into s from public.fx_salons where code = p_code;
  select array_agg(siege order by random()) into v_sieges from public.fx_membres where salon = p_code and vu_le > now() - make_interval(secs => p_presence);
  n := coalesce(cardinality(v_sieges), 0);
  if n < 3 then return false; end if;
  -- Une paire neuve pour ce salon ; quand toutes celles du niveau sont sorties, elles redeviennent possibles, sauf la dernière.
  select * into p from public.fx_mots where s.niveau in (0, niveau) and not id = any(s.vues) order by random() limit 1;
  if not found then
    s.vues := array(select v from unnest(s.vues) v where s.niveau > 0 and not exists (select 1 from public.fx_mots where id = v and niveau = s.niveau)) || s.vues[cardinality(s.vues)];
    select * into p from public.fx_mots where s.niveau in (0, niveau) and not id = any(s.vues) order by random() limit 1;
    if not found then return false; end if;
  end if;
  -- v_sieges est mélangé : les premiers sont Décalés, les suivants Sans-Mot, les autres Initiés.
  r := public._fx_repartition(n, s.decales, s.sansmots);
  v_roles := array_fill(1, array[r[2]]) || array_fill(2, array[r[3]]) || array_fill(0, array[r[1]]);
  -- L'ordre de parole : un autre mélange ; si le Sans-Mot y est premier, il échange sa place avec un joueur qui a un mot.
  select array_agg(k order by random()) into v_rang from generate_series(1, n) k;
  if v_roles[v_rang[1]] = 2 then
    n := (select i from generate_subscripts(v_rang, 1) i where v_roles[v_rang[i]] <> 2 order by random() limit 1);
    r[1] := v_rang[1]; v_rang[1] := v_rang[n]; v_rang[n] := r[1];
  end if;
  update public.fx_membres set joue = false, sorti = null, sorti_par = null, vote = null, pret = false, auto = false, gain = 0, role = 0, rang = 0 where salon = p_code;
  update public.fx_membres m set joue = true, jouees = m.jouees + 1, role = v_roles[array_position(v_sieges, m.siege)], rang = array_position(v_rang, array_position(v_sieges, m.siege)) - 1
    where m.salon = p_code and m.siege = any(v_sieges);
  delete from public.fx_indices where salon = p_code;
  update public.fx_salons set manche = manche + 1, tour = 0, ordre = '{}', courant = null, scrutin = 0, candidats = null, sans_sortie = 0, dernier = null, devineur = null, essai = null, issue = null,
    mot_inities = case when v_envers then p.b else p.a end, mot_decales = case when v_envers then p.a else p.b end, vues = s.vues || p.id, expire_le = now() + interval '30 days' where code = p_code;
  if s.mode = 'table' then perform public._fx_tour(p_code); else perform public._fx_phase(p_code, 'mots', 10); end if;
  return true;
end $$;
create or replace function public._fx_partie(p_code text) returns boolean
language plpgsql set search_path to '' as $$
begin
  if (select count(*) from public.fx_membres where salon = p_code and vu_le > now() - interval '12 seconds') < 3 or not exists (select 1 from public.fx_mots) then return false; end if;
  update public.fx_salons set partie = partie + 1, manche = 0 where code = p_code;
  update public.fx_membres set points = 0, jouees = 0 where salon = p_code;
  return public._fx_manche(p_code, 12);
end $$;
-- La partie s'arrête. p_complete : toutes les manches ont été jouées (sinon elle ne compte pour personne).
create or replace function public._fx_finir(p_code text, p_complete boolean) returns void
language plpgsql set search_path to '' as $$
declare v_max int;
begin
  if p_complete then
    select max(points) into v_max from public.fx_membres where salon = p_code and jouees > 0;
    update public.fx_membres set parties = parties + 1, victoires = victoires + case when points = v_max and v_max > 0 then 1 else 0 end where salon = p_code and jouees > 0;
    update public.fx_salons set finies = finies + 1 where code = p_code;
  end if;
  update public.fx_membres set pret = false where salon = p_code;
  perform public._fx_phase(p_code, 'fin', null);
end $$;
-- Qui a gagné la manche ? Points : Initié 2 (même sorti), Décalé 10 et Sans-Mot 6 s'ils sont encore en jeu ; un Sans-Mot
-- qui trouve le mot est seul à marquer. Un joueur qui a abandonné ne marque rien.
create or replace function public._fx_gagner(p_code text, p_issue text) returns void
language plpgsql set search_path to '' as $$
declare s public.fx_salons;
begin
  update public.fx_salons set issue = p_issue where code = p_code returning * into s;
  update public.fx_membres set gain = case p_issue when 'inities' then case when role = 0 then 2 else 0 end when 'sansmot' then case when siege = s.devineur then 6 else 0 end
      else case when sorti is not null or role = 0 then 0 when role = 1 then 10 else 6 end end
    where salon = p_code and joue and sorti_par is distinct from 'abandon';
  update public.fx_membres set points = points + gain where salon = p_code and joue;
  if s.manche >= s.nb_manches then perform public._fx_finir(p_code, true); else perform public._fx_phase(p_code, 'resultat', 25); end if;
end $$;
create or replace function public._fx_verdict(p_code text) returns text
language sql stable set search_path to '' as $$
  select case when count(*) filter (where role > 0) = 0 then 'inities' when count(*) filter (where role = 0) <= 1 then 'infiltres' end from public.fx_membres where salon = p_code and joue and sorti is null
$$;
create or replace function public._fx_suite(p_code text) returns void
language plpgsql set search_path to '' as $$
declare v text := public._fx_verdict(p_code);
begin
  if v is not null then perform public._fx_gagner(p_code, v); else perform public._fx_phase(p_code, 'sortie', 8); end if;
end $$;
create or replace function public._fx_voter(p_code text, p_scrutin int, p_candidats int[]) returns void
language plpgsql set search_path to '' as $$
begin
  update public.fx_membres set vote = null where salon = p_code;
  update public.fx_salons set scrutin = p_scrutin, candidats = p_candidats, courant = null where code = p_code;
  perform public._fx_phase(p_code, 'vote', 30);
end $$;
-- Dépouillement. Égalité (ou aucun vote) : nouveau vote entre les ex æquo ; encore égalité : personne ne sort ; deux tours
-- de suite sans sortie : tirage au sort entre les ex æquo.
create or replace function public._fx_depouiller(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.fx_salons; v_votes jsonb; v_ex int[]; v_max int; v_sort boolean := false; v_sorti int; m public.fx_membres;
begin
  select * into s from public.fx_salons where code = p_code;
  update public.fx_membres set auto = true where salon = p_code and joue and sorti is null and vote is null and vu_le < now() - interval '12 seconds';
  select coalesce(jsonb_agg(jsonb_build_object('de', siege, 'pour', vote) order by siege), '[]'::jsonb) into v_votes from public.fx_membres where salon = p_code and joue and sorti is null and vote is not null;
  select array_agg(x.vote order by x.vote), max(x.n) into v_ex, v_max from (select vote, count(*)::int as n, max(count(*)) over () as maxi from public.fx_membres where salon = p_code and joue and sorti is null and vote is not null group by vote) x where x.n = x.maxi;
  if v_ex is null then v_ex := coalesce(s.candidats, (select array_agg(siege order by siege) from public.fx_membres where salon = p_code and joue and sorti is null)); end if;
  if v_max is null or cardinality(v_ex) > 1 then
    if s.scrutin = 1 then
      update public.fx_salons set dernier = jsonb_build_object('quoi', 'egalite', 'votes', v_votes, 'ex', to_jsonb(v_ex)) where code = p_code;
      perform public._fx_voter(p_code, 2, v_ex); return;
    end if;
    if s.sans_sortie = 0 then
      update public.fx_salons set sans_sortie = 1, dernier = jsonb_build_object('quoi', 'personne', 'votes', v_votes, 'ex', to_jsonb(v_ex)) where code = p_code;
      perform public._fx_phase(p_code, 'sortie', 8); return;
    end if;
    v_sort := true;
  end if;
  v_sorti := v_ex[1 + floor(random() * cardinality(v_ex))::int];   -- tiré une seule fois, avant la mise à jour
  update public.fx_membres set sorti = s.tour, sorti_par = case when v_sort then 'sort' else 'vote' end where salon = p_code and siege = v_sorti returning * into m;
  update public.fx_salons set sans_sortie = 0, devineur = case when m.role = 2 then m.siege end,
    dernier = jsonb_build_object('quoi', 'sorti', 'siege', m.siege, 'role', m.role, 'sort', v_sort, 'votes', v_votes, 'ex', to_jsonb(v_ex)) where code = p_code;
  if m.role = 2 then perform public._fx_phase(p_code, 'devine', 30); else perform public._fx_suite(p_code); end if;
end $$;
-- Fait avancer d'une phase si l'heure est passée, ou si plus personne ne manque.
create or replace function public._fx_avancer(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.fx_salons;
begin
  select * into s from public.fx_salons where code = p_code;
  if not found or s.expire_le <= now() or s.phase = 'fin' or (s.phase <> 'attente' and s.phase_le > now() - interval '2 hours' and (s.phase_fin is null or s.phase_fin > now())) then return; end if;
  select * into s from public.fx_salons where code = p_code for update;
  if s.phase = 'attente' then
    if (select count(*) >= 3 and bool_and(pret) from public.fx_membres where salon = p_code and vu_le > now() - interval '12 seconds') then perform public._fx_partie(p_code); end if;
    return;
  end if;
  if s.phase = 'fin' then return; end if;
  -- Manche laissée en plan depuis deux heures, ou partie sans assez de joueurs depuis dix minutes : on s'arrête là.
  if s.phase_le < now() - interval '2 hours' or (s.phase = 'resultat' and s.phase_fin < now() - interval '10 minutes') then perform public._fx_finir(p_code, false); return; end if;
  if s.phase_fin is null or s.phase_fin > now() then return; end if;
  case s.phase
    when 'mots' then perform public._fx_tour(p_code);
    when 'indices' then
      insert into public.fx_indices (salon, tour, siege) values (p_code, s.tour, s.courant);
      update public.fx_membres set auto = true where salon = p_code and siege = s.courant and vu_le < now() - interval '12 seconds';
      perform public._fx_parler(p_code, array_position(s.ordre, s.courant));
    when 'discussion' then perform public._fx_voter(p_code, 1, null);
    when 'vote' then perform public._fx_depouiller(p_code);
    when 'devine' then perform public._fx_suite(p_code);
    when 'sortie' then perform public._fx_tour(p_code);
    when 'resultat' then perform public._fx_manche(p_code, 30);
    else null;
  end case;
end $$;
-- Les amis qui ne sont pas devant le salon reçoivent une invitation (bandeau).
create or replace function public._fx_prevenir(p_code text, p_de text) returns void
language plpgsql set search_path to '' as $$
declare v_vers text;
begin
  for v_vers in select joueur from public.fx_membres where salon = p_code and joueur <> p_de and vu_le < now() - interval '12 seconds' loop
    if public._conv_amis(p_de, v_vers) then
      delete from public.amis_invitations where de = p_de and vers = v_vers and jeu = 'semblant' and code = p_code;
      insert into public.amis_invitations (de, vers, jeu, code, expire_le) values (p_de, v_vers, 'semblant', p_code, now() + interval '10 minutes');
    end if;
  end loop;
end $$;

-- ---------- Fonctions appelées par le jeu ----------
create or replace function public.fx_creer(p_joueur text, p_pseudo text, p_mode text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); i int;
begin
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if p_mode is null or p_mode not in ('distance', 'table') then return jsonb_build_object('ok', false, 'raison', 'mode'); end if;
  if (select count(*) from public.fx_salons where hote = v_j and cree_le > now() - interval '1 day') >= 40 then return jsonb_build_object('ok', false, 'raison', 'trop_de_salons'); end if;
  delete from public.fx_salons where expire_le < now() - interval '7 days';
  for i in 1..10 loop
    v_code := upper(translate(substr(md5(random()::text || clock_timestamp()::text), 1, 6), '01', 'KX'));
    exit when not exists (select 1 from public.fx_salons where code = v_code);
  end loop;
  insert into public.fx_salons (code, nom, hote, mode) values (v_code, 'Salon de ' || v_pseudo, v_j, p_mode);
  insert into public.fx_membres (salon, joueur, siege, pseudo) values (v_code, v_j, 0, v_pseudo);
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;
-- Rejoindre, même en pleine partie : on regarde la manche en cours et on joue la suivante.
create or replace function public.fx_rejoindre(p_code text, p_joueur text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.fx_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo);
begin
  select * into s from public.fx_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if exists (select 1 from public.fx_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', true, 'deja', true); end if;
  if public._amis_bloque(s.hote, v_j) or public._amis_bloque(v_j, s.hote) then return jsonb_build_object('ok', false, 'raison', 'refuse'); end if;
  if (select count(*) from public.fx_membres where salon = s.code) >= s.max_membres then return jsonb_build_object('ok', false, 'raison', 'complet'); end if;
  if exists (select 1 from public.fx_membres where salon = s.code and lower(pseudo) = lower(v_pseudo)) then return jsonb_build_object('ok', false, 'raison', 'pseudo_pris'); end if;
  insert into public.fx_membres (salon, joueur, siege, pseudo) select s.code, v_j, min(k), v_pseudo from generate_series(0, s.max_membres - 1) k where not exists (select 1 from public.fx_membres where salon = s.code and siege = k);
  update public.fx_salons set expire_le = now() + interval '30 days' where code = s.code;
  if s.phase = 'attente' then perform public._fx_prevenir(s.code, v_j); end if;
  return jsonb_build_object('ok', true);
end $$;
-- Réglages (hôte, hors partie) : {mode, niveau, manches, decales, sansmots} ; decales null : répartition conseillée.
create or replace function public.fx_reglages(p_code text, p_joueur text, p_reglages jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.fx_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_nb int; v_d int; v_s int;
begin
  select * into s from public.fx_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.hote <> v_j then return jsonb_build_object('ok', false, 'raison', 'pas_hote'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if public._fx_en_cours(s.phase) then return jsonb_build_object('ok', false, 'raison', 'en_cours', 'salon', public._fx_vue(s.code, v_j)); end if;
  if p_reglages ? 'decales' then
    v_d := (p_reglages ->> 'decales')::int; v_s := (p_reglages ->> 'sansmots')::int;
    select greatest(count(*)::int, 3) into v_nb from public.fx_membres where salon = s.code;
    if v_d is not null and public._fx_repartition(v_nb, v_d, v_s) is distinct from array[v_nb - v_d - v_s, v_d, v_s] then return jsonb_build_object('ok', false, 'raison', 'repartition', 'salon', public._fx_vue(s.code, v_j)); end if;
    update public.fx_salons set decales = v_d, sansmots = case when v_d is not null then v_s end where code = s.code;
  end if;
  update public.fx_salons set mode = coalesce(p_reglages ->> 'mode', mode), niveau = coalesce((p_reglages ->> 'niveau')::int, niveau), nb_manches = coalesce((p_reglages ->> 'manches')::int, nb_manches) where code = s.code;
  delete from public.revanches where jeu = 'semblant' and code = s.code;   -- règles changées : une revanche déjà acceptée est à accepter à nouveau
  return jsonb_build_object('ok', true, 'salon', public._fx_vue(s.code, v_j));
exception when check_violation or invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('ok', false, 'raison', 'reglages');
end $$;
-- « Je suis prêt » : la première partie part quand tous les joueurs en ligne le sont (3 au moins).
create or replace function public.fx_pret(p_code text, p_joueur text, p_pret boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.fx_salons;
begin
  select * into s from public.fx_salons where code = v_code for update;
  if not found or not exists (select 1 from public.fx_membres where salon = v_code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme', 'salon', public._fx_vue(v_code, v_j)); end if;
  if not exists (select 1 from public.fx_mots) then return jsonb_build_object('ok', false, 'raison', 'banque', 'salon', public._fx_vue(v_code, v_j)); end if;
  if s.phase = 'attente' then
    update public.fx_membres set pret = coalesce(p_pret, false), vu_le = now() where salon = v_code and joueur = v_j;
    perform public._fx_avancer(v_code);
    if exists (select 1 from public.fx_salons where code = v_code and partie > 0) then perform public._fx_prevenir(v_code, v_j); end if;
  end if;
  return jsonb_build_object('ok', true, 'salon', public._fx_vue(v_code, v_j));
end $$;
-- Contrôles communs aux actions d'une manche : verrouille le salon, le met à l'heure, rend la raison d'un refus (ou null).
create or replace function public._fx_refuser(p_code text, p_joueur text, p_pas int, p_phases text[]) returns text
language plpgsql set search_path to '' as $$
declare s public.fx_salons;
begin
  select * into s from public.fx_salons where code = p_code for update;
  if not found or not exists (select 1 from public.fx_membres where salon = p_code and joueur = p_joueur) then return 'pas_membre'; end if;
  if s.expire_le <= now() then return 'ferme'; end if;
  perform public._fx_avancer(p_code);
  select * into s from public.fx_salons where code = p_code;
  update public.fx_membres set vu_le = now(), auto = false where salon = p_code and joueur = p_joueur;
  if s.pas is distinct from p_pas or not s.phase = any(p_phases) then return 'retard'; end if;
  return null;
end $$;
create or replace function public.fx_indice(p_code text, p_joueur text, p_pas int, p_texte text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.fx_salons; m public.fx_membres; v_non text; v_texte text;
begin
  v_non := public._fx_refuser(v_code, v_j, p_pas, array['indices']);
  if v_non is null then
    select * into s from public.fx_salons where code = v_code; select * into m from public.fx_membres where salon = v_code and joueur = v_j;
    v_texte := btrim(regexp_replace(coalesce(p_texte, ''), '[[:space:][:cntrl:]<>]+', ' ', 'g'));
    v_non := case when s.courant is distinct from m.siege then 'pas_ton_tour'
      else public._fx_refus(v_texte, case m.role when 0 then s.mot_inities when 1 then s.mot_decales end, (select array_agg(texte) from public.fx_indices where salon = v_code and texte is not null)) end;
    if v_non is null then
      insert into public.fx_indices (salon, tour, siege, texte) values (v_code, s.tour, m.siege, public._tchat_masquer(v_texte));
      perform public._fx_parler(v_code, array_position(s.ordre, m.siege));
    end if;
  end if;
  return jsonb_build_object('ok', v_non is null, 'raison', v_non, 'salon', public._fx_vue(v_code, v_j));
end $$;
-- Écrire dans la discussion : pendant la discussion et le vote, pour les joueurs encore en jeu seulement.
create or replace function public.fx_dire(p_code text, p_joueur text, p_texte text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.fx_salons; m public.fx_membres; v_texte text; v_non text;
begin
  select * into s from public.fx_salons where code = v_code; select * into m from public.fx_membres where salon = v_code and joueur = v_j;
  if m.joueur is null then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  v_texte := left(btrim(regexp_replace(coalesce(p_texte, ''), '[[:space:][:cntrl:]]+', ' ', 'g')), 140);
  v_non := case when s.expire_le <= now() then 'ferme' when not m.joue or m.sorti is not null then 'sorti' when s.mode <> 'distance' or s.phase not in ('discussion', 'vote') then 'retard' when v_texte = '' then 'vide'
    when exists (select 1 from public.fx_messages where salon = v_code and joueur = v_j and cree_le > now() - interval '1 second') then 'trop_vite'
    when (select count(*) from public.fx_messages where salon = v_code and joueur = v_j and cree_le > now() - interval '30 seconds') >= 10 then 'trop' end;
  if v_non is null then
    insert into public.fx_messages (salon, joueur, pseudo, texte, manche) values (v_code, v_j, m.pseudo, public._tchat_masquer(v_texte), s.partie * 100 + s.manche);
    delete from public.fx_messages where salon = v_code and id < (select min(x.id) from (select id from public.fx_messages where salon = v_code order by id desc limit 60) x);
  end if;
  return jsonb_build_object('ok', v_non is null, 'raison', v_non, 'salon', public._fx_vue(v_code, v_j));
end $$;
-- Voter (on peut changer d'avis tant que tout le monde n'a pas voté). Les absents déjà constatés ne sont pas attendus.
create or replace function public.fx_voter(p_code text, p_joueur text, p_pas int, p_cible int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.fx_salons; m public.fx_membres; v_non text;
begin
  v_non := public._fx_refuser(v_code, v_j, p_pas, array['vote']);
  if v_non is null then
    select * into s from public.fx_salons where code = v_code; select * into m from public.fx_membres where salon = v_code and joueur = v_j;
    v_non := case when not m.joue or m.sorti is not null then 'sorti' when p_cible is null or p_cible = m.siege or not exists (select 1 from public.fx_membres where salon = v_code and siege = p_cible and joue and sorti is null)
      or (s.candidats is not null and not p_cible = any(s.candidats)) then 'cible' end;
    if v_non is null then
      update public.fx_membres set vote = p_cible where salon = v_code and joueur = v_j;
      if not exists (select 1 from public.fx_membres where salon = v_code and joue and sorti is null and vote is null and not auto) then perform public._fx_depouiller(v_code); end if;
    end if;
  end if;
  return jsonb_build_object('ok', v_non is null, 'raison', v_non, 'salon', public._fx_vue(v_code, v_j));
end $$;
-- L'essai du Sans-Mot éliminé : le mot des Initiés, au pluriel ou à une petite faute près (comme au petit bac).
create or replace function public.fx_deviner(p_code text, p_joueur text, p_pas int, p_texte text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.fx_salons; v_non text; v_texte text;
begin
  v_non := public._fx_refuser(v_code, v_j, p_pas, array['devine']);
  if v_non is null then
    select * into s from public.fx_salons where code = v_code; v_texte := left(btrim(regexp_replace(coalesce(p_texte, ''), '[[:space:][:cntrl:]<>]+', ' ', 'g')), 40);
    v_non := case when s.devineur is distinct from (select siege from public.fx_membres where salon = v_code and joueur = v_j) then 'pas_ton_tour' when public._bac_norme(v_texte) = '' then 'vide' end;
    if v_non is null then
      update public.fx_salons set essai = public._tchat_masquer(v_texte) where code = v_code;
      if public._bac_meme(v_texte, s.mot_inities, '') then perform public._fx_gagner(v_code, 'sansmot'); else perform public._fx_suite(v_code); end if;
    end if;
  end if;
  return jsonb_build_object('ok', v_non is null, 'raison', v_non, 'salon', public._fx_vue(v_code, v_j));
end $$;
-- Passer à la suite. Discussion : chaque joueur en jeu se dit prêt à voter. Le reste, au meneur : ouvrir le vote, le clore,
-- continuer (mode « table ») ; lancer la manche suivante sans attendre.
create or replace function public.fx_suite(p_code text, p_joueur text, p_pas int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.fx_salons; m public.fx_membres; v_non text;
begin
  v_non := public._fx_refuser(v_code, v_j, p_pas, array['discussion', 'parole', 'vote', 'devine', 'sortie', 'resultat']);
  if v_non is null then
    select * into s from public.fx_salons where code = v_code; select * into m from public.fx_membres where salon = v_code and joueur = v_j;
    if s.phase = 'discussion' then
      if not m.joue or m.sorti is not null then v_non := 'sorti';
      else
        update public.fx_membres set pret = true where salon = v_code and joueur = v_j;
        if not exists (select 1 from public.fx_membres where salon = v_code and joue and sorti is null and not pret and vu_le > now() - interval '12 seconds') then perform public._fx_voter(v_code, 1, null); end if;
      end if;
    elsif m.siege is distinct from public._fx_meneur(v_code) then v_non := 'pas_meneur';
    elsif s.phase = 'resultat' then if not public._fx_manche(v_code, 30) then v_non := 'seul'; end if;
    elsif s.mode <> 'table' then v_non := 'retard';
    elsif s.phase = 'parole' then perform public._fx_voter(v_code, 1, null);
    elsif s.phase = 'vote' then perform public._fx_depouiller(v_code);
    elsif s.phase = 'sortie' then perform public._fx_tour(v_code);
    elsif exists (select 1 from public.fx_membres where salon = v_code and siege = s.devineur and vu_le > now() - interval '12 seconds') then v_non := 'devine';   -- il est là : on le laisse chercher
    else perform public._fx_suite(v_code); end if;
  end if;
  return jsonb_build_object('ok', v_non is null, 'raison', v_non, 'salon', public._fx_vue(v_code, v_j));
end $$;
-- Abandonner la manche : le joueur sort (rôle montré, pas d'essai pour un Sans-Mot) et ne marque rien.
create or replace function public.fx_abandonner(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.fx_salons; m public.fx_membres; v text;
begin
  select * into s from public.fx_salons where code = v_code for update;
  if not found or not exists (select 1 from public.fx_membres where salon = v_code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  perform public._fx_avancer(v_code);
  select * into s from public.fx_salons where code = v_code; select * into m from public.fx_membres where salon = v_code and joueur = v_j;
  if s.expire_le > now() and s.phase not in ('attente', 'resultat', 'fin') and m.joue and (m.sorti is null or (s.phase = 'devine' and s.devineur = m.siege)) then
    update public.fx_membres set sorti = coalesce(sorti, greatest(s.tour, 1)), sorti_par = 'abandon' where salon = v_code and joueur = v_j;
    if s.phase = 'devine' then
      if s.devineur = m.siege then perform public._fx_suite(v_code); end if;   -- sinon, on attend la fin de l'essai
    else
      update public.fx_salons set dernier = jsonb_build_object('quoi', 'abandon', 'siege', m.siege, 'role', m.role) where code = v_code;
      v := public._fx_verdict(v_code);
      if v is not null then perform public._fx_gagner(v_code, v);
      elsif s.phase = 'indices' and s.courant = m.siege then perform public._fx_parler(v_code, array_position(s.ordre, m.siege));
      elsif s.phase = 'vote' then perform public._fx_voter(v_code, 1, null); end if;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'salon', public._fx_vue(v_code, v_j));
end $$;
-- L'état du salon, demandé en boucle par chaque téléphone. Être là vaut réponse à l'invitation ; un absent qui revient
-- pendant son tour retrouve son temps entier.
create or replace function public.fx_etat(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, ''))); m public.fx_membres; v_du boolean;
begin
  select * into m from public.fx_membres where salon = v_code and joueur = v_j;
  -- Toujours le salon avant ses membres, comme les autres fonctions : sinon deux téléphones qui appellent en même temps se
  -- bloquent l'un l'autre. Quand rien n'est à faire avancer, le salon n'est pas touché.
  select case s.phase when 'fin' then false
      when 'attente' then (select count(*) >= 3 and bool_and(x.pret) from public.fx_membres x where x.salon = s.code and x.vu_le > now() - interval '12 seconds')
      else coalesce(s.phase_fin <= now(), false) or s.phase_le <= now() - interval '2 hours' end into v_du from public.fx_salons s where s.code = v_code;
  if v_du then perform 1 from public.fx_salons where code = v_code for update; end if;
  if m.joueur is not null then
    if m.auto then
      perform 1 from public.fx_salons where code = v_code for update;
      update public.fx_salons set phase_fin = now() + interval '45 seconds' where code = v_code and phase = 'indices' and courant = m.siege and phase_fin > now();
    end if;
    update public.fx_membres set vu_le = now(), auto = false where salon = v_code and joueur = v_j;
    update public.amis_invitations set etat = 'acceptee' where vers = v_j and jeu = 'semblant' and code = v_code and etat = 'envoyee';
  end if;
  if v_du then perform public._fx_avancer(v_code); end if;
  return public._fx_vue(v_code, v_j);
end $$;
-- La revanche acceptée par tous (rv_repondre) : une nouvelle partie, points remis à zéro.
create or replace function public._fx_relancer(p_code text, p_joueur text, p_partie int) returns jsonb
language plpgsql set search_path to '' as $$
declare s public.fx_salons;
begin
  select * into s from public.fx_salons where code = p_code for update;
  if not found or s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if s.phase = 'fin' and s.partie = p_partie and not public._fx_partie(p_code) then return jsonb_build_object('ok', false, 'raison', 'seul'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Fonctions existantes, avec le jeu « semblant » en plus ----------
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
  elsif p_jeu = 'semblant' then   -- « a_moi » : la manche attend l'indice, l'essai ou le vote de ce joueur ; pas de durée
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false),
        'a_moi', s.expire_le > now() and coalesce(bool_or(m.joueur = p_joueur and ((s.phase = 'indices' and s.courant = m.siege) or (s.phase = 'devine' and s.devineur = m.siege)
          or (s.phase = 'vote' and m.joue and m.sorti is null and m.vote is null))), false)) into r
    from public.fx_salons s left join public.fx_membres m on m.salon = s.code where s.code = p_code group by s.code;
  end if;
  return coalesce(r, jsonb_build_object('ouvert', false, 'max', 0, 'nb', 0, 'membre', false));
end $$;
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
  elsif p_jeu = 'semblant' then
    select s.finies into v_n from public.fx_salons s where s.code = p_code;
    select jsonb_agg(jsonb_build_object('j', joueur, 'p', pseudo, 'v', victoires) order by victoires desc, pseudo) into v_scores from public.fx_membres where salon = p_code and parties > 0;
  end if;
  if v_n is null then return null; end if;
  return jsonb_build_object('n', greatest(v_n, 0), 'scores', coalesce(v_scores, '[]'::jsonb));
end $$;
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
    when 'semblant' then exists (select 1 from public.fx_membres m join public.fx_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now())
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
  update public.fx_salons s set expire_le = now() where s.expire_le > now() and s.hote in (p_qui, p_cible)
    and exists (select 1 from public.fx_membres where salon = s.code and joueur = p_qui) and exists (select 1 from public.fx_membres where salon = s.code and joueur = p_cible);
end $$;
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
  elsif p_cible ->> 'jeu' = 'semblant' then
    select pseudo into v_moi from public.fx_membres where salon = v_salon and joueur = p_joueur;
    if not found then return null; end if;
    if jsonb_typeof(p_cible -> 'message') = 'number' then
      select joueur, pseudo into v_cible, v_pseudo from public.fx_messages where salon = v_salon and id = (p_cible ->> 'message')::numeric::bigint;
    else
      select joueur, pseudo into v_cible, v_pseudo from public.fx_membres where salon = v_salon and lower(pseudo) = lower(btrim(coalesce(p_cible ->> 'pseudo', '')));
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
               select id, texte from public.chevaux_messages where coalesce(p_cible ->> 'jeu', '') not in ('cartes', 'echecs', 'semblant') and salon = c ->> 'salon' and joueur = c ->> 'joueur'
               union all
               select id, texte from public.cartes_messages where p_cible ->> 'jeu' = 'cartes' and salon = c ->> 'salon' and joueur = c ->> 'joueur'
               union all
               select id, texte from public.echecs_messages where p_cible ->> 'jeu' = 'echecs' and salon = c ->> 'salon' and joueur = c ->> 'joueur'
               union all
               select id, texte from public.fx_messages where p_cible ->> 'jeu' = 'semblant' and salon = c ->> 'salon' and joueur = c ->> 'joueur'
               union all   -- depuis une conversation : ses messages que celui qui signale a pu lire
               select x.id, x.texte from public.conv_messages x join public.conv_membres m on m.conversation = x.conversation and m.joueur = v_j and x.id > m.depuis
               where jsonb_typeof(p_cible -> 'conversation') = 'number' and x.conversation = (p_cible ->> 'conversation')::numeric::bigint and x.joueur = c ->> 'joueur' and x.genre = 'texte') y
             order by id desc limit 10) x));
  end if;
  if coalesce(p_bloquer, false) then perform public._amis_bloquer(v_j, c ->> 'joueur', c ->> 'pseudo'); end if;
  return jsonb_build_object('ok', true, 'pseudo', c ->> 'pseudo', 'deja', v_deja);
end $$;
create or replace function public._rv_salon(p_jeu text, p_code text) returns jsonb
language plpgsql stable set search_path to '' as $$
declare r jsonb; v_table text;
begin
  case p_jeu
    when 'puissance' then v_table := 'p4_membres'; select jsonb_build_object('partie', partie, 'finie', gagnant is not null, 'hote', hote) into r from public.p4_salons where code = p_code;
    when 'navale' then v_table := 'bn_membres'; select jsonb_build_object('partie', partie, 'finie', gagnant is not null, 'hote', hote) into r from public.bn_salons where code = p_code;
    when 'dames' then v_table := 'dm_membres'; select jsonb_build_object('partie', partie, 'finie', gagnant is not null, 'hote', hote) into r from public.dm_salons where code = p_code;
    when 'yams' then v_table := 'ym_membres'; select jsonb_build_object('partie', partie, 'finie', partie > 0 and gagnant is not null, 'hote', hote) into r from public.ym_salons where code = p_code;
    when 'szpaki' then v_table := 'sz_membres'; select jsonb_build_object('partie', partie, 'finie', partie > 0 and gagnant is not null, 'hote', hote) into r from public.sz_salons where code = p_code;
    when 'bataille' then v_table := 'bt_membres'; select jsonb_build_object('partie', partie, 'finie', partie > 0 and gagnant is not null, 'hote', hote) into r from public.bt_salons where code = p_code;
    when 'semblant' then v_table := 'fx_membres'; select jsonb_build_object('partie', partie, 'finie', phase = 'fin', 'hote', hote, 'min', 3) into r from public.fx_salons where code = p_code;   -- « min » : pas de partie à moins de 3
    when 'echecs' then v_table := 'echecs_membres'; select jsonb_build_object('partie', g.id, 'finie', g.gagnant is not null, 'hote', s.hote) into r
      from public.echecs_salons s join public.echecs_parties g on g.salon = s.code and g.tournoi = 0 and g.ronde = s.ronde where s.code = p_code and s.genre = 'duel';
    -- Réglages de la partie qui vient de finir : ils servent si personne n'en a choisi d'autres.
    when 'chevaux' then v_table := 'chevaux_membres'; select jsonb_build_object('partie', partie, 'finie', coalesce(jsonb_typeof(etat -> 'gagnant') <> 'null', false), 'hote', hote,
        'params', jsonb_build_object('total', jsonb_array_length(sieges), 'nb', etat -> 'nb', 'bots', (select coalesce(jsonb_agg(x -> 'pseudo'), '[]'::jsonb) from jsonb_array_elements(sieges) x where (x ->> 'bot')::boolean))) into r
      from public.chevaux_salons where code = p_code;
    when 'cartes' then v_table := 'cartes_membres'; select jsonb_build_object('partie', partie, 'finie', coalesce(jsonb_typeof(etat -> 'champion') <> 'null', false), 'hote', hote,
        'params', jsonb_build_object('total', jsonb_array_length(sieges), 'regles', etat -> 'regles', 'bots', (select coalesce(jsonb_agg(x -> 'pseudo'), '[]'::jsonb) from jsonb_array_elements(sieges) x where (x ->> 'bot')::boolean))) into r
      from public.cartes_salons where code = p_code;
    else return null;
  end case;
  if r is null then return null; end if;
  execute format('select $1 || jsonb_build_object(''membres'', coalesce(jsonb_agg(jsonb_build_object(''j'', joueur, ''pseudo'', pseudo, ''ici'', vu_le > now() - interval ''12 seconds'') order by pseudo), ''[]''::jsonb)) from public.%I where salon = $2', v_table)
    into r using r, p_code;
  return r;
end $$;
create or replace function public._rv_pret(p_salon jsonb, p_accords text[]) returns boolean
language sql immutable set search_path to '' as $$
  select count(*) filter (where m ->> 'j' = any(p_accords)) >= least(coalesce((p_salon ->> 'min')::int, 2), count(*)) and count(*) > 0
     and count(*) filter (where (m ->> 'ici')::boolean and not m ->> 'j' = any(p_accords)) = 0
  from jsonb_array_elements(p_salon -> 'membres') m
$$;
create or replace function public._rv_etat(p_jeu text, p_code text, p_joueur text) returns jsonb
language sql stable set search_path to '' as $$
  select case p_jeu when 'puissance' then public._p4_vue(p_code, p_joueur) when 'navale' then public._bn_vue(p_code, p_joueur) when 'dames' then public._dm_vue(p_code, p_joueur)
    when 'echecs' then public._ec_vue(p_code, p_joueur, null) when 'yams' then public._ym_vue(p_code, p_joueur) when 'szpaki' then public._sz_vue(p_code, p_joueur) when 'bataille' then public._bt_vue(p_code, p_joueur) when 'semblant' then public._fx_vue(p_code, p_joueur) end
$$;
create or replace function public.rv_repondre(p_jeu text, p_code text, p_joueur text, p_partie bigint, p_oui boolean, p_params jsonb default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s jsonb; rv public.revanches; p jsonb; r jsonb; v_hote text; v_neuf boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('revanche ' || coalesce(p_jeu, '') || v_code, 0));
  s := public._rv_salon(p_jeu, v_code);
  if s is null or not exists (select 1 from jsonb_array_elements(s -> 'membres') m where m ->> 'j' = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if not (s ->> 'finie')::boolean or (s ->> 'partie')::bigint is distinct from p_partie then
    return jsonb_build_object('ok', true, 'lancee', false, 'salon', public._rv_etat(p_jeu, v_code, v_j)); end if;
  delete from public.revanches where maj < now() - interval '60 days';
  select * into rv from public.revanches where jeu = p_jeu and code = v_code;
  if not found or rv.partie <> p_partie then rv := row(p_jeu, v_code, p_partie, '{}'::text[], null, null, now())::public.revanches; end if;
  if not coalesce(p_oui, false) then
    if v_j = any(rv.accords) then rv.accords := array_remove(rv.accords, v_j); else rv.accords := '{}'; rv.refus := v_j; end if;
  else
    v_neuf := cardinality(rv.accords) = 0;
    if not v_j = any(rv.accords) then rv.accords := rv.accords || v_j; end if;
    rv.refus := null;
    if v_j = s ->> 'hote' and jsonb_typeof(p_params) = 'object' and pg_column_size(p_params) < 4000 then
      -- L'hôte a changé les règles : les autres doivent les accepter à nouveau.
      if rv.params is not null and rv.params - 'bots' <> p_params - 'bots' then rv.accords := array[v_j]; end if;
      rv.params := p_params;
    end if;
  end if;
  insert into public.revanches values (rv.jeu, rv.code, rv.partie, rv.accords, rv.refus, rv.params, now())
    on conflict (jeu, code) do update set partie = excluded.partie, accords = excluded.accords, refus = excluded.refus, params = excluded.params, maj = now();
  if coalesce(p_oui, false) and public._rv_pret(s, rv.accords) then
    p := coalesce(rv.params, s -> 'params'); v_hote := s ->> 'hote';
    r := case p_jeu
      when 'puissance' then public._p4_relancer(v_code, v_j, p_partie::int) when 'navale' then public._bn_relancer(v_code, v_j, p_partie::int) when 'dames' then public._dm_relancer(v_code, v_j, p_partie::int)
      when 'echecs' then public._ec_relancer(v_code, v_j, p_partie) when 'yams' then public._ym_relancer(v_code, v_j, p_partie::int) when 'szpaki' then public._sz_relancer(v_code, v_j, p_partie::int) when 'bataille' then public._bt_relancer(v_code, v_j, p_partie::int) when 'semblant' then public._fx_relancer(v_code, v_j, p_partie::int)
      when 'chevaux' then public._ch_relancer(v_code, v_hote, least(9, coalesce((p ->> 'total')::numeric, 2))::int, least(9, coalesce((p ->> 'nb')::numeric, 2))::int, p -> 'bots')
      when 'cartes' then public._dc_relancer(v_code, v_hote, least(9, coalesce((p ->> 'total')::numeric, 2))::int, p -> 'regles', p -> 'bots') end;
    if (r ->> 'ok')::boolean then delete from public.revanches where jeu = p_jeu and code = v_code; end if;
    return r || jsonb_build_object('lancee', (r ->> 'ok')::boolean, 'salon', public._rv_etat(p_jeu, v_code, v_j));
  end if;
  -- Première proposition : l'ami qui a quitté le jeu reçoit une invitation (les mêmes règles que pour un coup joué).
  if v_neuf then
    case p_jeu when 'puissance' then perform public._p4_prevenir(v_code, v_j); when 'navale' then perform public._bn_prevenir(v_code, v_j); when 'dames' then perform public._dm_prevenir(v_code, v_j);
      when 'echecs' then perform public._ec_prevenir(v_code, v_j, m ->> 'j') from jsonb_array_elements(s -> 'membres') m where m ->> 'j' <> v_j;
      when 'yams' then perform public._ym_prevenir(v_code, v_j, true); when 'szpaki' then perform public._sz_prevenir(v_code, v_j, true); when 'bataille' then perform public._bt_prevenir(v_code, v_j); when 'semblant' then perform public._fx_prevenir(v_code, v_j); else null; end case;
  end if;
  return jsonb_build_object('ok', true, 'lancee', false, 'salon', public._rv_etat(p_jeu, v_code, v_j));
exception when invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('ok', false, 'raison', 'reglages');
end $$;

-- ---------- Droits : seules les fonctions fx_* sont appelables avec la clé publique ----------
-- (« create or replace » ne change pas les droits des fonctions existantes.)
revoke all on function public._fx_repartition(int, int, int),
  public._fx_tige(text),
  public._fx_cle(text),
  public._fx_contient(text, text),
  public._fx_refus(text, text, text[]),
  public._fx_en_cours(text),
  public._fx_meneur(text),
  public._fx_vue(text, text),
  public._fx_phase(text, text, int),
  public._fx_parler(text, int),
  public._fx_tour(text),
  public._fx_manche(text, int),
  public._fx_partie(text),
  public._fx_finir(text, boolean),
  public._fx_gagner(text, text),
  public._fx_verdict(text),
  public._fx_suite(text),
  public._fx_voter(text, int, int[]),
  public._fx_depouiller(text),
  public._fx_avancer(text),
  public._fx_prevenir(text, text),
  public._fx_refuser(text, text, int, text[]),
  public._fx_relancer(text, text, int) from public, anon, authenticated;
revoke all on function public.fx_creer(text, text, text),
  public.fx_rejoindre(text, text, text),
  public.fx_reglages(text, text, jsonb),
  public.fx_pret(text, text, boolean),
  public.fx_indice(text, text, int, text),
  public.fx_dire(text, text, text),
  public.fx_voter(text, text, int, int),
  public.fx_deviner(text, text, int, text),
  public.fx_suite(text, text, int),
  public.fx_abandonner(text, text),
  public.fx_etat(text, text) from public, authenticated;
grant execute on function public.fx_creer(text, text, text),
  public.fx_rejoindre(text, text, text),
  public.fx_reglages(text, text, jsonb),
  public.fx_pret(text, text, boolean),
  public.fx_indice(text, text, int, text),
  public.fx_dire(text, text, text),
  public.fx_voter(text, text, int, int),
  public.fx_deviner(text, text, int, text),
  public.fx_suite(text, text, int),
  public.fx_abandonner(text, text),
  public.fx_etat(text, text) to anon;

commit;
