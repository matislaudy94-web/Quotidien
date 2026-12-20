-- =====================================================================================================
-- Quotidien : la solution d'une grille servie par le serveur part à la FIN de la partie, réussie ou non.
--
-- Avant (sql/2026-11-14_grille_serveur.sql) : la solution n'était envoyée qu'après une réussite ; un joueur
-- qui perdait ne la voyait jamais, alors que la grille du jour ne se rejoue pas.
-- Maintenant : q_grille et q_essai renvoient « solution » dès que la partie est terminée (4 groupes trouvés
-- ou 4 erreurs). Rien d'autre ne change : avant la fin, aucune catégorie, explication ni niveau d'un groupe
-- non trouvé ne sort ; les grilles des jours suivants ne sont jamais envoyées.
--
-- Conséquence assumée : perdre volontairement sous une autre identité donne la solution du jour. Le score
-- n'était déjà pas protégé (voir le README, « Ce qui ne l'est pas ») ; le secret des jours à venir, lui, l'est.
--
-- Seules les deux fonctions ci-dessous sont remplacées (mêmes signatures, mêmes droits : « create or replace »
-- conserve les droits accordés par le fichier du 14/11/2026). Aucune table n'est modifiée.
-- Retour arrière : réexécuter les définitions de q_grille et q_essai du fichier du 14/11/2026.
-- =====================================================================================================

begin;

-- ---------- q_grille ----------
create or replace function public.q_grille(p_id text, p_grille text default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_pid     text;
  v_session text;
  v_forcee  text;
  v_gid     text;
  v_niveau  text;
  v_groupes jsonb;
  v_pub     jsonb;
  v_pa      public.parties%rowtype;
  v_rep     jsonb;
begin
  select p.id, p.session_id, p.grille_forcee into v_pid, v_session, v_forcee
    from public.participants p where p.id = upper(p_id);
  if v_pid is null then return jsonb_build_object('ok', false); end if;

  v_gid := public._gs_id_en_jeu(v_pid, v_session, v_forcee, p_grille);
  select g.niveau, g.groupes into v_niveau, v_groupes from public.grilles_serveur g where g.id = v_gid;
  if v_groupes is null then
    return jsonb_build_object('ok', true, 'serveur', false, 'id', v_gid);
  end if;

  -- Pas de partie : v_pa reste vide (tous ses champs sont null), d'où les coalesce ci-dessous.
  select * into v_pa from public.parties pa where pa.participant_id = v_pid and pa.grille_id = v_gid;
  v_pub := public._gs_publics(v_groupes);

  v_rep := jsonb_build_object(
    'ok', true, 'serveur', true, 'id', v_gid,
    'mots', public._gs_ordre(v_pid, v_gid, v_groupes),
    'partie', jsonb_build_object(
      'trouves', (select coalesce(jsonb_agg((v_pub -> t.idx) order by t.pos), '[]'::jsonb)
                    from unnest(coalesce(v_pa.trouves, '{}'::int[])) with ordinality as t(idx, pos)),
      'erreurs', coalesce(v_pa.erreurs, 0),
      'essais', coalesce(v_pa.essais, '[]'::jsonb),
      'terminee', coalesce(v_pa.terminee, false),
      'gagnee', coalesce(v_pa.gagnee, false),
      -- les indices sont rendus sans l'index de leur groupe
      'indices', (select coalesce(jsonb_agg(jsonb_build_object('mots', i.x -> 'mots') order by i.pos), '[]'::jsonb)
                    from jsonb_array_elements(coalesce(v_pa.indices, '[]'::jsonb)) with ordinality as i(x, pos))));

  if coalesce(v_pa.terminee, false) then
    -- Partie terminée, réussie ou non : le niveau et la solution partent.
    v_rep := v_rep || jsonb_build_object('niveau', v_niveau, 'solution', v_pub);
  end if;
  return v_rep;
end
$$;

-- ---------- q_essai ----------
create or replace function public.q_essai(p_id text, p_mots text[], p_grille text default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_pid     text;
  v_session text;
  v_forcee  text;
  v_gid     text;
  v_niveau  text;
  v_groupes jsonb;
  v_pub     jsonb;
  v_pa      public.parties%rowtype;
  v_tri     jsonb;
  v_somme   int;
  v_max     int;
  v_gi      int;
  v_juste   boolean;
  v_presque boolean;
  v_rep     jsonb;
begin
  select p.id, p.session_id, p.grille_forcee into v_pid, v_session, v_forcee
    from public.participants p where p.id = upper(p_id);
  if v_pid is null then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;

  v_gid := public._gs_id_en_jeu(v_pid, v_session, v_forcee, p_grille);
  select g.niveau, g.groupes into v_niveau, v_groupes from public.grilles_serveur g where g.id = v_gid;
  if v_groupes is null then return jsonb_build_object('ok', false, 'raison', 'grille'); end if;

  -- 4 mots, tous différents, tous dans la grille
  if p_mots is null or array_ndims(p_mots) is distinct from 1 or cardinality(p_mots) <> 4 then
    return jsonb_build_object('ok', false, 'raison', 'mots');
  end if;
  if (select count(distinct u.m) from unnest(p_mots) as u(m) where u.m is not null) <> 4
     or (select count(*)
           from jsonb_array_elements(v_groupes) as g(grp)
          cross join lateral jsonb_array_elements_text(g.grp -> 'mots') as w(mot)
          where w.mot = any(p_mots)) <> 4 then
    return jsonb_build_object('ok', false, 'raison', 'mots');
  end if;

  -- La partie est créée au premier essai, puis sa ligne est verrouillée : deux requêtes simultanées
  -- du même participant passent l'une après l'autre.
  insert into public.parties (participant_id, grille_id) values (v_pid, v_gid)
    on conflict (participant_id, grille_id) do nothing;
  select * into v_pa from public.parties pa
   where pa.participant_id = v_pid and pa.grille_id = v_gid for update;

  if v_pa.terminee then return jsonb_build_object('ok', false, 'raison', 'terminee'); end if;

  -- Essai déjà tenté (même ensemble de mots) : il ne coûte rien.
  v_tri := to_jsonb(array(select u.m from unnest(p_mots) as u(m) order by u.m collate "C"));
  if exists (select 1 from jsonb_array_elements(v_pa.essais) as e(x) where (e.x -> 'mots') = v_tri) then
    return jsonb_build_object('ok', true, 'deja', true);
  end if;

  -- Garde-fou de volume (une partie normale compte au plus 7 essais).
  if jsonb_array_length(v_pa.essais) >= 60 then return jsonb_build_object('ok', false, 'raison', 'limite'); end if;

  -- Pour chaque groupe NON trouvé : combien des 4 mots lui appartiennent.
  select coalesce(sum(c.n), 0)::int, coalesce(max(c.n), 0)::int, min(c.idx) filter (where c.n = 4)
    into v_somme, v_max, v_gi
    from (
      select (g.ord - 1)::int as idx,
             (select count(*) from jsonb_array_elements_text(g.grp -> 'mots') as w(mot) where w.mot = any(p_mots))::int as n
        from jsonb_array_elements(v_groupes) with ordinality as g(grp, ord)
       where not ((g.ord - 1)::int = any(v_pa.trouves))
    ) c;
  -- Un des mots appartient à un groupe déjà trouvé.
  if v_somme <> 4 then return jsonb_build_object('ok', false, 'raison', 'mots'); end if;

  v_juste := (v_max = 4);
  v_presque := (v_max = 3);
  v_pa.essais := v_pa.essais || jsonb_build_array(jsonb_build_object('mots', v_tri, 'juste', v_juste, 'presque', v_presque));
  if v_juste then
    v_pa.trouves := v_pa.trouves || v_gi;
    if cardinality(v_pa.trouves) >= 4 then v_pa.terminee := true; v_pa.gagnee := true; end if;
  else
    v_pa.erreurs := v_pa.erreurs + 1;
    if v_pa.erreurs >= 4 then v_pa.terminee := true; v_pa.gagnee := false; end if;
  end if;
  if v_pa.terminee then v_pa.fin := now(); end if;

  update public.parties pa
     set trouves = v_pa.trouves, essais = v_pa.essais, erreurs = v_pa.erreurs,
         terminee = v_pa.terminee, gagnee = v_pa.gagnee, fin = v_pa.fin
   where pa.participant_id = v_pid and pa.grille_id = v_gid;

  v_pub := public._gs_publics(v_groupes);
  v_rep := jsonb_build_object('ok', true, 'juste', v_juste, 'presque', v_presque,
                              'erreurs', v_pa.erreurs, 'terminee', v_pa.terminee, 'gagnee', v_pa.gagnee);
  if v_juste then
    v_rep := v_rep || jsonb_build_object('groupe', v_pub -> v_gi);
  end if;
  if v_pa.terminee then
    -- Partie terminée, réussie ou non : le niveau et la solution partent.
    v_rep := v_rep || jsonb_build_object('niveau', v_niveau, 'solution', v_pub);
  end if;
  return v_rep;
end
$$;

commit;
