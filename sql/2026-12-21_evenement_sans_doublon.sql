-- =====================================================================================================
-- Quotidien : un événement renvoyé après une réponse perdue n'est enregistré qu'une fois.
--
-- Le problème : le navigateur envoie ses événements (essai, fin, questionnaire…) un par un depuis une file
-- d'attente. Si la requête atteint la base mais que la réponse se perd (tunnel, changement d'antenne), le
-- navigateur croit à un échec et renvoie le même événement : la base l'enregistrait deux fois. L'admin et
-- analyse/analyser_export.py écartaient déjà le doublon grâce à l'identifiant unique « u » que le jeu met dans
-- les données de chaque événement (depuis le 13/11/2026) ; la base, elle, gardait les deux lignes.
--
-- Maintenant : un index unique (participant, u) sur les événements qui portent un « u », et q_evenement insère
-- avec « on conflict do nothing ». Un renvoi répond true (le navigateur retire l'événement de sa file) sans
-- créer de ligne. Les événements sans « u » (visites, anciens clients) ne sont pas concernés.
--
-- Même signature, mêmes droits (« create or replace » les conserve). Vérifié avant application le 21/12/2026 :
-- aucun doublon (participant, u) dans la table, donc l'index se crée sans erreur.
-- Retour arrière : drop index public.evenements_participant_u; puis réexécuter l'ancienne définition
-- (la même, avec un simple « insert … values … ; » sans « on conflict »).
-- =====================================================================================================

begin;

create unique index if not exists evenements_participant_u
  on public.evenements (participant_id, (donnees->>'u'))
  where donnees ? 'u';

create or replace function public.q_evenement(p_id text, p_visite text, p_grille text, p_type text, p_donnees jsonb)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare p public.participants;
begin
  if p_type not in ('debut','essai','fin','demande_suivante','partage','questionnaire','regles','recompense','indice','entrainement','defi','minijeu') then return false; end if;
  if length(coalesce(p_donnees, '{}'::jsonb)::text) > 4000 then return false; end if;
  select * into p from public.participants where id = upper(p_id);
  if not found then return false; end if;
  if (select count(*) from public.evenements where participant_id = p.id) > 1000 then return false; end if;
  insert into public.evenements (participant_id, session_id, visite_id, grille, type, donnees)
  values (p.id, p.session_id, left(p_visite, 40), left(p_grille, 10), p_type, coalesce(p_donnees, '{}'::jsonb))
  on conflict (participant_id, (donnees->>'u')) where donnees ? 'u' do nothing;
  return true;  -- déjà reçu : true aussi, pour que le navigateur retire l'événement de sa file
end $$;

commit;
