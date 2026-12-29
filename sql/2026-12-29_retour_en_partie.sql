-- QUIZ ÉCLAIR, COUP DE CRAYON ET OÙ ÇA ? : REVENIR DANS UNE PARTIE COMMENCÉE SANS SOI (29/12/2026).
-- Un joueur du salon dont l'écran était éteint au lancement était écarté de toute la partie, et lisait « Tu as quitté cette
-- partie ». Il y entre maintenant dès que son téléphone redonne signe de vie, comme quelqu'un qui arrive en retard : 0 point,
-- et au dessin il a son tour. Seul un vrai abandon écarte jusqu'à la partie suivante : c'est ce que retient « sorti ».
-- À jouer après 2026-12-26_coup_de_crayon.sql, 2026-12-27_quiz_eclair.sql et 2026-12-28_ou_ca.sql ; peut être rejoué sans dégât.
begin;
alter table public.cr_membres add column if not exists sorti boolean not null default false;   -- a abandonné la partie en cours
alter table public.qz_membres add column if not exists sorti boolean not null default false;
alter table public.ou_membres add column if not exists sorti boolean not null default false;

-- ---------- Coup de crayon ----------
create or replace function public._cr_partie(p_code text) returns boolean
language plpgsql set search_path to '' as $$
begin
  if (select count(*) from public.cr_membres where salon = p_code and vu_le > now() - interval '12 seconds') < 2 or (select count(*) from public.cr_mots) < 3 then return false; end if;
  update public.cr_salons set partie = partie + 1, tour = 1, complete = false where code = p_code;
  update public.cr_membres m set joue = m.vu_le > now() - interval '12 seconds', pret = false, sorti = false, points = 0, gain = 0, trouve = null, dessins = 0, rang = r.k
    from (select joueur, row_number() over (order by random()) as k from public.cr_membres where salon = p_code) r where m.salon = p_code and m.joueur = r.joueur;
  perform public._cr_suivant(p_code);
  return true;
end $$;
create or replace function public.cr_abandonner(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.cr_salons; m public.cr_membres;
begin
  select * into s from public.cr_salons where code = v_code for update;
  select * into m from public.cr_membres where salon = v_code and joueur = v_j;
  if m.joueur is null then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le > now() and s.phase not in ('attente', 'fin') and m.joue then
    update public.cr_membres set joue = false, sorti = true where salon = v_code and joueur = v_j;
    if (select count(*) from public.cr_membres where salon = v_code and joue) < 2 then perform public._cr_finir(v_code, false);
    elsif s.phase = 'choix' and s.dessinateur = m.siege then perform public._cr_suivant(v_code);
    else perform public._cr_avancer(v_code); end if;
  end if;
  return jsonb_build_object('ok', true, 'salon', public._cr_vue(v_code, v_j));
end $$;
create or replace function public.cr_etat(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, ''))); v_du boolean; v_retour boolean;
begin
  -- Toujours le salon avant ses membres, comme les autres fonctions : sinon deux téléphones qui appellent en même temps se
  -- bloquent l'un l'autre. Quand rien n'est à faire avancer, le salon n'est pas touché ; ce qui change ici attend l'appel suivant.
  select public._cr_du(s) into v_du from public.cr_salons s where s.code = v_code;
  select s.phase not in ('attente', 'fin') and s.expire_le > now() and not m.joue and not m.sorti into v_retour from public.cr_salons s join public.cr_membres m on m.salon = s.code and m.joueur = v_j where s.code = v_code;
  if v_du or v_retour then perform 1 from public.cr_salons where code = v_code for update; end if;
  update public.cr_membres set vu_le = now() where salon = v_code and joueur = v_j;
  if found then update public.amis_invitations set etat = 'acceptee' where vers = v_j and jeu = 'crayon' and code = v_code and etat = 'envoyee'; end if;
  if v_du then perform public._cr_avancer(v_code); end if;
  -- Absent au lancement, le voici : il devine aussitôt et dessinera à son rang. Relu ici, salon tenu : la partie a pu finir.
  if v_retour then
    update public.cr_membres m set joue = true, trouve = null, gain = 0, dessins = greatest(m.dessins, s.tour - 1) from public.cr_salons s
      where s.code = v_code and s.phase not in ('attente', 'fin') and m.salon = v_code and m.joueur = v_j and not m.joue and not m.sorti;
  end if;
  return public._cr_vue(v_code, v_j);
end $$;

-- ---------- Quiz éclair ----------
create or replace function public._qz_partie(p_code text) returns boolean
language plpgsql set search_path to '' as $$
declare s public.qz_salons;
begin
  select * into s from public.qz_salons where code = p_code;
  if not coalesce(public._qz_assez(p_code), false) or (s.jeu = 'tout' and not exists (select 1 from public._qz_tirables(s.familles))) then return false; end if;
  update public.qz_membres set joue = vu_le > now() - interval '12 seconds', camp = case when s.mode = 'equipes' then equipe else siege end, pret = false, sorti = false, porte_le = 0 where salon = p_code;
  delete from public.qz_camps where salon = p_code;
  insert into public.qz_camps (salon, camp) select distinct salon, camp from public.qz_membres where salon = p_code and joue;
  update public.qz_salons set partie = partie + 1, manche = 0, complete = false, themes = '{}', nombres = '{}', eclairs = '{}', eclair = null, serie = 0, phase = 'attente' where code = p_code;
  perform public._qz_suivante(p_code);
  return true;
end $$;
create or replace function public.qz_abandonner(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.qz_salons; m public.qz_membres;
begin
  select * into s from public.qz_salons where code = v_code for update;
  select * into m from public.qz_membres where salon = v_code and joueur = v_j;
  if m.joueur is null then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le > now() and s.phase not in ('attente', 'fin') and m.joue then
    update public.qz_membres set joue = false, sorti = true, prop = null where salon = v_code and joueur = v_j;
    if s.solo or (select count(distinct camp) from public.qz_membres where salon = v_code and joue) < 2 then perform public._qz_finir(v_code, false);
    else perform public._qz_avancer(v_code); end if;
  end if;
  return jsonb_build_object('ok', true, 'salon', public._qz_vue(v_code, v_j));
end $$;
create or replace function public.qz_etat(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, ''))); v_du boolean; v_retour boolean;
begin
  -- Toujours le salon avant ses membres, comme les autres fonctions : sinon deux téléphones qui appellent en même temps se
  -- bloquent l'un l'autre. Quand rien n'est à faire avancer, le salon n'est pas touché ; ce qui change ici attend l'appel suivant.
  select public._qz_du(s) into v_du from public.qz_salons s where s.code = v_code;
  select not s.solo and s.phase not in ('attente', 'fin') and s.expire_le > now() and not m.joue and not m.sorti into v_retour from public.qz_salons s join public.qz_membres m on m.salon = s.code and m.joueur = v_j where s.code = v_code;
  if v_du or v_retour then perform 1 from public.qz_salons where code = v_code for update; end if;
  update public.qz_membres set vu_le = now() where salon = v_code and joueur = v_j;
  if found then update public.amis_invitations set etat = 'acceptee' where vers = v_j and jeu = 'quiz' and code = v_code and etat = 'envoyee'; end if;
  if v_du then perform public._qz_avancer(v_code); end if;
  -- Absent au lancement, le voici : il joue avec 0 point, ou dans son équipe. Relu ici, salon tenu : la partie a pu finir.
  if v_retour then
    update public.qz_membres m set joue = true, prop = null, suite = false from public.qz_salons s
      where s.code = v_code and s.phase not in ('attente', 'fin') and m.salon = v_code and m.joueur = v_j and not m.joue and not m.sorti;
    if found then insert into public.qz_camps (salon, camp, porte) select salon, camp, siege from public.qz_membres where salon = v_code and joueur = v_j on conflict (salon, camp) do nothing; end if;
  end if;
  return public._qz_vue(v_code, v_j);
end $$;

-- ---------- Où ça ? ----------
create or replace function public._ou_partie(p_code text) returns boolean
language plpgsql set search_path to '' as $$
declare s public.ou_salons;
begin
  select * into s from public.ou_salons where code = p_code;
  if not coalesce(public._ou_assez(p_code), false) or not coalesce(public._ou_banque(p_code), false) then return false; end if;
  update public.ou_membres set joue = vu_le > now() - interval '12 seconds', camp = case when s.mode = 'equipes' then equipe else siege end, pret = false, sorti = false, porte_le = 0 where salon = p_code;
  delete from public.ou_camps where salon = p_code;
  insert into public.ou_camps (salon, camp) select distinct salon, camp from public.ou_membres where salon = p_code and joue;
  update public.ou_salons set partie = partie + 1, manche = 0, complete = false, sortis = '{}', lieu = null where code = p_code;
  perform public._ou_phase(p_code, 'depart', 3);   -- « Prêt ? » : le temps que la carte arrive sur tous les téléphones
  return true;
end $$;
create or replace function public.ou_abandonner(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.ou_salons; m public.ou_membres;
begin
  select * into s from public.ou_salons where code = v_code for update;
  select * into m from public.ou_membres where salon = v_code and joueur = v_j;
  if m.joueur is null then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le > now() and s.phase not in ('attente', 'fin') and m.joue then
    update public.ou_membres set joue = false, sorti = true, lon = null, lat = null where salon = v_code and joueur = v_j;
    if s.solo or (select count(distinct camp) from public.ou_membres where salon = v_code and joue) < 2 then perform public._ou_finir(v_code, false);
    else perform public._ou_avancer(v_code); end if;
  end if;
  return jsonb_build_object('ok', true, 'salon', public._ou_vue(v_code, v_j));
end $$;
create or replace function public.ou_etat(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, ''))); v_du boolean; v_retour boolean;
begin
  -- Toujours le salon avant ses membres, comme les autres fonctions : sinon deux téléphones qui appellent en même temps se
  -- bloquent l'un l'autre. Quand rien n'est à faire avancer, le salon n'est pas touché ; ce qui change ici attend l'appel suivant.
  select public._ou_du(s) into v_du from public.ou_salons s where s.code = v_code;
  select not s.solo and s.phase not in ('attente', 'fin') and s.expire_le > now() and not m.joue and not m.sorti into v_retour from public.ou_salons s join public.ou_membres m on m.salon = s.code and m.joueur = v_j where s.code = v_code;
  if v_du or v_retour then perform 1 from public.ou_salons where code = v_code for update; end if;
  update public.ou_membres set vu_le = now() where salon = v_code and joueur = v_j;
  if found then update public.amis_invitations set etat = 'acceptee' where vers = v_j and jeu = 'lieux' and code = v_code and etat = 'envoyee'; end if;
  if v_du then perform public._ou_avancer(v_code); end if;
  -- Absent au lancement, le voici : 0 point, et tout le temps permis pour les lieux passés, comme un retardataire.
  if v_retour then
    update public.ou_membres m set joue = true, lon = null, lat = null, suite = false from public.ou_salons s
      where s.code = v_code and s.phase not in ('attente', 'fin') and m.salon = v_code and m.joueur = v_j and not m.joue and not m.sorti;
    if found then insert into public.ou_camps (salon, camp, porte, temps) select m.salon, m.camp, m.siege, greatest(0, s.manche - (s.phase <> 'resultat')::int) * public._ou_duree(s.calme) * 1000
      from public.ou_membres m join public.ou_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j on conflict (salon, camp) do nothing; end if;
  end if;
  return public._ou_vue(v_code, v_j);
end $$;
commit;
