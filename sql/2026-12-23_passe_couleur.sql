-- Quotidien — mini-jeu « Passe-couleur » entre amis (23/12/2026).
--
-- Un jeu d'adresse (couleur.js) : une bille monte d'un bond à chaque toucher et ne traverse que les obstacles de sa
-- couleur. Entre amis, c'est une COURSE à deux sur le même parcours, chacun sur son téléphone, en même temps.
-- Un duel (code de 6 caractères) : deux joueurs, une manche après l'autre. Format choisi à la création :
--   'facile', 'moyen', 'difficile' : le premier arrivé à la ligne gagne ; au bout du temps (2 min, 2 min 30, 3 min),
--       c'est le plus haut ;
--   'express30', 'express60' : le plus haut au bout de 30 ou 60 secondes.
-- Une manche : les deux joueurs se disent prêts (pc_pret) ; quand les deux le sont, et présents, le départ est donné
-- 4 secondes plus tard. Le serveur tire la graine du parcours (la même pour les deux) et tient l'horloge : départ, fin
-- du temps, clôture. Chaque téléphone joue sa bille et dit où il en est environ une fois par seconde (pc_progres).
-- CE QUE LE SERVEUR VÉRIFIE, ET CE QU'IL NE VÉRIFIE PAS : il ne rejoue pas la bille (60 images par seconde, ce serait
-- hors de proportion). Il refuse ce qui est impossible : une hauteur que la bille n'a pas pu atteindre depuis le départ
-- même en montant sans arrêt (470 unités par seconde, voir ELAN dans couleur.js), une hauteur qui redescend, un temps
-- d'arrivée hors de l'horloge du serveur (au plus 3 secondes de moins que ce qu'il a compté, pour ne pas punir une
-- connexion lente), une annonce après la clôture. Un téléphone modifié peut donc mentir dans ces limites : c'est un jeu
-- entre amis. Les jeux de réflexion (dames, échecs, puissance 4…) restent vérifiés coup par coup.
-- Hauteurs en unités du parcours (10 unités = 1 mètre). Siège 0 : celui qui a créé le duel ; siège 1 : son adversaire.
-- Gagnant : le siège, ou 2 (égalité). Fin : 'arrivee', 'temps' ou 'abandon'.
-- Quand un joueur rejoint, se dit prêt ou relance et que son ami n'est pas sur le duel, l'ami reçoit une invitation
-- (bandeau, 10 minutes).
--
-- Quatre fonctions existantes apprennent le jeu « couleur » : _conv_salon et _conv_bilan (carte et résultats dans une
-- conversation), am_inviter, _amis_bloquer (un blocage ferme les duels entre les deux). Leur version de référence est
-- DÉSORMAIS ICI : rejouer sql/2026-12-21_amis_petits_chevaux.sql, sql/2026-12-22_conversations.sql,
-- sql/2026-12-22_puissance4.sql, sql/2026-12-22_derniere_carte.sql, sql/2026-12-22_echecs.sql,
-- sql/2026-12-22_bataille_navale.sql ou sql/2026-12-23_dames.sql impose de rejouer ce fichier ensuite. Les branches des
-- autres jeux sont recopiées telles quelles de sql/2026-12-23_dames.sql (appliqué avant celui-ci).
-- GARDE-FOU : ces quatre fonctions sont réécrites en entier par chaque nouveau jeu. Si la base connaît déjà un jeu que
-- ce fichier ne connaît pas (ajouté entre-temps par un autre fichier), ce fichier s'arrête sans rien changer, au lieu
-- d'effacer ce jeu des invitations et des conversations : il faut alors reporter ici les lignes de ce jeu.
-- Il peut être rejoué tel quel.
-- Tables illisibles avec la clé publique : tout passe par les fonctions pc_*. L'identifiant d'un joueur ne sort jamais.
-- Retour arrière : remettre les quatre fonctions d'avant (sql/2026-12-23_dames.sql), supprimer pc_* et _pc_*, les
-- lignes « couleur » de conv_messages et amis_invitations, remettre les contraintes « jeu », puis supprimer les tables
-- pc_*. Reproduit par tests/couleur_base.js.

begin;

-- Garde-fou : aucun jeu inconnu de ce fichier dans la base (voir plus haut).
do $$
declare v_def text; v_inconnus text;
begin
  for v_def in select pg_catalog.pg_get_constraintdef(c.oid) from pg_catalog.pg_constraint c where c.conname in ('amis_invitations_jeu_check', 'conv_messages_jeu_check') loop
    select string_agg(m[1], ', ') into v_inconnus from regexp_matches(v_def, '''([a-z0-9_]+)''', 'g') m where m[1] not in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur');
    if v_inconnus is not null then
      raise exception 'Passe-couleur : la base connaît un jeu que ce fichier ne connaît pas (%). Reporter ce jeu dans _conv_salon, _conv_bilan, am_inviter, _amis_bloquer et les deux contraintes « jeu » de ce fichier avant de le rejouer.', v_inconnus;
    end if;
  end loop;
end $$;

create table if not exists public.pc_salons (
  code text primary key,
  nom text not null,
  hote text not null,
  max_membres int not null default 2,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '30 days',
  format text not null check (format in ('facile', 'moyen', 'difficile', 'express30', 'express60')),
  manche int not null default 0,             -- numéro de la manche ; 0 : l'adversaire n'est pas encore là
  graine int not null default 0,             -- graine du parcours de la manche (couleur.js, fonction parcours)
  depart_le timestamptz,                     -- départ de la course ; null : on attend que les deux soient prêts
  fin_le timestamptz,                        -- fin du temps de course
  cloture_le timestamptz,                    -- le résultat est arrêté à ce moment (ou dès que les deux sont arrivés)
  gagnant int,                               -- siège du vainqueur, 2 : égalité, null : manche pas finie
  fin text                                   -- 'arrivee', 'temps' ou 'abandon'
);
create table if not exists public.pc_membres (
  salon text not null references public.pc_salons(code) on delete cascade,
  joueur text not null,
  siege int not null check (siege in (0, 1)),
  pseudo text not null,
  vu_le timestamptz not null default now(),
  parties int not null default 0,
  victoires int not null default 0,
  pret boolean not null default false,       -- prêt pour la manche qui attend son départ
  hauteur int not null default 0,            -- plus haut atteint dans la manche, en unités (10 = 1 mètre)
  temps_ms int,                              -- temps de course à l'arrivée ; null : pas arrivé
  chutes int not null default 0,             -- retours au palier (affichage seulement)
  primary key (salon, joueur),
  unique (salon, siege)
);
create index if not exists pc_membres_joueur on public.pc_membres (joueur);
create index if not exists pc_salons_hote on public.pc_salons (hote, cree_le);
alter table public.pc_salons enable row level security;
alter table public.pc_membres enable row level security;
revoke all on public.pc_salons, public.pc_membres from anon, authenticated;

alter table public.amis_invitations drop constraint if exists amis_invitations_jeu_check;
alter table public.amis_invitations add constraint amis_invitations_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur'));
alter table public.conv_messages drop constraint if exists conv_messages_jeu_check;
alter table public.conv_messages add constraint conv_messages_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur'));

-- ---------- Formats ----------
-- Secondes de course, et hauteur de la ligne d'arrivée, d'un format. Les mêmes nombres que FORMATS dans couleur.js
-- (comparés par tests/test_couleur_sql.js).
create or replace function public._pc_duree(p_format text) returns int
language sql immutable set search_path to '' as $$
  select case p_format when 'facile' then 120 when 'moyen' then 150 when 'difficile' then 180 when 'express30' then 30 when 'express60' then 60 end
$$;
create or replace function public._pc_arrivee(p_format text) returns int
language sql immutable set search_path to '' as $$
  select case p_format when 'facile' then 2000 when 'moyen' then 2600 when 'difficile' then 3200 when 'express30' then 9000 when 'express60' then 18000 end
$$;

-- ---------- Duels ----------
-- Ce qu'un joueur voit du duel. La manche n'est montrée qu'aux deux joueurs. « depart_ms » : null tant que les deux ne
-- sont pas prêts, positif avant le départ (compte à rebours), négatif ou nul ensuite (temps écoulé). « reste_ms » : temps
-- de course restant à l'instant de la réponse.
create or replace function public._pc_vue(p_code text, p_joueur text) returns jsonb
language sql stable set search_path to '' as $$
  select coalesce((select jsonb_build_object('existe', true, 'code', s.code, 'nom', s.nom, 'ouvert', s.expire_le > now(), 'max_membres', s.max_membres,
      'membre', moi.joueur is not null, 'hote', s.hote = p_joueur, 'format', s.format, 'duree', public._pc_duree(s.format), 'arrivee', public._pc_arrivee(s.format),
      'membres', (select jsonb_agg(jsonb_build_object('pseudo', m.pseudo, 'hote', m.siege = 0, 'moi', m.joueur = p_joueur, 'siege', m.siege, 'en_ligne', m.vu_le > now() - interval '12 seconds',
          'parties', m.parties, 'victoires', m.victoires, 'avatar', a.avatar, 'pret', m.pret, 'hauteur', m.hauteur, 'temps_ms', m.temps_ms, 'chutes', m.chutes) order by m.siege)
        from public.pc_membres m left join public.amis_profils a on a.joueur = m.joueur where m.salon = s.code),
      'manche', case when s.manche > 0 and moi.joueur is not null then jsonb_build_object('numero', s.manche, 'graine', s.graine, 'mon_siege', moi.siege,
          'depart_ms', (extract(epoch from s.depart_le - now()) * 1000)::int, 'reste_ms', greatest(0, (extract(epoch from s.fin_le - now()) * 1000)::int),
          'gagnant', s.gagnant, 'fin', s.fin) end)
    from public.pc_salons s left join public.pc_membres moi on moi.salon = s.code and moi.joueur = p_joueur where s.code = p_code), jsonb_build_object('existe', false))
$$;

-- Fin d'une manche : p_gagnant est un siège, ou 2 (égalité). p_fin : la raison.
create or replace function public._pc_finir(p_code text, p_gagnant int, p_fin text) returns void
language sql set search_path to '' as $$
  update public.pc_salons set gagnant = p_gagnant, fin = p_fin where code = p_code;
  update public.pc_membres set parties = parties + 1, victoires = victoires + case when siege = p_gagnant then 1 else 0 end, pret = false where salon = p_code;
$$;

-- La course est-elle à arrêter ? Oui si les deux sont arrivés, ou à la clôture (fin du temps plus 1,5 seconde, le temps
-- que la dernière annonce de chaque téléphone arrive ; 2 secondes après la première arrivée). Le premier arrivé gagne,
-- sinon le plus haut. (Le verrou évite de compter deux fois la même fin.)
create or replace function public._pc_cloture(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.pc_salons; a public.pc_membres; b public.pc_membres;
begin
  select * into s from public.pc_salons where code = p_code and manche > 0 and gagnant is null and depart_le is not null for update;
  if not found then return; end if;
  select * into a from public.pc_membres where salon = p_code and siege = 0;
  select * into b from public.pc_membres where salon = p_code and siege = 1;
  if now() < s.cloture_le and (a.temps_ms is null or b.temps_ms is null) then return; end if;
  if a.temps_ms is not null or b.temps_ms is not null then
    perform public._pc_finir(p_code, case when b.temps_ms is null then 0 when a.temps_ms is null then 1 when a.temps_ms < b.temps_ms then 0 when b.temps_ms < a.temps_ms then 1 else 2 end, 'arrivee');
  else
    perform public._pc_finir(p_code, case when a.hauteur > b.hauteur then 0 when b.hauteur > a.hauteur then 1 else 2 end, 'temps');
  end if;
end $$;

-- L'autre joueur n'est pas devant le duel : s'il est ami avec « de », le bandeau le prévient (une seule invitation à la
-- fois, 10 minutes : la course se joue à deux en même temps).
create or replace function public._pc_prevenir(p_code text, p_de text) returns void
language plpgsql set search_path to '' as $$
declare v_vers text;
begin
  select m.joueur into v_vers from public.pc_membres m where m.salon = p_code and m.joueur <> p_de and m.vu_le < now() - interval '12 seconds';
  if not found or not public._conv_amis(p_de, v_vers) then return; end if;
  delete from public.amis_invitations where de = p_de and vers = v_vers and jeu = 'couleur' and code = p_code;
  insert into public.amis_invitations (de, vers, jeu, code, expire_le) values (p_de, v_vers, 'couleur', p_code, now() + interval '10 minutes');
end $$;

-- ---------- Fonctions appelées par le jeu ----------
-- Créer un duel. p_format : 'facile', 'moyen', 'difficile', 'express30' ou 'express60'.
create or replace function public.pc_creer(p_joueur text, p_pseudo text, p_format text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); i int;
begin
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if public._pc_duree(p_format) is null then return jsonb_build_object('ok', false, 'raison', 'format'); end if;
  if (select count(*) from public.pc_salons where hote = v_j and cree_le > now() - interval '1 day') >= 40 then return jsonb_build_object('ok', false, 'raison', 'trop_de_salons'); end if;
  delete from public.pc_salons where expire_le < now() - interval '7 days';
  for i in 1..10 loop
    v_code := upper(translate(substr(md5(random()::text || clock_timestamp()::text), 1, 6), '01', 'KX'));
    exit when not exists (select 1 from public.pc_salons where code = v_code);
  end loop;
  insert into public.pc_salons (code, nom, hote, format) values (v_code, 'Course de ' || v_pseudo, v_j, p_format);
  insert into public.pc_membres (salon, joueur, siege, pseudo) values (v_code, v_j, 0, v_pseudo);
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;

-- Rejoindre : la première manche est prête à partir (il reste aux deux à se dire prêts).
create or replace function public.pc_rejoindre(p_code text, p_joueur text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.pc_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo);
begin
  select * into s from public.pc_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if exists (select 1 from public.pc_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', true, 'deja', true); end if;
  if public._amis_bloque(s.hote, v_j) or public._amis_bloque(v_j, s.hote) then return jsonb_build_object('ok', false, 'raison', 'refuse'); end if;
  if exists (select 1 from public.pc_membres where salon = s.code and siege = 1) then return jsonb_build_object('ok', false, 'raison', 'complet'); end if;
  if exists (select 1 from public.pc_membres where salon = s.code and lower(pseudo) = lower(v_pseudo)) then return jsonb_build_object('ok', false, 'raison', 'pseudo_pris'); end if;
  insert into public.pc_membres (salon, joueur, siege, pseudo) values (s.code, v_j, 1, v_pseudo);
  update public.pc_salons set manche = 1, graine = floor(random() * 2147483647)::int, expire_le = now() + interval '30 days' where code = s.code;
  perform public._pc_prevenir(s.code, v_j);
  return jsonb_build_object('ok', true);
end $$;

-- Se dire prêt pour la manche qui attend. Quand les deux le sont et que l'autre est toujours devant le duel, le départ
-- est donné dans 4 secondes. Si l'autre s'était dit prêt puis est parti, il devra le redire (et le bandeau le prévient).
create or replace function public.pc_pret(p_code text, p_joueur text, p_manche int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.pc_salons; v_j text := left(coalesce(p_joueur, ''), 24); o public.pc_membres;
begin
  select * into s from public.pc_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found or not exists (select 1 from public.pc_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme', 'salon', public._pc_vue(s.code, v_j)); end if;
  if s.manche > 0 and s.manche = p_manche and s.depart_le is null and s.gagnant is null then
    update public.pc_membres set pret = true, vu_le = now() where salon = s.code and joueur = v_j;
    select * into o from public.pc_membres where salon = s.code and joueur <> v_j;
    if o.pret and o.vu_le > now() - interval '12 seconds' then
      update public.pc_salons set depart_le = now() + interval '4 seconds', fin_le = now() + interval '4 seconds' + public._pc_duree(format) * interval '1 second',
        cloture_le = now() + interval '5.5 seconds' + public._pc_duree(format) * interval '1 second', expire_le = now() + interval '30 days' where code = s.code;
    else
      update public.pc_membres set pret = false where salon = s.code and joueur = o.joueur and pret;
      perform public._pc_prevenir(s.code, v_j);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'salon', public._pc_vue(s.code, v_j));
end $$;

-- Dire où en est sa bille pendant la course : p_hauteur (plus haut atteint, en unités), p_chutes, et p_temps_ms (temps de
-- course de ce téléphone, qui ne compte qu'à l'arrivée). Voir en tête de fichier ce qui est vérifié.
-- « salon » : l'état à jour, renvoyé dans tous les cas (il sert aussi à suivre l'adversaire).
create or replace function public.pc_progres(p_code text, p_joueur text, p_manche int, p_hauteur int, p_chutes int, p_temps_ms int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.pc_salons; m public.pc_membres; v_ms int; v_h int; v_arrivee int; v_raison text;
begin
  select * into s from public.pc_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into m from public.pc_membres where salon = s.code and joueur = left(coalesce(p_joueur, ''), 24);
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  update public.pc_membres set vu_le = now() where salon = s.code and joueur = m.joueur;
  if s.manche = 0 or s.manche <> p_manche or s.gagnant is not null or s.depart_le is null then v_raison := 'pas_de_course';
  elsif now() < s.depart_le then v_raison := 'trop_tot';
  elsif now() >= s.cloture_le then v_raison := 'trop_tard';
  else
    v_arrivee := public._pc_arrivee(s.format);
    v_ms := least(extract(epoch from now() - s.depart_le) * 1000, public._pc_duree(s.format) * 1000)::int;
    v_h := least(greatest(coalesce(p_hauteur, 0), 0), v_arrivee);
    if coalesce(p_hauteur, 0) > 40 + 0.47 * v_ms then v_raison := 'impossible';   -- la hauteur annoncée, avant de la ramener à l'arrivée
    else
      update public.pc_membres set hauteur = greatest(hauteur, v_h), chutes = greatest(chutes, least(greatest(coalesce(p_chutes, 0), 0), 999)),
        temps_ms = case when temps_ms is null and v_h >= v_arrivee then least(greatest(coalesce(p_temps_ms, v_ms), v_ms - 3000), v_ms) else temps_ms end
      where salon = s.code and joueur = m.joueur;
      if m.temps_ms is null and v_h >= v_arrivee then update public.pc_salons set cloture_le = least(cloture_le, now() + interval '2 seconds') where code = s.code; end if;
    end if;
  end if;
  perform public._pc_cloture(s.code);
  return jsonb_build_object('ok', v_raison is null, 'raison', v_raison, 'salon', public._pc_vue(s.code, m.joueur));
end $$;

-- Manche suivante, à la demande de l'un ou de l'autre : nouveau parcours, celui qui la demande est déjà prêt.
-- p_manche : la manche finie que le téléphone affiche (si les deux touchent « Revanche » en même temps, une seule démarre).
create or replace function public.pc_rejouer(p_code text, p_joueur text, p_manche int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.pc_salons; v_j text := left(coalesce(p_joueur, ''), 24);
begin
  perform public._pc_cloture(upper(btrim(coalesce(p_code, ''))));
  select * into s from public.pc_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found or not exists (select 1 from public.pc_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme', 'salon', public._pc_vue(s.code, v_j)); end if;
  if s.gagnant is not null and s.manche = p_manche then
    update public.pc_salons set manche = manche + 1, graine = floor(random() * 2147483647)::int, depart_le = null, fin_le = null, cloture_le = null, gagnant = null, fin = null,
      expire_le = now() + interval '30 days' where code = s.code;
    update public.pc_membres set pret = (joueur = v_j), hauteur = 0, temps_ms = null, chutes = 0 where salon = s.code;
    perform public._pc_prevenir(s.code, v_j);
  elsif s.gagnant is null and s.depart_le is null and s.manche = p_manche + 1 then   -- l'autre vient de relancer : on est prêt aussi
    return public.pc_pret(s.code, v_j, s.manche);
  end if;
  return jsonb_build_object('ok', true, 'salon', public._pc_vue(s.code, v_j));
end $$;

-- Abandonner la course en cours : l'autre la gagne.
create or replace function public.pc_abandonner(p_code text, p_joueur text, p_manche int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.pc_salons; m public.pc_membres;
begin
  perform public._pc_cloture(upper(btrim(coalesce(p_code, ''))));
  select * into s from public.pc_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into m from public.pc_membres where salon = s.code and joueur = left(coalesce(p_joueur, ''), 24);
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.manche > 0 and s.manche = p_manche and s.gagnant is null and s.depart_le is not null and s.expire_le > now() then perform public._pc_finir(s.code, 1 - m.siege, 'abandon'); end if;
  return jsonb_build_object('ok', true, 'salon', public._pc_vue(s.code, m.joueur));
end $$;

-- État du duel, demandé toutes les secondes ou presque par un téléphone qui l'affiche. Être là vaut réponse à l'invitation.
create or replace function public.pc_etat(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, '')));
begin
  update public.pc_membres set vu_le = now() where salon = v_code and joueur = v_j;
  if found then update public.amis_invitations set etat = 'acceptee' where vers = v_j and jeu = 'couleur' and code = v_code and etat = 'envoyee'; end if;
  perform public._pc_cloture(v_code);
  return public._pc_vue(v_code, v_j);
end $$;

-- ---------- Fonctions existantes, avec le jeu « couleur » en plus ----------
-- Le salon d'une carte de conversation. « a_moi » et « duree » : puissance 4, échecs, bataille navale et dames (à ce
-- joueur de jouer, ou de placer sa flotte ; secondes par joueur).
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
  end if;
  return coalesce(r, jsonb_build_object('ouvert', false, 'max', 0, 'nb', 0, 'membre', false));
end $$;
-- Bilan d'un salon, pour la carte et le total de la conversation. Dames et Passe-couleur : parties finies, nulles comprises.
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
    when 'dames' then exists (select 1 from public.dm_membres m join public.dm_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now())
    when 'couleur' then exists (select 1 from public.pc_membres m join public.pc_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now())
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
-- puissance 4, de bataille navale, de dames et de Passe-couleur entre les deux se ferment.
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
end $$;

-- ---------- Droits : seules les fonctions pc_* sont appelables avec la clé publique ----------
-- (« create or replace » ne change pas les droits des quatre fonctions existantes.)
revoke all on function public._pc_duree(text), public._pc_arrivee(text), public._pc_vue(text, text), public._pc_finir(text, int, text), public._pc_cloture(text),
  public._pc_prevenir(text, text) from public, anon, authenticated;
revoke all on function public.pc_creer(text, text, text), public.pc_rejoindre(text, text, text), public.pc_pret(text, text, int), public.pc_progres(text, text, int, int, int, int),
  public.pc_rejouer(text, text, int), public.pc_abandonner(text, text, int), public.pc_etat(text, text) from public, authenticated;
grant execute on function public.pc_creer(text, text, text), public.pc_rejoindre(text, text, text), public.pc_pret(text, text, int), public.pc_progres(text, text, int, int, int, int),
  public.pc_rejouer(text, text, int), public.pc_abandonner(text, text, int), public.pc_etat(text, text) to anon;

commit;
