-- PETIT BAC : LA PARTIE NE DÉPEND PLUS D'UNE SEULE PERSONNE (29/12/2026).
-- Seul le téléphone de l'hôte lance une partie. S'il quittait l'application pour de bon, « Rejouer » attendait sans fin.
-- Quand l'hôte n'est plus là (pas de nouvelles depuis 12 secondes), le premier arrivé parmi les présents tient son rôle :
-- lancer, choisir le nombre de manches et la durée. Rien n'est écrit : l'hôte retrouve son rôle dès qu'il revient,
-- et ses gestes sont acceptés même si son téléphone vient à peine de se rallumer.
-- À jouer après 2026-12-22_petit_bac_prets.sql. Les fonctions en place sont modifiées par morceaux ; peut être rejoué sans dégât.
begin;
create or replace function public._bac_hote(p_code text) returns text
language sql stable set search_path to '' as $$
  select coalesce((select m.joueur from public.bac_membres m where m.salon = s.code and m.vu_le > now() - interval '12 seconds'
      order by (m.joueur = s.hote) desc, m.rejoint_le, m.pseudo limit 1), s.hote)
  from public.bac_salons s where s.code = p_code
$$;
revoke all on function public._bac_hote(text) from public, anon, authenticated;
do $patch$
declare v text[]; d text; n int;
begin
  -- fonction, texte en place, texte neuf, nombre de fois attendu
  foreach v slice 1 in array array[
    ['public.b_etat(text, text)', '''hote'', s.hote = v_j', '''hote'', public._bac_hote(s.code) = v_j', '1'],
    ['public.b_etat(text, text)', '''hote'', joueur = s.hote', '''hote'', joueur = public._bac_hote(s.code)', '1'],
    ['public.b_lancer(text, text, jsonb, text, integer)', 'if s.hote <> v_j then', 'if s.hote <> v_j and public._bac_hote(s.code) <> v_j then', '1'],
    ['public.b_reglages(text, text, text, boolean, integer, integer)', 'if s.hote <> v_j then', 'if s.hote <> v_j and public._bac_hote(s.code) <> v_j then', '2']]
  loop
    d := pg_get_functiondef(v[1]::regprocedure);
    if position(v[3] in d) = 0 then
      n := (length(d) - length(replace(d, v[2], ''))) / length(v[2]);
      if n <> v[4]::int then raise exception '% : passage attendu % fois, trouvé % fois', v[1], v[4], n; end if;
      execute replace(d, v[2], v[3]);
    end if;
  end loop;
end $patch$;
commit;
