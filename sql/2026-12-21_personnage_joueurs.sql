-- Quotidien — le personnage de chaque joueur, visible par les autres dans les salons et les groupes (21/12/2026).
--
-- Jusqu'ici le personnage (avatar.js) restait dans le navigateur : les autres joueurs d'un salon du petit bac ou
-- d'un groupe du Défi ne voyaient que le pseudo et la présence (« en_ligne » : vu sur l'écran du salon ou du groupe
-- depuis moins de 12 secondes). Ce fichier ajoute le personnage :
--   1. une colonne « avatar » (jsonb, vide par défaut) dans bac_membres et defi_membres ;
--   2. perso_avatar(p_joueur, p_avatar) : le navigateur y envoie la description de son personnage ; elle est recopiée
--      dans tous les salons et groupes dont ce joueur est membre. Seul le joueur peut changer la sienne : il faut
--      son identifiant, que les autres ne reçoivent jamais ;
--   3. b_etat et g_etat renvoient « avatar » pour chaque membre, à côté de « pseudo » et « en_ligne ». Rien d'autre
--      ne change dans ces deux fonctions (b_etat remplace celle de sql/2026-12-21_petit_bac.sql ; g_etat celle qui
--      était dans la base, dont le texte n'était pas dans ce dossier).
--
-- Podium de fin de partie du petit bac (même jour) : à points égaux, le plus rapide passe devant.
--   4. b_repondre ne change « maj_le » (bac_reponses) que si la copie change : c'est l'heure de la dernière réponse écrite ;
--   5. b_etat renvoie « temps » pour chaque joueur du classement (secondes mises à écrire ses réponses, toutes manches
--      de la partie) et classe par points, puis par temps. Aucune colonne nouvelle pour cela.
--
-- Ce qui est gardé : seulement les 11 choix du catalogue (espèce, peau, coiffure, couleur des cheveux, yeux, bouche,
-- lunettes, chapeau, costume, tenue, fond), chacun un identifiant court en minuscules. Tout le reste est écarté
-- (_avatar_propre) : aucun texte libre n'est enregistré. Le navigateur qui dessine le personnage d'un autre joueur
-- revérifie chaque identifiant dans son catalogue (AV.normaliser) : une valeur inconnue devient le choix par défaut.
-- Le serveur ne vérifie pas le niveau du joueur : un objet de niveau (couronne…) peut être envoyé sans l'avoir gagné.
--
-- Compatibilité : les fonctions existantes gardent leurs paramètres. Un navigateur resté sur l'ancienne version du
-- jeu ignore la clé « avatar » ; la nouvelle version, devant une base sans ce fichier, n'appelle pas perso_avatar
-- (elle attend de voir la clé « avatar » dans b_etat / g_etat) et montre l'initiale du pseudo à la place.
-- À appliquer après sql/2026-12-21_petit_bac.sql et sql/2026-12-21_amis_petits_chevaux.sql (perso_avatar écrit dans leurs tables). S'il est rejoué, rejouer ensuite sql/2026-12-22_petit_bac_prets.sql, qui
-- ajoute « pret » à b_etat (sans lui, plus aucune partie de petit bac ne démarre).
-- Retour arrière : réappliquer b_etat et b_repondre de sql/2026-12-21_petit_bac.sql, retirer « 'avatar', x.avatar » de g_etat,
-- supprimer perso_avatar et _avatar_propre, puis les deux colonnes « avatar ».
-- Reproduit à l'identique par tests/serveur_test.js.

begin;

alter table public.bac_membres add column if not exists avatar jsonb;
alter table public.defi_membres add column if not exists avatar jsonb;
-- perso_avatar cherche les lignes d'un joueur sans connaître ses salons.
create index if not exists bac_membres_joueur on public.bac_membres (joueur);
create index if not exists defi_membres_joueur on public.defi_membres (joueur);

-- Ne garde que les choix connus : 11 clés au plus, valeurs de 1 à 24 caractères (minuscules, chiffres, tiret, souligné).
-- Renvoie null si rien n'est utilisable (pas un objet, description trop longue, aucune clé connue).
create or replace function public._avatar_propre(p jsonb) returns jsonb
language sql immutable set search_path to '' as $$
  select case when p is null or jsonb_typeof(p) <> 'object' or length(p::text) > 1000 then null else
    (select jsonb_object_agg(e.k, e.v) from jsonb_each_text(p) as e(k, v)
      where e.k = any (array['espece', 'tuile', 'coiffure', 'cheveux', 'yeux', 'bouche', 'lunettes', 'chapeau', 'costume', 'tenue', 'fond'])
        and e.v ~ '^[a-z0-9_-]{1,24}$') end
$$;

create or replace function public.perso_avatar(p_joueur text, p_avatar jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_a jsonb := public._avatar_propre(p_avatar); v_salons int; v_groupes int; v_chevaux int; v_amis int;
begin
  if length(v_j) < 6 then return jsonb_build_object('ok', false, 'raison', 'joueur'); end if;
  if v_a is null then return jsonb_build_object('ok', false, 'raison', 'avatar'); end if;
  update public.bac_membres set avatar = v_a where joueur = v_j and avatar is distinct from v_a;
  get diagnostics v_salons = row_count;
  update public.defi_membres set avatar = v_a where joueur = v_j and avatar is distinct from v_a;
  get diagnostics v_groupes = row_count;
  -- Depuis le 22/12/2026 : salons de petits chevaux et liste d'amis (colonnes ajoutées par sql/2026-12-21_amis_petits_chevaux.sql).
  update public.chevaux_membres set avatar = v_a where joueur = v_j and avatar is distinct from v_a;
  get diagnostics v_chevaux = row_count;
  update public.amis_profils set avatar = v_a where joueur = v_j and avatar is distinct from v_a;
  get diagnostics v_amis = row_count;
  return jsonb_build_object('ok', true, 'salons', v_salons, 'groupes', v_groupes, 'chevaux', v_chevaux, 'amis', v_amis);
end $$;

-- ---------- Petit bac : le temps de chaque joueur, pour départager les égalités au podium ----------
-- b_repondre : identique à sql/2026-12-21_petit_bac.sql, sauf « maj_le », qui ne bouge plus quand la copie renvoyée est
-- la même (chaque téléphone renvoie sa copie à la fin de la manche : sans cela tout le monde aurait le même temps).
create or replace function public.b_repondre(p_code text, p_joueur text, p_numero int, p_reponses jsonb, p_stop boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.bac_manches; v_moi public.bac_membres; v_j text := left(coalesce(p_joueur, ''), 24); v_phase text; v_nb int; v_rep jsonb; v_stop boolean := false;
begin
  select * into m from public.bac_manches where salon = upper(btrim(coalesce(p_code, ''))) and numero = p_numero for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  select * into v_moi from public.bac_membres where salon = m.salon and joueur = v_j;
  if not found then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if v_moi.rejoint_le > m.lancee_le then return jsonb_build_object('ok', false, 'raison', 'arrive_apres'); end if;
  v_phase := public._bac_phase(m.id);
  if v_phase = 'compte_a_rebours' then return jsonb_build_object('ok', false, 'raison', 'pas_encore'); end if;
  if v_phase not in ('jeu', 'collecte') then return jsonb_build_object('ok', false, 'raison', 'trop_tard'); end if;
  v_nb := jsonb_array_length(m.categories);
  select coalesce(jsonb_agg(left(btrim(regexp_replace(coalesce(case when jsonb_typeof(p_reponses) = 'array' then p_reponses ->> g.i end, ''), '[[:cntrl:]<>]', '', 'g')), 40) order by g.i), '[]'::jsonb)
    into v_rep from generate_series(0, v_nb - 1) as g(i);
  -- maj_le = dernière MODIFICATION de la copie : un renvoi identique (l'envoi final de la collecte) ne la change pas.
  insert into public.bac_reponses as br (manche, joueur, reponses) values (m.id, v_j, v_rep)
  on conflict (manche, joueur) do update set reponses = excluded.reponses,
    maj_le = case when br.reponses is distinct from excluded.reponses then now() else br.maj_le end;
  if coalesce(p_stop, false) and v_phase = 'jeu' and m.stop_par is null
     and not exists (select 1 from jsonb_array_elements_text(v_rep) x where not public._bac_commence(x, m.lettre)) then
    update public.bac_manches set stop_par = v_j, fin_le = least(fin_le, now() + interval '3 seconds') where id = m.id returning * into m;
    v_stop := true;
  end if;
  return jsonb_build_object('ok', true, 'stop', v_stop, 'fin_le', m.fin_le);
end $$;

-- b_etat : identique à sql/2026-12-21_petit_bac.sql, plus « avatar » dans chaque membre et « temps » dans le classement.
create or replace function public.b_etat(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.bac_salons; m public.bac_manches; v_moi public.bac_membres; v_j text := left(coalesce(p_joueur, ''), 24);
  v_phase text; v_manche jsonb := null; v_participe boolean; v_copies jsonb; v_debut int := 1; v_nb int := 0; v_suite boolean := false;
begin
  select * into s from public.bac_salons where code = upper(btrim(coalesce(p_code, '')));
  if not found then return jsonb_build_object('existe', false); end if;
  update public.bac_membres set vu_le = now() where salon = s.code and joueur = v_j returning * into v_moi;
  if s.partie is not null then v_debut := (s.partie ->> 'debut')::int; v_nb := (s.partie ->> 'nb')::int; end if;
  select * into m from public.bac_manches where salon = s.code order by numero desc limit 1;
  if m.id is not null then
    v_phase := public._bac_phase(m.id);
    if v_phase = 'a_clore' then
      perform public._bac_cloturer(m.id);
      select * into m from public.bac_manches where id = m.id;
      v_phase := 'terminee';
    end if;
    -- La partie continue : la manche suivante part toute seule 30 secondes après les résultats, dès que 2 joueurs sont
    -- en ligne. Au bout de 10 minutes sans manche, la partie est abandonnée (elle est rendue comme « finie »).
    v_suite := v_phase = 'terminee' and s.partie is not null and m.numero >= v_debut and m.numero < v_debut + v_nb - 1
      and m.close_le > now() - interval '10 minutes';
    if v_suite and v_moi.joueur is not null and now() >= m.close_le + interval '30 seconds'
       and (select count(*) from public.bac_membres where salon = s.code and vu_le > now() - interval '12 seconds') >= 2 then
      perform 1 from public.bac_salons where code = s.code for update;
      if not exists (select 1 from public.bac_manches where salon = s.code and numero > m.numero) then
        perform public._bac_nouvelle_manche(s.code, s.partie -> 'categories', s.partie ->> 'lettres', (s.partie ->> 'duree')::int);
      end if;
      select * into m from public.bac_manches where salon = s.code order by numero desc limit 1;
      v_phase := public._bac_phase(m.id); v_suite := false;
    end if;
    v_participe := v_moi.joueur is not null and v_moi.rejoint_le <= m.lancee_le;
    v_manche := jsonb_build_object('numero', m.numero, 'phase', v_phase, 'demarre_le', m.demarre_le, 'fin_le', m.fin_le, 'duree_s', m.duree_s,
      'je_participe', v_participe, 'nb_categories', jsonb_array_length(m.categories), 'lettre', m.lettre);
    if v_phase <> 'compte_a_rebours' then
      v_manche := v_manche || jsonb_build_object('categories', m.categories,
        'stop_par', (select pseudo from public.bac_membres where salon = s.code and joueur = m.stop_par),
        'mes_reponses', (select reponses from public.bac_reponses where manche = m.id and joueur = v_j),
        'copies_rendues', (select count(*)::int from public.bac_reponses where manche = m.id));
    end if;
    if v_phase = 'terminee' then
      -- Résultats : toutes les copies, avec les noms. « touche » : j'ai touché cette réponse (contestée ou accordée).
      select coalesce(jsonb_agg(jsonb_build_object('pseudo', mb.pseudo, 'moi', mb.joueur = v_j, 'total', x.total,
          'reponses', x.reponses) order by mb.rejoint_le, mb.pseudo), '[]'::jsonb)
        into v_copies
      from public.bac_reponses r
      join public.bac_membres mb on mb.salon = s.code and mb.joueur = r.joueur
      join lateral (
        select trim_scale(sum(c.points)) as total, jsonb_agg(jsonb_build_object('texte', c.texte, 'auto', c.auto, 'refus', c.refus, 'refuse', c.refuse,
            'doublon', c.doublon, 'points', c.points, 'jeton', public._bac_jeton(m.id, c.joueur, c.cat),
            'touche', exists (select 1 from public.bac_votes v where v.manche = m.id and v.votant = v_j and v.cible = c.joueur and v.categorie = c.cat)) order by c.cat) as reponses
        from public._bac_copies(m.id) c where c.joueur = r.joueur) x on true
      where r.manche = m.id;
      v_manche := v_manche || jsonb_build_object('copies', v_copies,
        'contestable', m.close_le > now() - interval '10 minutes' and exists (select 1 from public.bac_reponses where manche = m.id and joueur = v_j),
        'suite_le', case when v_suite then m.close_le + interval '30 seconds' end);
    end if;
  end if;
  return jsonb_build_object('existe', true, 'code', s.code, 'nom', s.nom, 'ouvert', s.expire_le > now(), 'max_membres', s.max_membres,
    'maintenant', now(), 'membre', v_moi.joueur is not null, 'hote', s.hote = v_j,
    'reglages', jsonb_build_object('themes', s.themes, 'duree', s.duree_s, 'manches', s.nb_manches),
    'partie', case when s.partie is null or m.id is null or m.numero < v_debut then null else jsonb_build_object('nb', v_nb, 'manche', m.numero - v_debut + 1,
      'finie', v_phase = 'terminee' and not v_suite) end,
    'membres', (select coalesce(jsonb_agg(jsonb_build_object('pseudo', pseudo, 'hote', joueur = s.hote, 'moi', joueur = v_j,
        'en_ligne', vu_le > now() - interval '12 seconds', 'avatar', avatar) order by rejoint_le, pseudo), '[]'::jsonb) from public.bac_membres where salon = s.code),
    'manche', v_manche,
    'manches_jouees', (select count(*)::int from public.bac_manches where salon = s.code and close_le is not null and numero >= v_debut),
    'lettres_jouees', coalesce((select string_agg(lettre, '' order by numero) from public.bac_manches where salon = s.code), ''),
    -- Classement de la partie. « temps » : secondes mises à écrire ses réponses, de l'apparition de la lettre à la dernière
    -- modification de sa copie (au plus la durée de la manche), toutes manches comprises. À points égaux, le plus rapide
    -- passe devant ; un joueur qui n'a joué aucune manche reste derrière.
    'general', (select coalesce(jsonb_agg(jsonb_build_object('pseudo', g.pseudo, 'moi', g.moi, 'points', g.points, 'manches', g.manches, 'victoires', g.victoires, 'temps', g.temps)
        order by g.points desc, (g.manches = 0), g.temps, g.victoires desc, g.pseudo), '[]'::jsonb)
      from (select mb.pseudo, mb.joueur = v_j as moi, trim_scale(coalesce(sum(t.total), 0)) as points, count(t.total)::int as manches,
              (count(*) filter (where t.total > 0 and t.total = t.max_total))::int as victoires,
              round(coalesce(sum(t.secondes), 0)::numeric, 1) as temps
            from public.bac_membres mb
            left join lateral (
              select r.total, (select max(r2.total) from public.bac_reponses r2 where r2.manche = r.manche) as max_total,
                greatest(0, least(extract(epoch from (r.maj_le - mm.demarre_le)), extract(epoch from (mm.fin_le - mm.demarre_le)))) as secondes
              from public.bac_reponses r join public.bac_manches mm on mm.id = r.manche
              where mm.salon = s.code and mm.close_le is not null and mm.numero >= v_debut and r.joueur = mb.joueur) t on true
            where mb.salon = s.code group by mb.pseudo, mb.joueur) g));
end $$;

-- g_etat : identique à la fonction en place dans la base le 21/12/2026, plus « avatar » dans chaque membre.
create or replace function public.g_etat(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare g public.defi_groupes; m public.defi_manches; v_joueur text := left(p_joueur, 24); v_membre boolean; v_statut text; v_rejoint timestamptz;
begin
  select * into g from public.defi_groupes where code = upper(btrim(p_code));
  if not found then return jsonb_build_object('existe', false); end if;
  update public.defi_membres set vu_le = now() where groupe = g.code and joueur = v_joueur returning rejoint_le into v_rejoint;
  v_membre := v_rejoint is not null;
  select * into m from public.defi_manches where groupe = g.code order by numero desc limit 1;
  v_statut := case when m.id is null then null else public._g_statut(m.id) end;
  return jsonb_build_object('existe', true, 'code', g.code, 'nom', g.nom, 'ouvert', g.expire_le > now(), 'max_membres', g.max_membres,
    'maintenant', now(), 'membre', v_membre, 'hote', g.hote = v_joueur,
    'membres', (select coalesce(jsonb_agg(jsonb_build_object('pseudo', x.pseudo, 'hote', x.joueur = g.hote, 'moi', x.joueur = v_joueur,
                  'en_ligne', x.vu_le > now() - interval '12 seconds', 'avatar', x.avatar) order by x.rejoint_le), '[]'::jsonb) from public.defi_membres x where x.groupe = g.code),
    'manche', case when m.id is null then null else jsonb_build_object('numero', m.numero, 'demarre_le', m.demarre_le, 'statut', v_statut,
        'cloturable', public._g_cloturable(m.id),
        'je_participe', v_membre and v_rejoint <= m.lancee_le,
        'mon_resultat', (select jsonb_build_object('paliers', r.paliers, 'temps_ms', r.temps_ms, 'termine', r.termine_le is not null) from public.defi_resultats r where r.manche = m.id and r.joueur = v_joueur),
        'resultats', (select coalesce(jsonb_agg(jsonb_build_object('pseudo', mb.pseudo, 'moi', r.joueur = v_joueur, 'paliers', r.paliers, 'temps_ms', r.temps_ms,
                       'termine', r.termine_le is not null)), '[]'::jsonb)
                      from public.defi_resultats r join public.defi_membres mb on mb.groupe = g.code and mb.joueur = r.joueur where r.manche = m.id)) end,
    'general', (select coalesce(jsonb_agg(jsonb_build_object('pseudo', t.pseudo, 'moi', t.joueur = v_joueur, 'points', t.points, 'manches', t.manches, 'victoires', t.victoires, 'paliers', t.paliers) order by t.points desc, t.victoires desc, t.paliers desc, t.pseudo), '[]'::jsonb)
      from (select mb.joueur, mb.pseudo, coalesce(sum(c.pts), 0) as points, count(c.manche) as manches, count(*) filter (where c.rang = 1) as victoires, coalesce(sum(c.paliers), 0) as paliers
            from public.defi_membres mb
            left join (select r.manche, r.joueur, r.paliers,
                         rank() over (partition by r.manche order by r.paliers desc, r.temps_ms asc) as rang,
                         count(*) over (partition by r.manche) - rank() over (partition by r.manche order by r.paliers desc, r.temps_ms asc) + 1 as pts
                       from public.defi_resultats r join public.defi_manches mm on mm.id = r.manche
                       where mm.groupe = g.code and r.termine_le is not null and public._g_statut(mm.id) = 'terminee') c on c.joueur = mb.joueur
            where mb.groupe = g.code group by mb.joueur, mb.pseudo) t),
    'manches_jouees', (select count(*) from public.defi_manches where groupe = g.code and public._g_statut(id) = 'terminee'));
end $$;

-- ---------- Droits : perso_avatar est appelable avec la clé publique, _avatar_propre ne l'est pas ----------
-- (b_etat et g_etat gardent les droits qu'elles avaient : « create or replace » ne les change pas.)
revoke all on function public._avatar_propre(jsonb) from public, anon, authenticated;
revoke all on function public.perso_avatar(text, jsonb) from public, authenticated;
grant execute on function public.perso_avatar(text, jsonb) to anon;

commit;
