-- Où ça ? : la Crimée fait partie de l'Ukraine (la source, Natural Earth, la range en Russie).
-- Déplace ce seul morceau du contour de la Russie (643) vers celui de l'Ukraine (804), comme dans planispheres/pays.json.
-- À jouer après sql/2026-12-28_ou_ca.sql et le chargement des lieux. Rejouable : la deuxième fois, ne change rien.
do $$
declare v jsonb; n int;
begin
  select jsonb_agg(m), count(*) into v, n from public.ou_lieux l, jsonb_array_elements(l.contour) m
    where l.code = '643' and (select bool_and(case when e.o % 2 = 1 then e.x::text::float8 between 32 and 37 else e.x::text::float8 between 44 and 46.6 end) from jsonb_array_elements(m) with ordinality e(x, o));
  if n = 0 then return; end if;
  if n <> 1 or (select count(*) from public.ou_lieux where code = '804') <> 1 or (select count(*) from public.ou_lieux where code = '643') <> 1 then raise exception 'Crimée : la liste des lieux n''est pas celle attendue, rien n''est changé.'; end if;
  update public.ou_lieux set contour = contour || v where code = '804';
  update public.ou_lieux set contour = (select jsonb_agg(m order by o) from jsonb_array_elements(contour) with ordinality t(m, o) where m <> v -> 0) where code = '643';
end $$;
