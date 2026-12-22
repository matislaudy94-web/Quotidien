-- Petit bac : une lettre seule n'est pas un mot, et une partie ne démarre que lorsque tous les joueurs en ligne sont prêts.
-- Migration petit_bac_lettre_seule_et_joueurs_prets, appliquée le 22/12/2026. À jouer après 2026-12-21_petit_bac.sql.
-- b_etat n'est pas réécrite : la migration personnage_joueurs (21/12/2026 au soir) y a ajouté l'avatar et le temps des
-- joueurs. On ajoute seulement « pret » à la définition en place. Peut être rejoué tel quel.
begin;
alter table public.bac_membres add column if not exists pret boolean not null default false;
create or replace function public._bac_commence(t text, p_lettre text) returns boolean
language sql immutable set search_path to '' as $$
  select public._bac_norme(t) <> '' and coalesce(p_lettre, '') <> '' and length(public._bac_cle(t)) >= 2
    and (left(public._bac_norme(t), 1) = lower(p_lettre) or left(public._bac_sans_article(public._bac_norme(t)), 1) = lower(p_lettre))
$$;
create or replace function public._bac_copies(p_manche bigint)
returns table (joueur text, cat int, texte text, auto text, refus int, refuse boolean, doublon boolean, points numeric)
language sql stable set search_path to '' as $$
  with m as (select lettre, jsonb_array_length(categories) as nb from public.bac_manches where id = p_manche),
  act as (select count(*)::int as nb from public.bac_reponses where manche = p_manche),
  rep as (
    select r.joueur, g.i as cat, btrim(coalesce(r.reponses ->> g.i, '')) as texte
    from public.bac_reponses r cross join m cross join lateral generate_series(0, m.nb - 1) as g(i)
    where r.manche = p_manche),
  a as (
    select rep.joueur, rep.cat, rep.texte, public._bac_cle(rep.texte) as cle,
      case when public._bac_norme(rep.texte) = '' then 'vide'
           when length(public._bac_cle(rep.texte)) < 2 then 'court'
           when public._bac_commence(rep.texte, (select lettre from m)) then 'ok' else 'lettre' end as auto,
      (select count(*)::int from public.bac_votes v where v.manche = p_manche and v.cible = rep.joueur and v.categorie = rep.cat and v.note = 0) as nb_contre,
      (select count(*)::int from public.bac_votes v where v.manche = p_manche and v.cible = rep.joueur and v.categorie = rep.cat and v.note >= 1) as nb_pour
    from rep),
  p as (select a.*, case a.auto when 'ok' then (select nb from act) - 1 - a.nb_contre when 'vide' then 0 else a.nb_pour end as pour from a),
  b as (select p.*, case when p.auto = 'vide' then 0 else greatest((select nb from act) - 1 - p.pour, 0) end as refus,
      case p.auto when 'ok' then ((select nb from act) - 1 - p.pour) * 2 > (select nb from act) - 1
                  when 'vide' then false else not (p.pour * 2 > (select nb from act) - 1) end as refuse
    from p),
  c as (select b.*, (b.auto <> 'vide' and not b.refuse) as valide,
          exists (select 1 from b b2 where b2.cat = b.cat and b2.joueur <> b.joueur and b2.auto <> 'vide' and not b2.refuse and b2.cle = b.cle) as meme
        from b)
  select c.joueur, c.cat, c.texte, c.auto, c.refus, c.refuse, (c.valide and c.meme) as doublon,
    case when not c.valide then 0::numeric when c.meme then 1::numeric else 2::numeric end as points
  from c
$$;
create or replace function public.b_pret(p_code text, p_joueur text, p_pret boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24);
begin
  update public.bac_membres set pret = coalesce(p_pret, false), vu_le = now()
    where salon = upper(btrim(coalesce(p_code, ''))) and joueur = v_j;
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  return jsonb_build_object('ok', true, 'pret', coalesce(p_pret, false));
end $$;
create or replace function public.b_lancer(p_code text, p_joueur text, p_categories jsonb, p_lettres text, p_duree int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bac_salons; m public.bac_manches; v_j text := left(coalesce(p_joueur, ''), 24); v_num int; v_cats jsonb; v_lettres text; v_duree int;
begin
  select * into s from public.bac_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.hote <> v_j then return jsonb_build_object('ok', false, 'raison', 'pas_hote'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if (select count(*) from public.bac_membres where salon = s.code) < 2 then return jsonb_build_object('ok', false, 'raison', 'seul'); end if;
  select * into m from public.bac_manches where salon = s.code order by numero desc limit 1;
  if m.id is not null and public._bac_phase(m.id) = 'a_clore' then
    perform public._bac_cloturer(m.id);
    select * into m from public.bac_manches where id = m.id;
  end if;
  if m.id is not null and public._bac_phase(m.id) <> 'terminee' then return jsonb_build_object('ok', false, 'raison', 'en_cours'); end if;
  if m.id is not null and s.partie is not null and m.numero >= (s.partie ->> 'debut')::int
     and m.numero < (s.partie ->> 'debut')::int + (s.partie ->> 'nb')::int - 1 and m.close_le > now() - interval '10 minutes' then
    v_num := public._bac_nouvelle_manche(s.code, s.partie -> 'categories', s.partie ->> 'lettres', (s.partie ->> 'duree')::int);
    return jsonb_build_object('ok', true, 'numero', v_num, 'suite', true);
  end if;
  if jsonb_typeof(p_categories) is distinct from 'array' or jsonb_array_length(p_categories) not between 3 and 8 then
    return jsonb_build_object('ok', false, 'raison', 'categories'); end if;
  select jsonb_agg(jsonb_build_object(
      'id', left(regexp_replace(coalesce(e.v ->> 'id', ''), '[^a-z0-9_]', '', 'g'), 24),
      'nom', left(regexp_replace(btrim(coalesce(e.v ->> 'nom', '')), '[<>"&]', '', 'g'), 60)) order by e.n)
    into v_cats from jsonb_array_elements(p_categories) with ordinality as e(v, n);
  if exists (select 1 from jsonb_array_elements(v_cats) x where length(x ->> 'nom') < 3) then return jsonb_build_object('ok', false, 'raison', 'categories'); end if;
  v_lettres := regexp_replace(upper(coalesce(p_lettres, '')), '[^A-Z]', '', 'g');
  if length(v_lettres) < 1 then return jsonb_build_object('ok', false, 'raison', 'lettres'); end if;
  v_duree := case when p_duree in (60, 90, 120) then p_duree else s.duree_s end;
  if not exists (select 1 from public.bac_membres where salon = s.code and joueur <> v_j and vu_le > now() - interval '12 seconds')
     or exists (select 1 from public.bac_membres where salon = s.code and joueur <> v_j and vu_le > now() - interval '12 seconds' and not pret) then
    return jsonb_build_object('ok', false, 'raison', 'pas_prets'); end if;
  update public.bac_membres set pret = false where salon = s.code;
  update public.bac_salons set partie = jsonb_build_object('debut', coalesce(m.numero, 0) + 1, 'nb', s.nb_manches, 'categories', v_cats, 'lettres', v_lettres, 'duree', v_duree)
    where code = s.code;
  v_num := public._bac_nouvelle_manche(s.code, v_cats, v_lettres, v_duree);
  return jsonb_build_object('ok', true, 'numero', v_num, 'manches', s.nb_manches);
end $$;
do $patch$
declare d text := pg_get_functiondef('public.b_etat(text, text)'::regprocedure); a text := $a$'en_ligne', vu_le > now() - interval '12 seconds'$a$;
begin
  if position($a$'pret', pret$a$ in d) > 0 then return; end if;
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'b_etat : passage attendu introuvable'; end if;
  execute replace(d, a, a || $a$, 'pret', pret$a$);
end $patch$;
revoke all on function public.b_pret(text, text, boolean) from public, authenticated;
grant execute on function public.b_pret(text, text, boolean) to anon;
select public._bac_totaux(m.id) from public.bac_manches m join public.bac_salons s on s.code = m.salon
  where m.close_le is not null and s.partie is not null and m.numero >= (s.partie ->> 'debut')::int;
commit;
