-- PETITS CHEVAUX, BATAILLE, MINI-TOURNOI D'ÉCHECS : LANCER SANS L'HÔTE PARTI (29/12/2026).
-- Seul l'hôte lançait : s'il fermait l'application avant, les autres attendaient sans fin.
-- Quand l'hôte n'est plus là (pas de nouvelles depuis 12 secondes), le premier arrivé parmi les présents peut lancer : la
-- première partie des petits chevaux et de la bataille (ensuite, « Rejouer » suffit), chaque tournoi aux échecs. Il ne fait
-- que lancer : supprimer une partie ou terminer un tournoi reste à l'hôte. Rien n'est écrit : l'hôte retrouve son rôle dès
-- qu'il revient, et son lancement est accepté même si son téléphone vient à peine de se rallumer.
-- Les vues disent qui peut lancer : « lance », pour chaque membre.
-- À jouer après 2026-12-24_revanche_acceptee.sql et les fichiers de ces trois jeux (rejouer l'un d'eux impose de rejouer
-- celui-ci). Les fonctions en place sont modifiées par morceaux ; peut être rejoué sans dégât.
begin;
create or replace function public._salon_lanceur(p_jeu text, p_code text) returns text
language plpgsql stable set search_path to '' as $$
declare v_hote text; v_j text;
begin
  case p_jeu
    when 'chevaux' then
      select hote into v_hote from public.chevaux_salons where code = p_code;
      select joueur into v_j from public.chevaux_membres where salon = p_code and vu_le > now() - interval '12 seconds' order by (joueur = v_hote) desc, rejoint_le, pseudo limit 1;
    when 'bataille' then
      select hote into v_hote from public.bt_salons where code = p_code;
      select joueur into v_j from public.bt_membres where salon = p_code and vu_le > now() - interval '12 seconds' order by (joueur = v_hote) desc, siege limit 1;
    when 'echecs' then
      select hote into v_hote from public.echecs_salons where code = p_code;
      select joueur into v_j from public.echecs_membres where salon = p_code and vu_le > now() - interval '12 seconds' order by (joueur = v_hote) desc, rejoint_le, pseudo limit 1;
  end case;
  return coalesce(v_j, v_hote);
end $$;
revoke all on function public._salon_lanceur(text, text) from public, anon, authenticated;
do $patch$
declare v text[]; d text; n int;
begin
  -- fonction, texte en place (attendu une seule fois), texte neuf
  foreach v slice 1 in array array[
    ['public._ch_vue_sans_rv(text, text)', '''hote'', m.joueur = s.hote, ', '''hote'', m.joueur = s.hote, ''lance'', m.joueur = public._salon_lanceur(''chevaux'', s.code), '],
    ['public._ch_relancer(text, text, integer, integer, jsonb)', 'if s.hote <> v_j then', 'if s.hote <> v_j and (s.partie > 0 or public._salon_lanceur(''chevaux'', s.code) <> v_j) then'],
    ['public._bt_vue_sans_rv(text, text)', '''hote'', m.siege = 0, ', '''hote'', m.siege = 0, ''lance'', m.joueur = public._salon_lanceur(''bataille'', s.code), '],
    ['public._bt_relancer(text, text, integer)', 'if s.partie = 0 and s.hote <> v_j then', 'if s.partie = 0 and s.hote <> v_j and public._salon_lanceur(''bataille'', s.code) <> v_j then'],
    ['public._ec_vue_sans_rv(text, text, bigint)', '''hote'', m.joueur = s.hote, ', '''hote'', m.joueur = s.hote, ''lance'', m.joueur = public._salon_lanceur(''echecs'', s.code), '],
    ['public.ec_lancer(text, text)', 'if s.hote <> v_j then', 'if s.hote <> v_j and public._salon_lanceur(''echecs'', s.code) <> v_j then']]
  loop
    d := pg_get_functiondef(v[1]::regprocedure);
    if position(v[3] in d) = 0 then
      n := (length(d) - length(replace(d, v[2], ''))) / length(v[2]);
      if n <> 1 then raise exception '% : passage attendu une fois, trouvé % fois', v[1], n; end if;
      execute replace(d, v[2], v[3]);
    end if;
  end loop;
end $patch$;
commit;
