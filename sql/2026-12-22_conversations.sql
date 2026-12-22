-- Quotidien — conversations entre amis (22/12/2026) : messages gardés, à deux ou en groupe, et parties lancées dedans.
--
-- À DEUX : une seule conversation par paire de joueurs (clé « duo »), retrouvée à chaque fois. On ne s'y écrit que tant
-- qu'on est amis ; l'historique reste lisible ensuite. EN GROUPE : 3 à 8 joueurs ; chacun peut y ajouter ses propres amis.
-- Un joueur ajouté voit les messages à partir de son arrivée, pas les précédents. Ajouter quelqu'un à une conversation à
-- deux crée un groupe neuf : ce qui s'est dit à deux n'est montré à personne d'autre.
-- PARTIES : une carte par salon (petits chevaux, petit bac, Défi) dont l'auteur est membre. Le bilan (parties ou manches
-- jouées, victoires) est recopié dans la carte à chaque lecture : il survit à la fermeture du salon (30 jours).
-- INSULTES : remplacées par des étoiles avant l'enregistrement (_tchat_masquer), le texte d'origine n'est pas gardé.
-- PRÉSENCE : montrée seulement entre amis. L'identifiant d'un joueur ne sort jamais : un membre est désigné par le numéro
-- de sa ligne dans conv_membres.
-- CONSERVATION : 2 000 messages écrits par conversation, sans limite de durée ; les cartes de parties restent toutes.
--
-- À jouer après sql/2026-12-21_amis_petits_chevaux.sql, dont am_pouls, _amis_cible et am_signaler lisent ces tables.
-- Peut être rejoué, puis rejouer sql/2026-12-22_puissance4.sql (qui remplace _conv_salon et _conv_bilan). Tables illisibles avec la clé publique : tout passe par les fonctions m_*.
-- Retour arrière : remettre am_pouls, _amis_cible et am_signaler d'avant, supprimer m_* et _conv_*, puis les tables conv_*.
-- Reproduit par tests/serveur_test.js ; vérifié par tests/test_conversations_sql.js.

begin;

create table if not exists public.conv_fils (
  id bigint generated always as identity primary key,
  duo text unique,                           -- conversation à deux : les deux identifiants triés ; null : groupe
  nom text not null default '',              -- nom d'un groupe, facultatif
  cree_par text not null,
  cree_le timestamptz not null default now()
);
create table if not exists public.conv_membres (
  id bigint generated always as identity unique,
  conversation bigint not null references public.conv_fils(id) on delete cascade,
  joueur text not null references public.amis_profils(joueur) on delete cascade,
  depuis bigint not null default 0,          -- ne voit que les messages après celui-ci (arrivée dans le groupe, ou « effacer »)
  lu bigint not null default 0,              -- dernier message lu
  ajoute_le timestamptz not null default now(),
  primary key (conversation, joueur)
);
create index if not exists conv_membres_joueur on public.conv_membres (joueur);
create table if not exists public.conv_messages (
  id bigint generated always as identity primary key,
  conversation bigint not null references public.conv_fils(id) on delete cascade,
  joueur text not null,
  pseudo text not null,                      -- pseudo du moment : reste affiché si le profil disparaît
  genre text not null check (genre in ('texte', 'partie', 'info')),
  texte text not null default '',
  jeu text check (jeu in ('chevaux', 'bac', 'defi')),
  code text,
  bilan jsonb,                               -- {n, scores: [{j, p, v}]} ; « j » (identifiant) ne sort jamais
  cree_le timestamptz not null default now()
);
create index if not exists conv_messages_fil on public.conv_messages (conversation, id);
create index if not exists conv_messages_debit on public.conv_messages (joueur, cree_le);
alter table public.conv_fils enable row level security;
alter table public.conv_membres enable row level security;
alter table public.conv_messages enable row level security;
revoke all on public.conv_fils, public.conv_membres, public.conv_messages from anon, authenticated;

-- ---------- Outils ----------
create or replace function public._conv_amis(p_a text, p_b text) returns boolean
language sql stable set search_path to '' as $$
  select exists (select 1 from public.amis_liens where etat = 'ok' and ((a = p_a and b = p_b) or (a = p_b and b = p_a)))
$$;
-- Peut-on écrire ici ? En groupe : oui. À deux : seulement entre amis (un blocage défait l'amitié).
create or replace function public._conv_ouverte(p_conv bigint, p_joueur text) returns boolean
language sql stable set search_path to '' as $$
  select exists (select 1 from public.conv_fils f where f.id = p_conv and (f.duo is null
    or exists (select 1 from public.conv_membres o where o.conversation = f.id and o.joueur <> p_joueur and public._conv_amis(p_joueur, o.joueur))))
$$;
create or replace function public._conv_info(p_conv bigint, p_joueur text, p_texte text) returns bigint
language sql set search_path to '' as $$
  insert into public.conv_messages (conversation, joueur, pseudo, genre, texte)
  select p_conv, joueur, pseudo, 'info', p_texte from public.amis_profils where joueur = p_joueur returning id
$$;
-- Le salon d'une carte, vu par un joueur : encore ouvert ? en est-il membre ? combien de places prises ?
create or replace function public._conv_salon(p_jeu text, p_code text, p_joueur text) returns jsonb
language plpgsql stable set search_path to '' as $$
declare r jsonb := null;
begin
  if p_jeu = 'chevaux' then
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false)) into r
    from public.chevaux_salons s left join public.chevaux_membres m on m.salon = s.code where s.code = p_code group by s.code;
  elsif p_jeu = 'bac' then
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false)) into r
    from public.bac_salons s left join public.bac_membres m on m.salon = s.code where s.code = p_code group by s.code;
  elsif p_jeu = 'defi' then
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false)) into r
    from public.defi_groupes s left join public.defi_membres m on m.groupe = s.code where s.code = p_code group by s.code;
  end if;
  return coalesce(r, jsonb_build_object('ouvert', false, 'max', 0, 'nb', 0, 'membre', false));
end $$;
-- Bilan d'un salon : n = parties finies (petits chevaux) ou manches finies (petit bac, Défi) ; v = gagnées par chacun.
-- null si le salon n'existe plus : la carte garde alors le dernier bilan connu.
create or replace function public._conv_bilan(p_jeu text, p_code text) returns jsonb
language plpgsql stable set search_path to '' as $$
declare v_n int; v_scores jsonb;
begin
  if p_jeu = 'chevaux' then
    select s.partie - case when s.etat is not null and s.finie_le is null then 1 else 0 end into v_n from public.chevaux_salons s where s.code = p_code;
    select jsonb_agg(jsonb_build_object('j', joueur, 'p', pseudo, 'v', victoires) order by victoires desc, pseudo) into v_scores from public.chevaux_membres where salon = p_code and parties > 0;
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
  end if;
  if v_n is null then return null; end if;
  return jsonb_build_object('n', greatest(v_n, 0), 'scores', coalesce(v_scores, '[]'::jsonb));
end $$;
-- Recopie le bilan dans la carte ; un joueur sorti du salon garde le score qu'il y avait.
create or replace function public._conv_maj_bilans(p_conv bigint, p_nb int) returns void
language plpgsql set search_path to '' as $$
declare c record; b jsonb;
begin
  for c in select id, jeu, code, bilan from public.conv_messages where conversation = p_conv and genre = 'partie' and cree_le > now() - interval '38 days' order by id desc limit p_nb loop
    b := public._conv_bilan(c.jeu, c.code);
    continue when b is null;
    b := jsonb_set(b, '{scores}', (b -> 'scores') || coalesce((select jsonb_agg(v) from jsonb_array_elements(c.bilan -> 'scores') v
      where not exists (select 1 from jsonb_array_elements(b -> 'scores') w where w ->> 'j' = v ->> 'j')), '[]'::jsonb));
    if b is distinct from c.bilan then update public.conv_messages set bilan = b where id = c.id; end if;
  end loop;
end $$;
create or replace function public._conv_bilan_public(p_bilan jsonb, p_joueur text) returns jsonb
language sql immutable set search_path to '' as $$
  select case when p_bilan is null then null else jsonb_build_object('n', p_bilan -> 'n', 'scores',
    (select coalesce(jsonb_agg(jsonb_build_object('pseudo', v ->> 'p', 'moi', v ->> 'j' = p_joueur, 'v', v -> 'v') order by (v ->> 'v')::int desc, v ->> 'p'), '[]'::jsonb)
     from jsonb_array_elements(p_bilan -> 'scores') v)) end
$$;
-- Les membres, moi compris. « lien » (numéro du lien d'ami) et « en_ligne » : seulement pour mes amis (null sinon).
create or replace function public._conv_membres(p_conv bigint, p_joueur text) returns jsonb
language sql stable set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'pseudo', p.pseudo, 'moi', m.joueur = p_joueur, 'avatar', p.avatar,
      'lien', l.id, 'en_ligne', case when l.id is not null then public._amis_en_ligne(p.vu_le, p.parti_le) end,
      'bloque', public._amis_bloque(p_joueur, m.joueur)) order by m.ajoute_le, m.id), '[]'::jsonb)
  from public.conv_membres m join public.amis_profils p on p.joueur = m.joueur
  left join public.amis_liens l on l.etat = 'ok' and ((l.a = p_joueur and l.b = m.joueur) or (l.a = m.joueur and l.b = p_joueur)) where m.conversation = p_conv
$$;
-- Messages non lus d'un joueur, toutes conversations comprises (pour am_pouls, à chaque signe de vie).
create or replace function public._conv_non_lus(p_joueur text) returns int
language sql stable set search_path to '' as $$
  select count(*)::int from (select 1 from public.conv_membres m join public.conv_messages x on x.conversation = m.conversation and x.id > greatest(m.lu, m.depuis)
    where m.joueur = p_joueur and x.joueur <> p_joueur and x.genre <> 'info' and not public._amis_bloque(p_joueur, x.joueur) limit 99) y
$$;
-- Mes conversations, la plus récente d'abord (50 au plus). Une conversation à deux sans message visible n'apparaît pas,
-- ni celle avec un joueur que j'ai bloqué.
create or replace function public._conv_liste(p_joueur text) returns jsonb
language sql stable set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', y.id, 'duo', y.duo, 'nom', y.nom, 'membres', public._conv_membres(y.id, p_joueur), 'non_lus', y.non_lus,
      'dernier', case when y.x_id is null then null else jsonb_build_object('pseudo', y.pseudo, 'moi', y.joueur = p_joueur, 'genre', y.genre, 'texte', left(y.texte, 80), 'jeu', y.jeu,
        't', (extract(epoch from y.cree_le) * 1000)::bigint) end) order by y.x_id desc nulls last, y.id desc), '[]'::jsonb)
  from (select f.id, f.duo is not null as duo, f.nom, x.id as x_id, x.joueur, x.pseudo, x.genre, x.texte, x.jeu, x.cree_le,
          (select count(*)::int from (select 1 from public.conv_messages z where z.conversation = f.id and z.id > greatest(m.lu, m.depuis) and z.joueur <> p_joueur and z.genre <> 'info'
             and not public._amis_bloque(p_joueur, z.joueur) limit 99) c) as non_lus
        from public.conv_membres m join public.conv_fils f on f.id = m.conversation
        left join lateral (select * from public.conv_messages z where z.conversation = f.id and z.id > m.depuis and (z.genre = 'info' or not public._amis_bloque(p_joueur, z.joueur)) order by z.id desc limit 1) x on true
        where m.joueur = p_joueur and (f.duo is null or (x.id is not null and not exists (select 1 from public.conv_membres o where o.conversation = f.id and public._amis_bloque(p_joueur, o.joueur))))
        order by x.id desc nulls last, f.id desc limit 50) y
$$;
-- Ajoute des joueurs à un groupe. Refusé en bloc si l'un d'eux a bloqué un membre ou un autre ajouté (ou l'inverse).
create or replace function public._conv_joindre(p_conv bigint, p_joueurs text[]) returns text
language plpgsql set search_path to '' as $$
declare v_max bigint;
begin
  if (select count(*) from (select joueur from public.conv_membres where conversation = p_conv union select unnest(p_joueurs)) u) > 8 then return 'complet'; end if;
  if exists (select 1 from public.amis_blocages b
      where (b.qui = any(p_joueurs) and (b.cible = any(p_joueurs) or b.cible in (select joueur from public.conv_membres where conversation = p_conv)))
         or (b.cible = any(p_joueurs) and b.qui in (select joueur from public.conv_membres where conversation = p_conv))) then return 'refuse'; end if;
  select coalesce(max(id), 0) into v_max from public.conv_messages where conversation = p_conv;
  insert into public.conv_membres (conversation, joueur, depuis, lu) select p_conv, u, v_max, v_max from unnest(p_joueurs) u on conflict do nothing;
  return 'ok';
end $$;
create or replace function public._conv_creer_groupe(p_joueur text, p_autres text[], p_nom text) returns jsonb
language plpgsql set search_path to '' as $$
declare v_id bigint; v_etat text;
begin
  if cardinality(p_autres) > 7 then return jsonb_build_object('ok', false, 'raison', 'complet'); end if;
  if (select count(*) from public.conv_fils where cree_par = p_joueur and duo is null and cree_le > now() - interval '1 day') >= 20 then return jsonb_build_object('ok', false, 'raison', 'trop'); end if;
  if exists (select 1 from public.amis_blocages where qui = any(p_autres || p_joueur) and cible = any(p_autres || p_joueur)) then return jsonb_build_object('ok', false, 'raison', 'refuse'); end if;
  insert into public.conv_fils (nom, cree_par) values (public._tchat_masquer(left(btrim(regexp_replace(coalesce(p_nom, ''), '[[:space:][:cntrl:]]+', ' ', 'g')), 24)), p_joueur) returning id into v_id;
  v_etat := public._conv_joindre(v_id, p_autres || p_joueur);
  perform public._conv_info(v_id, p_joueur, 'a créé la conversation');
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
-- Mes amis parmi ces liens (demandes acceptées seulement).
create or replace function public._conv_cibles(p_joueur text, p_liens bigint[]) returns text[]
language sql stable set search_path to '' as $$
  select coalesce(array_agg(distinct case when l.a = p_joueur then l.b else l.a end), '{}'::text[]) from public.amis_liens l
  where l.id = any(coalesce(p_liens, '{}'::bigint[])) and l.etat = 'ok' and (l.a = p_joueur or l.b = p_joueur)
$$;

-- ---------- Fonctions appelées par le jeu ----------
-- Un ami : la conversation à deux (créée ou retrouvée). Plusieurs : un nouveau groupe.
create or replace function public.m_ouvrir(p_joueur text, p_liens bigint[], p_nom text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_c text[] := public._conv_cibles(v_j, p_liens); v_id bigint; v_duo text;
begin
  if cardinality(v_c) = 0 or cardinality(v_c) <> (select count(distinct x) from unnest(p_liens) x) then return jsonb_build_object('ok', false, 'raison', 'plus_amis'); end if;
  if cardinality(v_c) > 1 then return public._conv_creer_groupe(v_j, v_c, p_nom); end if;
  v_duo := least(v_j, v_c[1]) || '|' || greatest(v_j, v_c[1]);
  insert into public.conv_fils (duo, cree_par) values (v_duo, v_j) on conflict (duo) do nothing;
  select id into v_id from public.conv_fils where duo = v_duo;
  insert into public.conv_membres (conversation, joueur) values (v_id, v_j), (v_id, v_c[1]) on conflict do nothing;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
-- Inviter des amis dans une conversation. À deux : un groupe neuf, avec les mêmes joueurs et les invités.
create or replace function public.m_ajouter(p_joueur text, p_conv bigint, p_liens bigint[]) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_c text[] := public._conv_cibles(v_j, p_liens); f public.conv_fils; v_etat text; v_noms text;
begin
  select x.* into f from public.conv_fils x join public.conv_membres m on m.conversation = x.id and m.joueur = v_j where x.id = p_conv for update of x;
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if f.duo is not null then
    if not public._conv_ouverte(f.id, v_j) then return jsonb_build_object('ok', false, 'raison', 'plus_amis'); end if;
    select array_agg(distinct u) into v_c from (select unnest(v_c) as u union select joueur from public.conv_membres where conversation = f.id and joueur <> v_j) y;
    if cardinality(v_c) < 2 then return jsonb_build_object('ok', false, 'raison', 'deja'); end if;
    return public._conv_creer_groupe(v_j, v_c, '');
  end if;
  select coalesce(array_agg(u), '{}'::text[]) into v_c from unnest(v_c) u where u not in (select joueur from public.conv_membres where conversation = f.id);
  if cardinality(v_c) = 0 then return jsonb_build_object('ok', false, 'raison', 'deja'); end if;
  v_etat := public._conv_joindre(f.id, v_c);
  if v_etat <> 'ok' then return jsonb_build_object('ok', false, 'raison', v_etat); end if;
  select string_agg(pseudo, ', ' order by pseudo) into v_noms from public.amis_profils where joueur = any(v_c);
  perform public._conv_info(f.id, v_j, 'a ajouté ' || v_noms);
  return jsonb_build_object('ok', true, 'id', f.id);
end $$;
-- Groupe : j'en sors. À deux : les messages disparaissent de mon côté seulement ; un nouveau message la fait revenir.
create or replace function public.m_quitter(p_joueur text, p_conv bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); f public.conv_fils; v_max bigint;
begin
  select x.* into f from public.conv_fils x join public.conv_membres m on m.conversation = x.id and m.joueur = v_j where x.id = p_conv;
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if f.duo is not null then
    select coalesce(max(id), 0) into v_max from public.conv_messages where conversation = f.id;
    update public.conv_membres set depuis = v_max, lu = v_max where conversation = f.id and joueur = v_j;
  else
    perform public._conv_info(f.id, v_j, 'a quitté la conversation');
    delete from public.conv_membres where conversation = f.id and joueur = v_j;
    if not exists (select 1 from public.conv_membres where conversation = f.id) then delete from public.conv_fils where id = f.id; end if;
  end if;
  return jsonb_build_object('ok', true);
end $$;
-- Écrire : 300 caractères, un message par seconde, 10 par 30 secondes, insultes remplacées par des étoiles.
create or replace function public.m_dire(p_joueur text, p_conv bigint, p_texte text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text; v_texte text; v_id bigint;
begin
  select p.pseudo into v_pseudo from public.conv_membres m join public.amis_profils p on p.joueur = m.joueur where m.conversation = p_conv and m.joueur = v_j;
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if not public._conv_ouverte(p_conv, v_j) then return jsonb_build_object('ok', false, 'raison', 'plus_amis'); end if;
  v_texte := left(btrim(regexp_replace(coalesce(p_texte, ''), '[[:space:][:cntrl:]]+', ' ', 'g')), 300);
  if v_texte = '' then return jsonb_build_object('ok', false, 'raison', 'vide'); end if;
  if exists (select 1 from public.conv_messages where joueur = v_j and genre = 'texte' and cree_le > now() - interval '1 second') then return jsonb_build_object('ok', false, 'raison', 'trop_vite'); end if;
  if (select count(*) from public.conv_messages where joueur = v_j and genre = 'texte' and cree_le > now() - interval '30 seconds') >= 10 then return jsonb_build_object('ok', false, 'raison', 'trop'); end if;
  insert into public.conv_messages (conversation, joueur, pseudo, genre, texte) values (p_conv, v_j, v_pseudo, 'texte', public._tchat_masquer(v_texte)) returning id into v_id;
  delete from public.conv_messages where conversation = p_conv and genre = 'texte'
    and id <= (select x.id from public.conv_messages x where x.conversation = p_conv and x.genre = 'texte' order by x.id desc offset 2000 limit 1);
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
-- Poser la carte d'un salon dont je suis membre, et inviter les autres (même invitation que am_inviter, 10 minutes).
create or replace function public.m_partie(p_joueur text, p_conv bigint, p_jeu text, p_code text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')); v_pseudo text; v_salon jsonb; v_id bigint; v_nb int;
begin
  select p.pseudo into v_pseudo from public.conv_membres m join public.amis_profils p on p.joueur = m.joueur where m.conversation = p_conv and m.joueur = v_j;
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if not public._conv_ouverte(p_conv, v_j) then return jsonb_build_object('ok', false, 'raison', 'plus_amis'); end if;
  v_salon := public._conv_salon(p_jeu, v_code, v_j);
  if not ((v_salon ->> 'ouvert')::boolean and (v_salon ->> 'membre')::boolean) then return jsonb_build_object('ok', false, 'raison', 'salon'); end if;
  if (select count(*) from public.amis_invitations where de = v_j and cree_le > now() - interval '1 hour') >= 60 then return jsonb_build_object('ok', false, 'raison', 'trop'); end if;
  select id into v_id from public.conv_messages where conversation = p_conv and genre = 'partie' and jeu = p_jeu and code = v_code;
  if v_id is null then
    insert into public.conv_messages (conversation, joueur, pseudo, genre, jeu, code) values (p_conv, v_j, v_pseudo, 'partie', p_jeu, v_code) returning id into v_id;
  end if;
  delete from public.amis_invitations where de = v_j and jeu = p_jeu and code = v_code and etat = 'envoyee' and vers in (select joueur from public.conv_membres where conversation = p_conv);
  insert into public.amis_invitations (de, vers, jeu, code)
    select v_j, m.joueur, p_jeu, v_code from public.conv_membres m where m.conversation = p_conv and m.joueur <> v_j
      and not public._amis_bloque(m.joueur, v_j) and not public._amis_bloque(v_j, m.joueur);
  get diagnostics v_nb = row_count;
  return jsonb_build_object('ok', true, 'id', v_id, 'envoyees', v_nb);
end $$;
-- Lire une conversation. p_apres : les messages plus récents (sonde, toutes les 3 secondes) ; p_avant : les 40 d'avant
-- (« Messages plus anciens ») ; aucun des deux : les 40 derniers. Marque comme lu, sauf en remontant dans l'historique.
-- « parties » : l'état actuel des dernières cartes ; « palmares » : le total par jeu, toutes cartes comprises.
create or replace function public.m_messages(p_joueur text, p_conv bigint, p_apres bigint, p_avant bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); m public.conv_membres; f public.conv_fils; v_max bigint; v_msg jsonb;
begin
  select * into m from public.conv_membres where conversation = p_conv and joueur = v_j;
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  select * into f from public.conv_fils where id = p_conv;
  if p_avant is null then
    perform public._conv_maj_bilans(p_conv, case when p_apres is null then 40 else 3 end);
    select max(id) into v_max from public.conv_messages where conversation = p_conv;
    update public.conv_membres set lu = v_max where conversation = p_conv and joueur = v_j and lu < v_max;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'genre', x.genre, 'moi', x.joueur = v_j, 'pseudo', coalesce(p.pseudo, x.pseudo), 'membre', o.id, 'texte', x.texte,
      'jeu', x.jeu, 'code', x.code, 't', (extract(epoch from x.cree_le) * 1000)::bigint,
      'salon', case when x.genre = 'partie' then public._conv_salon(x.jeu, x.code, v_j) end, 'bilan', public._conv_bilan_public(x.bilan, v_j)) order by x.id), '[]'::jsonb) into v_msg
  from (select * from public.conv_messages z where z.conversation = p_conv and z.id > greatest(m.depuis, coalesce(p_apres, 0)) and (p_avant is null or z.id < p_avant)
          and (z.genre = 'info' or not public._amis_bloque(v_j, z.joueur)) order by z.id desc limit 40) x
  left join public.amis_profils p on p.joueur = x.joueur left join public.conv_membres o on o.conversation = p_conv and o.joueur = x.joueur;
  if p_avant is not null then return jsonb_build_object('ok', true, 'messages', v_msg); end if;
  return jsonb_build_object('ok', true, 'id', f.id, 'duo', f.duo is not null, 'nom', f.nom, 'ouverte', public._conv_ouverte(f.id, v_j), 'max', 8, 'dernier', coalesce(v_max, 0),
    'membres', public._conv_membres(f.id, v_j), 'messages', v_msg,
    'parties', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'salon', public._conv_salon(x.jeu, x.code, v_j), 'bilan', public._conv_bilan_public(x.bilan, v_j))), '[]'::jsonb)
      from (select * from public.conv_messages where conversation = p_conv and genre = 'partie' and id > m.depuis order by id desc limit 3) x),
    'palmares', (select coalesce(jsonb_agg(jsonb_build_object('jeu', q.jeu, 'n', q.n, 'scores', q.scores) order by q.jeu), '[]'::jsonb)
      from (select t.jeu, t.n, (select jsonb_agg(jsonb_build_object('pseudo', s.p, 'moi', s.j = v_j, 'v', s.v) order by s.v desc, s.p)
              from (select e ->> 'j' as j, max(e ->> 'p') as p, sum((e ->> 'v')::int)::int as v from public.conv_messages c, jsonb_array_elements(c.bilan -> 'scores') e
                    where c.conversation = p_conv and c.genre = 'partie' and c.jeu = t.jeu and c.id > m.depuis group by 1) s) as scores
            from (select jeu, sum((bilan ->> 'n')::int)::int as n from public.conv_messages where conversation = p_conv and genre = 'partie' and id > m.depuis group by jeu) t where t.n > 0) q));
end $$;

-- ---------- Droits : seules les fonctions m_* sont appelables avec la clé publique ----------
revoke all on function public._conv_amis(text, text), public._conv_ouverte(bigint, text), public._conv_info(bigint, text, text), public._conv_salon(text, text, text), public._conv_bilan(text, text),
  public._conv_maj_bilans(bigint, int), public._conv_bilan_public(jsonb, text), public._conv_membres(bigint, text), public._conv_non_lus(text), public._conv_liste(text),
  public._conv_joindre(bigint, text[]), public._conv_creer_groupe(text, text[], text), public._conv_cibles(text, bigint[]) from public, anon, authenticated;
revoke all on function public.m_ouvrir(text, bigint[], text), public.m_ajouter(text, bigint, bigint[]), public.m_quitter(text, bigint), public.m_dire(text, bigint, text),
  public.m_partie(text, bigint, text, text), public.m_messages(text, bigint, bigint, bigint) from public, authenticated;
grant execute on function public.m_ouvrir(text, bigint[], text), public.m_ajouter(text, bigint, bigint[]), public.m_quitter(text, bigint), public.m_dire(text, bigint, text),
  public.m_partie(text, bigint, text, text), public.m_messages(text, bigint, bigint, bigint) to anon;

commit;
