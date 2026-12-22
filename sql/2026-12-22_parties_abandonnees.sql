-- Petits chevaux : une partie de salon que personne n'a reprise depuis 24 heures est abandonnée, et l'hôte peut supprimer
-- la partie en cours. À jouer après 2026-12-21_amis_petits_chevaux.sql et 2026-12-22_conversations.sql. Peut être rejoué tel quel.
begin;
-- Parties lancées puis abandonnées ou supprimées : elles gardent leur numéro mais ne comptent pas dans le bilan des conversations.
alter table public.chevaux_salons add column if not exists annulees int not null default 0;

create or replace function public._ch_annuler(p_code text) returns void
language sql set search_path to '' as $$
  update public.chevaux_membres set auto = false, retards = 0 where salon = p_code;
  update public.chevaux_salons set etat = null, sieges = '[]'::jsonb, journal = '[]'::jsonb, finie_le = null, annulees = annulees + 1 where code = p_code;
$$;

create or replace function public.c_supprimer(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.chevaux_salons;
begin
  select * into s from public.chevaux_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.hote <> left(coalesce(p_joueur, ''), 24) then return jsonb_build_object('ok', false, 'raison', 'pas_hote'); end if;
  if s.etat is null or jsonb_typeof(s.etat -> 'gagnant') <> 'null' then return jsonb_build_object('ok', false, 'raison', 'pas_de_partie'); end if;
  perform public._ch_annuler(s.code);
  return jsonb_build_object('ok', true);
end $$;

-- c_etat et _conv_bilan : on complète la définition en place, sans la réécrire (la recherche ignore l'indentation, qui diffère en ligne).
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.c_etat(text, text)'::regprocedure);
  if position('_ch_annuler' in d) = 0 then
    n := replace(d, 'update public.chevaux_membres set vu_le = now() where salon = v_code and joueur = v_j;',
$x$-- tour_le : heure du dernier coup. Sans aucun coup depuis 24 heures, la partie est abandonnée.
  if s.etat is not null and jsonb_typeof(s.etat -> 'gagnant') = 'null' and s.tour_le < now() - interval '24 hours' then
    select * into s from public.chevaux_salons where code = v_code for update;
    if s.etat is not null and jsonb_typeof(s.etat -> 'gagnant') = 'null' and s.tour_le < now() - interval '24 hours' then perform public._ch_annuler(v_code); end if;
    select * into s from public.chevaux_salons where code = v_code;
  end if;
  update public.chevaux_membres set vu_le = now() where salon = v_code and joueur = v_j;$x$);
    if n = d then raise exception 'c_etat : définition inattendue'; end if;
    execute n;
  end if;
  d := pg_get_functiondef('public._conv_bilan(text, text)'::regprocedure);
  if position('annulees' in d) = 0 then
    n := replace(d, 'select s.partie - case', 'select s.partie - s.annulees - case');
    if n = d then raise exception '_conv_bilan : définition inattendue'; end if;
    execute n;
  end if;
end $do$;

revoke all on function public._ch_annuler(text) from public, anon, authenticated;
revoke all on function public.c_supprimer(text, text) from public, authenticated;
grant execute on function public.c_supprimer(text, text) to anon;
commit;
