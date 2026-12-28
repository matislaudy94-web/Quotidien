-- GRILLE DU JOUR : DIRE COMBIEN DE MOTS SONT BONS APRÈS UNE ERREUR (demande du fondateur, 28/12/2026).
-- q_essai répond en plus « bons » : le plus grand nombre de mots de l'essai qui vont ensemble (4, 3, 2 ou 1). Jamais lesquels,
-- ni de quel groupe. Le même nombre est gardé avec l'essai (parties.essais). Rien d'autre ne change : règles, erreurs, mesures.
-- À jouer après 2026-12-20_solution_apres_echec.sql ; se rejoue sans dégât ; s'arrête sans rien changer s'il ne reconnaît pas
-- la fonction en place. L'ordre avec le site est indifférent : l'ancien site ignore « bons », le nouveau s'en passe.
do $patch$
declare v record; d text;
begin
  select pg_catalog.pg_get_functiondef(p.oid) into strict d from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'q_essai';
  for v in select * from (values
    ($a$'juste', v_juste, 'presque', v_presque));$a$, $b$'juste', v_juste, 'presque', v_presque, 'bons', v_max));$b$),
    ($a$'juste', v_juste, 'presque', v_presque,
$a$, $b$'juste', v_juste, 'presque', v_presque, 'bons', v_max,
$b$)
  ) t(a, b) loop
    if position(v.b in d) > 0 then continue; end if;   -- déjà fait
    if (length(d) - length(replace(d, v.a, ''))) <> length(v.a) then raise exception 'Mots bons : texte attendu absent ou en double dans q_essai. Rejouer sql/2026-12-20_solution_apres_echec.sql, puis ce fichier.'; end if;
    d := replace(d, v.a, v.b);
  end loop;
  execute d;
end $patch$;
