-- Petit bac : deux réponses écrites autrement mais qui sont le même mot valent 1 point chacune, comme deux réponses
-- identiques (« Beatles / Beattles », « Tomate / Tomates », « Menusier / Menuisier »).
-- Migration petit_bac_reponses_proches (22/12/2026). À jouer après 2026-12-22_petit_bac_prets.sql. Peut être rejoué.
-- Mêmes règles que forme, faute et meme de bac.js ; cas partagés dans tests/bac_cas.json, comparés par tests/test_bac_sql.js.
begin;
-- Forme rapprochée, mot par mot : lettres doublées réduites à une, puis s ou x final retiré (mots de 4 lettres et plus,
-- sauf dans les colonnes de prénoms). Les chiffres romains ne sont pas touchés.
create or replace function public._bac_forme(t text, p_prenom boolean) returns text
language sql immutable set search_path to '' as $$
  select string_agg(case when w.m ~ '^[ivx]+$' then w.m
                         when p_prenom then regexp_replace(w.m, '([a-z])\1+', '\1', 'g')
                         else regexp_replace(regexp_replace(w.m, '([a-z])\1+', '\1', 'g'), '^(.{3,})[sx]$', '\1') end, ' ' order by w.n)
  from unnest(string_to_array(public._bac_sans_article(public._bac_norme(t)), ' ')) with ordinality as w(m, n)
$$;
-- Une seule faute entre deux mots (lettre changée, oubliée, ajoutée, ou deux voisines échangées), jamais la première ni la
-- dernière lettre, et seulement si le plus long a 7 lettres ou plus.
create or replace function public._bac_faute(p_a text, p_b text) returns boolean
language plpgsql immutable set search_path to '' as $$
declare a text := case when length(p_a) >= length(p_b) then p_a else p_b end; b text := case when length(p_a) >= length(p_b) then p_b else p_a end;
  la int := length(a); lb int := length(b); p int := 1;
begin
  if la < 7 or la - lb > 1 or left(a, 1) <> left(b, 1) or right(a, 1) <> right(b, 1) then return false; end if;
  while p <= lb and substr(a, p, 1) = substr(b, p, 1) loop p := p + 1; end loop;
  if substr(a, p + 1) = substr(b, case when la = lb then p + 1 else p end) then return true; end if;
  return la = lb and substr(a, p, 1) = substr(b, p + 1, 1) and substr(a, p + 1, 1) = substr(b, p, 1) and substr(a, p + 2) = substr(b, p + 2);
end $$;
create or replace function public._bac_meme(x text, y text, p_categorie text) returns boolean
language plpgsql immutable set search_path to '' as $$
declare v_prenom boolean := coalesce(p_categorie, '') ~ '^(prenom|mononyme|surnom)'; a text; b text; ma text[]; mb text[]; v_ecarts int; v_i int;
begin
  if public._bac_cle(x) = public._bac_cle(y) then return true; end if;
  a := public._bac_forme(x, v_prenom); b := public._bac_forme(y, v_prenom);
  if replace(a, ' ', '') = replace(b, ' ', '') then return true; end if;
  if v_prenom or least(length(replace(a, ' ', '')), length(replace(b, ' ', ''))) < 8
     or a ~ '[0-9]|(^| )[ivx]+( |$)' or b ~ '[0-9]|(^| )[ivx]+( |$)' then return false; end if;
  ma := string_to_array(a, ' '); mb := string_to_array(b, ' ');
  if cardinality(ma) <> cardinality(mb) then return false; end if;
  select count(*), min(i) into v_ecarts, v_i from generate_subscripts(ma, 1) i where ma[i] <> mb[i];
  return v_ecarts = 1 and public._bac_faute(ma[v_i], mb[v_i]);
end $$;
create or replace function public._bac_copies(p_manche bigint)
returns table (joueur text, cat int, texte text, auto text, refus int, refuse boolean, doublon boolean, points numeric)
language sql stable set search_path to '' as $$
  with m as (select lettre, categories, jsonb_array_length(categories) as nb from public.bac_manches where id = p_manche),
  act as (select count(*)::int as nb from public.bac_reponses where manche = p_manche),
  rep as (
    select r.joueur, g.i as cat, btrim(coalesce(r.reponses ->> g.i, '')) as texte
    from public.bac_reponses r cross join m cross join lateral generate_series(0, m.nb - 1) as g(i)
    where r.manche = p_manche),
  a as (
    select rep.joueur, rep.cat, rep.texte,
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
          exists (select 1 from b b2 where b2.cat = b.cat and b2.joueur <> b.joueur and b2.auto <> 'vide' and not b2.refuse and public._bac_meme(b2.texte, b.texte, (select m.categories -> b.cat ->> 'id' from m))) as meme
        from b)
  select c.joueur, c.cat, c.texte, c.auto, c.refus, c.refuse, (c.valide and c.meme) as doublon,
    case when not c.valide then 0::numeric when c.meme then 1::numeric else 2::numeric end as points
  from c
$$;
revoke all on function public._bac_forme(text, boolean), public._bac_faute(text, text), public._bac_meme(text, text, text) from public, anon, authenticated;
-- Points des manches déjà jouées de la dernière partie de chaque salon, avec cette règle.
select public._bac_totaux(m.id) from public.bac_manches m join public.bac_salons s on s.code = m.salon
  where m.close_le is not null and s.partie is not null and m.numero >= (s.partie ->> 'debut')::int;
commit;
