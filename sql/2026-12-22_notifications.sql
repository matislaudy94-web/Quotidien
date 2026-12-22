-- Notification de la grille du jour (22/12/2026). Peut être rejoué tel quel.
-- Un joueur qui l'active reçoit chaque matin un message sur son appareil s'il a une grille ce jour-là et n'est pas
-- encore venu. Côté navigateur : notification.js et sw.js. Côté serveur, ce fichier et la fonction « notif-quotidien »
-- (supabase/functions/notif-quotidien), que la base appelle toutes les heures.
--   1. Tables : notif_abonnements (une ligne par appareil abonné) et notif_reglages (privée : heure d'envoi, secret
--      partagé entre la base et la fonction d'envoi, clés d'envoi créées par la fonction à sa première exécution).
--   2. q_notif_abonner, q_notif_desabonner : appelées par le jeu.
--   3. n_cles, n_a_envoyer, n_resultat : appelées par la fonction d'envoi, qui doit présenter le secret.
--   4. q_visite : nouvelle classe « retour_notification » (une notification est un rappel, jamais un retour spontané).
--   5. Envoi programmé toutes les heures (pg_cron + pg_net) ; seule l'heure choisie, à Paris, envoie réellement.
-- Traces : événements de type « notification », action « activee », « desactivee » ou « envoyee », écrits par la base.
begin;

-- ---------- 1. Tables ----------
create table if not exists public.notif_abonnements (
  endpoint text primary key,               -- adresse fournie par le navigateur pour joindre cet appareil
  participant_id text not null references public.participants(id) on delete cascade,
  p256dh text not null,                    -- clé publique de l'appareil (chiffrement du message)
  auth text not null,                      -- secret de l'appareil (chiffrement du message)
  cree_le timestamptz not null default now(),
  envoyee_le timestamptz                   -- dernière notification envoyée à cet appareil
);
create index if not exists notif_abonnements_participant on public.notif_abonnements (participant_id);
create table if not exists public.notif_reglages (cle text primary key, valeur text not null);
alter table public.notif_abonnements enable row level security;
alter table public.notif_reglages enable row level security;
revoke all on public.notif_abonnements, public.notif_reglages from anon, authenticated;

-- « heure » : heure d'envoi à Paris (0 à 23), modifiable sans rien republier. « secret » : tiré ici, jamais affiché.
-- « contact » : adresse du service, exigée par les services de notification (Apple, Google, Mozilla).
-- « vapid_publique » et « vapid_privee » sont ajoutées par la fonction d'envoi à sa première exécution.
insert into public.notif_reglages (cle, valeur) values
  ('heure', '9'),
  ('secret', encode(extensions.gen_random_bytes(24), 'hex')),
  ('contact', 'https://matislaudy94-web.github.io/Quotidien/')
on conflict (cle) do nothing;

-- ---------- 2. Fonctions appelées par le jeu ----------
create or replace function public.q_notif_abonner(p_id text, p_abonnement jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare p public.participants; v_ep text := p_abonnement ->> 'endpoint'; v_cle text := p_abonnement ->> 'p256dh';
  v_auth text := p_abonnement ->> 'auth'; v_hote text; v_deja boolean;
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
  select exists (select 1 from public.notif_abonnements a where a.endpoint = v_ep and a.participant_id = p.id) into v_deja;
  insert into public.notif_abonnements (endpoint, participant_id, p256dh, auth) values (v_ep, p.id, v_cle, v_auth)
  on conflict (endpoint) do update set participant_id = excluded.participant_id, p256dh = excluded.p256dh, auth = excluded.auth;
  -- Cinq appareils au plus par joueur : les plus anciens cèdent la place.
  delete from public.notif_abonnements a where a.participant_id = p.id and a.endpoint not in
    (select b.endpoint from public.notif_abonnements b where b.participant_id = p.id order by b.cree_le desc limit 5);
  if not v_deja then
    insert into public.evenements (participant_id, session_id, type, donnees)
    values (p.id, p.session_id, 'notification', jsonb_build_object('action', 'activee'));
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.q_notif_desabonner(p_id text, p_endpoint text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare p public.participants;
begin
  select * into p from public.participants where id = upper(p_id);
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  delete from public.notif_abonnements a where a.endpoint = p_endpoint and a.participant_id = p.id;
  if found then
    insert into public.evenements (participant_id, session_id, type, donnees)
    values (p.id, p.session_id, 'notification', jsonb_build_object('action', 'desactivee'));
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- 3. Fonctions appelées par la fonction d'envoi ----------
create or replace function public._notif_secret_ok(p_secret text) returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce(length(p_secret) >= 32 and p_secret = (select valeur from public.notif_reglages where cle = 'secret'), false)
$$;

-- Clés d'envoi (« VAPID »). Sans argument : celles en place. Avec, et s'il n'y en a pas encore : elles sont gardées.
create or replace function public.n_cles(p_secret text, p_publique text default null, p_privee text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if not public._notif_secret_ok(p_secret) then return jsonb_build_object('ok', false); end if;
  if p_publique is not null and p_privee is not null
     and not exists (select 1 from public.notif_reglages where cle in ('vapid_publique', 'vapid_privee')) then
    insert into public.notif_reglages (cle, valeur) values ('vapid_publique', p_publique), ('vapid_privee', p_privee)
    on conflict (cle) do nothing;
  end if;
  return jsonb_build_object('ok', true,
    'publique', (select valeur from public.notif_reglages where cle = 'vapid_publique'),
    'privee', (select valeur from public.notif_reglages where cle = 'vapid_privee'),
    'contact', (select valeur from public.notif_reglages where cle = 'contact'));
end $$;

-- Appareils à prévenir maintenant. Hors de l'heure d'envoi (et de l'heure suivante, pour rattraper un envoi manqué) :
-- personne. Sont prévenus les joueurs d'une session active qui ont une grille aujourd'hui, ne sont pas encore venus
-- aujourd'hui, et dont l'appareil n'a pas déjà été prévenu aujourd'hui (jours à l'heure de Paris).
-- p_essai : identifiant d'un joueur ; ses appareils sont renvoyés quoi qu'il arrive, pour un envoi d'essai.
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
    where s.active
      and (p.grille_forcee is not null or s.calendrier ? to_char(v_auj, 'YYYY-MM-DD'))
      and (a.envoyee_le is null or public._jour_paris(a.envoyee_le) < v_auj)
      and not exists (select 1 from public.evenements e where e.participant_id = p.id and e.type = 'visite'
                      and public._jour_paris(e.created_at) = v_auj)), '[]'::jsonb));
end $$;

-- Compte rendu d'un envoi : appareils servis (notés, avec un événement « envoyee » par joueur), abonnements morts
-- (le service de notification répond que l'appareil n'existe plus) retirés. Un envoi d'essai ne laisse aucune trace.
create or replace function public.n_resultat(p_secret text, p_envoyees text[], p_mortes text[], p_essai boolean default false) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if not public._notif_secret_ok(p_secret) then return jsonb_build_object('ok', false); end if;
  if not coalesce(p_essai, false) and coalesce(array_length(p_envoyees, 1), 0) > 0 then
    insert into public.evenements (participant_id, session_id, type, donnees)
    select distinct p.id, p.session_id, 'notification', jsonb_build_object('action', 'envoyee')
    from public.notif_abonnements a join public.participants p on p.id = a.participant_id
    where a.endpoint = any (p_envoyees);
    update public.notif_abonnements set envoyee_le = now() where endpoint = any (p_envoyees);
  end if;
  delete from public.notif_abonnements where endpoint = any (coalesce(p_mortes, '{}'::text[]));
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public._notif_secret_ok(text) from public, anon, authenticated;
revoke all on function public.q_notif_abonner(text, jsonb), public.q_notif_desabonner(text, text),
  public.n_cles(text, text, text), public.n_a_envoyer(text, text), public.n_resultat(text, text[], text[], boolean) from public;
grant execute on function public.q_notif_abonner(text, jsonb), public.q_notif_desabonner(text, text),
  public.n_cles(text, text, text), public.n_a_envoyer(text, text), public.n_resultat(text, text[], text[], boolean) to anon, authenticated;

-- ---------- 4. Classement des visites ----------
-- Définition en place au 22/12/2026, avec une classe de plus : « retour_notification », quand le joueur arrive en
-- touchant la notification (entrée « notification ») ou qu'une notification lui a été envoyée dans les 24 heures.
-- Ordre inchangé pour le reste : première visite, même jour, lien de rappel, lien d'un ami, rappel probable.
create or replace function public.q_visite(p_id text, p_visite text, p_entree text, p_token text, p_grille text, p_appareil text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare p public.participants; premiere timestamptz; token_ok boolean := false; rappel_recent boolean; notif_recente boolean; classe text; maintenant timestamptz := now();
begin
  select * into p from public.participants where id = upper(p_id);
  if not found then return jsonb_build_object('ok', false); end if;
  if (select count(*) from public.evenements where participant_id = p.id) > 1000 then return jsonb_build_object('ok', false); end if;
  select min(created_at) into premiere from public.evenements where participant_id = p.id and type = 'visite';
  if p_token is not null then
    select exists (select 1 from public.rappels r where r.token = p_token and r.participant_id = p.id
                   and r.created_at > maintenant - interval '24 hours') into token_ok;
  end if;
  select exists (select 1 from public.rappels r where r.participant_id = p.id and r.created_at > maintenant - interval '24 hours') into rappel_recent;
  select exists (select 1 from public.evenements e where e.participant_id = p.id and e.type = 'notification'
                 and e.donnees ->> 'action' = 'envoyee' and e.created_at > maintenant - interval '24 hours') into notif_recente;
  if premiere is null then classe := 'premiere_visite';
  elsif exists (select 1 from public.evenements e where e.participant_id = p.id and e.type = 'visite'
                and public._jour_paris(e.created_at) = public._jour_paris(maintenant)) then classe := 'revisite_meme_jour';
  elsif token_ok then classe := 'retour_apres_rappel';
  elsif p_entree = 'defi' then classe := 'retour_defi';
  elsif rappel_recent then classe := 'retour_rappel_probable';
  elsif p_entree = 'notification' or notif_recente then classe := 'retour_notification';
  else classe := 'retour_spontane';
  end if;
  insert into public.evenements (participant_id, session_id, visite_id, grille, type, donnees)
  values (p.id, p.session_id, left(p_visite, 40), left(p_grille, 10), 'visite',
          jsonb_build_object('entree', left(p_entree, 30), 'classe', classe, 'token', p_token is not null, 'appareil', left(p_appareil, 24)));
  return jsonb_build_object('ok', true, 'classe', classe);
end $$;

commit;

-- ---------- 5. Envoi programmé ----------
-- Toutes les heures, à la minute 5 : la base appelle la fonction d'envoi en lui présentant le secret. Hors de l'heure
-- choisie (réglage « heure », à Paris), n_a_envoyer ne renvoie personne : rien n'est envoyé, été comme hiver.
-- À rejouer tel quel : cron.schedule remplace la tâche du même nom. Pour arrêter : select cron.unschedule('notif-quotidien');
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions; -- ses fonctions restent dans le schéma « net »
select cron.schedule('notif-quotidien', '5 * * * *', $cron$
  select net.http_post(
    url := 'https://xxadgyslanxfzzszsbab.supabase.co/functions/v1/notif-quotidien',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-notif-secret', (select valeur from public.notif_reglages where cle = 'secret')),
    body := '{}'::jsonb, timeout_milliseconds := 30000);
$cron$);
