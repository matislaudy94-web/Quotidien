-- COUP DE CRAYON : LE NOMBRE DE MANCHES AU CHOIX, DE 1 À 10 (demande du fondateur, 28/12/2026).
-- Une manche : chacun dessine une fois. Avant, on ne pouvait choisir qu'une ou deux. Rien d'autre ne change : les salons et
-- les parties en cours gardent leur réglage. À jouer après 2026-12-26_coup_de_crayon.sql ; peut être rejoué sans dégât.
alter table public.cr_salons drop constraint if exists cr_salons_nb_tours_check;
alter table public.cr_salons add constraint cr_salons_nb_tours_check check (nb_tours between 1 and 10);
