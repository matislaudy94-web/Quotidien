-- DÉCOUVRIR LES AUTRES JEUX (29/12/2026)
-- Une personne venue par le lien d'une partie joue sans être inscrite (aucune ligne dans participants). Quand elle touche
-- « Découvrir les autres jeux », et seulement là, l'application appelle q_decouvrir, qui en une seule fois :
--   1. l'inscrit comme joueuse (q_rejoindre), dans le groupe « invite », rattachée à la personne qui a créé la partie ;
--   2. les rend amies, si elle est bien membre de cette partie et si la personne qui l'a créée a une liste d'amis.
-- Pas d'amitié d'office quand : l'appareil a déjà ouvert Quotidien comme joueur (il passe par une demande normale), l'un
-- des deux a bloqué l'autre, une liste est pleine, la partie n'existe plus. L'inscription, elle, se fait quand même.
-- Lien d'ami (?ami=CODE, p_jeu = 'ami') : la demande d'ami est déjà partie et attend sa réponse ; ici, on inscrit seulement.
-- Rejouable tel quel. Pour revenir en arrière : drop function public.q_decouvrir(text, text, text);
begin;
create or replace function public.q_decouvrir(p_joueur text, p_jeu text, p_code text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, ''))); v_t text; v_hote text; v_inv text; v_ami text; v_connu boolean; r jsonb; l public.amis_liens;
begin
  if length(v_j) < 6 then return jsonb_build_object('ok', false, 'raison', 'joueur'); end if;
  -- Un double toucher ou un nouvel essai en même temps attend le premier.
  perform pg_advisory_xact_lock(hashtextextended('decouvrir ' || v_j, 0));
  v_t := case p_jeu when 'puissance' then 'p4' when 'navale' then 'bn' when 'dames' then 'dm' when 'couleur' then 'pc' when 'yams' then 'ym' when 'szpaki' then 'sz'
    when 'bataille' then 'bt' when 'semblant' then 'fx' when 'crayon' then 'cr' when 'quiz' then 'qz' when 'lieux' then 'ou' when 'poker' then 'pk'
    when 'echecs' then 'echecs' when 'chevaux' then 'chevaux' when 'cartes' then 'cartes' when 'bac' then 'bac' end;
  if v_t is not null then
    execute format('select s.hote from public.%I s join public.%I m on m.salon = s.code where s.code = $1 and m.joueur = $2', v_t || '_salons', v_t || '_membres') into v_hote using v_code, v_j;
  elsif p_jeu = 'defi' then
    select s.hote into v_hote from public.defi_groupes s join public.defi_membres m on m.groupe = s.code where s.code = v_code and m.joueur = v_j;
  elsif p_jeu = 'ami' then
    select joueur into v_hote from public.amis_profils where code = v_code;
  end if;
  if v_hote = v_j then v_hote := null; end if;
  select exists (select 1 from public.evenements where type = 'visite' and donnees ->> 'appareil' = v_j) into v_connu;
  select participant_id into v_inv from public.evenements where v_hote is not null and type = 'visite' and donnees ->> 'appareil' = v_hote order by created_at desc limit 1;

  r := public.q_rejoindre(v_inv);
  if not coalesce((r ->> 'ok')::boolean, false) then return r; end if;
  -- Venue par le lien de quelqu'un : « invite », même si on ne sait plus par qui (partie effacée, appareil inconnu).
  update public.participants set groupe = 'invite' where id = r ->> 'id' and groupe = 'organique';

  if v_hote is not null and p_jeu <> 'ami' and not v_connu and exists (select 1 from public.amis_profils where joueur = v_j) then
    select pseudo into v_ami from public.amis_profils where joueur = v_hote;
    if v_ami is not null and (public._amis_bloque(v_j, v_hote) or public._amis_bloque(v_hote, v_j)) then v_ami := null; end if;
    if v_ami is not null then
      select * into l from public.amis_liens where least(a, b) = least(v_j, v_hote) and greatest(a, b) = greatest(v_j, v_hote);
      if found then update public.amis_liens set etat = 'ok' where id = l.id;
      elsif (select count(*) from public.amis_liens where a = v_hote or b = v_hote) >= 100 then v_ami := null;
      else insert into public.amis_liens (a, b, etat) values (v_hote, v_j, 'ok'); end if;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'id', r ->> 'id', 'ami', v_ami);
end $$;
revoke all on function public.q_decouvrir(text, text, text) from public;
grant execute on function public.q_decouvrir(text, text, text) to anon, authenticated;
commit;
