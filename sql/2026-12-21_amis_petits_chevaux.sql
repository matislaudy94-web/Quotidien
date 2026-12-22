-- Quotidien — liste d'amis (présence, invitations) et mini-jeu « Petits chevaux » en salon (21/12/2026).
--
-- AMIS. Un profil = l'identifiant aléatoire du navigateur (le « joueur », jamais renvoyé à personne), un pseudo et un
-- code ami de 6 caractères. Devenir amis passe toujours par une demande que l'autre accepte ou refuse : en ouvrant
-- son lien ou en tapant son code (un lien transféré ne suffit donc pas à voir quelqu'un en ligne), ou en demandant un
-- joueur croisé dans un salon de petits chevaux. Deux demandes croisées valent acceptation.
-- Seuls les amis voient la présence (en ligne ou non, dernier passage). Une invitation propose à un ami de rejoindre
-- un salon dont on est membre ; elle expire au bout de 10 minutes. Les amis se désignent par le numéro de leur lien,
-- jamais par leur code (un ami ne peut pas redonner le code d'un autre).
--
-- PETITS CHEVAUX. Un salon (code de 6 caractères), 1 à 4 joueurs, des robots pour compléter. L'hôte lance la partie.
-- Le serveur tire le dé et applique les règles (fonctions _ch_*, mêmes règles que chevaux.js, vérifiées par
-- tests/test_chevaux_sql.js) : le navigateur ne peut ni choisir son dé ni jouer un coup interdit.
-- Robots et joueurs absents : c'est le premier téléphone qui demande l'état (c_etat) après le délai qui déclenche leur
-- coup. Un joueur qui laisse passer 2 tours de suite passe en pilote automatique jusqu'à ce qu'il reprenne la main.
-- Discussion : les joueurs d'un salon s'écrivent (c_dire, c_messages) ; les insultes sont remplacées par des étoiles
-- avant l'enregistrement (_tchat_masquer), le texte d'origine n'est pas gardé.
--
-- Tables séparées de celles du test (aucun lien avec participants / evenements), illisibles avec la clé publique :
-- tout passe par les fonctions am_* et c_*.
-- Retour arrière : supprimer les fonctions c_*, _ch_*, _tchat_masquer, am_*, _amis_*, puis les tables chevaux_* et amis_*.
-- Reproduit par tests/serveur_test.js (qui réutilise chevaux.js pour les règles).

-- am_pouls, _amis_cible et am_signaler lisent aussi les conversations : jouer ensuite sql/2026-12-22_conversations.sql,
-- puis sql/2026-12-22_puissance4.sql (qui remplace am_inviter et _amis_bloquer).

begin;

-- =====================================================================================================================
-- Tables
-- =====================================================================================================================
create table if not exists public.amis_profils (
  joueur text primary key,
  code text not null unique,
  pseudo text not null,
  cree_le timestamptz not null default now(),
  vu_le timestamptz not null default now(),
  parti_le timestamptz,                      -- page quittée ou mise en arrière-plan (hors ligne tout de suite)
  activite text not null default ''          -- écran en cours ('chevaux', 'bac'…), montré aux amis en ligne
);
create table if not exists public.amis_liens (
  id bigint generated always as identity primary key,
  a text not null references public.amis_profils(joueur) on delete cascade,   -- celui qui a ajouté ou demandé
  b text not null references public.amis_profils(joueur) on delete cascade,
  etat text not null default 'ok' check (etat in ('attente', 'ok')),
  cree_le timestamptz not null default now(),
  check (a <> b)
);
create unique index if not exists amis_liens_paire on public.amis_liens (least(a, b), greatest(a, b));
create index if not exists amis_liens_b on public.amis_liens (b);
create index if not exists amis_liens_a on public.amis_liens (a);
create table if not exists public.amis_invitations (
  id bigint generated always as identity primary key,
  de text not null references public.amis_profils(joueur) on delete cascade,
  vers text not null references public.amis_profils(joueur) on delete cascade,
  jeu text not null check (jeu in ('chevaux', 'bac', 'defi')),
  code text not null,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '10 minutes',
  etat text not null default 'envoyee' check (etat in ('envoyee', 'acceptee', 'refusee'))
);
create index if not exists amis_invitations_vers on public.amis_invitations (vers, expire_le);
create index if not exists amis_invitations_de on public.amis_invitations (de, cree_le);

create table if not exists public.chevaux_salons (
  code text primary key,
  nom text not null,
  hote text not null,
  max_membres int not null default 4,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '30 days',
  partie int not null default 0,             -- numéro de la dernière partie lancée
  etat jsonb,                                -- état de cette partie (voir chevaux.js) ; null : aucune partie lancée
  sieges jsonb,                              -- [{place, bot, pseudo, joueur}] dans l'ordre de jeu ; « joueur » ne sort jamais
  journal jsonb not null default '[]'::jsonb, -- derniers événements (dé, coup), pour que chaque téléphone les anime
  lancee_le timestamptz,
  tour_le timestamptz,                       -- début de l'attente en cours (dé ou choix du cheval)
  agir_le timestamptz,                       -- pas de coup automatique avant cet instant (le temps des animations)
  finie_le timestamptz
);
create table if not exists public.chevaux_membres (
  salon text not null references public.chevaux_salons(code) on delete cascade,
  joueur text not null,
  pseudo text not null,
  rejoint_le timestamptz not null default now(),
  vu_le timestamptz not null default now(),
  parties int not null default 0,
  victoires int not null default 0,
  retards int not null default 0,            -- tours de suite joués à sa place
  auto boolean not null default false,       -- pilote automatique (absent, ou parti en cours de partie)
  primary key (salon, joueur)
);
-- Réaction rapide (un emoji parmi 6, désigné par son numéro) : la dernière de chaque joueur, montrée 6 secondes.
alter table public.chevaux_membres add column if not exists reaction int, add column if not exists reaction_le timestamptz;
-- Personnage du joueur (11 choix du catalogue d'avatar.js), écrit par perso_avatar : sql/2026-12-21_personnage_joueurs.sql.
alter table public.amis_profils add column if not exists avatar jsonb;
alter table public.chevaux_membres add column if not exists avatar jsonb;
create index if not exists chevaux_membres_joueur on public.chevaux_membres (joueur);

-- Discussion du salon : les 60 derniers messages, déjà filtrés (le texte d'origine n'est jamais gardé). Partent avec le salon.
create table if not exists public.chevaux_messages (
  id bigint generated always as identity primary key,
  salon text not null references public.chevaux_salons(code) on delete cascade,
  joueur text not null,
  pseudo text not null,
  texte text not null,
  cree_le timestamptz not null default now()
);
create index if not exists chevaux_messages_salon on public.chevaux_messages (salon, id);

-- Joueurs bloqués : « qui » ne veut plus avoir affaire à « cible ». Le pseudo est celui du moment du blocage.
create table if not exists public.amis_blocages (
  id bigint generated always as identity primary key,
  qui text not null,
  cible text not null,
  pseudo text not null,
  cree_le timestamptz not null default now(),
  unique (qui, cible),
  check (qui <> cible)
);
create index if not exists amis_blocages_cible on public.amis_blocages (cible);
-- Signalements, lus dans admin.html. messages : les derniers messages de la cible dans ce salon (déjà masqués), copiés
-- car la discussion n'en garde que 60. Effacés au bout de 180 jours.
create table if not exists public.signalements (
  id bigint generated always as identity primary key,
  de text not null,
  de_pseudo text not null,
  cible text not null,
  pseudo text not null,
  motif text not null check (motif in ('insultes', 'pseudo', 'autre')),
  salon text,
  messages jsonb not null default '[]'::jsonb,
  cree_le timestamptz not null default now(),
  traite_le timestamptz
);
create index if not exists signalements_cible on public.signalements (cible);
create index if not exists signalements_de on public.signalements (de, cree_le);

alter table public.amis_blocages enable row level security;
alter table public.signalements enable row level security;
revoke all on public.amis_blocages, public.signalements from anon, authenticated;
alter table public.amis_profils enable row level security;
alter table public.amis_liens enable row level security;
alter table public.amis_invitations enable row level security;
alter table public.chevaux_salons enable row level security;
alter table public.chevaux_membres enable row level security;
alter table public.chevaux_messages enable row level security;
revoke all on public.amis_profils, public.amis_liens, public.amis_invitations, public.chevaux_salons, public.chevaux_membres, public.chevaux_messages from anon, authenticated;

-- =====================================================================================================================
-- Amis
-- =====================================================================================================================
-- Même nettoyage du pseudo que pour le Défi et le petit bac (16 caractères, sans < > " &).
create or replace function public._amis_pseudo(p text) returns text
language sql immutable set search_path to '' as $$
  select left(regexp_replace(btrim(coalesce(p, '')), '[<>"&]', '', 'g'), 16)
$$;
-- En ligne : un signe de vie depuis moins de 35 secondes (le navigateur en envoie un toutes les 10 secondes tant que
-- la page est visible), et pas de départ signalé depuis.
create or replace function public._amis_en_ligne(p_vu timestamptz, p_parti timestamptz) returns boolean
language sql stable set search_path to '' as $$
  select p_vu > now() - interval '35 seconds' and (p_parti is null or p_parti < p_vu)
$$;

-- p_qui a-t-il bloqué p_cible ?
create or replace function public._amis_bloque(p_qui text, p_cible text) returns boolean
language sql stable set search_path to '' as $$
  select exists (select 1 from public.amis_blocages where qui = p_qui and cible = p_cible)
$$;

-- Créer son profil, ou changer de pseudo. Renvoie son code ami.
create or replace function public.am_profil(p_joueur text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); p public.amis_profils; v_code text; i int;
begin
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  update public.amis_profils set pseudo = v_pseudo, vu_le = now(), parti_le = null where joueur = v_j returning * into p;
  if found then return jsonb_build_object('ok', true, 'code', p.code, 'pseudo', p.pseudo); end if;
  delete from public.amis_profils where vu_le < now() - interval '180 days';   -- ménage : liens et invitations partent avec
  for i in 1..10 loop
    v_code := upper(translate(substr(md5(random()::text || clock_timestamp()::text), 1, 6), '01', 'KX'));
    exit when not exists (select 1 from public.amis_profils where code = v_code);
  end loop;
  insert into public.amis_profils (joueur, code, pseudo) values (v_j, v_code, v_pseudo);
  return jsonb_build_object('ok', true, 'code', v_code, 'pseudo', v_pseudo, 'nouveau', true);
end $$;

-- Signe de vie (toutes les 10 secondes, page visible). p_activite = 'absent' : la page est quittée.
-- Renvoie les invitations en attente, les demandes d'ami reçues, le nombre d'amis en ligne ; la liste des amis si
-- p_complet (écran des amis, salle d'attente d'un salon).
create or replace function public.am_pouls(p_joueur text, p_activite text, p_complet boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); p public.amis_profils; v_act text := left(regexp_replace(coalesce(p_activite, ''), '[^a-z]', '', 'g'), 12); v_amis jsonb := null;
begin
  if v_act = 'absent' then
    update public.amis_profils set parti_le = now() where joueur = v_j;
    return jsonb_build_object('ok', found);
  end if;
  update public.amis_profils set vu_le = now(), activite = v_act where joueur = v_j returning * into p;
  if not found then return jsonb_build_object('ok', false, 'raison', 'profil'); end if;
  if coalesce(p_complet, false) then
    select coalesce(jsonb_agg(jsonb_build_object('lien', x.id, 'pseudo', x.pseudo, 'attente', x.etat = 'attente', 'en_ligne', x.en_ligne,
        'activite', case when x.en_ligne then x.activite else '' end, 'vu_le', case when x.etat = 'ok' then x.vu_le end,
        'avatar', case when x.etat = 'ok' then x.avatar end)   -- comme la présence : rien tant que la demande n'est pas acceptée
        order by (x.etat = 'ok') desc, x.en_ligne desc, lower(x.pseudo), x.id), '[]'::jsonb)
      into v_amis
    from (select l.id, l.etat, o.pseudo, o.activite, o.vu_le, o.avatar, l.etat = 'ok' and public._amis_en_ligne(o.vu_le, o.parti_le) as en_ligne
          from public.amis_liens l join public.amis_profils o on o.joueur = case when l.a = v_j then l.b else l.a end
          where (l.a = v_j or (l.b = v_j and l.etat = 'ok'))) x;   -- mes amis, et mes demandes encore sans réponse
  end if;
  return jsonb_build_object('ok', true, 'code', p.code, 'pseudo', p.pseudo, 'avatar', p.avatar, 'maintenant', now(),
    'invitations', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'de', o.pseudo, 'jeu', i.jeu, 'code', i.code) order by i.cree_le desc), '[]'::jsonb)
      from public.amis_invitations i join public.amis_profils o on o.joueur = i.de
      where i.vers = v_j and i.etat = 'envoyee' and i.expire_le > now()),
    'demandes', (select coalesce(jsonb_agg(jsonb_build_object('lien', l.id, 'pseudo', o.pseudo, 'avatar', o.avatar) order by l.cree_le), '[]'::jsonb)
      from public.amis_liens l join public.amis_profils o on o.joueur = l.a where l.b = v_j and l.etat = 'attente'),
    'en_ligne', (select count(*)::int from public.amis_liens l join public.amis_profils o on o.joueur = case when l.a = v_j then l.b else l.a end
      where (l.a = v_j or l.b = v_j) and l.etat = 'ok' and public._amis_en_ligne(o.vu_le, o.parti_le)),
    'bloques', case when coalesce(p_complet, false) then (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'pseudo', x.pseudo) order by x.cree_le desc, x.id desc), '[]'::jsonb)
      from public.amis_blocages x where x.qui = v_j) end,
    'amis', v_amis,
    -- Conversations (sql/2026-12-22_conversations.sql) : messages non lus à chaque signe de vie, la liste sur l'écran des amis.
    'non_lus', public._conv_non_lus(v_j),
    'conversations', case when coalesce(p_complet, false) then public._conv_liste(v_j) end);
end $$;

-- Demander quelqu'un en ami par son code (lien ?ami=CODE ou code tapé). Rien n'est visible tant qu'il n'a pas accepté
-- (am_repondre) ; s'il m'avait déjà demandé, c'est une acceptation.
create or replace function public.am_ajouter(p_joueur text, p_code text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); o public.amis_profils; l public.amis_liens;
begin
  if not exists (select 1 from public.amis_profils where joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'profil'); end if;
  select * into o from public.amis_profils where code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if o.joueur = v_j then return jsonb_build_object('ok', false, 'raison', 'soi_meme'); end if;
  if public._amis_bloque(v_j, o.joueur) then return jsonb_build_object('ok', false, 'raison', 'bloque'); end if;
  if public._amis_bloque(o.joueur, v_j) then return jsonb_build_object('ok', false, 'raison', 'refuse'); end if;
  select * into l from public.amis_liens where least(a, b) = least(v_j, o.joueur) and greatest(a, b) = greatest(v_j, o.joueur);
  if found then
    if l.etat = 'attente' and l.b = v_j then   -- il m'avait déjà demandé : c'est une acceptation
      update public.amis_liens set etat = 'ok' where id = l.id;
      return jsonb_build_object('ok', true, 'pseudo', o.pseudo, 'amis', true);
    end if;
    return jsonb_build_object('ok', true, 'deja', true, 'pseudo', o.pseudo, 'amis', l.etat = 'ok');
  end if;
  if (select count(*) from public.amis_liens where a = v_j and etat = 'attente') >= 30 then return jsonb_build_object('ok', false, 'raison', 'trop'); end if;
  if (select count(*) from public.amis_liens where a = v_j or b = v_j) >= 100 then return jsonb_build_object('ok', false, 'raison', 'trop'); end if;
  insert into public.amis_liens (a, b, etat) values (v_j, o.joueur, 'attente');
  return jsonb_build_object('ok', true, 'pseudo', o.pseudo, 'amis', false);
end $$;

-- Demander en ami un joueur du même salon de petits chevaux, désigné par son pseudo (unique dans le salon).
create or replace function public.am_demander(p_joueur text, p_salon text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_salon text := upper(btrim(coalesce(p_salon, ''))); v_cible text; l public.amis_liens;
begin
  if not exists (select 1 from public.amis_profils where joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'profil'); end if;
  if not exists (select 1 from public.chevaux_membres where salon = v_salon and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  select joueur into v_cible from public.chevaux_membres where salon = v_salon and joueur <> v_j and lower(pseudo) = lower(btrim(coalesce(p_pseudo, '')));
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

-- Répondre à une demande reçue.
create or replace function public.am_repondre(p_joueur text, p_lien bigint, p_accepter boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24);
begin
  if coalesce(p_accepter, false) then update public.amis_liens set etat = 'ok' where id = p_lien and b = v_j and etat = 'attente';
  else delete from public.amis_liens where id = p_lien and b = v_j and etat = 'attente'; end if;
  return jsonb_build_object('ok', found);
end $$;

-- Retirer un ami, ou annuler une demande envoyée.
create or replace function public.am_retirer(p_joueur text, p_lien bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); l public.amis_liens;
begin
  delete from public.amis_liens where id = p_lien and (a = v_j or b = v_j) returning * into l;
  if not found then return jsonb_build_object('ok', false); end if;
  delete from public.amis_invitations where (de = l.a and vers = l.b) or (de = l.b and vers = l.a);
  return jsonb_build_object('ok', true);
end $$;

-- Inviter des amis dans un salon dont on est membre (petits chevaux, petit bac, groupe du Défi).
create or replace function public.am_inviter(p_joueur text, p_liens bigint[], p_jeu text, p_code text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')); v_membre boolean; v_cible text; v_nb int := 0;
begin
  if not exists (select 1 from public.amis_profils where joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'profil'); end if;
  v_membre := case p_jeu
    when 'chevaux' then exists (select 1 from public.chevaux_membres m join public.chevaux_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now())
    when 'bac' then exists (select 1 from public.bac_membres m join public.bac_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now())
    when 'defi' then exists (select 1 from public.defi_membres m join public.defi_groupes s on s.code = m.groupe where m.groupe = v_code and m.joueur = v_j and s.expire_le > now())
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

-- Répondre à une invitation (elle disparaît de la liste dans les deux cas).
create or replace function public.am_invitation(p_joueur text, p_id bigint, p_accepter boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  update public.amis_invitations set etat = case when coalesce(p_accepter, false) then 'acceptee' else 'refusee' end
  where id = p_id and vers = left(coalesce(p_joueur, ''), 24) and etat = 'envoyee';
  return jsonb_build_object('ok', found);
end $$;

-- ---------- Bloquer, signaler ----------
-- Le navigateur ne connaît jamais l'identifiant d'un autre joueur. Il le désigne par ce qu'il voit : {lien} (ami ou
-- demande), {salon, pseudo} (joueur du salon), {salon, message} (auteur d'un message, même s'il est parti depuis), ou
-- {conversation, membre} / {conversation, message} (sql/2026-12-22_conversations.sql).
-- Renvoie {joueur, pseudo, salon, mon_pseudo}, ou null si la cible n'existe pas, est soi-même ou n'est pas à portée.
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

-- Effets d'un blocage : plus d'amitié, de demande ni d'invitation entre les deux ; la cible sort des salons de petits
-- chevaux dont « qui » est l'hôte (si une partie est en cours, le serveur joue à sa place) et n'y rentre plus (c_rejoindre).
create or replace function public._amis_bloquer(p_qui text, p_cible text, p_pseudo text) returns void
language plpgsql set search_path to '' as $$
begin
  insert into public.amis_blocages (qui, cible, pseudo) values (p_qui, p_cible, p_pseudo) on conflict (qui, cible) do update set pseudo = excluded.pseudo;
  delete from public.amis_liens where (a = p_qui and b = p_cible) or (a = p_cible and b = p_qui);
  delete from public.amis_invitations where (de = p_qui and vers = p_cible) or (de = p_cible and vers = p_qui);
  delete from public.chevaux_membres m using public.chevaux_salons s where m.salon = s.code and s.hote = p_qui and m.joueur = p_cible;
end $$;

-- Bloquer un joueur. Il n'en est pas averti.
create or replace function public.am_bloquer(p_joueur text, p_cible jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); c jsonb := public._amis_cible(v_j, p_cible);
begin
  if c is null then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if (select count(*) from public.amis_blocages where qui = v_j) >= 200 then return jsonb_build_object('ok', false, 'raison', 'trop'); end if;
  perform public._amis_bloquer(v_j, c ->> 'joueur', c ->> 'pseudo');
  return jsonb_build_object('ok', true, 'pseudo', c ->> 'pseudo');
end $$;

-- Débloquer : p_id vient de la liste « bloques » de am_pouls. L'amitié ne revient pas toute seule.
create or replace function public.am_debloquer(p_joueur text, p_id bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  delete from public.amis_blocages where id = p_id and qui = left(coalesce(p_joueur, ''), 24);
  return jsonb_build_object('ok', found);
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
               select id, texte from public.chevaux_messages where salon = c ->> 'salon' and joueur = c ->> 'joueur'
               union all   -- depuis une conversation : ses messages que celui qui signale a pu lire
               select x.id, x.texte from public.conv_messages x join public.conv_membres m on m.conversation = x.conversation and m.joueur = v_j and x.id > m.depuis
               where jsonb_typeof(p_cible -> 'conversation') = 'number' and x.conversation = (p_cible ->> 'conversation')::numeric::bigint and x.joueur = c ->> 'joueur' and x.genre = 'texte') y
             order by id desc limit 10) x));
  end if;
  if coalesce(p_bloquer, false) then perform public._amis_bloquer(v_j, c ->> 'joueur', c ->> 'pseudo'); end if;
  return jsonb_build_object('ok', true, 'pseudo', c ->> 'pseudo', 'deja', v_deja);
end $$;

-- Tableau de bord (admin.html, code vérifié par _verifier_admin) : les 200 derniers signalements, à traiter d'abord.
-- « cible » est une empreinte courte, pas l'identifiant d'appareil ; « par » : combien de joueurs différents l'ont signalé.
create or replace function public.a_signalements(code text) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  perform public._verifier_admin(code);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'le', x.cree_le, 'motif', x.motif, 'pseudo', x.pseudo, 'cible', left(md5(x.cible), 6), 'de', x.de_pseudo,
      'salon', x.salon, 'messages', x.messages, 'traite', x.traite_le is not null,
      'par', (select count(distinct y.de)::int from public.signalements y where y.cible = x.cible)) order by (x.traite_le is not null), x.id desc), '[]'::jsonb)
    from (select * from public.signalements order by (traite_le is not null), id desc limit 200) x);
end $$;
create or replace function public.a_signalement_traite(code text, p_id bigint, p_traite boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  perform public._verifier_admin(code);
  update public.signalements set traite_le = case when coalesce(p_traite, true) then now() end where id = p_id;
  return jsonb_build_object('ok', found);
end $$;

-- =====================================================================================================================
-- Petits chevaux : les règles (mêmes fonctions que chevaux.js, sans accès aux tables)
-- =====================================================================================================================
-- Case de la piste (0 à 51) d'un cheval du coin p_place à la position p_pos (0 à 50).
create or replace function public._ch_abs(p_place int, p_pos int) returns int
language sql immutable set search_path to '' as $$
  select ((array[0, 13, 26, 39])[p_place + 1] + p_pos) % 52
$$;
create or replace function public._ch_sure(p_abs int) returns boolean
language sql immutable set search_path to '' as $$
  select p_abs in (0, 8, 13, 21, 26, 34, 39, 47)
$$;
-- Chevaux que le joueur du tour peut déplacer avec ce dé.
create or replace function public._ch_coups(e jsonb, p_de int) returns int[]
language sql immutable set search_path to '' as $$
  select coalesce(array_agg(x.i order by x.i), '{}'::int[])
  from (select (t.ord - 1)::int as i, t.v::int as p from jsonb_array_elements_text(e -> 'pions' -> ((e ->> 'tour')::int)) with ordinality as t(v, ord)) x
  where (x.p = -1 and p_de in (1, 6)) or (x.p >= 0 and x.p < 56 and x.p + p_de <= 56)
$$;
drop function if exists public._ch_distincts(jsonb, int);   -- remplacée par le nombre de coups possibles (evt.coups)

-- Lancer le dé : renvoie {etat, evt}, ou null si ce n'est pas le moment.
create or replace function public._ch_lancer(e jsonb, p_de int) returns jsonb
language plpgsql immutable set search_path to '' as $$
declare j int; nbj int; six int; c int[] := '{}'; suite text := 'choix'; r jsonb; n int;
begin
  if e is null or jsonb_typeof(e -> 'gagnant') <> 'null' or jsonb_typeof(e -> 'de') <> 'null' then return null; end if;
  j := (e ->> 'tour')::int; nbj := jsonb_array_length(e -> 'places'); n := (e ->> 'n')::int + 1;
  six := case when p_de = 6 then (e ->> 'six')::int + 1 else 0 end;
  if p_de = 6 and six >= 3 then suite := 'trois_six';
  else
    c := public._ch_coups(e, p_de);
    if cardinality(c) = 0 then suite := 'passe'; end if;
  end if;
  if suite = 'choix' then r := e || jsonb_build_object('de', p_de, 'six', six, 'n', n);
  else r := e || jsonb_build_object('tour', (j + 1) % nbj, 'de', null, 'six', 0, 'n', n); c := '{}'; end if;
  return jsonb_build_object('etat', r, 'evt', jsonb_build_object('t', 'de', 'j', j, 'de', p_de, 'coups', to_jsonb(c), 'suite', suite, 'n', n));
end $$;

-- Déplacer un cheval avec le dé en attente : renvoie {etat, evt}, ou null si le coup n'est pas permis.
create or replace function public._ch_jouer(e jsonb, p_pion int) returns jsonb
language plpgsql immutable set search_path to '' as $$
declare j int; de int; nbj int; nb int; depuis int; vers int; a int; prises jsonb := '[]'::jsonb; r jsonb := e; k int; q int; pos int; gagne boolean; rejoue boolean; n int;
begin
  if e is null or p_pion is null or jsonb_typeof(e -> 'gagnant') <> 'null' or jsonb_typeof(e -> 'de') = 'null' then return null; end if;
  j := (e ->> 'tour')::int; de := (e ->> 'de')::int; nbj := jsonb_array_length(e -> 'places'); nb := (e ->> 'nb')::int; n := (e ->> 'n')::int + 1;
  if not (p_pion = any(public._ch_coups(e, de))) then return null; end if;
  depuis := (e -> 'pions' -> j ->> p_pion)::int;
  vers := case when depuis = -1 then 0 else depuis + de end;
  if vers <= 50 then
    a := public._ch_abs((e -> 'places' ->> j)::int, vers);
    if not public._ch_sure(a) then
      for k in 0 .. nbj - 1 loop
        continue when k = j;
        for q in 0 .. nb - 1 loop
          pos := (e -> 'pions' -> k ->> q)::int;
          if pos between 0 and 50 and public._ch_abs((e -> 'places' ->> k)::int, pos) = a then
            prises := prises || jsonb_build_array(jsonb_build_array(k, q));
            r := jsonb_set(r, array['pions', k::text, q::text], '-1'::jsonb);
          end if;
        end loop;
      end loop;
    end if;
  end if;
  r := jsonb_set(r, array['pions', j::text, p_pion::text], to_jsonb(vers));
  gagne := not exists (select 1 from jsonb_array_elements_text(r -> 'pions' -> j) as x(v) where x.v::int <> 56);
  rejoue := not gagne and (de = 6 or jsonb_array_length(prises) > 0 or vers = 56);
  r := r || jsonb_build_object('de', null, 'n', n);
  if gagne then r := r || jsonb_build_object('gagnant', j);
  elsif not rejoue then r := r || jsonb_build_object('tour', (j + 1) % nbj, 'six', 0); end if;
  return jsonb_build_object('etat', r, 'evt', jsonb_build_object('t', 'coup', 'j', j, 'de', de, 'pion', p_pion, 'depuis', depuis, 'vers', vers,
    'prises', prises, 'rejoue', rejoue, 'gagne', gagne, 'n', n));
end $$;

-- Un cheval du joueur p_j, à la position p_pos, peut-il être pris au prochain lancer d'un adversaire ?
create or replace function public._ch_menace(e jsonb, p_j int, p_pos int) returns boolean
language plpgsql immutable set search_path to '' as $$
declare a int; k int; q int; pos int; d int;
begin
  if p_pos < 0 or p_pos > 50 then return false; end if;
  a := public._ch_abs((e -> 'places' ->> p_j)::int, p_pos);
  if public._ch_sure(a) then return false; end if;
  for k in 0 .. jsonb_array_length(e -> 'places') - 1 loop
    continue when k = p_j;
    for q in 0 .. (e ->> 'nb')::int - 1 loop
      pos := (e -> 'pions' -> k ->> q)::int;
      if pos between 0 and 50 then
        d := (a - public._ch_abs((e -> 'places' ->> k)::int, pos) + 52) % 52;
        if d between 1 and 6 and pos + d <= 50 then return true; end if;
      end if;
    end loop;
  end loop;
  return false;
end $$;

-- Note d'un coup pour un robot (mêmes nombres que chevaux.js).
create or replace function public._ch_noter(e jsonb, p_pion int) returns int
language plpgsql immutable set search_path to '' as $$
declare j int := (e ->> 'tour')::int; depuis int; vers int; r jsonb; s int; x jsonb;
begin
  r := public._ch_jouer(e, p_pion);
  if r is null then return null; end if;
  depuis := (e -> 'pions' -> j ->> p_pion)::int; vers := (r -> 'evt' ->> 'vers')::int;
  s := vers;
  if vers = 56 then s := s + 1000; end if;
  if jsonb_array_length(r -> 'evt' -> 'prises') > 0 then
    s := s + 800;
    for x in select * from jsonb_array_elements(r -> 'evt' -> 'prises') loop
      s := s + (e -> 'pions' -> ((x ->> 0)::int) ->> ((x ->> 1)::int))::int;
    end loop;
  end if;
  if depuis = -1 then s := s + 500;
  elsif depuis <= 50 and vers > 50 and vers < 56 then s := s + 300; end if;
  if depuis <> -1 and vers <= 50 and public._ch_sure(public._ch_abs((e -> 'places' ->> j)::int, vers)) then s := s + 250; end if;
  if public._ch_menace(r -> 'etat', j, vers) then s := s - 200; end if;
  if public._ch_menace(e, j, depuis) then s := s + 200; end if;
  return s;
end $$;

-- Choix d'un robot : la meilleure note ; à égalité, le cheval de plus petit indice.
create or replace function public._ch_choisir(e jsonb) returns int
language plpgsql immutable set search_path to '' as $$
declare i int; s int; meilleur int := null; note int := null;
begin
  if jsonb_typeof(e -> 'de') = 'null' then return null; end if;
  foreach i in array public._ch_coups(e, (e ->> 'de')::int) loop
    s := public._ch_noter(e, i);
    if note is null or s > note then note := s; meilleur := i; end if;
  end loop;
  return meilleur;
end $$;

-- Temps que mettent les téléphones à montrer des événements, en millisecondes (RYTHME et duree dans chevaux.js).
create or replace function public._ch_duree(p_evts jsonb) returns int
language sql immutable set search_path to '' as $$
  select coalesce(sum(case when v ->> 't' = 'de'
      then 500 + case v ->> 'suite' when 'passe' then 800 when 'trois_six' then 1000 else 370 end
      else case when (v ->> 'depuis')::int = -1 then 500 else 265 * ((v ->> 'vers')::int - (v ->> 'depuis')::int) end
         + case when jsonb_array_length(v -> 'prises') > 0 then 950 when (v ->> 'vers')::int = 56 and not (v ->> 'gagne')::boolean then 750 else 0 end
      end), 0)::int
  from jsonb_array_elements(p_evts) as t(v)
$$;

-- =====================================================================================================================
-- Petits chevaux : salons
-- =====================================================================================================================
-- Une action sur la partie en cours. p_auto (robot, joueur absent) : lancer le dé si besoin, puis déplacer le cheval
-- choisi par le serveur. Sinon : lancer le dé (si un seul cheval peut bouger, il avance dans la foulée) ou, s'il est déjà
-- lancé, déplacer le cheval p_pion choisi par le joueur. Renvoie false si le coup demandé n'est pas permis.
create or replace function public._ch_agir(p_code text, p_pion int, p_auto boolean) returns boolean
language plpgsql set search_path to '' as $$
declare s public.chevaux_salons; e jsonb; r jsonb; v_journal jsonb; v_pion int := p_pion; v_gagnant text; v_evts jsonb := '[]'::jsonb; v_duree int;
begin
  select * into s from public.chevaux_salons where code = p_code for update;
  if not found or s.etat is null or jsonb_typeof(s.etat -> 'gagnant') <> 'null' then return false; end if;
  e := s.etat;
  if jsonb_typeof(e -> 'de') = 'null' then
    r := public._ch_lancer(e, 1 + floor(random() * 6)::int);
    e := r -> 'etat'; v_evts := v_evts || jsonb_build_array(r -> 'evt');
    v_pion := case when p_auto and r -> 'evt' ->> 'suite' = 'choix' then public._ch_choisir(e)
      when jsonb_array_length(r -> 'evt' -> 'coups') = 1 then (r -> 'evt' -> 'coups' ->> 0)::int end;
  elsif p_auto then v_pion := public._ch_choisir(e);
  elsif v_pion is null then return false; end if;
  if v_pion is not null then
    r := public._ch_jouer(e, v_pion);
    if r is null then return false; end if;
    e := r -> 'etat'; v_evts := v_evts || jsonb_build_array(r -> 'evt');
  end if;
  select coalesce(jsonb_agg(x.v order by x.o), '[]'::jsonb) into v_journal
  from (select t.v, t.o from jsonb_array_elements(s.journal || v_evts) with ordinality as t(v, o) order by t.o desc limit 24) x;
  -- Le chrono du joueur suivant part quand les téléphones ont fini de montrer ce coup ; un robot attend un peu plus.
  v_duree := public._ch_duree(v_evts);
  update public.chevaux_salons set etat = e, journal = v_journal, tour_le = now() + make_interval(secs => v_duree / 1000.0), agir_le = now() + make_interval(secs => (v_duree + 550) / 1000.0),
    finie_le = case when jsonb_typeof(e -> 'gagnant') <> 'null' then now() end
  where code = p_code;
  if jsonb_typeof(e -> 'gagnant') <> 'null' then
    v_gagnant := s.sieges -> ((e ->> 'gagnant')::int) ->> 'joueur';
    update public.chevaux_membres m set parties = m.parties + 1, victoires = m.victoires + case when m.joueur = v_gagnant then 1 else 0 end, auto = false, retards = 0
    where m.salon = p_code and exists (select 1 from jsonb_array_elements(s.sieges) x where x ->> 'joueur' = m.joueur);
  end if;
  return true;
end $$;

-- Ce qu'un téléphone voit du salon. « joueur » (identifiant d'appareil) n'est jamais envoyé. « tchat » : numéro du dernier message.
create or replace function public._ch_vue(p_code text, p_joueur text) returns jsonb
language plpgsql stable set search_path to '' as $$
declare s public.chevaux_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_partie jsonb := null; v_membre boolean;
begin
  select * into s from public.chevaux_salons where code = p_code;
  if not found then return jsonb_build_object('existe', false); end if;
  v_membre := exists (select 1 from public.chevaux_membres where salon = s.code and joueur = v_j);
  if s.etat is not null then
    v_partie := jsonb_build_object('numero', s.partie, 'etat', s.etat, 'journal', s.journal, 'finie', s.finie_le is not null,
      'limite_le', s.tour_le + interval '30 seconds',
      'mon_siege', (select (t.o - 1)::int from jsonb_array_elements(s.sieges) with ordinality as t(v, o) where t.v ->> 'joueur' = v_j),
      'sieges', (select jsonb_agg(jsonb_build_object('place', (t.v ->> 'place')::int, 'pseudo', coalesce(m.pseudo, t.v ->> 'pseudo'), 'bot', (t.v ->> 'bot')::boolean,
          'moi', coalesce(t.v ->> 'joueur' = v_j, false), 'en_ligne', (t.v ->> 'bot')::boolean or coalesce(m.vu_le > now() - interval '12 seconds', false),
          'auto', coalesce(m.auto, false) or (not (t.v ->> 'bot')::boolean and m.joueur is null),
          'reaction', case when m.reaction_le > now() - interval '6 seconds' and not public._amis_bloque(v_j, m.joueur) then jsonb_build_object('e', m.reaction, 't', (extract(epoch from m.reaction_le) * 1000)::bigint) end) order by t.o)
        from jsonb_array_elements(s.sieges) with ordinality as t(v, o)
        left join public.chevaux_membres m on m.salon = s.code and m.joueur = t.v ->> 'joueur'));
  end if;
  return jsonb_build_object('existe', true, 'code', s.code, 'nom', s.nom, 'ouvert', s.expire_le > now(), 'max_membres', s.max_membres, 'maintenant', now(),
    'membre', v_membre, 'hote', s.hote = v_j,
    'tchat', case when v_membre then (select coalesce(max(id), 0) from public.chevaux_messages where salon = s.code and not public._amis_bloque(v_j, joueur)) else 0 end,
    'membres', (select coalesce(jsonb_agg(jsonb_build_object('pseudo', m.pseudo, 'hote', m.joueur = s.hote, 'moi', m.joueur = v_j,
        'en_ligne', m.vu_le > now() - interval '12 seconds', 'parties', m.parties, 'victoires', m.victoires, 'avatar', m.avatar, 'bloque', public._amis_bloque(v_j, m.joueur),
        'lien', (select case when l.etat = 'ok' then 'ami' when l.a = v_j then 'envoyee' else 'recue' end from public.amis_liens l
                 where m.joueur <> v_j and least(l.a, l.b) = least(v_j, m.joueur) and greatest(l.a, l.b) = greatest(v_j, m.joueur)))
        order by m.rejoint_le, m.pseudo), '[]'::jsonb) from public.chevaux_membres m where m.salon = s.code),
    'partie', v_partie);
end $$;

create or replace function public.c_creer(p_joueur text, p_pseudo text, p_nom text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); v_nom text := public._amis_pseudo(p_nom); i int;
begin
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if length(v_nom) < 1 then v_nom := 'Salon de ' || v_pseudo; end if;
  if (select count(*) from public.chevaux_salons where hote = v_j and cree_le > now() - interval '1 day') >= 40 then
    return jsonb_build_object('ok', false, 'raison', 'trop_de_salons'); end if;
  delete from public.chevaux_salons where expire_le < now() - interval '7 days';
  for i in 1..10 loop
    v_code := upper(translate(substr(md5(random()::text || clock_timestamp()::text), 1, 6), '01', 'KX'));
    exit when not exists (select 1 from public.chevaux_salons where code = v_code);
  end loop;
  insert into public.chevaux_salons (code, nom, hote) values (v_code, left(v_nom, 24), v_j);
  insert into public.chevaux_membres (salon, joueur, pseudo) values (v_code, v_j, v_pseudo);
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;

create or replace function public.c_rejoindre(p_code text, p_joueur text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.chevaux_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo);
begin
  select * into s from public.chevaux_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if exists (select 1 from public.chevaux_membres where salon = s.code and joueur = v_j) then
    update public.chevaux_membres set vu_le = now() where salon = s.code and joueur = v_j;
    return jsonb_build_object('ok', true, 'deja', true);
  end if;
  if public._amis_bloque(s.hote, v_j) then return jsonb_build_object('ok', false, 'raison', 'refuse'); end if;
  if (select count(*) from public.chevaux_membres where salon = s.code) >= s.max_membres then return jsonb_build_object('ok', false, 'raison', 'complet'); end if;
  if exists (select 1 from public.chevaux_membres where salon = s.code and lower(pseudo) = lower(v_pseudo)) then return jsonb_build_object('ok', false, 'raison', 'pseudo_pris'); end if;
  insert into public.chevaux_membres (salon, joueur, pseudo) values (s.code, v_j, v_pseudo);
  return jsonb_build_object('ok', true);
end $$;

-- Lancer une partie (hôte). p_total : nombre de joueurs autour du plateau (2 à 4), les places libres vont à des robots
-- dont le navigateur de l'hôte propose les pseudos (p_bots). p_nb : 2 ou 4 chevaux par joueur.
create or replace function public.c_lancer(p_code text, p_joueur text, p_total int, p_nb int, p_bots jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.chevaux_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_h int; v_total int; v_nb int; v_sieges jsonb := '[]'::jsonb; v_places jsonb;
  v_humains jsonb; i int; k int := 0; b int := 0; v_nom text; v_base text;
begin
  select * into s from public.chevaux_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.hote <> v_j then return jsonb_build_object('ok', false, 'raison', 'pas_hote'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if s.etat is not null and jsonb_typeof(s.etat -> 'gagnant') = 'null' then return jsonb_build_object('ok', false, 'raison', 'en_cours'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('joueur', x.joueur, 'pseudo', x.pseudo) order by x.rejoint_le, x.pseudo), '[]'::jsonb) into v_humains
  from (select joueur, pseudo, rejoint_le from public.chevaux_membres where salon = s.code order by rejoint_le, pseudo limit 4) x;
  v_h := jsonb_array_length(v_humains);
  v_total := least(4, greatest(2, v_h, coalesce(p_total, 2)));
  v_nb := case when p_nb = 4 then 4 else 2 end;
  v_places := case v_total when 2 then '[0, 2]'::jsonb when 3 then '[0, 1, 2]'::jsonb else '[0, 1, 2, 3]'::jsonb end;
  -- Les humains sont répartis autour du plateau (à 2 humains et 2 robots, ils se font face) ; les robots prennent le reste.
  for i in 0 .. v_total - 1 loop
    if k < v_h and i = (k * v_total) / v_h then
      v_sieges := v_sieges || jsonb_build_array(jsonb_build_object('place', (v_places ->> i)::int, 'bot', false, 'pseudo', v_humains -> k ->> 'pseudo', 'joueur', v_humains -> k ->> 'joueur'));
      k := k + 1;
    else
      v_base := public._amis_pseudo(case when jsonb_typeof(p_bots) = 'array' then p_bots ->> b end);
      if length(v_base) < 2 then v_base := 'Robot ' || (b + 1); end if;
      v_nom := v_base;
      while exists (select 1 from jsonb_array_elements(v_sieges) x where lower(x ->> 'pseudo') = lower(v_nom))
         or exists (select 1 from jsonb_array_elements(v_humains) x where lower(x ->> 'pseudo') = lower(v_nom)) loop
        v_nom := left(v_base, 13) || (floor(random() * 900) + 100)::int;
      end loop;
      v_sieges := v_sieges || jsonb_build_array(jsonb_build_object('place', (v_places ->> i)::int, 'bot', true, 'pseudo', v_nom));
      b := b + 1;
    end if;
  end loop;
  update public.chevaux_salons set partie = partie + 1, sieges = v_sieges, journal = '[]'::jsonb, lancee_le = now(), tour_le = now(),
    agir_le = now() + interval '2500 milliseconds', finie_le = null,
    etat = jsonb_build_object('nb', v_nb, 'places', v_places, 'tour', floor(random() * v_total)::int, 'de', null, 'six', 0, 'gagnant', null, 'n', 0,
      'pions', (select jsonb_agg((select jsonb_agg(-1) from generate_series(1, v_nb))) from generate_series(1, v_total)))
  where code = s.code;
  update public.chevaux_membres set auto = false, retards = 0 where salon = s.code;
  return jsonb_build_object('ok', true, 'numero', s.partie + 1);
end $$;

-- Le joueur du tour lance le dé. Il choisit ensuite son cheval (c_coup), sauf si un seul peut bouger (il avance d'office) ou aucun.
create or replace function public.c_de(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.chevaux_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, '')));
begin
  select * into s from public.chevaux_salons where code = v_code for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.etat is null or jsonb_typeof(s.etat -> 'gagnant') <> 'null' then return jsonb_build_object('ok', false, 'raison', 'pas_de_partie'); end if;
  if s.sieges -> ((s.etat ->> 'tour')::int) ->> 'joueur' is distinct from v_j then return jsonb_build_object('ok', false, 'raison', 'pas_ton_tour'); end if;
  if jsonb_typeof(s.etat -> 'de') <> 'null' then return jsonb_build_object('ok', false, 'raison', 'deja_lance'); end if;
  perform public._ch_agir(v_code, null, false);
  update public.chevaux_membres set vu_le = now(), retards = 0, auto = false where salon = v_code and joueur = v_j;
  return jsonb_build_object('ok', true, 'salon', public._ch_vue(v_code, v_j));
end $$;

-- Le joueur du tour choisit le cheval à déplacer.
create or replace function public.c_coup(p_code text, p_joueur text, p_pion int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.chevaux_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, '')));
begin
  select * into s from public.chevaux_salons where code = v_code for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.etat is null or jsonb_typeof(s.etat -> 'gagnant') <> 'null' then return jsonb_build_object('ok', false, 'raison', 'pas_de_partie'); end if;
  if s.sieges -> ((s.etat ->> 'tour')::int) ->> 'joueur' is distinct from v_j then return jsonb_build_object('ok', false, 'raison', 'pas_ton_tour'); end if;
  if jsonb_typeof(s.etat -> 'de') = 'null' then return jsonb_build_object('ok', false, 'raison', 'pas_de_de'); end if;
  if p_pion is null or not public._ch_agir(v_code, p_pion, false) then return jsonb_build_object('ok', false, 'raison', 'coup'); end if;
  update public.chevaux_membres set vu_le = now(), retards = 0, auto = false where salon = v_code and joueur = v_j;
  return jsonb_build_object('ok', true, 'salon', public._ch_vue(v_code, v_j));
end $$;

-- Quitter : en cours de partie, le pilote automatique joue à sa place ; sinon il sort du salon (sauf l'hôte).
create or replace function public.c_quitter(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.chevaux_salons; v_j text := left(coalesce(p_joueur, ''), 24);
begin
  select * into s from public.chevaux_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.etat is not null and jsonb_typeof(s.etat -> 'gagnant') = 'null' and exists (select 1 from jsonb_array_elements(s.sieges) x where x ->> 'joueur' = v_j) then
    update public.chevaux_membres set auto = true where salon = s.code and joueur = v_j;
    return jsonb_build_object('ok', true, 'auto', true);
  end if;
  if s.hote <> v_j then delete from public.chevaux_membres where salon = s.code and joueur = v_j; end if;
  return jsonb_build_object('ok', true);
end $$;

-- Reprendre la main après un passage en pilote automatique.
create or replace function public.c_reprendre(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  update public.chevaux_membres set auto = false, retards = 0, vu_le = now() where salon = upper(btrim(coalesce(p_code, ''))) and joueur = left(coalesce(p_joueur, ''), 24);
  return jsonb_build_object('ok', found);
end $$;

-- Réaction rapide pendant une partie : un numéro d'emoji de 1 à 6 (la liste est dans index.html), une par seconde au plus.
create or replace function public.c_reagir(p_code text, p_joueur text, p_reaction int) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if p_reaction is null or p_reaction < 1 or p_reaction > 6 then return jsonb_build_object('ok', false, 'raison', 'inconnue'); end if;
  update public.chevaux_membres set reaction = p_reaction, reaction_le = now()
  where salon = upper(btrim(coalesce(p_code, ''))) and joueur = left(coalesce(p_joueur, ''), 24) and (reaction_le is null or reaction_le < now() - interval '1 second');
  return jsonb_build_object('ok', found);
end $$;

-- État du salon (appelé environ chaque seconde par chaque téléphone pendant une partie). Fait aussi avancer la partie :
-- coup d'un robot, d'un joueur en pilote automatique, ou d'un joueur qui a dépassé son temps (30 secondes s'il est là,
-- 8 secondes s'il n'est plus sur l'écran du salon).
create or replace function public.c_etat(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.chevaux_salons; mb public.chevaux_membres; v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, '')));
  v_siege jsonb; v_du boolean := false; v_retard boolean := false; v_n text;
begin
  select * into s from public.chevaux_salons where code = v_code;
  if not found then return jsonb_build_object('existe', false); end if;
  update public.chevaux_membres set vu_le = now() where salon = v_code and joueur = v_j;
  if s.etat is not null and jsonb_typeof(s.etat -> 'gagnant') = 'null' and now() >= s.agir_le then
    v_siege := s.sieges -> ((s.etat ->> 'tour')::int);
    if (v_siege ->> 'bot')::boolean then v_du := true;
    else
      select * into mb from public.chevaux_membres where salon = v_code and joueur = v_siege ->> 'joueur';
      if not found or mb.auto then v_du := true;
      elsif now() >= s.tour_le + make_interval(secs => (case when mb.vu_le < now() - interval '12 seconds' then 8 else 30 end)) then v_du := true; v_retard := true; end if;
    end if;
    if v_du then
      v_n := s.etat ->> 'n';
      select * into s from public.chevaux_salons where code = v_code for update;   -- un seul téléphone fait avancer la partie
      if s.etat ->> 'n' = v_n and now() >= s.agir_le then
        perform public._ch_agir(v_code, null, true);
        if v_retard then
          update public.chevaux_membres set retards = retards + 1, auto = retards + 1 >= 2 where salon = v_code and joueur = v_siege ->> 'joueur';
        end if;
      end if;
    end if;
  end if;
  return public._ch_vue(v_code, v_j);
end $$;

-- =====================================================================================================================
-- Discussion du salon
-- =====================================================================================================================
-- Remplace par des étoiles les insultes et gros mots d'un message. Chaque mot est comparé sans majuscules ni accents,
-- chiffres et signes usuels remis en lettres (c0n, $alope), au singulier comme au pluriel, lettres étirées comprises
-- (connnnard) et lettres détachées une à une (p.u.t.e). Seuls les mots entiers sont masqués : « concours », « dispute »
-- ou « calcul » ne sont pas touchés.
-- La liste est ici et nulle part ailleurs : tests/serveur_test.js la relit dans ce fichier.
create or replace function public._tchat_masquer(p text) returns text
language plpgsql immutable set search_path to '' as $$
declare
  v_de constant text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZàâäáãåÀÂÄÁÃÅæÆçÇéèêëÉÈÊËíìîïÍÌÎÏñÑóòôöõÓÒÔÖÕœŒúùûüÚÙÛÜýÿÝŸ013457@$€';
  v_vers constant text := 'abcdefghijklmnopqrstuvwxyzaaaaaaaaaaaaaacceeeeeeeeiiiiiiiinnoooooooooooouuuuuuuuyyyyoieastase';
  v_mots constant text[] := array[
    'abruti', 'abrutie', 'attarde', 'attardee', 'baltringue', 'batard', 'batarde', 'boloss', 'bolosse', 'bolos', 'bouffon', 'bouffonne', 'bouseux',
    'bouseuse', 'branleur', 'branleuse', 'cassos', 'kassos', 'charogne', 'chieur', 'chieuse', 'clochard', 'clodo', 'cocu', 'cocue', 'con', 'conne',
    'connard', 'conard', 'connar', 'conar', 'konnard', 'konar', 'connarde', 'connasse', 'conasse', 'connerie', 'couillon', 'couillonne', 'crapule',
    'cretin', 'cretine', 'crevard', 'crevarde', 'debile', 'degenere', 'degeneree', 'degueulasse', 'ducon', 'emmerdeur', 'emmerdeuse', 'empafe', 'enflure',
    'enfoire', 'enfoiree', 'faignasse', 'feignasse', 'fumier', 'glandeur', 'glandeuse', 'glandu', 'gogol', 'gogole', 'idiot', 'idiote', 'imbecile',
    'laideron', 'larbin', 'lopette', 'merdeux', 'merdeuse', 'minable', 'minus', 'mochete', 'mongol', 'mongole', 'mongolien', 'mongolienne', 'morveux',
    'morveuse', 'naze', 'nase', 'ordure', 'pequenaud', 'pequenot', 'pignouf', 'pisseuse', 'plouc', 'pouilleux', 'pouilleuse', 'pourriture', 'racaille',
    'raclure', 'salaud', 'salop', 'salo', 'salopard', 'saligaud', 'saloperie', 'schlag', 'souillon', 'tare', 'taree', 'tocard', 'tocarde', 'triso',
    'trouduc', 'vaurien', 'vermine', 'vicelard', 'merde', 'mrd', 'merdier', 'putain', 'ptn', 'ptain', 'chier', 'chiasse', 'foutre', 'emmerde', 'emmerder',
    'nique', 'niquer', 'niquez', 'niquee', 'nik', 'niq', 'ntm', 'baise', 'branler', 'branle', 'branlette', 'encule', 'enculee', 'enculer', 'enkule',
    'sodomite', 'fdp', 'tg', 'ftg', 'tagueule', 'vtff', 'vtf', 'tdc', 'btrd', 'bite', 'teub', 'teube', 'zob', 'zboub', 'zgeg', 'couille', 'burne', 'cul',
    'chatte', 'foufoune', 'schneck', 'pute', 'puta', 'putasse', 'tepu', 'teupu', 'petasse', 'pouffiasse', 'poufiasse', 'pouffe', 'grognasse', 'garce',
    'catin', 'salope', 'slp', 'chaudasse', 'chiennasse', 'cagole', 'radasse', 'tchoin', 'pede', 'pd', 'tapette', 'tarlouze', 'tarlouse', 'tafiole',
    'tantouze', 'tantouse', 'fiotte', 'gouine', 'goudou', 'travelo', 'negre', 'negresse', 'negro', 'bamboula', 'bougnoule', 'bougnoul', 'bicot',
    'crouille', 'youpin', 'youpine', 'youtre', 'chinetoque', 'chintok', 'niakoue', 'niak', 'boche', 'rital', 'polak', 'kahlouche', 'karlouche', 'fuck',
    'fucking', 'fucker', 'motherfucker', 'bitch', 'biatch', 'shit', 'asshole', 'cunt', 'pussy', 'whore', 'slut', 'nigger', 'nigga', 'faggot'];
  v_paires constant text[] := array[
    'ta gueule', 'vos gueules', 'ta race', 'sale arabe', 'sale noir', 'sale noire', 'sale juif', 'sale juive', 'sale blanc', 'sale blanche',
    'sale chinois', 'sale chinoise', 'sale portugais', 'sale gitan', 'sale gitane', 'sale rom', 'sale musulman', 'sale musulmane', 'sale chretien',
    'sale chretienne', 'sale homo', 'sale gay', 'sale lesbienne', 'sale handicape', 'sale handicapee', 'sale gros', 'sale grosse'];
  v_norm text := translate(p, v_de, v_vers);
  v_res text := p; v_pos int := 1; v_deb int; v_fin int; v_mot text; v_court text; v_pris boolean; v_reduits text[];
  v_avant text := null; v_avant_deb int := 0; v_avant_fin int := 0; v_suite text := null; v_suite_deb int := 0; v_suite_fin int := 0;
begin
  if p is null then return null; end if;
  loop
    v_deb := regexp_instr(v_norm, '[a-z]+', v_pos);
    exit when v_deb = 0;
    v_fin := regexp_instr(v_norm, '[a-z]+', v_pos, 1, 1);
    v_mot := substr(v_norm, v_deb, v_fin - v_deb);
    v_court := case when length(v_mot) > 2 and right(v_mot, 1) in ('s', 'x') then left(v_mot, -1) else v_mot end;
    v_pris := v_mot = any (v_mots) or v_court = any (v_mots);
    if not v_pris and v_mot ~ '(.)\1\1' then   -- lettres étirées : comparé à la liste, lettres doublées réduites des deux côtés
      if v_reduits is null then select array_agg(regexp_replace(m, '(.)\1+', '\1', 'g')) into v_reduits from unnest(v_mots) m; end if;
      v_mot := regexp_replace(v_mot, '(.)\1+', '\1', 'g');
      v_court := case when length(v_mot) > 2 and right(v_mot, 1) in ('s', 'x') then left(v_mot, -1) else v_mot end;
      v_pris := v_mot = any (v_reduits) or v_court = any (v_reduits);
    end if;
    if v_pris then v_res := overlay(v_res placing repeat('*', v_fin - v_deb) from v_deb for v_fin - v_deb); end if;
    if v_avant is not null and (v_avant || ' ' || v_mot) = any (v_paires) then
      v_res := overlay(v_res placing repeat('*', v_avant_fin - v_avant_deb) from v_avant_deb for v_avant_fin - v_avant_deb);
      v_res := overlay(v_res placing repeat('*', v_fin - v_deb) from v_deb for v_fin - v_deb);
    end if;
    if v_fin - v_deb = 1 then   -- lettres détachées, un seul signe entre deux : p.u.t.e, c o n
      if v_suite is not null and v_deb = v_suite_fin + 1 then v_suite := v_suite || v_mot; else v_suite := v_mot; v_suite_deb := v_deb; end if;
      v_suite_fin := v_fin;
      if length(v_suite) > 2 and (v_suite = any (v_mots) or (right(v_suite, 1) in ('s', 'x') and left(v_suite, -1) = any (v_mots))) then
        v_res := overlay(v_res placing repeat('*', v_suite_fin - v_suite_deb) from v_suite_deb for v_suite_fin - v_suite_deb);
      end if;
    else v_suite := null; end if;
    v_avant := v_mot; v_avant_deb := v_deb; v_avant_fin := v_fin; v_pos := v_fin;
  end loop;
  return v_res;
end $$;

-- Écrire aux joueurs du salon : 140 caractères, un message par seconde et 10 par demi-minute au plus.
create or replace function public.c_dire(p_code text, p_joueur text, p_texte text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, ''))); v_pseudo text; v_texte text; v_id bigint;
begin
  select pseudo into v_pseudo from public.chevaux_membres where salon = v_code and joueur = v_j;
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  v_texte := left(btrim(regexp_replace(coalesce(p_texte, ''), '[[:space:][:cntrl:]]+', ' ', 'g')), 140);
  if v_texte = '' then return jsonb_build_object('ok', false, 'raison', 'vide'); end if;
  if exists (select 1 from public.chevaux_messages where salon = v_code and joueur = v_j and cree_le > now() - interval '1 second') then
    return jsonb_build_object('ok', false, 'raison', 'trop_vite'); end if;
  if (select count(*) from public.chevaux_messages where salon = v_code and joueur = v_j and cree_le > now() - interval '30 seconds') >= 10 then
    return jsonb_build_object('ok', false, 'raison', 'trop'); end if;
  insert into public.chevaux_messages (salon, joueur, pseudo, texte) values (v_code, v_j, v_pseudo, public._tchat_masquer(v_texte)) returning id into v_id;
  delete from public.chevaux_messages where salon = v_code
    and id < (select min(x.id) from (select id from public.chevaux_messages where salon = v_code order by id desc limit 60) x);
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- Messages du salon plus récents que p_apres (les 40 derniers au plus), pour les joueurs du salon seulement, sans ceux des joueurs qu'on a bloqués.
create or replace function public.c_messages(p_code text, p_joueur text, p_apres bigint) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, '')));
begin
  if not exists (select 1 from public.chevaux_membres where salon = v_code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  return jsonb_build_object('ok', true, 'messages', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'pseudo', x.pseudo, 'moi', x.joueur = v_j, 'texte', x.texte,
      't', (extract(epoch from x.cree_le) * 1000)::bigint) order by x.id), '[]'::jsonb)
    from (select * from public.chevaux_messages where salon = v_code and id > coalesce(p_apres, 0) and not public._amis_bloque(v_j, joueur) order by id desc limit 40) x));
end $$;

-- =====================================================================================================================
-- Droits : seules les fonctions am_* et c_* sont appelables avec la clé publique
-- =====================================================================================================================
revoke all on function public._amis_pseudo(text), public._amis_en_ligne(timestamptz, timestamptz), public._amis_bloque(text, text), public._amis_cible(text, jsonb), public._amis_bloquer(text, text, text),
  public._ch_abs(int, int), public._ch_sure(int), public._ch_coups(jsonb, int), public._ch_duree(jsonb), public._ch_lancer(jsonb, int),
  public._ch_jouer(jsonb, int), public._ch_menace(jsonb, int, int), public._ch_noter(jsonb, int), public._ch_choisir(jsonb),
  public._ch_agir(text, int, boolean), public._ch_vue(text, text), public._tchat_masquer(text) from public, anon, authenticated;
revoke all on function public.am_profil(text, text), public.am_pouls(text, text, boolean), public.am_ajouter(text, text), public.am_demander(text, text, text),
  public.am_repondre(text, bigint, boolean), public.am_retirer(text, bigint), public.am_inviter(text, bigint[], text, text), public.am_invitation(text, bigint, boolean),
  public.am_bloquer(text, jsonb), public.am_debloquer(text, bigint), public.am_signaler(text, jsonb, text, boolean), public.a_signalements(text), public.a_signalement_traite(text, bigint, boolean),
  public.c_creer(text, text, text), public.c_rejoindre(text, text, text), public.c_lancer(text, text, int, int, jsonb), public.c_de(text, text),
  public.c_coup(text, text, int), public.c_quitter(text, text), public.c_reprendre(text, text), public.c_reagir(text, text, int), public.c_dire(text, text, text), public.c_messages(text, text, bigint), public.c_etat(text, text) from public, authenticated;
grant execute on function public.am_profil(text, text), public.am_pouls(text, text, boolean), public.am_ajouter(text, text), public.am_demander(text, text, text),
  public.am_repondre(text, bigint, boolean), public.am_retirer(text, bigint), public.am_inviter(text, bigint[], text, text), public.am_invitation(text, bigint, boolean),
  public.am_bloquer(text, jsonb), public.am_debloquer(text, bigint), public.am_signaler(text, jsonb, text, boolean), public.a_signalements(text), public.a_signalement_traite(text, bigint, boolean),
  public.c_creer(text, text, text), public.c_rejoindre(text, text, text), public.c_lancer(text, text, int, int, jsonb), public.c_de(text, text),
  public.c_coup(text, text, int), public.c_quitter(text, text), public.c_reprendre(text, text), public.c_reagir(text, text, int), public.c_dire(text, text, text), public.c_messages(text, text, bigint), public.c_etat(text, text) to anon;

commit;
