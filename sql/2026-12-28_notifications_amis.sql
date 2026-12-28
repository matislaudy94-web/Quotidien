-- Notifications entre amis (28/12/2026). À jouer après 2026-12-22_notifications.sql et les fichiers de tous les jeux ;
-- à rejouer après une réinstallation d'un de ces fichiers. Peut être rejoué tel quel.
-- Quand un ami invite, ou quand c'est à son tour, le joueur qui l'a demandé reçoit un message sur son appareil, même
-- Quotidien fermé ; le toucher ouvre directement la partie.
--   1. Colonnes : l'appareil abonné connaît son joueur (« joueur ») et ses choix (« grille », « parties ») ; une invitation
--      sait si elle a été annoncée (« notifiee_le »). Table notif_parties : ce qui est parti ces trois derniers jours (limites).
--   2. q_notif_abonner accepte le joueur et ses choix ; n_a_envoyer ne prévient de la grille que ceux qui l'ont choisi.
--   3. _notif_a_dire : la règle, à un seul endroit. Tout part d'une ligne d'amis_invitations, écrite par une invitation
--      comme par un coup joué contre un ami absent (_p4_prevenir et les autres).
--   4. n_parties, n_parties_resultat : appelées par la fonction d'envoi, qui présente le secret.
--   5. L'appel de la fonction d'envoi : tout de suite (déclencheur), et toutes les deux minutes pour ce qui a dû attendre.
begin;

-- ---------- 1. Colonnes et table ----------
-- Un appareil déjà abonné n'a accepté que la grille du jour : « parties » reste à non tant que le joueur ne l'a pas demandé.
alter table public.notif_abonnements add column if not exists joueur text;
alter table public.notif_abonnements add column if not exists grille boolean not null default true;
alter table public.notif_abonnements add column if not exists parties boolean not null default false;
create index if not exists notif_abonnements_joueur on public.notif_abonnements (joueur) where parties;
alter table public.amis_invitations add column if not exists notifiee_le timestamptz;
create table if not exists public.notif_parties (
  id bigint generated always as identity primary key,
  vers text not null, de text not null, jeu text not null, code text not null,
  genre text not null check (genre in ('invitation', 'tour', 'attend', 'rejouer')),
  envoyee_le timestamptz not null default now()
);
create index if not exists notif_parties_vers on public.notif_parties (vers, envoyee_le);
alter table public.notif_parties enable row level security;
revoke all on public.notif_parties from anon, authenticated;

-- ---------- 2. Abonnement ----------
-- p_joueur : l'identifiant secret du navigateur, celui des amis et des parties. p_choix : { "grille": oui/non, "parties": oui/non }.
-- Absents (page d'avant le 28/12/2026) : ce qui est en place ne change pas ; un nouvel appareil n'a que la grille du jour.
drop function if exists public.q_notif_abonner(text, jsonb);
create or replace function public.q_notif_abonner(p_id text, p_abonnement jsonb, p_joueur text default null, p_choix jsonb default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare p public.participants; v_ep text := p_abonnement ->> 'endpoint'; v_cle text := p_abonnement ->> 'p256dh';
  v_auth text := p_abonnement ->> 'auth'; v_hote text; v_avant public.notif_abonnements; v_deja boolean;
  v_joueur text := nullif(left(coalesce(p_joueur, ''), 24), ''); v_grille boolean; v_parties boolean;
begin
  select * into p from public.participants where id = upper(p_id);
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  -- Seuls les services de notification des navigateurs sont acceptés : la fonction d'envoi n'écrit à aucune autre adresse.
  if v_ep is null or length(v_ep) > 600 then return jsonb_build_object('ok', false, 'raison', 'adresse'); end if;
  v_hote := lower(substring(v_ep from '^https://([A-Za-z0-9.-]+)/'));
  if v_hote is null or not (v_hote = 'fcm.googleapis.com' or v_hote like '%.push.apple.com'
      or v_hote like '%.push.services.mozilla.com' or v_hote like '%.notify.windows.com') then
    return jsonb_build_object('ok', false, 'raison', 'adresse');
  end if;
  if coalesce(v_cle, '') !~ '^[A-Za-z0-9_-]{87}$' or coalesce(v_auth, '') !~ '^[A-Za-z0-9_-]{22}$' then
    return jsonb_build_object('ok', false, 'raison', 'cles');
  end if;
  select * into v_avant from public.notif_abonnements a where a.endpoint = v_ep and a.participant_id = p.id;
  v_deja := found;
  v_joueur := coalesce(v_joueur, v_avant.joueur);
  v_grille := case p_choix ->> 'grille' when 'true' then true when 'false' then false else coalesce(v_avant.grille, true) end;
  v_parties := case p_choix ->> 'parties' when 'true' then true when 'false' then false else coalesce(v_avant.parties, false) end;
  insert into public.notif_abonnements (endpoint, participant_id, p256dh, auth, joueur, grille, parties)
  values (v_ep, p.id, v_cle, v_auth, v_joueur, v_grille, v_parties)
  on conflict (endpoint) do update set participant_id = excluded.participant_id, p256dh = excluded.p256dh, auth = excluded.auth,
    joueur = excluded.joueur, grille = excluded.grille, parties = excluded.parties;
  -- Cinq appareils au plus par joueur : les plus anciens cèdent la place.
  delete from public.notif_abonnements a where a.participant_id = p.id and a.endpoint not in
    (select b.endpoint from public.notif_abonnements b where b.participant_id = p.id order by b.cree_le desc limit 5);
  if not v_deja or v_avant.grille <> v_grille or v_avant.parties <> v_parties then
    insert into public.evenements (participant_id, session_id, type, donnees)
    values (p.id, p.session_id, 'notification', jsonb_build_object('action', case when v_deja then 'choix' else 'activee' end, 'grille', v_grille, 'parties', v_parties));
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.q_notif_abonner(text, jsonb, text, jsonb) from public;
grant execute on function public.q_notif_abonner(text, jsonb, text, jsonb) to anon, authenticated;

-- La grille du jour : comme avant, moins les appareils qui n'ont demandé que les parties.
create or replace function public.n_a_envoyer(p_secret text, p_essai text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_auj date := public._jour_paris(now());
  v_heure int := extract(hour from (now() at time zone 'Europe/Paris'))::int;
  v_voulue int := coalesce((select valeur from public.notif_reglages where cle = 'heure'), '9')::int;
begin
  if not public._notif_secret_ok(p_secret) then return jsonb_build_object('ok', false); end if;
  if p_essai is not null then
    return jsonb_build_object('ok', true, 'essai', true, 'appareils', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', a.endpoint, 'p256dh', a.p256dh, 'auth', a.auth, 'p', a.participant_id))
      from public.notif_abonnements a where a.participant_id = upper(p_essai)), '[]'::jsonb));
  end if;
  if v_heure < v_voulue or v_heure > v_voulue + 1 then return jsonb_build_object('ok', true, 'appareils', '[]'::jsonb); end if;
  return jsonb_build_object('ok', true, 'appareils', coalesce((
    select jsonb_agg(jsonb_build_object('endpoint', a.endpoint, 'p256dh', a.p256dh, 'auth', a.auth, 'p', a.participant_id))
    from public.notif_abonnements a
    join public.participants p on p.id = a.participant_id
    join public.sessions s on s.id = p.session_id
    where s.active and a.grille
      and (p.grille_forcee is not null or s.calendrier ? to_char(v_auj, 'YYYY-MM-DD'))
      and (a.envoyee_le is null or public._jour_paris(a.envoyee_le) < v_auj)
      and not exists (select 1 from public.evenements e where e.participant_id = p.id and e.type = 'visite'
                      and public._jour_paris(e.created_at) = v_auj)), '[]'::jsonb));
end $$;

-- Parmi ces amis, ceux qui seront prévenus sur leur appareil : l'écran d'attente le dit, au lieu de demander d'envoyer le lien.
create or replace function public.am_prevenables(p_joueur text, p_liens bigint[]) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(l.id order by l.id), '[]'::jsonb) from public.amis_liens l
  where l.id = any (coalesce(p_liens, '{}'::bigint[])) and l.etat = 'ok' and left(coalesce(p_joueur, ''), 24) in (l.a, l.b)
    and exists (select 1 from public.notif_abonnements n where n.parties and n.joueur = case when l.a = left(p_joueur, 24) then l.b else l.a end)
$$;
revoke all on function public.am_prevenables(text, bigint[]) from public;
grant execute on function public.am_prevenables(text, bigint[]) to anon, authenticated;

-- ---------- 3. Qui prévenir, et de quoi ----------
-- Vrai si le joueur a quitté Quotidien (page fermée ou en arrière-plan). Dans les parties sans chrono, un coup joué juste
-- après son départ crée maintenant son invitation : avant, il fallait qu'il soit parti depuis 12 secondes.
create or replace function public._notif_parti(p_joueur text) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.amis_profils p where p.joueur = p_joueur and not public._amis_en_ligne(p.vu_le, p.parti_le))
$$;
do $patch$
declare n text; d text; c_avant constant text := 'm.vu_le < now() - interval ''12 seconds''';
  c_apres constant text := '(m.vu_le < now() - interval ''12 seconds'' or public._notif_parti(m.joueur))';
begin
  foreach n in array array['_p4_prevenir', '_bn_prevenir', '_dm_prevenir', '_ec_prevenir', '_ym_prevenir', '_sz_prevenir'] loop
    select pg_get_functiondef(p.oid) into d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = n;
    if d is null then raise exception 'fonction absente : %', n; end if;
    if position(c_apres in d) > 0 then continue; end if;
    if (length(d) - length(replace(d, c_avant, ''))) <> length(c_avant) then raise exception 'texte inattendu dans %', n; end if;
    execute replace(d, c_avant, c_apres);
  end loop;
end $patch$;

-- Les lignes d'amis_invitations à annoncer maintenant. « invitation » : pas encore dans la partie. « tour » : c'est à lui de
-- jouer. « attend » : dans la partie, on l'attend (revanche, nouvelle manche). Jamais :
--   - s'il est dans Quotidien, ou y est passé depuis (le bandeau le lui a dit) ;
--   - si la partie est fermée, pleine, ou l'ami bloqué ;
--   - deux fois de suite pour la même partie (10 minutes entre deux invitations, 2 minutes entre deux tours), plus de 10 fois
--     par heure à cause du même ami, plus de 60 fois par jour ;
--   - entre 23 h et 8 h (Paris) pour une partie sans chrono : le message part à 8 h. Une invitation, elle, part tout de suite.
create or replace function public._notif_a_dire() returns table (id bigint, vers text, de text, pseudo text, jeu text, code text, genre text, cree_le timestamptz)
language sql stable security definer set search_path to '' as $$
  with c as (
    select i.id, i.vers, i.de, o.pseudo, i.jeu, i.code, i.cree_le, i.expire_le - i.cree_le > interval '1 hour' as lente, public._conv_salon(i.jeu, i.code, i.vers) as s
    from public.amis_invitations i
    join public.amis_profils v on v.joueur = i.vers
    join public.amis_profils o on o.joueur = i.de
    where i.notifiee_le is null and i.etat = 'envoyee' and i.expire_le > now()
      and exists (select 1 from public.notif_abonnements a where a.joueur = i.vers and a.parties)
      and v.vu_le <= i.cree_le and not public._amis_en_ligne(v.vu_le, v.parti_le)
      and not public._amis_bloque(i.vers, i.de)
  ), g as (
    select c.*, case when not (c.s ->> 'membre')::boolean then 'invitation' when coalesce((c.s ->> 'a_moi')::boolean, false) then 'tour' when jsonb_array_length(coalesce(public._rv_vue(c.jeu, c.code, c.vers) -> 'qui', '[]'::jsonb)) > 0 then 'rejouer' else 'attend' end as genre from c
    where (c.s ->> 'ouvert')::boolean and ((c.s ->> 'membre')::boolean or (c.s ->> 'nb')::int < (c.s ->> 'max')::int)
  )
  select g.id, g.vers, g.de, g.pseudo, g.jeu, g.code, g.genre, g.cree_le from g
  where (g.genre not in ('attend', 'rejouer') or g.cree_le > now() - interval '1 hour')
    and (g.genre in ('invitation', 'rejouer') or not g.lente or extract(hour from (now() at time zone 'Europe/Paris')) between 8 and 22)
    and not exists (select 1 from public.notif_parties n where n.vers = g.vers and n.code = g.code and n.jeu = g.jeu
                    and n.envoyee_le > now() - case when g.genre = 'invitation' then interval '10 minutes' else interval '2 minutes' end)
    and (select count(*) from public.notif_parties n where n.vers = g.vers and n.de = g.de and n.envoyee_le > now() - interval '1 hour') < 10
    and (select count(*) from public.notif_parties n where n.vers = g.vers and n.envoyee_le > now() - interval '24 hours') < 60
$$;

-- Les mêmes mots que LIB_JEU_AMIS et NOM_JEU dans index.html (test_notifs_amis_sql.js compare).
create or replace function public._notif_jeu(p_jeu text, p_avec_article boolean) returns text
language sql immutable set search_path to '' as $$
  select case when p_avec_article then t.b else t.a end from (values
    ('chevaux', 'Petits chevaux', 'aux petits chevaux'), ('bac', 'Petit bac', 'au petit bac'), ('defi', 'Défi express', 'au Défi express'),
    ('puissance', 'Puissance 4', 'au puissance 4'), ('cartes', 'Ultimo', 'à Ultimo'), ('echecs', 'Échecs', 'aux échecs'),
    ('navale', 'Bataille navale', 'à la bataille navale'), ('dames', 'Dames', 'aux dames'), ('couleur', 'Passe-couleur', 'à Passe-couleur'),
    ('yams', 'Yams', 'au yams'), ('szpaki', 'Szpaki', 'à Szpaki'), ('bataille', 'Bataille', 'à la bataille'),
    ('semblant', 'Faux-semblant', 'à Faux-semblant'), ('crayon', 'Coup de crayon', 'à Coup de crayon'), ('quiz', 'Quiz éclair', 'à Quiz éclair'),
    ('lieux', 'Où ça ?', 'à Où ça ?'), ('poker', 'Poker', 'au poker')) t (id, a, b) where t.id = p_jeu
$$;

-- ---------- 4. Fonctions appelées par la fonction d'envoi ----------
-- Les messages à envoyer maintenant, un par appareil et par partie. Ils sont notés comme partis au moment où ils sont donnés :
-- deux appels en même temps (déclencheur et rattrapage) n'envoient jamais deux fois le même. Plusieurs parties qui attendent
-- le même joueur au même moment (le matin, à 8 h) font un seul message, qui ouvre l'accueil.
create or replace function public.n_parties(p_secret text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_lot jsonb; v_envois jsonb;
begin
  if not public._notif_secret_ok(p_secret) then return jsonb_build_object('ok', false); end if;
  perform pg_advisory_xact_lock(281220261);
  delete from public.notif_parties where envoyee_le < now() - interval '3 days';
  select coalesce(jsonb_agg(to_jsonb(d)), '[]'::jsonb) into v_lot from public._notif_a_dire() d;
  if v_lot = '[]'::jsonb then return jsonb_build_object('ok', true, 'appareils', v_lot); end if;
  update public.amis_invitations i set notifiee_le = now() where i.id in (select (x ->> 'id')::bigint from jsonb_array_elements(v_lot) x);
  insert into public.notif_parties (vers, de, jeu, code, genre)
    select x ->> 'vers', x ->> 'de', x ->> 'jeu', x ->> 'code', x ->> 'genre' from jsonb_array_elements(v_lot) x;
  with l as (select * from jsonb_to_recordset(v_lot) as x (id bigint, vers text, pseudo text, jeu text, code text, genre text, cree_le timestamptz)),
  u as (select distinct on (l.vers, l.jeu, l.code) l.* from l order by l.vers, l.jeu, l.code, l.cree_le desc),   -- à trois, deux amis peuvent attendre le même
  k as (select u.*, count(*) filter (where u.genre <> 'invitation') over (partition by u.vers) as nb from u),
  m as (
    select k.vers, k.jeu, k.code, k.genre,
      case k.genre when 'invitation' then k.pseudo || ' t''invite à jouer' when 'tour' then 'À toi de jouer' when 'rejouer' then k.pseudo || ' veut rejouer' else k.pseudo || ' t''attend' end as titre,
      case k.genre when 'invitation' then public._notif_jeu(k.jeu, false) || ' : touche pour rejoindre la partie.'
        when 'tour' then k.pseudo || ' t''attend ' || public._notif_jeu(k.jeu, true) || '.'
        when 'rejouer' then public._notif_jeu(k.jeu, false) || ' : touche pour relancer la partie.'
        else public._notif_jeu(k.jeu, false) || ' : touche pour revenir dans la partie.' end as texte
    from k where k.genre = 'invitation' or k.nb = 1
    union all
    select k.vers, null, null, 'tour', 'À toi de jouer', k.nb || ' parties t''attendent : ' || string_agg(distinct public._notif_jeu(k.jeu, false), ', ') || '.'
    from k where k.genre <> 'invitation' and k.nb > 1 group by k.vers, k.nb
  )
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', a.endpoint, 'p256dh', a.p256dh, 'auth', a.auth, 'p', a.participant_id,
      'titre', m.titre, 'texte', m.texte, 'genre', m.genre, 'jeu', m.jeu, 'code', m.code)), '[]'::jsonb) into v_envois
  from m join public.notif_abonnements a on a.joueur = m.vers and a.parties;
  return jsonb_build_object('ok', true, 'appareils', v_envois);
end $$;

-- Compte rendu : une trace « envoyee » par joueur (au plus une toutes les 3 heures : elle sert à classer la visite suivante en
-- « retour_notification », voir q_visite), et les appareils disparus retirés.
create or replace function public.n_parties_resultat(p_secret text, p_envoyees text[], p_mortes text[]) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if not public._notif_secret_ok(p_secret) then return jsonb_build_object('ok', false); end if;
  insert into public.evenements (participant_id, session_id, type, donnees)
  select distinct p.id, p.session_id, 'notification', jsonb_build_object('action', 'envoyee', 'genre', 'parties')
  from public.notif_abonnements a join public.participants p on p.id = a.participant_id
  where a.endpoint = any (coalesce(p_envoyees, '{}'::text[]))
    and not exists (select 1 from public.evenements e where e.participant_id = p.id and e.type = 'notification' and e.donnees ->> 'action' = 'envoyee'
                    and e.donnees ->> 'genre' = 'parties' and e.created_at > now() - interval '3 hours');
  delete from public.notif_abonnements where endpoint = any (coalesce(p_mortes, '{}'::text[]));
  return jsonb_build_object('ok', true);
end $$;

-- ---------- 5. L'appel de la fonction d'envoi ----------
-- Un problème de notification ne doit jamais empêcher d'inviter ou de jouer : toute erreur est ignorée ici.
create or replace function public._notif_appeler() returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from public._notif_a_dire()) then return; end if;
  perform net.http_post(
    url := 'https://xxadgyslanxfzzszsbab.supabase.co/functions/v1/notif-quotidien',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notif-secret', (select valeur from public.notif_reglages where cle = 'secret')),
    body := '{"genre":"parties"}'::jsonb, timeout_milliseconds := 30000);
exception when others then null;
end $$;
create or replace function public._notif_invitation() returns trigger
language plpgsql security definer set search_path to '' as $$ begin perform public._notif_appeler(); return null; end $$;
drop trigger if exists notif_invitation on public.amis_invitations;
create trigger notif_invitation after insert on public.amis_invitations for each statement execute function public._notif_invitation();

revoke all on function public._notif_parti(text), public._notif_a_dire(), public._notif_jeu(text, boolean), public._notif_appeler(), public._notif_invitation() from public, anon, authenticated;
revoke all on function public.n_parties(text), public.n_parties_resultat(text, text[], text[]) from public;
grant execute on function public.n_parties(text), public.n_parties_resultat(text, text[], text[]) to anon, authenticated;
commit;

-- ---------- 6. Rattrapage programmé ----------
-- Toutes les deux minutes : ce qui a dû attendre (la nuit, ou un joueur qui venait de partir). La base n'appelle la fonction
-- d'envoi que s'il y a quelque chose à dire. Pour tout arrêter : select cron.unschedule('notif-parties'); et
-- drop trigger notif_invitation on public.amis_invitations;
select cron.schedule('notif-parties', '*/2 * * * *', 'select public._notif_appeler()');
-- Le journal de pg_cron grossit à chaque passage : on garde une semaine.
select cron.schedule('journal-cron', '40 3 * * *', $cron$ delete from cron.job_run_details where end_time < now() - interval '7 days' $cron$);
