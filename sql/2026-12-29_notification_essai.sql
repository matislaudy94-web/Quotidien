-- Notification d'essai (29/12/2026). À jouer après 2026-12-28_notifications_amis.sql, et après avoir déployé la fonction
-- « notif-quotidien » qui connaît le genre « essai ». Peut être rejoué tel quel.
-- Le joueur demande un message d'essai pour son propre appareil, quitte Quotidien, et voit s'il s'affiche bien en haut de l'écran.
--   1. Table notif_essais : une ligne par essai, gardée une semaine.
--   2. q_notif_essai, q_notif_essai_etat : appelées par le jeu. Il faut l'identifiant ET l'adresse d'envoi de l'appareil, que
--      lui seul connaît : personne ne peut faire sonner le téléphone d'un autre.
--   3. n_essai, n_essai_resultat : appelées par la fonction d'envoi, qui présente le secret.
-- Aucun événement : un essai n'est ni un rappel ni un retour, il ne doit pas compter dans les mesures.
begin;

create table if not exists public.notif_essais (
  id bigint generated always as identity primary key,
  participant_id text not null references public.participants(id) on delete cascade,
  endpoint text not null,
  demande_le timestamptz not null default now(),
  parti_le timestamptz,                    -- donné à la fonction d'envoi : jamais deux fois
  resultat text check (resultat in ('ok', 'morte', 'refus')),
  raison text                              -- ce qu'a répondu le service de notification, en cas de refus
);
create index if not exists notif_essais_endpoint on public.notif_essais (endpoint, demande_le);
alter table public.notif_essais enable row level security;
revoke all on public.notif_essais from anon, authenticated;

-- Limites : 15 secondes entre deux essais, 10 par jour et par appareil.
create or replace function public.q_notif_essai(p_id text, p_endpoint text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_p text; v_id bigint;
begin
  select a.participant_id into v_p from public.notif_abonnements a where a.endpoint = p_endpoint and a.participant_id = upper(p_id);
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  perform pg_advisory_xact_lock(hashtext('essai:' || p_endpoint));
  delete from public.notif_essais where demande_le < now() - interval '7 days';
  if exists (select 1 from public.notif_essais e where e.endpoint = p_endpoint and e.demande_le > now() - interval '15 seconds')
     or (select count(*) from public.notif_essais e where e.endpoint = p_endpoint and e.demande_le > now() - interval '24 hours') >= 10 then
    return jsonb_build_object('ok', false, 'raison', 'trop');
  end if;
  begin
    insert into public.notif_essais (participant_id, endpoint) values (v_p, p_endpoint) returning id into v_id;
    -- « attente » : la fonction laisse au joueur le temps de quitter Quotidien.
    perform net.http_post(
      url := 'https://xxadgyslanxfzzszsbab.supabase.co/functions/v1/notif-quotidien',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-notif-secret', (select valeur from public.notif_reglages where cle = 'secret')),
      body := jsonb_build_object('genre', 'essai', 'numero', v_id, 'attente', 8), timeout_milliseconds := 30000);
  exception when others then return jsonb_build_object('ok', false, 'raison', 'serveur');
  end;
  return jsonb_build_object('ok', true);
end $$;

-- Le dernier essai de cet appareil : « attente » (pas encore parti), « ok » (accepté par le service de notification),
-- « morte » (l'appareil n'est plus joignable à cette adresse) ou « refus ».
create or replace function public.q_notif_essai_etat(p_id text, p_endpoint text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce((select jsonb_build_object('ok', true, 'etat', coalesce(e.resultat, 'attente')) from public.notif_essais e
    where e.endpoint = p_endpoint and e.participant_id = upper(p_id) order by e.id desc limit 1), jsonb_build_object('ok', false))
$$;

-- L'appareil de cet essai, donné une seule fois et dans la minute.
create or replace function public.n_essai(p_secret text, p_numero bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_e public.notif_essais;
begin
  if not public._notif_secret_ok(p_secret) then return jsonb_build_object('ok', false); end if;
  update public.notif_essais set parti_le = now() where id = p_numero and parti_le is null and demande_le > now() - interval '1 minute' returning * into v_e;
  return jsonb_build_object('ok', true, 'appareils', coalesce((
    select jsonb_agg(jsonb_build_object('endpoint', a.endpoint, 'p256dh', a.p256dh, 'auth', a.auth, 'p', a.participant_id))
    from public.notif_abonnements a where a.endpoint = v_e.endpoint and a.participant_id = v_e.participant_id), '[]'::jsonb));
end $$;
create or replace function public.n_essai_resultat(p_secret text, p_numero bigint, p_resultat text, p_raison text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_ep text;
begin
  if not public._notif_secret_ok(p_secret) then return jsonb_build_object('ok', false); end if;
  update public.notif_essais set resultat = p_resultat, raison = left(p_raison, 80) where id = p_numero returning endpoint into v_ep;
  if p_resultat = 'morte' then delete from public.notif_abonnements where endpoint = v_ep; end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.q_notif_essai(text, text), public.q_notif_essai_etat(text, text), public.n_essai(text, bigint), public.n_essai_resultat(text, bigint, text, text) from public;
grant execute on function public.q_notif_essai(text, text), public.q_notif_essai_etat(text, text), public.n_essai(text, bigint), public.n_essai_resultat(text, bigint, text, text) to anon, authenticated;
commit;
