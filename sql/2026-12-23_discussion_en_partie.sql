-- Quotidien — discussion pendant une partie entre amis (23/12/2026).
--
-- Pendant une partie lancée entre amis, la bulle « 💬 » ouvre la conversation des joueurs par-dessus le
-- jeu, sans le quitter. La page sait déjà de quelle conversation il s'agit quand la partie a été créée ou ouverte
-- depuis cet appareil ; sinon (invitation acceptée depuis le bandeau, code tapé, page rechargée) elle le demande ici.
--
-- m_de_partie : la conversation où la carte de ce salon a été posée (m_partie) ET dont le joueur est membre ; la plus
-- récente s'il y en a plusieurs ; id null s'il n'y en a pas. Elle ne lit que les conversations du joueur, n'écrit rien,
-- ne marque rien comme lu et ne renvoie qu'un numéro de conversation : aucun message, aucun identifiant.
--
-- Appliqué à la base le 24/12/2026 (migration « discussion_en_partie »).
-- UNIQUEMENT DES AJOUTS : un index et une fonction. Aucune table ni fonction existante n'est modifiée.
-- À jouer après sql/2026-12-22_conversations.sql. Peut être rejoué.
-- Retour arrière : drop function public.m_de_partie(text, text, text); drop index public.conv_messages_partie;
-- Devant une base sans ce fichier, la page continue de marcher : la bulle n'apparaît alors que chez celui qui a créé la
-- partie ou l'a ouverte depuis la conversation.
-- Reproduit par tests/serveur_test.js ; vérifié par tests/test_discussion_sql.js.

begin;

create index if not exists conv_messages_partie on public.conv_messages (jeu, code) where genre = 'partie';

create or replace function public.m_de_partie(p_joueur text, p_jeu text, p_code text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('ok', true, 'id', (
    select x.conversation from public.conv_messages x
    join public.conv_membres m on m.conversation = x.conversation and m.joueur = left(coalesce(p_joueur, ''), 24)
    where x.genre = 'partie' and x.jeu = p_jeu and x.code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'))
    order by x.id desc limit 1))
$$;

revoke all on function public.m_de_partie(text, text, text) from public, authenticated;
grant execute on function public.m_de_partie(text, text, text) to anon;

commit;
