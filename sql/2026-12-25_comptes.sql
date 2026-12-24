-- Comptes : un nom d'utilisateur et un mot de passe pour retrouver son profil sur n'importe quel téléphone.
-- Le compte garde l'identité de jeu (« joueur » : celle des amis, des conversations et des parties ; « participant » : celle de
-- la grille du jour) et une copie des données de jeu du navigateur (progression, records, réglages).
-- Mot de passe et code de secours : jamais gardés, seulement leur empreinte (bcrypt). Session : seule l'empreinte du jeton.
-- Aucune adresse e-mail n'est demandée : le code de secours, montré une seule fois, remplace un mot de passe oublié.
-- Rejouable sans dégât. À appliquer AVANT de mettre en ligne la version du site qui affiche « Mon compte ».

create table if not exists public.comptes (
  id bigint generated always as identity primary key,
  nom text not null,
  cle text not null unique,                 -- le nom en minuscules : « Matis » et « matis » sont le même compte
  mdp text not null,
  secours text not null,
  joueur text not null unique,
  participant text,
  donnees jsonb not null default '{}'::jsonb,
  rev bigint not null default 1,
  ratages int not null default 0,
  bloque_le timestamptz,
  cree_le timestamptz not null default now(),
  maj timestamptz not null default now()
);
create table if not exists public.comptes_sessions (
  jeton text primary key,                   -- empreinte SHA-256 du jeton, jamais le jeton
  compte bigint not null references public.comptes(id) on delete cascade,
  vu_le timestamptz not null default now()
);
create index if not exists comptes_sessions_compte on public.comptes_sessions(compte);
alter table public.comptes enable row level security;
alter table public.comptes_sessions enable row level security;
revoke all on public.comptes, public.comptes_sessions from anon, authenticated;

create or replace function public._cp_empreinte(p text) returns text language sql immutable set search_path to '' as $$
  select encode(extensions.digest(coalesce(p, ''), 'sha256'), 'hex') $$;
-- Une session neuve ; les dix plus récentes sont gardées. Rend le jeton, que seul le téléphone connaît.
create or replace function public._cp_session(p_compte bigint) returns text language plpgsql security definer set search_path to '' as $$
declare v text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  insert into public.comptes_sessions(jeton, compte) values (public._cp_empreinte(v), p_compte);
  delete from public.comptes_sessions s where s.compte = p_compte and s.jeton not in (select x.jeton from public.comptes_sessions x where x.compte = p_compte order by x.vu_le desc, x.jeton limit 10);
  return v;
end $$;
create or replace function public._cp_code() returns text language sql volatile set search_path to '' as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + (get_byte(b, i) % 31), 1), '' order by i) from (select extensions.gen_random_bytes(12) b) t, generate_series(0, 11) i $$;
create or replace function public._cp_de(p_jeton text) returns bigint language sql stable security definer set search_path to '' as $$
  select s.compte from public.comptes_sessions s where s.jeton = public._cp_empreinte(p_jeton) and length(p_jeton) = 64 and s.vu_le > now() - interval '400 days' $$;
create or replace function public._cp_vue(p_compte bigint) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('nom', c.nom, 'joueur', c.joueur, 'participant', c.participant, 'rev', c.rev, 'donnees', c.donnees) from public.comptes c where c.id = p_compte $$;
-- Vérifie un secret (mot de passe ou code de secours). Dix ratages : quinze minutes de pause pour ce compte.
create or replace function public._cp_verifier(p_nom text, p_secret text, p_quoi text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare c public.comptes; h text;
begin
  select * into c from public.comptes where cle = lower(btrim(coalesce(p_nom, ''))) for update;
  if c.id is not null and c.bloque_le > now() - interval '15 minutes' then return jsonb_build_object('ok', false, 'raison', 'trop_d_essais'); end if;
  -- Nom inconnu : le même calcul est fait quand même, pour que la durée de la réponse ne trahisse pas quels noms existent.
  h := case when c.id is null then '$2a$10$abcdefghijklmnopqrstuuW5x8nqh6x1b0gqk8sG5o3m1Yw1T8n2a' when p_quoi = 'secours' then c.secours else c.mdp end;
  if coalesce(extensions.crypt(left(coalesce(p_secret, ''), 72), h) = h, false) and c.id is not null then
    update public.comptes set ratages = 0, bloque_le = null where id = c.id; return jsonb_build_object('ok', true, 'id', c.id);
  end if;
  if c.id is not null then update public.comptes set ratages = case when c.ratages >= 9 then 0 else c.ratages + 1 end, bloque_le = case when c.ratages >= 9 then now() else null end where id = c.id; end if;
  return jsonb_build_object('ok', false, 'raison', 'identifiants');
end $$;

create or replace function public.cp_creer(p_nom text, p_mdp text, p_joueur text, p_participant text, p_donnees jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_nom text := btrim(coalesce(p_nom, '')); v_id bigint; v_code text := public._cp_code();
begin
  if v_nom !~ '^[[:alnum:]_.-]{3,16}$' then return jsonb_build_object('ok', false, 'raison', 'nom'); end if;
  if length(coalesce(p_mdp, '')) < 6 or octet_length(p_mdp) > 72 then return jsonb_build_object('ok', false, 'raison', 'mdp'); end if;
  if coalesce(p_joueur, '') !~ '^[a-zA-Z0-9]{8,40}$' then return jsonb_build_object('ok', false, 'raison', 'appareil'); end if;
  if octet_length(coalesce(p_donnees, '{}'::jsonb)::text) > 600000 or jsonb_typeof(coalesce(p_donnees, '{}'::jsonb)) <> 'object' then return jsonb_build_object('ok', false, 'raison', 'taille'); end if;
  if exists (select 1 from public.comptes where cle = lower(v_nom)) then return jsonb_build_object('ok', false, 'raison', 'pris'); end if;
  if exists (select 1 from public.comptes where joueur = p_joueur) then return jsonb_build_object('ok', false, 'raison', 'deja'); end if;
  if (select count(*) from public.comptes where cree_le > now() - interval '1 hour') >= 200 then return jsonb_build_object('ok', false, 'raison', 'plus_tard'); end if;
  insert into public.comptes(nom, cle, mdp, secours, joueur, participant, donnees)
    values (v_nom, lower(v_nom), extensions.crypt(p_mdp, extensions.gen_salt('bf', 10)), extensions.crypt(v_code, extensions.gen_salt('bf', 10)), p_joueur, nullif(left(p_participant, 40), ''), coalesce(p_donnees, '{}'::jsonb))
    on conflict do nothing returning id into v_id;
  if v_id is null then return jsonb_build_object('ok', false, 'raison', 'pris'); end if;
  return jsonb_build_object('ok', true, 'jeton', public._cp_session(v_id), 'nom', v_nom, 'rev', 1, 'secours', v_code);
end $$;

create or replace function public.cp_connecter(p_nom text, p_mdp text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare r jsonb := public._cp_verifier(p_nom, p_mdp, 'mdp'); v_id bigint;
begin
  if not (r->>'ok')::boolean then return r; end if; v_id := (r->>'id')::bigint;
  return jsonb_build_object('ok', true, 'jeton', public._cp_session(v_id)) || public._cp_vue(v_id);
end $$;

-- Mot de passe oublié : le code de secours en choisit un nouveau, ferme les autres sessions et donne un nouveau code.
create or replace function public.cp_secours(p_nom text, p_code text, p_mdp text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare r jsonb; v_id bigint; v_code text := public._cp_code();
begin
  if length(coalesce(p_mdp, '')) < 6 or octet_length(p_mdp) > 72 then return jsonb_build_object('ok', false, 'raison', 'mdp'); end if;
  r := public._cp_verifier(p_nom, upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), 'secours');
  if not (r->>'ok')::boolean then return r; end if; v_id := (r->>'id')::bigint;
  update public.comptes set mdp = extensions.crypt(p_mdp, extensions.gen_salt('bf', 10)), secours = extensions.crypt(v_code, extensions.gen_salt('bf', 10)) where id = v_id;
  delete from public.comptes_sessions where compte = v_id;
  return jsonb_build_object('ok', true, 'jeton', public._cp_session(v_id), 'secours', v_code) || public._cp_vue(v_id);
end $$;

-- p_rev : la version que ce téléphone a déjà ; les données ne repartent que si elles ont changé.
create or replace function public.cp_lire(p_jeton text, p_rev bigint) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_id bigint := public._cp_de(p_jeton); v jsonb;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'raison', 'session'); end if;
  update public.comptes_sessions set vu_le = now() where jeton = public._cp_empreinte(p_jeton) and vu_le < now() - interval '1 hour';
  v := public._cp_vue(v_id); if (v->>'rev')::bigint = p_rev then v := v - 'donnees'; end if;
  return jsonb_build_object('ok', true) || v;
end $$;

-- p_participant : complète un compte créé avant d'avoir une grille du jour (joueur venu par le lien d'un ami) ; jamais remplacé ensuite.
-- p_rev : la version de départ. Si un autre téléphone a enregistré entre-temps, rien n'est écrasé : sa version est rendue, à réunir.
create or replace function public.cp_sauver(p_jeton text, p_rev bigint, p_donnees jsonb, p_participant text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_id bigint := public._cp_de(p_jeton); v_rev bigint;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'raison', 'session'); end if;
  if p_donnees is null or jsonb_typeof(p_donnees) <> 'object' or octet_length(p_donnees::text) > 600000 then return jsonb_build_object('ok', false, 'raison', 'taille'); end if;
  update public.comptes set donnees = p_donnees, rev = rev + 1, maj = now(), participant = coalesce(participant, nullif(left(p_participant, 40), '')) where id = v_id and rev = p_rev returning rev into v_rev;
  if v_rev is null then return jsonb_build_object('ok', false, 'raison', 'conflit') || public._cp_vue(v_id); end if;
  return jsonb_build_object('ok', true, 'rev', v_rev);
end $$;

create or replace function public.cp_deconnecter(p_jeton text) returns jsonb language plpgsql security definer set search_path to '' as $$
begin delete from public.comptes_sessions where jeton = public._cp_empreinte(p_jeton); return jsonb_build_object('ok', true); end $$;

create or replace function public.cp_supprimer(p_jeton text, p_mdp text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_id bigint := public._cp_de(p_jeton); r jsonb;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'raison', 'session'); end if;
  r := public._cp_verifier((select cle from public.comptes where id = v_id), p_mdp, 'mdp'); if not (r->>'ok')::boolean then return r; end if;
  delete from public.comptes where id = v_id; return jsonb_build_object('ok', true);
end $$;

revoke all on function public._cp_empreinte(text), public._cp_session(bigint), public._cp_code(), public._cp_de(text), public._cp_vue(bigint), public._cp_verifier(text, text, text) from public, anon, authenticated;
revoke all on function public.cp_creer(text, text, text, text, jsonb), public.cp_connecter(text, text), public.cp_secours(text, text, text), public.cp_lire(text, bigint), public.cp_sauver(text, bigint, jsonb, text), public.cp_deconnecter(text), public.cp_supprimer(text, text) from public;
grant execute on function public.cp_creer(text, text, text, text, jsonb), public.cp_connecter(text, text), public.cp_secours(text, text, text), public.cp_lire(text, bigint), public.cp_sauver(text, bigint, jsonb, text), public.cp_deconnecter(text), public.cp_supprimer(text, text) to anon, authenticated;
