-- Quotidien — jeu « Quiz éclair », seul, chacun pour soi ou en équipes (27/12/2026).
--
-- À chaque manche, un thème s'affiche. Chacun se donne en secret une note de 1 à 10, puis reçoit la question de ce niveau.
-- De 1 à 5, quatre réponses au choix ; à partir de 6, il faut l'écrire. Bonne réponse : autant de points que la note, et un
-- de plus au plus rapide de ceux qui ont trouvé (à plusieurs). À note égale, le plus rapide marque donc toujours le plus.
-- Une manche sur quatre est « au plus près » : la même question de nombre pour tous, 5 points au plus proche, 10 si c'est
-- exact (seul : 5 points à moins de 20 %). La dernière manche compte double.
--
-- SECRETS. La bonne réponse, l'explication et la source ne partent qu'une fois la manche finie ; les quatre propositions,
-- sans dire laquelle est bonne ; la question d'un autre niveau, jamais avant la fin.
-- La réponse d'un autre joueur n'est montrée qu'à la fin de la manche ; celles des équipiers, à leur équipe seulement.
-- LES QUESTIONS NE SONT PAS ICI : le dépôt est public. Les tables sont créées vides ; la banque est dans le dépôt privé
-- quotidien-contenu (quiz_eclair/), avec le fichier qui la charge et la source de chaque réponse. Sans elle, rien ne part.
--
-- « Camp » : ce qui joue et marque. Chacun pour soi, c'est un joueur (son siège) ; en équipes, une équipe (0 à 3). Dans une
-- équipe, chacun propose ; un porte-parole, qui change à chaque manche, valide. Sans validation à la fin du temps, la
-- proposition la plus donnée compte.
-- Phases (qz_salons.phase) : attente → [note → question → resultat] … → fin ; une manche « au plus près » saute la note.
-- Pas de tâche planifiée : le premier appel après l'heure dite fait avancer d'une phase (_qz_avancer). Seul, il n'y a de
-- chrono que pour répondre : une partie quittée se reprend plus tard.
-- « pas » : numéro qui change à chaque phase ; un envoi fait sur un écran périmé est écarté.
--
-- Fonctions communes à tous les jeux : ce fichier AJOUTE « quiz » à la version en place, après avoir vérifié qu'il la
-- reconnaît (sinon il s'arrête sans rien changer). À passer après sql/2026-12-27_premier_joueur.sql. Se rejoue tel quel.
-- Retour arrière : supprimer les lignes « quiz » de conv_messages, amis_invitations et revanches, rejouer
-- sql/2026-12-25_faux_semblant.sql et les fichiers suivants sauf celui-ci, puis supprimer qz_*, _qz_*, a_quiz* et les tables.

begin;

-- ---------- La banque ----------
create table if not exists public.qz_themes (
  id int primary key,
  famille text not null check (famille in ('scolaire', 'science', 'culture', 'actu', 'loisir', 'mature', 'improbable')),
  titre text not null check (length(titre) between 2 and 40),
  ico text not null default '❓',
  actif boolean not null default true
);
create table if not exists public.qz_questions (   -- dix par thème, de la plus facile (1) à la plus difficile (10)
  id int primary key,
  theme int not null references public.qz_themes(id) on delete cascade,
  niveau int not null check (niveau between 1 and 10),
  question text not null check (length(question) between 8 and 220),
  reponse text not null check (length(reponse) between 1 and 60),
  autres text[] not null default '{}',             -- réponses acceptées aussi
  fausses text[] not null check (cardinality(fausses) = 3),
  explication text not null default '',
  source text not null check (length(source) > 2), -- pas de question sans source
  lien text not null default '',
  actif boolean not null default true,
  posee int not null default 0, reussie int not null default 0,   -- pour corriger les niveaux
  unique (theme, niveau)
);
create table if not exists public.qz_nombres (     -- les manches « au plus près »
  id int primary key,
  famille text not null check (famille in ('scolaire', 'science', 'culture', 'actu', 'loisir', 'mature', 'improbable')),
  ico text not null default '🎯',
  question text not null check (length(question) between 8 and 220),
  valeur bigint not null check (valeur > 0),
  unite text not null default '',
  explication text not null default '',
  source text not null check (length(source) > 2),
  lien text not null default '',
  actif boolean not null default true
);

-- Les 195 pays : les 193 membres de l'ONU, le Vatican et la Palestine. Rien de secret ici : le serveur tire au sort. Le
-- numéro est aussi le nom de l'image (drapeaux/<id>.webp) : il ne dit pas de quel pays il s'agit.
-- Une ligne : numéro | nom | nom après « capitale » | capitale (vide : évidente, double ou discutée) | zone | niveau (« ! » :
-- drapeau discuté, jamais demandé) | drapeaux ressemblants (en négatif : si proches qu'on ne les propose jamais ensemble) |
-- villes connues qui ne sont pas la capitale.
create table if not exists public.qz_pays (
  id int primary key,
  nom text not null,
  de text not null,
  capitale text,
  zone text not null check (zone in ('eu', 'mo', 'af', 'am', 'as', 'oc')),
  niveau int not null check (niveau between 1 and 3),
  drapeau boolean not null default true,
  proches int[] not null default '{}',
  pieges text[] not null default '{}'
);
insert into public.qz_pays (id, nom, de, capitale, zone, niveau, drapeau, proches, pieges)
select c[1]::int, c[2], c[3], nullif(c[4], ''), c[5], left(c[6], 1)::int, c[6] !~ '!', case when c[7] = '' then '{}' else string_to_array(c[7], ',')::int[] end, case when c[8] = '' then '{}' else string_to_array(c[8], ',') end
from (select string_to_array(l, '|') as c from regexp_split_to_table(btrim($pays$
1|Grèce|de la Grèce|Athènes|eu|1|108,26|Thessalonique
2|Kirghizistan|du Kirghizistan|Bichkek|as|3|45,190|Och
3|Kazakhstan|du Kazakhstan|Astana|as|2|145,57|Almaty
4|Barbade|de la Barbade|Bridgetown|am|3|181,106|
5|Pologne|de la Pologne|Varsovie|eu|1|123,7|Cracovie,Gdansk
6|Saint-Marin|de Saint-Marin||eu|3|67,32|
7|Monaco|de Monaco||eu|2|5,139|
8|Maldives|des Maldives|Malé|as|2|132,112|
9|Bénin|du Bénin|Porto-Novo|af|2|115,40,60|Cotonou,Abomey
10|Maroc|du Maroc|Rabat|af|1|128,190|Casablanca,Marrakech
11|Égypte|de l'Égypte|Le Caire|af|1|127,37,154|Alexandrie,Louxor
12|Fidji|des Fidji|Suva|oc|3|178,187,22|Nadi
13|Russie|de la Russie|Moscou|eu|1|85,131,176|Saint-Pétersbourg
14|Luxembourg|du Luxembourg||eu|2|-27,110|
15|Moldavie|de la Moldavie|Chișinău|eu|3|29,32|Tiraspol
16|Soudan du Sud|du Soudan du Sud|Djouba|af|3|171,23|Malakal
17|Burkina Faso|du Burkina Faso|Ouagadougou|af|2|60,114,75|Bobo-Dioulasso
18|Haïti|d'Haïti|Port-au-Prince|am|2|191,79|Cap-Haïtien
19|Bhoutan|du Bhoutan|Thimphou|as|3|109,133|Paro
20|Danemark|du Danemark|Copenhague|eu|1|63,93|Aarhus,Odense
21|Nigeria|du Nigeria|Abuja|af|2|51,53|Lagos,Kano
22|Australie|de l'Australie|Canberra|oc|1|187,12,178|Sydney,Melbourne
23|Soudan|du Soudan|Khartoum|af|2|11,16|Omdourman,Port-Soudan
24|Seychelles|des Seychelles|Victoria|af|3|142,158|
25|Vanuatu|du Vanuatu|Port-Vila|oc|3|47,147|Luganville
26|Uruguay|de l'Uruguay|Montevideo|am|2|184,1|Punta del Este,Salto
27|Pays-Bas|des Pays-Bas|Amsterdam|eu|1|-14,110|La Haye,Rotterdam
28|Royaume-Uni|du Royaume-Uni|Londres|eu|1|22,187|Manchester,Édimbourg
29|Roumanie|de la Roumanie|Bucarest|eu|2|15,32,76|Cluj-Napoca,Timișoara
30|Portugal|du Portugal|Lisbonne|eu|1|69|Porto,Braga
31|Somalie|de la Somalie|Mogadiscio|af|3|91|Hargeisa
32|Andorre|d'Andorre|Andorre-la-Vieille|eu|3|15,29|
33|Émirats arabes unis|des Émirats arabes unis|Abou Dabi|mo|1|183,42,58|Dubaï,Charjah
34|Brésil|du Brésil|Brasilia|am|1|140,55|Rio de Janeiro,São Paulo
35|Bahamas|des Bahamas|Nassau|am|2|4,55|Freeport
36|Malaisie|de la Malaisie|Kuala Lumpur|as|2|160,101|Putrajaya,Johor Bahru
37|Irak|de l'Irak|Bagdad|mo|2|127,154,11|Bassora,Mossoul
38|Bahreïn|de Bahreïn|Manama|mo|3|150|
39|États fédérés de Micronésie|des États fédérés de Micronésie|Palikir|oc|3|31,111|
40|Mali|du Mali|Bamako|af|2|64,60,75|Tombouctou,Gao
41|Rwanda|du Rwanda|Kigali|af|2|84,107|Butare
42|Koweït|du Koweït||mo|2|183,33,58|
43|Kiribati|de Kiribati||oc|3|162,111|
44|Japon|du Japon|Tokyo|as|1|112,135|Kyoto,Osaka
45|Chine|de la Chine|Pékin|as|1|190,2|Shanghai,Hong Kong
46|Algérie|de l'Algérie|Alger|af|1|128,153|Oran,Constantine
47|Papouasie-Nouvelle-Guinée|de la Papouasie-Nouvelle-Guinée|Port Moresby|oc|3|25,174|Lae
48|Saint-Christophe-et-Niévès|de Saint-Christophe-et-Niévès|Basseterre|am|3|90,140|Charlestown
49|Inde|de l'Inde|New Delhi|as|1|51,83|Bombay,Calcutta
50|Namibie|de la Namibie|Windhoek|af|3|107,24|Swakopmund
51|Niger|du Niger|Niamey|af|2|136|Agadez,Zinder
52|Dominique|de la Dominique|Roseau|am|3|102,106|Portsmouth
53|Sierra Leone|de la Sierra Leone|Freetown|af|3|84,92|Bo
54|Philippines|des Philippines|Manille|as|2|70,148|Quezon City,Cebu
55|Jamaïque|de la Jamaïque|Kingston|am|1|35,102|Montego Bay
56|Albanie|de l'Albanie|Tirana|eu|2|134,80|Durrës
57|Ouzbékistan|de l'Ouzbékistan|Tachkent|as|3|152,169,3|Samarcande,Boukhara
58|Palestine|de la Palestine||mo|2|183,42,33|
59|Vatican|du Vatican||eu|2|6,139|
60|Guinée|de la Guinée|Conakry|af|2|40,64,114|Kankan
61|Tchad|du Tchad|N'Djaména|af|2|40,64,60|Moundou,Abéché
62|Suède|de la Suède|Stockholm|eu|1|108,63|Göteborg,Malmö
63|Norvège|de la Norvège|Oslo|eu|1|88,20|Bergen,Trondheim
64|Sénégal|du Sénégal|Dakar|af|1|40,114,60|Saint-Louis,Thiès
65|Gambie|de la Gambie|Banjul|af|3|171,142|Serrekunda
66|Éthiopie|de l'Éthiopie|Addis-Abeba|af|2|114,60|Gondar,Lalibela
67|Liechtenstein|du Liechtenstein|Vaduz|eu|3|32,6|
68|Corée du Nord|de la Corée du Nord|Pyongyang|as|2|175,148|Kaesong
69|Bulgarie|de la Bulgarie|Sofia|eu|2|97,151|Plovdiv,Varna
70|Tchéquie|de la Tchéquie|Prague|eu|2|85,131|Brno,Ostrava
71|Birmanie|de la Birmanie|Naypyidaw|as|3|190,179|Rangoun,Mandalay
72|Guatemala|du Guatemala||am|2|89,184|
73|Eswatini|de l'Eswatini||af|3|92,171|
74|Géorgie|de la Géorgie|Tbilissi|mo|2|28,93|Batoumi
75|Ghana|du Ghana|Accra|af|2|17,114,40|Kumasi
76|Belgique|de la Belgique|Bruxelles|eu|1|193,29|Anvers,Liège
77|Ukraine|de l'Ukraine|Kiev|eu|1|62,3|Odessa,Kharkiv
78|Venezuela|du Venezuela|Caracas|am|1|170,157|Maracaibo,Valencia
79|République dominicaine|de la République dominicaine|Saint-Domingue|am|2|189,166,18|Punta Cana
80|Macédoine du Nord|de la Macédoine du Nord|Skopje|eu|3|134,56|Bitola,Ohrid
81|Corée du Sud|de la Corée du Sud|Séoul|as|1|44,145|Busan,Incheon
82|Lettonie|de la Lettonie|Riga|eu|2|123,151,86|Liepaja
83|Irlande|de l'Irlande|Dublin|eu|1|173,136|Cork,Belfast
84|Gabon|du Gabon|Libreville|af|2|53,41|Port-Gentil,Franceville
85|Slovaquie|de la Slovaquie|Bratislava|eu|2|131,70,176,180|Košice
86|Estonie|de l'Estonie|Tallinn|eu|2|82,151|Tartu
87|Malawi|du Malawi|Lilongwe|af|3|171,125|Blantyre
88|Islande|de l'Islande|Reykjavik|eu|2|63,108|Akureyri
89|Honduras|du Honduras|Tegucigalpa|am|3|103,149,72|San Pedro Sula
90|Antigua-et-Barbuda|d'Antigua-et-Barbuda|Saint John's|am|3|48,188|
91|Djibouti|de Djibouti||af|3|117,31|
92|Lesotho|du Lesotho|Maseru|af|3|53,118|
93|Suisse|de la Suisse|Berne|eu|1|20,74|Zurich,Genève
94|Chili|du Chili|Santiago|am|1|160,148,166|Valparaíso,Concepción
95|Pérou|du Pérou|Lima|am|1|104,123|Cuzco,Arequipa
96|Iran|de l'Iran|Téhéran|mo|2|169,119|Ispahan,Chiraz
97|Hongrie|de la Hongrie|Budapest|eu|2|173,69|Debrecen
98|Afghanistan|de l'Afghanistan|Kaboul|as|2!|37,23|Kandahar,Hérat
99|République du Congo|de la République du Congo|Brazzaville|af|2|192,114|Pointe-Noire
100|Israël|d'Israël||mo|1|1,194|
101|Liberia|du Liberia|Monrovia|af|3|121|Buchanan
102|Grenade|de la Grenade|Saint-Georges|am|3|55,106|
103|Nicaragua|du Nicaragua|Managua|am|3|149,89|León,Granada
104|Canada|du Canada|Ottawa|am|1|95|Toronto,Montréal
105|Singapour|de Singapour||as|1|7,5|
106|Saint-Vincent-et-les-Grenadines|de Saint-Vincent-et-les-Grenadines|Kingstown|am|3|4,102|
107|Tanzanie|de la Tanzanie|Dodoma|af|3|50,99|Dar es Salam,Arusha
108|Finlande|de la Finlande|Helsinki|eu|1|62,63,88|Tampere,Turku
109|Sri Lanka|du Sri Lanka||as|2|19,8|
110|France|de la France|Paris|eu|1|27,173|Marseille,Lyon
111|Nauru|de Nauru||oc|3|162,43|
112|Bangladesh|du Bangladesh|Dacca|as|2|44,135|Chittagong
113|Indonésie|de l'Indonésie|Jakarta|as|2|5,105|Surabaya,Denpasar
114|Cameroun|du Cameroun|Yaoundé|af|1|64,40,60|Douala,Garoua
115|Guinée-Bissau|de la Guinée-Bissau|Bissau|af|3|9,75,114|Bafatá
116|Turquie|de la Turquie|Ankara|mo|1|128,152|Istanbul,Izmir
117|Érythrée|de l'Érythrée|Asmara|af|3|91,164|Massaoua
118|Botswana|du Botswana|Gaborone|af|3|31,92|Francistown
119|Oman|d'Oman|Mascate|mo|3|33,96|Salalah
120|Brunei|du Brunei|Bandar Seri Begawan|as|3|19,36|
121|Togo|du Togo|Lomé|af|2|101,75|Sokodé
122|Tonga|des Tonga|Nuku'alofa|oc|3|124|
123|Autriche|de l'Autriche|Vienne|eu|1|82,5|Salzbourg,Graz
124|Samoa|des Samoa|Apia|oc|3|122|
125|Ouganda|de l'Ouganda|Kampala|af|3|171,87|Entebbe
126|Cambodge|du Cambodge|Phnom Penh|as|2|179,175|Siem Reap
127|Syrie|de la Syrie|Damas|mo|2|37,154,58|Alep,Homs
128|Tunisie|de la Tunisie|Tunis|af|1|116,46|Sfax,Sousse
129|Madagascar|de Madagascar|Antananarivo|af|1|9,115|Toamasina,Antsirabe
130|Arabie saoudite|de l'Arabie saoudite|Riyad|mo|1|132,96|La Mecque,Djeddah
131|Slovénie|de la Slovénie|Ljubljana|eu|2|85,176,180|Maribor
132|Pakistan|du Pakistan|Islamabad|as|2|185,8|Karachi,Lahore
133|Népal|du Népal|Katmandou|as|2|19,109|Pokhara
134|Monténégro|du Monténégro|Podgorica|eu|3|56,80|Budva,Kotor
135|Palaos|des Palaos||oc|3|112,44|
136|Côte d'Ivoire|de la Côte d'Ivoire|Yamoussoukro|af|1|51,83|Abidjan,Bouaké
137|Paraguay|du Paraguay|Asuncion|am|3|166,180,27|Ciudad del Este
138|Zimbabwe|du Zimbabwe|Harare|af|3|164,75|Bulawayo
139|Malte|de Malte|La Valette|eu|2|7,5|Sliema
140|Guyana|du Guyana|Georgetown|am|3|163,34|Linden
141|Burundi|du Burundi|Gitega|af|3|41,143|Bujumbura
142|Maurice|de l'île Maurice|Port-Louis|af|2|24,65|Curepipe
143|Zambie|de la Zambie|Lusaka|af|3|164,125|Ndola,Livingstone
144|Angola|de l'Angola|Luanda|af|3|164|Benguela,Huambo
145|Mongolie|de la Mongolie|Oulan-Bator|as|2|3,2|Karakorum
146|Guinée équatoriale|de la Guinée équatoriale||af|3|158,164|
147|Îles Salomon|des Îles Salomon|Honiara|oc|3|25,162|
148|Cuba|de Cuba|La Havane|am|1|160,94|Santiago de Cuba,Trinidad
149|Salvador|du Salvador|San Salvador|am|3|103,89|Santa Ana
150|Qatar|du Qatar|Doha|mo|2|38|
151|Lituanie|de la Lituanie|Vilnius|eu|2|86,82,69|Kaunas
152|Azerbaïdjan|de l'Azerbaïdjan|Bakou|mo|3|57,195,116|Gandja
153|Mauritanie|de la Mauritanie|Nouakchott|af|2|46,167|Nouadhibou
154|Yémen|du Yémen|Sanaa|mo|3|127,37,11|Aden
155|Sao Tomé-et-Principe|de Sao Tomé-et-Principe|São Tomé|af|3|75,115|
156|Bosnie-Herzégovine|de la Bosnie-Herzégovine|Sarajevo|eu|2|176,56|Mostar,Banja Luka
157|Équateur|de l'Équateur|Quito|am|2|170,78|Guayaquil,Cuenca
158|Comores|des Comores|Moroni|af|3|24,91|Mutsamudu
159|Espagne|de l'Espagne|Madrid|eu|1|32|Barcelone,Séville
160|États-Unis|des États-Unis|Washington|am|1|94,148|New York,Los Angeles
161|Mexique|du Mexique||am|1|173,72|
162|Îles Marshall|des Îles Marshall||oc|3|111,147|
163|Suriname|du Suriname|Paramaribo|am|3|140,166|
164|Mozambique|du Mozambique|Maputo|af|3|144,138|Beira
165|Liban|du Liban|Beyrouth|mo|1|194,96|Tripoli,Tyr
166|Costa Rica|du Costa Rica|San José|am|2|148,79|Limón,Liberia
167|Libye|de la Libye|Tripoli|af|2|46,153|Benghazi,Misrata
168|Biélorussie|de la Biélorussie|Minsk|eu|2|69,151|Brest
169|Tadjikistan|du Tadjikistan|Douchanbé|as|3|96,57,97|Khodjent
170|Colombie|de la Colombie|Bogota|am|1|78,157|Medellín,Carthagène
171|Kenya|du Kenya|Nairobi|af|1|16,87|Mombasa,Kisumu
172|Cap-Vert|du Cap-Vert|Praia|af|3|111,50|Mindelo
173|Italie|de l'Italie|Rome|eu|1|83,161,97|Milan,Naples
174|Timor oriental|du Timor oriental|Dili|as|3|164,47|
175|Thaïlande|de la Thaïlande|Bangkok|as|1|166,179|Chiang Mai,Phuket
176|Serbie|de la Serbie|Belgrade|eu|2|85,131,180|Novi Sad
177|Bolivie|de la Bolivie||am|2|170,157|
178|Tuvalu|des Tuvalu||oc|3|12,187,22|
179|Laos|du Laos|Vientiane|as|3|175,126|Luang Prabang
180|Croatie|de la Croatie|Zagreb|eu|2|176,85,131|Split,Dubrovnik
181|Sainte-Lucie|de Sainte-Lucie|Castries|am|3|4,35|Soufrière
182|Afrique du Sud|de l'Afrique du Sud||af|1|107,171|
183|Jordanie|de la Jordanie|Amman|mo|2|58,42,33|Aqaba,Zarqa
184|Argentine|de l'Argentine|Buenos Aires|am|1|26,72,89|Córdoba,Rosario
185|Turkménistan|du Turkménistan|Achgabat|as|3|57,132|Merv
186|République centrafricaine|de la République centrafricaine|Bangui|af|3|16,142|Bouar
187|Nouvelle-Zélande|de la Nouvelle-Zélande|Wellington|oc|1|22,12,178|Auckland,Christchurch
188|Trinité-et-Tobago|de Trinité-et-Tobago|Port-d'Espagne|am|3|35,90|San Fernando
189|Panama|du Panama||am|2|79,166|
190|Viêt Nam|du Viêt Nam|Hanoï|as|1|45,10|Hô-Chi-Minh-Ville,Da Nang
191|Belize|du Belize|Belmopan|am|3|18,79|Belize City
192|République démocratique du Congo|de la République démocratique du Congo|Kinshasa|af|2|99,50|Lubumbashi,Goma
193|Allemagne|de l'Allemagne|Berlin|eu|1|76|Munich,Francfort
194|Chypre|de Chypre|Nicosie|eu|2|139,74|Limassol,Larnaca
195|Arménie|de l'Arménie|Erevan|mo|3|152,170|Gyumri
$pays$, E'\n'), E'\n') l) x
on conflict (id) do update set nom = excluded.nom, de = excluded.de, capitale = excluded.capitale, zone = excluded.zone, niveau = excluded.niveau, drapeau = excluded.drapeau, proches = excluded.proches, pieges = excluded.pieges;

-- ---------- Les salons ----------
create table if not exists public.qz_salons (
  code text primary key,
  nom text not null,
  hote text not null,
  solo boolean not null default false,
  max_membres int not null default 12,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '30 days',
  -- Réglages de l'hôte, modifiables hors partie.
  mode text not null default 'chacun' check (mode in ('chacun', 'equipes')),
  nb_equipes int not null default 2 check (nb_equipes between 2 and 4),
  jeu text not null default 'tout' check (jeu in ('tout', 'drapeaux', 'capitales')),   -- tout mélangé, ou que des manches éclair
  familles text[] not null default '{scolaire,science,culture,actu,loisir,mature,improbable}' check (cardinality(familles) between 1 and 7 and familles <@ '{scolaire,science,culture,actu,loisir,mature,improbable}'),
  nb_manches int not null default 7 check (nb_manches in (7, 12, 18)),
  calme boolean not null default false,                               -- plus de temps
  choix boolean not null default false,                               -- ne sert plus : c'est la note qui décide, au plus 5 ou non
  -- Partie et manche en cours.
  partie int not null default 0,
  finies int not null default 0,
  manche int not null default 0,
  phase text not null default 'attente',
  phase_le timestamptz not null default now(),
  phase_fin timestamptz,                                              -- null : pas de limite de temps
  pas int not null default 0,
  theme int, nombre int,                                              -- l'un, l'autre, ou une manche éclair :
  eclair jsonb,                                                       -- { g: drapeaux ou capitales, s: drapeau, capitale ou pays, p: pays, c: quatre propositions, r: la bonne }
  serie int not null default 0,                                       -- où on en est dans les cinq de la manche éclair
  eclairs int[] not null default '{}',                                -- pays déjà demandés dans cette partie (+ 1000 pour une capitale)
  graine text not null default '',                                    -- mélange des propositions
  themes int[] not null default '{}', nombres int[] not null default '{}',   -- déjà sortis dans cette partie
  complete boolean not null default false
);
create table if not exists public.qz_membres (
  salon text not null references public.qz_salons(code) on delete cascade,
  joueur text not null,
  siege int not null,
  pseudo text not null,
  rejoint_le timestamptz not null default now(),
  vu_le timestamptz not null default now(),
  pret boolean not null default false,
  equipe int not null default 0,
  joue boolean not null default false,         -- est de la partie en cours
  camp int not null default 0,                 -- dans la partie en cours
  porte_le int not null default 0,             -- dernière manche où il était porte-parole
  prop text,                                   -- ce qu'il propose, note ou réponse
  suite boolean not null default false,        -- a lu les résultats
  parties int not null default 0,
  victoires int not null default 0,
  primary key (salon, joueur),
  unique (salon, siege)
);
create table if not exists public.qz_camps (
  salon text not null references public.qz_salons(code) on delete cascade,
  camp int not null,
  porte int,                                   -- siège du porte-parole
  note int,
  question int,
  aide boolean not null default false,         -- ne sert plus (moitié des points contre quatre réponses)
  reponse text,
  repondu_le timestamptz,
  juste boolean,
  exact boolean not null default false,        -- manche « au plus près » : le nombre exact ; sinon : assez rapide pour le point de plus
  ms int,                                      -- temps mis pour répondre
  bons int not null default 0, cumul int not null default 0,   -- manche éclair : bonnes réponses et points de la série
  gain int not null default 0,
  points int not null default 0,
  conteste boolean not null default false,
  accords int[] not null default '{}',         -- sièges qui acceptent la réponse contestée
  histo jsonb not null default '[]'::jsonb,
  primary key (salon, camp)
);
create table if not exists public.qz_vus (       -- thèmes et nombres déjà joués par un appareil, pour ne pas les resservir
  joueur text not null,
  sorte text not null check (sorte in ('theme', 'nombre', 'eclair')),
  ref int not null,
  vu_le timestamptz not null default now(),
  primary key (joueur, sorte, ref)
);
create table if not exists public.qz_signalements (   -- « cette question a un problème »
  sorte text not null check (sorte in ('question', 'nombre')),
  ref int not null,
  joueur text not null,
  motif text not null check (motif in ('fausse', 'ambigue', 'ecrite', 'niveau')),
  cree_le timestamptz not null default now(),
  traite_le timestamptz,
  primary key (sorte, ref, joueur)
);
alter table public.qz_themes enable row level security;
alter table public.qz_questions enable row level security;
alter table public.qz_nombres enable row level security;
alter table public.qz_pays enable row level security;
alter table public.qz_salons enable row level security;
alter table public.qz_membres enable row level security;
alter table public.qz_camps enable row level security;
alter table public.qz_vus enable row level security;
alter table public.qz_signalements enable row level security;
revoke all on public.qz_themes, public.qz_questions, public.qz_nombres, public.qz_pays, public.qz_salons, public.qz_membres, public.qz_camps, public.qz_vus, public.qz_signalements from public, anon, authenticated;

-- Les deux listes de jeux admis gagnent « quiz », sans rien perdre de ce qu'elles contiennent.
do $$
declare v record; v_jeux text;
begin
  for v in select c.conname, c.conrelid::regclass::text as tab, pg_catalog.pg_get_constraintdef(c.oid) as def from pg_catalog.pg_constraint c where c.conname in ('amis_invitations_jeu_check', 'conv_messages_jeu_check') loop
    select string_agg(distinct quote_literal(m[1]), ', ') into v_jeux from regexp_matches(v.def || '''quiz''', '''([a-z0-9_]+)''', 'g') m;
    execute format('alter table public.%I drop constraint %I', replace(v.tab, 'public.', ''), v.conname);
    execute format('alter table public.%I add constraint %I check (jeu in (%s))', replace(v.tab, 'public.', ''), v.conname, v_jeux);
  end loop;
end $$;

-- ---------- Juger une réponse ----------
-- Les mots qui comptent, sans accents ni petits mots (« c'est le », « je crois que »).
create or replace function public._qz_mots(t text) returns text[]
language sql immutable set search_path to '' as $$
  with m as (select x.w, x.n from unnest(string_to_array(public._bac_norme(t), ' ')) with ordinality x(w, n) where x.w <> '')
  select coalesce((select array_agg(w order by n) from m where w <> all('{c,ce,cest,est,sont,il,elle,s,agit,le,la,les,l,un,une,des,du,de,d,a,au,aux,en,et,the,je,j,crois,pense,dirais,que,qu}'::text[])),
    (select array_agg(w order by n) from m), '{}')
$$;
-- Juste si les mots sont les mêmes (accents, majuscules, petits mots, ordre et pluriel pardonnés) ou si la réponse n'en est
-- qu'à une faute de frappe : une dès 5 lettres, deux dès 8, trois dès 12. Jamais avec des chiffres, ni quand elle ressemble
-- autant ou plus à une fausse proposition.
create or replace function public._qz_juger(t text, p_reponse text, p_autres text[], p_fausses text[]) returns boolean
language plpgsql immutable set search_path to '' as $$
declare v_mots text[] := public._qz_mots(left(coalesce(t, ''), 80)); v text := array_to_string(v_mots, ''); m text; k text; e int; f int; v_proche int := null;
begin
  if v = '' then return false; end if;
  foreach m in array array[p_reponse] || coalesce(p_autres, '{}') loop
    k := array_to_string(public._qz_mots(m), '');
    if v = k or (select array_agg(x order by x) from unnest(v_mots) x) = (select array_agg(x order by x) from unnest(public._qz_mots(m)) x) then return true; end if;
  end loop;
  foreach m in array coalesce(p_fausses, '{}') loop if v = array_to_string(public._qz_mots(m), '') then return false; end if; end loop;
  if v ~ '[0-9]' then return false; end if;
  foreach m in array array[p_reponse] || coalesce(p_autres, '{}') loop
    k := array_to_string(public._qz_mots(m), '');
    if public._bac_meme(array_to_string(v_mots, ' '), array_to_string(public._qz_mots(m), ' '), '') then e := 1;
    elsif k ~ '[0-9]' or abs(length(v) - length(k)) > 3 then continue;
    else e := public._qz_ecart(v, k); if e > (case when length(k) >= 12 then 3 when length(k) >= 8 then 2 when length(k) >= 5 then 1 else 0 end) then continue; end if; end if;
    v_proche := least(coalesce(v_proche, e), e);
  end loop;
  if v_proche is null then return false; end if;
  foreach m in array coalesce(p_fausses, '{}') loop
    if public._qz_ecart(v, array_to_string(public._qz_mots(m), '')) <= v_proche then return false; end if;
  end loop;
  return true;
end $$;
-- Nombre de lettres à changer, ajouter ou enlever pour passer de a à b.
create or replace function public._qz_ecart(a text, b text) returns int
language plpgsql immutable set search_path to '' as $$
declare la int := length(a); lb int := length(b); p int[]; c int[]; i int; j int;
begin
  p := array(select generate_series(0, lb));
  for i in 1..la loop
    c := array[i];
    for j in 1..lb loop c := c || least(p[j + 1] + 1, c[j] + 1, p[j] + case when substr(a, i, 1) = substr(b, j, 1) then 0 else 1 end); end loop;
    p := c;
  end loop;
  return p[lb + 1];
end $$;
-- Un nombre entier écrit en chiffres, espaces permis ; sinon null.
create or replace function public._qz_nombre(t text) returns bigint
language sql immutable set search_path to '' as $$
  select case when v ~ '^[0-9]{1,15}$' then v::bigint end from (select regexp_replace(coalesce(t, ''), '[[:space:]  ]+', '', 'g') as v) x
$$;

-- ---------- Ce qu'un joueur voit ----------
-- Les thèmes complets (dix questions en service) des familles choisies.
create or replace function public._qz_tirables(p_familles text[]) returns setof int
language sql stable set search_path to '' as $$
  select t.id from public.qz_themes t join public.qz_questions q on q.theme = t.id and q.actif where t.actif and t.famille = any(p_familles) group by t.id having count(*) = 10
$$;
create or replace function public._qz_vue(p_code text, p_joueur text) returns jsonb
language plpgsql stable set search_path to '' as $$
declare s public.qz_salons; moi public.qz_membres; c public.qz_camps; q public.qz_questions; t public.qz_themes; n public.qz_nombres; y public.qz_pays; v_manche jsonb := null; v_vu boolean; v_hors boolean; v_texte text;
begin
  select * into s from public.qz_salons where code = p_code;
  if not found then return jsonb_build_object('existe', false); end if;
  select * into moi from public.qz_membres where salon = s.code and joueur = p_joueur;
  v_hors := s.phase in ('attente', 'fin'); v_vu := s.phase in ('resultat', 'fin');
  if moi.joueur is not null and s.partie > 0 then
    select * into c from public.qz_camps where salon = s.code and camp = moi.camp and moi.joue;
    select * into t from public.qz_themes where id = s.theme; select * into n from public.qz_nombres where id = s.nombre;
    if s.eclair ? 'p' then
      select * into y from public.qz_pays where id = (s.eclair ->> 'p')::int;
      v_texte := case s.eclair ->> 's' when 'drapeau' then 'Quel est ce pays ?' when 'capitale' then 'Quelle est la capitale ' || y.de || ' ?' else y.capitale || ' est la capitale de quel pays ?' end;
    end if;
    if s.phase = 'question' and c.question is not null then select * into q from public.qz_questions where id = c.question; end if;
    v_manche := jsonb_build_object('phase', s.phase, 'pas', s.pas, 'manche', s.manche, 'nb_manches', s.nb_manches, 'double', s.manche = s.nb_manches, 'je_joue', moi.joue, 'complete', s.phase = 'fin' and s.complete,
      'reste_ms', case when s.phase_fin is not null then greatest(0, extract(epoch from s.phase_fin - now()) * 1000)::int end,
      'genre', case when s.eclair is not null then 'eclair' when s.nombre is not null then 'nombre' else 'theme' end, 'famille', case when s.eclair is not null then 'eclair' else coalesce(n.famille, t.famille) end,
      'ico', case s.eclair ->> 'g' when 'drapeaux' then '🚩' when 'capitales' then '🏛️' else coalesce(n.ico, t.ico) end, 'titre', case s.eclair ->> 'g' when 'drapeaux' then 'Drapeaux' when 'capitales' then 'Capitales' else case when n.id is null then t.titre else 'Au plus près' end end,
      -- Manche éclair. Le nom du pays et la bonne réponse ne partent qu'avec les résultats.
      'eclair', case when s.eclair is not null then jsonb_build_object('n', s.serie, 'sur', 5, 'question', case when s.phase in ('question', 'resultat') then v_texte end, 'drapeau', case when s.phase = 'resultat' or (s.phase = 'question' and s.eclair ->> 's' = 'drapeau') then y.id end)
        || case when s.phase = 'resultat' then jsonb_build_object('reponse', s.eclair ->> 'r', 'pays', y.nom, 'capitale', y.capitale) else '{}'::jsonb end end,
      'moi', case when c.camp is not null and not v_hors then jsonb_build_object('camp', c.camp, 'porte', c.porte, 'note', c.note, 'prop', moi.prop, 'suite', moi.suite, 'reponse', c.reponse, 'repondu', c.repondu_le is not null,
        'question', case when s.phase = 'question' then coalesce(v_texte, n.question, q.question) end, 'unite', n.unite, 'bons', c.bons, 'cumul', c.cumul,
        'choix', case when s.eclair is not null then case when s.phase in ('question', 'resultat') then s.eclair -> 'c' end when s.phase = 'question' and c.note <= 5 then (select jsonb_agg(x order by md5(s.graine || x)) from unnest(q.fausses || q.reponse) x) end,
        'props', (select coalesce(jsonb_agg(jsonb_build_object('siege', m.siege, 'v', case when m.joueur = p_joueur then m.prop else public._tchat_masquer(m.prop) end) order by m.siege), '[]'::jsonb) from public.qz_membres m where m.salon = s.code and m.joue and m.camp = c.camp and m.prop is not null and s.mode = 'equipes')) end,
      'camps', (select coalesce(jsonb_agg(jsonb_build_object('camp', k.camp, 'points', k.points, 'choisi', k.note is not null, 'repondu', k.repondu_le is not null, 'note', case when s.phase <> 'note' or k.camp = c.camp then k.note end)
          || case when v_vu then jsonb_build_object('question', k.question, 'reponse', case when k.camp = c.camp then k.reponse else public._tchat_masquer(k.reponse) end, 'juste', k.juste, 'exact', k.exact, 'ms', k.ms, 'bons', k.bons, 'cumul', k.cumul, 'gain', k.gain, 'conteste', k.conteste, 'accords', cardinality(k.accords), 'j_accorde', moi.siege = any(k.accords)) else '{}'::jsonb end
          || case when s.phase = 'fin' then jsonb_build_object('histo', k.histo) else '{}'::jsonb end order by k.camp), '[]'::jsonb) from public.qz_camps k where k.salon = s.code),
      'reponses', case when s.phase = 'resultat' then case when n.id is not null
          then jsonb_build_array(jsonb_build_object('question', n.question, 'reponse', n.valeur::text, 'unite', n.unite, 'explication', n.explication, 'source', n.source, 'lien', n.lien))
          else (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'note', x.niveau, 'question', x.question, 'reponse', x.reponse, 'explication', x.explication, 'source', x.source, 'lien', x.lien) order by x.niveau), '[]'::jsonb)
            from public.qz_questions x where x.id in (select k.question from public.qz_camps k where k.salon = s.code)) end end);
  end if;
  return jsonb_build_object('existe', true, 'code', s.code, 'nom', s.nom, 'solo', s.solo, 'ouvert', s.expire_le > now(), 'max_membres', case when s.solo then 1 else s.max_membres end, 'membre', moi.joueur is not null, 'hote', s.hote = p_joueur,
    'en_cours', not v_hors, 'reglages', jsonb_build_object('mode', s.mode, 'equipes', s.nb_equipes, 'jeu', s.jeu, 'familles', s.familles, 'manches', s.nb_manches, 'calme', s.calme)
      || case when v_hors then jsonb_build_object('themes', (select coalesce(jsonb_object_agg(f, (select count(*) from public._qz_tirables(array[f]))), '{}'::jsonb) from unnest('{scolaire,science,culture,actu,loisir,mature,improbable}'::text[]) f)) else '{}'::jsonb end,
    'membres', (select jsonb_agg(jsonb_build_object('siege', m.siege, 'pseudo', m.pseudo, 'moi', m.joueur = p_joueur, 'hote', m.joueur = s.hote, 'en_ligne', m.vu_le > now() - interval '12 seconds', 'avatar', p.avatar,
        'pret', m.pret, 'equipe', m.equipe, 'joue', m.joue, 'camp', m.camp, 'suite', m.suite, 'points', case when m.joue then k.points end, 'parties', m.parties, 'victoires', m.victoires) order by m.siege)
      from public.qz_membres m left join public.amis_profils p on p.joueur = m.joueur left join public.qz_camps k on k.salon = m.salon and k.camp = m.camp where m.salon = s.code),
    'partie', case when s.partie > 0 and moi.joueur is not null then jsonb_build_object('numero', s.partie, 'finie', s.phase = 'fin') end,
    'manche', v_manche, 'revanche', public._rv_vue('quiz', s.code, p_joueur));
end $$;

-- ---------- Le déroulement ----------
create or replace function public._qz_phase(p_code text, p_phase text, p_secondes int) returns void
language sql set search_path to '' as $$
  update public.qz_membres set prop = null, suite = false where salon = p_code;
  update public.qz_salons set phase = p_phase, phase_le = now(), pas = pas + 1, phase_fin = now() + make_interval(secs => p_secondes), expire_le = now() + interval '30 days' where code = p_code
$$;
-- La manche finie entre dans l'histoire de chaque camp : elle sert au bilan de fin.
create or replace function public._qz_clore(p_code text) returns void
language sql set search_path to '' as $$
  update public.qz_camps k set histo = k.histo || case when s.eclair is not null
      then jsonb_build_object('m', s.manche, 'g', 'eclair', 't', case s.eclair ->> 'g' when 'drapeaux' then 'Drapeaux' else 'Capitales' end, 'i', case s.eclair ->> 'g' when 'drapeaux' then '🚩' else '🏛️' end, 'f', 'eclair', 'b', k.bons, 'j', k.bons >= 3, 'p', k.cumul)
      else jsonb_build_object('m', s.manche, 'g', case when s.nombre is null then 'theme' else 'nombre' end, 't', case when s.nombre is null then t.titre else 'Au plus près' end,
      'i', coalesce(n.ico, t.ico), 'f', coalesce(n.famille, t.famille), 'n', k.note, 'j', coalesce(k.juste, false), 'v', k.exact, 'p', k.gain) end
    from public.qz_salons s left join public.qz_themes t on t.id = s.theme left join public.qz_nombres n on n.id = s.nombre
    where s.code = p_code and k.salon = s.code and s.phase = 'resultat' and (s.eclair is not null or k.note is not null or k.repondu_le is not null)
$$;
create or replace function public._qz_finir(p_code text, p_complete boolean) returns void
language plpgsql set search_path to '' as $$
declare v_max int;
begin
  perform public._qz_clore(p_code);
  if p_complete then
    select max(points) into v_max from public.qz_camps where salon = p_code;
    update public.qz_membres m set parties = m.parties + 1, victoires = m.victoires + case when k.points = v_max and v_max > 0 then 1 else 0 end
      from public.qz_camps k where m.salon = p_code and m.joue and k.salon = m.salon and k.camp = m.camp;
  end if;
  update public.qz_membres set pret = false where salon = p_code;
  update public.qz_salons set complete = p_complete, finies = finies + p_complete::int where code = p_code;
  perform public._qz_phase(p_code, 'fin', null);
end $$;
-- Combien des joueurs de la partie ont déjà eu ce thème, ce nombre ou ce pays, et quand pour la dernière fois : ce qui est neuf
-- pour tous sort d'abord ; quand tout a été vu, ce qui remonte au plus loin.
create or replace function public._qz_deja(p_code text, p_sorte text, p_ref int, out nb int, out le timestamptz)
language sql stable set search_path to '' as $$
  select count(*)::int, max(v.vu_le) from public.qz_vus v join public.qz_membres m on m.joueur = v.joueur where m.salon = p_code and m.joue and v.sorte = p_sorte and v.ref = p_ref
$$;
-- Le pays suivant d'une manche éclair : jamais deux fois dans la partie, neuf d'abord, de plus en plus dur dans la série.
-- Les fausses propositions : drapeaux qui se ressemblent ou villes pièges, puis des voisins de la même zone.
create or replace function public._qz_eclair(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.qz_salons; y public.qz_pays; v_drap boolean; v_plus int; v_n int; v_s text; v_bonne text; v_fausses text[];
begin
  select * into s from public.qz_salons where code = p_code; v_drap := s.eclair ->> 'g' = 'drapeaux'; v_plus := case when v_drap then 0 else 1000 end; v_n := s.serie + 1;
  select p.* into y from public.qz_pays p where case when v_drap then p.drapeau else p.capitale is not null end
    order by p.id + v_plus = any(s.eclairs), (public._qz_deja(p_code, 'eclair', p.id + v_plus)).nb, abs(p.niveau - (array[1, 2, 2, 3, 3])[v_n]), (public._qz_deja(p_code, 'eclair', p.id + v_plus)).le nulls first, random() limit 1;
  -- Une capitale se demande dans les deux sens, sauf si son nom trahit le pays (Bissau, Alger).
  v_s := case when v_drap then 'drapeau' when random() < 0.5 or position(public._bac_norme(y.capitale) in public._bac_norme(y.nom)) > 0 or position(public._bac_norme(y.nom) in public._bac_norme(y.capitale)) > 0
    or left(public._bac_norme(y.capitale), 4) = left(public._bac_norme(y.nom), 4) then 'capitale' else 'pays' end;
  v_bonne := case when v_s = 'capitale' then y.capitale else y.nom end;
  if v_s = 'capitale' then
    select array_agg(x.v) into v_fausses from (select z.v from (select unnest(y.pieges) as v, 0 as o union all select p.capitale, 1 from public.qz_pays p where p.zone = y.zone and p.id <> y.id and p.capitale is not null) z
      order by z.o = 0 and random() < 0.6 desc, z.o desc, random() limit 3) x;
  else
    select array_agg(x.nom) into v_fausses from (select p.nom from public.qz_pays p where p.id <> y.id and not -p.id = any(y.proches) and (p.zone = y.zone or p.id = any(y.proches))
      order by v_s = 'drapeau' and p.id = any(y.proches) and random() < 0.75 desc, p.zone = y.zone desc, abs(p.niveau - y.niveau), random() limit 3) x;
  end if;
  insert into public.qz_vus (joueur, sorte, ref) select joueur, 'eclair', y.id + v_plus from public.qz_membres where salon = p_code and joue on conflict (joueur, sorte, ref) do update set vu_le = now();
  update public.qz_camps set reponse = null, repondu_le = null, juste = null, exact = false, ms = null, gain = 0 where salon = p_code;
  update public.qz_salons set serie = v_n, eclairs = eclairs || (y.id + v_plus),
    eclair = jsonb_build_object('g', s.eclair ->> 'g', 's', v_s, 'p', y.id, 'r', v_bonne, 'c', (select jsonb_agg(c order by random()) from unnest(v_fausses || v_bonne) c)) where code = p_code;
  perform public._qz_phase(p_code, 'question', case when s.calme then 18 else 10 end);
end $$;
-- La manche suivante. Le thème : jamais sorti dans cette partie, neuf pour les joueurs (sinon le plus ancien), dans la famille la
-- moins servie. Un nombre déjà vu ne revient pas avant 60 jours : un thème prend sa place.
create or replace function public._qz_suivante(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.qz_salons; v_theme int; v_nombre int; v_manche int; v_eclair text; v_milieu boolean;
begin
  select * into s from public.qz_salons where code = p_code; v_milieu := s.eclair is not null and s.serie < 5;
  if s.phase = 'resultat' and ((s.manche >= s.nb_manches and not v_milieu) or (not s.solo and (select count(distinct camp) from public.qz_membres where salon = p_code and joue and vu_le > now() - interval '30 seconds') < 2)) then
    perform public._qz_finir(p_code, s.manche >= s.nb_manches and not v_milieu); return;
  end if;
  if s.phase = 'resultat' and v_milieu then perform public._qz_eclair(p_code); return; end if;
  perform public._qz_clore(p_code);
  v_manche := s.manche + 1;
  -- Une manche éclair sur six (toutes, si on ne joue qu'aux drapeaux ou aux capitales), une « au plus près » sur quatre.
  v_eclair := case when s.jeu <> 'tout' then s.jeu when v_manche % 6 = 3 then case when (s.partie + v_manche / 6) % 2 = 1 then 'drapeaux' else 'capitales' end end;
  if v_eclair is null and v_manche % 4 = 0 and v_manche < s.nb_manches then
    select n.id into v_nombre from public.qz_nombres n where n.actif and n.famille = any(s.familles) and not n.id = any(s.nombres)
      and coalesce((public._qz_deja(p_code, 'nombre', n.id)).le < now() - interval '60 days', true)
      order by (public._qz_deja(p_code, 'nombre', n.id)).nb, random() limit 1;
  end if;
  if v_eclair is null and v_nombre is null then
    select t.id into v_theme from public.qz_themes t where t.id in (select public._qz_tirables(s.familles))
      order by (select count(*) from unnest(s.themes) x where x = t.id),
        (public._qz_deja(p_code, 'theme', t.id)).nb,
        (public._qz_deja(p_code, 'theme', t.id)).le nulls first,
        (select count(*) from unnest(s.themes) x join public.qz_themes u on u.id = x where u.famille = t.famille), random() limit 1;
    if v_theme is null then perform public._qz_finir(p_code, false); return; end if;   -- banque retirée en pleine partie
  end if;
  insert into public.qz_vus (joueur, sorte, ref) select joueur, case when v_nombre is null then 'theme' else 'nombre' end, coalesce(v_nombre, v_theme) from public.qz_membres where salon = p_code and joue and v_eclair is null
    on conflict (joueur, sorte, ref) do update set vu_le = now();
  update public.qz_camps k set note = null, question = null, aide = false, reponse = null, repondu_le = null, juste = null, exact = false, ms = null, bons = 0, cumul = 0, gain = 0, conteste = false, accords = '{}',
    porte = (select m.siege from public.qz_membres m where m.salon = p_code and m.joue and m.camp = k.camp order by (m.vu_le > now() - interval '12 seconds') desc, m.porte_le, m.siege limit 1) where k.salon = p_code;
  update public.qz_membres m set porte_le = v_manche from public.qz_camps k where m.salon = p_code and k.salon = p_code and k.camp = m.camp and k.porte = m.siege;
  update public.qz_salons set manche = v_manche, theme = v_theme, nombre = v_nombre, serie = 0, eclair = case when v_eclair is not null then jsonb_build_object('g', v_eclair) end, graine = md5(random()::text), themes = case when v_theme is null then themes else themes || v_theme end,
    nombres = case when v_nombre is null then nombres else nombres || v_nombre end where code = p_code;
  if v_eclair is not null then perform public._qz_phase(p_code, 'depart', 3);   -- « Prêt ? » : le premier arrive pour tous en même temps
  elsif v_nombre is null then perform public._qz_phase(p_code, 'note', case when s.solo then null when s.calme then 40 else 20 end);
  else perform public._qz_phase(p_code, 'question', case when s.calme then 60 else 35 end); end if;
end $$;
-- Peut-on partir ? Seul : toujours. Sinon deux joueurs présents, et en équipes deux équipes représentées.
create or replace function public._qz_assez(p_code text) returns boolean
language sql stable set search_path to '' as $$
  select s.solo or (count(*) >= 2 and (s.mode = 'chacun' or count(distinct m.equipe) >= 2))
  from public.qz_salons s join public.qz_membres m on m.salon = s.code and m.vu_le > now() - interval '12 seconds' where s.code = p_code group by s.code
$$;
create or replace function public._qz_partie(p_code text) returns boolean
language plpgsql set search_path to '' as $$
declare s public.qz_salons;
begin
  select * into s from public.qz_salons where code = p_code;
  if not coalesce(public._qz_assez(p_code), false) or (s.jeu = 'tout' and not exists (select 1 from public._qz_tirables(s.familles))) then return false; end if;
  update public.qz_membres set joue = vu_le > now() - interval '12 seconds', camp = case when s.mode = 'equipes' then equipe else siege end, pret = false, porte_le = 0 where salon = p_code;
  delete from public.qz_camps where salon = p_code;
  insert into public.qz_camps (salon, camp) select distinct salon, camp from public.qz_membres where salon = p_code and joue;
  update public.qz_salons set partie = partie + 1, manche = 0, complete = false, themes = '{}', nombres = '{}', eclairs = '{}', eclair = null, serie = 0, phase = 'attente' where code = p_code;
  perform public._qz_suivante(p_code);
  return true;
end $$;
-- Ce que l'équipe propose le plus ; à égalité, l'avis du porte-parole, puis le premier siège.
create or replace function public._qz_prop(p_code text, p_camp int) returns text
language sql stable set search_path to '' as $$
  select m.prop from public.qz_membres m join public.qz_camps k on k.salon = m.salon and k.camp = m.camp where m.salon = p_code and m.camp = p_camp and m.joue and m.prop is not null
  group by m.prop order by count(*) desc, bool_or(m.siege = k.porte) desc, min(m.siege) limit 1
$$;
create or replace function public._qz_noter(p_code text, p_camp int, p_note int) returns void
language sql set search_path to '' as $$
  update public.qz_camps k set note = p_note, question = (select q.id from public.qz_questions q join public.qz_salons s on s.theme = q.theme where s.code = p_code and q.niveau = p_note) where k.salon = p_code and k.camp = p_camp
$$;
create or replace function public._qz_questionner(p_code text) returns void
language plpgsql set search_path to '' as $$
declare v record;
begin
  -- Présent, mais sans note à la fin du temps : sa proposition, sinon 5.
  for v in select k.camp, public._qz_prop(p_code, k.camp) as p from public.qz_camps k where k.salon = p_code and k.note is null
      and exists (select 1 from public.qz_membres m where m.salon = p_code and m.joue and m.camp = k.camp and m.vu_le > now() - interval '12 seconds') loop
    perform public._qz_noter(p_code, v.camp, coalesce(v.p::int, 5));
  end loop;
  -- Moins de temps quand personne n'a rien à écrire.
  perform public._qz_phase(p_code, 'question', (select case when exists (select 1 from public.qz_camps k where k.salon = s.code and k.note > 5) then case when s.calme then 75 else 45 end when s.calme then 50 else 30 end from public.qz_salons s where s.code = p_code));
end $$;
-- Les points d'une manche de thème : la note, plus un point au plus rapide de ceux qui ont trouvé (pas seul), le
-- tout doublé à la dernière manche. Une réponse partie toute seule à la fin du temps compte avec tout le temps. Se refait
-- quand une réponse défendue est acceptée : le point du plus rapide peut alors changer de mains.
create or replace function public._qz_points(p_code text) returns void
language sql set search_path to '' as $$
  update public.qz_camps k set exact = x.vite, gain = x.pts, points = k.points - k.gain + x.pts
    from (select c.camp, r.vite, case when c.juste then (c.note + r.vite::int) * case when s.manche = s.nb_manches then 2 else 1 end else 0 end as pts
      from public.qz_salons s join public.qz_camps c on c.salon = s.code
        cross join lateral (select not s.solo and coalesce(c.juste and c.ms = (select min(ms) from public.qz_camps where salon = s.code and juste), false) as vite) r where s.code = p_code) x
    where k.salon = p_code and k.camp = x.camp
$$;
-- Fin de la question : tout est jugé d'un coup, les points sont donnés, les réponses montrées.
create or replace function public._qz_corriger(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.qz_salons; n public.qz_nombres; v_min numeric; v_fois int;
begin
  select * into s from public.qz_salons where code = p_code; v_fois := case when s.manche = s.nb_manches then 2 else 1 end;
  update public.qz_camps k set reponse = public._qz_prop(p_code, k.camp), repondu_le = now(), ms = extract(epoch from now() - s.phase_le) * 1000 where k.salon = p_code and k.repondu_le is null and public._qz_prop(p_code, k.camp) is not null and (s.nombre is not null or k.note is not null);
  if s.eclair is not null then
    -- Un point par bonne réponse. Un de plus au plus rapide (seul : à qui répond vite).
    update public.qz_camps set juste = coalesce(reponse = s.eclair ->> 'r', false) where salon = p_code;
    select min(ms) into v_min from public.qz_camps where salon = p_code and juste;
    update public.qz_camps set exact = juste and ms <= case when not s.solo then v_min when s.calme then 5000 else 3000 end where salon = p_code;
    update public.qz_camps set gain = (juste::int + exact::int) * v_fois, bons = bons + juste::int, cumul = cumul + (juste::int + exact::int) * v_fois where salon = p_code;
  elsif s.nombre is not null then
    select * into n from public.qz_nombres where id = s.nombre;
    select min(abs(public._qz_nombre(reponse)::numeric - n.valeur)) into v_min from public.qz_camps where salon = p_code;
    update public.qz_camps set exact = coalesce(public._qz_nombre(reponse) = n.valeur, false),
      juste = coalesce(abs(public._qz_nombre(reponse)::numeric - n.valeur) <= case when s.solo then n.valeur * 0.2 else v_min end, false) where salon = p_code;
    update public.qz_camps set gain = case when exact then 10 when juste then 5 else 0 end * v_fois where salon = p_code;
  else
    update public.qz_camps k set juste = coalesce(k.reponse is not null and public._qz_juger(k.reponse, q.reponse, q.autres, q.fausses), false) from public.qz_questions q where k.salon = p_code and q.id = k.question;
    perform public._qz_points(p_code);
    update public.qz_questions q set posee = q.posee + x.nb, reussie = q.reussie + x.ok from (select question, count(*)::int as nb, count(*) filter (where juste)::int as ok from public.qz_camps where salon = p_code and question is not null group by question) x where q.id = x.question;
  end if;
  if s.eclair is not null or s.nombre is not null then update public.qz_camps set points = points + gain where salon = p_code; end if;
  perform public._qz_phase(p_code, 'resultat', case when s.eclair is not null and s.serie < 5 then case when s.calme then 6 when s.solo then 3 else 4 end when s.solo then null when s.eclair is not null then case when s.calme then 20 else 12 end when s.calme then 40 else 25 end);
end $$;
-- Faut-il faire avancer la partie maintenant ? À la fin du temps, on laisse 1,5 seconde aux réponses parties au dernier moment.
create or replace function public._qz_du(s public.qz_salons) returns boolean
language sql stable set search_path to '' as $$
  select case when s.phase = 'fin' then false
    when s.phase = 'attente' then not s.solo and (select count(*) >= 2 and bool_and(pret) from public.qz_membres where salon = s.code and vu_le > now() - interval '12 seconds') and coalesce(public._qz_assez(s.code), false)
    when s.phase_fin + case when s.phase = 'depart' or (s.phase = 'resultat' and s.eclair is not null) then interval '0' else interval '1500 milliseconds' end <= now() then true
    when s.phase = 'depart' then false
    when s.phase = 'resultat' then (select coalesce(bool_or(suite), false) and coalesce(bool_and(suite) filter (where vu_le > now() - interval '12 seconds'), true) from public.qz_membres where salon = s.code and joue)
    when s.phase = 'note' then exists (select 1 from public.qz_camps where salon = s.code and note is not null)
      and not exists (select 1 from public.qz_camps k join public.qz_membres m on m.salon = k.salon and m.camp = k.camp and m.joue and m.vu_le > now() - interval '12 seconds' where k.salon = s.code and k.note is null)
    else exists (select 1 from public.qz_camps where salon = s.code and repondu_le is not null)
      and not exists (select 1 from public.qz_camps k join public.qz_membres m on m.salon = k.salon and m.camp = k.camp and m.joue and m.vu_le > now() - interval '12 seconds' where k.salon = s.code and k.repondu_le is null and (k.note is not null or s.nombre is not null or s.eclair is not null)) end
$$;
create or replace function public._qz_avancer(p_code text) returns void
language plpgsql set search_path to '' as $$
declare s public.qz_salons;
begin
  select * into s from public.qz_salons where code = p_code;
  if not found or s.expire_le <= now() or not coalesce(public._qz_du(s), false) then return; end if;
  select * into s from public.qz_salons where code = p_code for update;
  if not coalesce(public._qz_du(s), false) then return; end if;
  if s.phase = 'attente' then perform public._qz_partie(p_code);
  elsif not s.solo and s.phase_fin < now() - interval '10 minutes' then perform public._qz_finir(p_code, false);   -- partie laissée en plan
  elsif s.phase = 'depart' then perform public._qz_eclair(p_code);
  elsif s.phase = 'note' then perform public._qz_questionner(p_code);
  elsif s.phase = 'question' then perform public._qz_corriger(p_code);
  else perform public._qz_suivante(p_code); end if;
end $$;
create or replace function public._qz_prevenir(p_code text, p_de text) returns void
language plpgsql set search_path to '' as $$
declare v_vers text;
begin
  for v_vers in select joueur from public.qz_membres where salon = p_code and joueur <> p_de and vu_le < now() - interval '12 seconds' loop
    if public._conv_amis(p_de, v_vers) then
      delete from public.amis_invitations where de = p_de and vers = v_vers and jeu = 'quiz' and code = p_code;
      insert into public.amis_invitations (de, vers, jeu, code, expire_le) values (p_de, v_vers, 'quiz', p_code, now() + interval '10 minutes');
    end if;
  end loop;
end $$;

-- ---------- Ce que le jeu appelle ----------
-- Les réglages demandés ; en équipes, chacun est réparti quand le mode ou le nombre d'équipes change.
create or replace function public._qz_regler(p_code text, p jsonb) returns void
language plpgsql set search_path to '' as $$
declare a public.qz_salons; s public.qz_salons;
begin
  select * into a from public.qz_salons where code = p_code;
  update public.qz_salons set mode = case when solo then 'chacun' else coalesce(p ->> 'mode', mode) end, nb_equipes = coalesce((p ->> 'equipes')::int, nb_equipes), nb_manches = coalesce((p ->> 'manches')::int, nb_manches), jeu = coalesce(p ->> 'jeu', jeu), calme = coalesce((p ->> 'calme')::boolean, calme),
    familles = case when jsonb_typeof(p -> 'familles') = 'array' then array(select distinct x from jsonb_array_elements_text(p -> 'familles') x) else familles end where code = p_code returning * into s;
  if s.mode = 'equipes' and (a.mode <> 'equipes' or a.nb_equipes <> s.nb_equipes) then
    update public.qz_membres m set equipe = (r.k - 1) % s.nb_equipes from (select joueur, row_number() over (order by siege) as k from public.qz_membres where salon = p_code) r where m.salon = p_code and m.joueur = r.joueur;
  end if;
end $$;
create or replace function public.qz_creer(p_joueur text, p_pseudo text, p_solo boolean default false, p_reglages jsonb default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); v_solo boolean := coalesce(p_solo, false); i int;
begin
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if (select count(*) from public.qz_salons where hote = v_j and cree_le > now() - interval '1 day') >= 60 then return jsonb_build_object('ok', false, 'raison', 'trop_de_salons'); end if;
  delete from public.qz_salons where expire_le < now() - interval '7 days';
  delete from public.qz_vus where vu_le < now() - interval '1 year';
  for i in 1..10 loop
    v_code := upper(translate(substr(md5(random()::text || clock_timestamp()::text), 1, 6), '01', 'KX'));
    exit when not exists (select 1 from public.qz_salons where code = v_code);
  end loop;
  insert into public.qz_salons (code, nom, hote, solo) values (v_code, case when v_solo then 'Partie seul' else 'Salon de ' || v_pseudo end, v_j, v_solo);
  insert into public.qz_membres (salon, joueur, siege, pseudo) values (v_code, v_j, 0, v_pseudo);
  if jsonb_typeof(p_reglages) = 'object' then perform public._qz_regler(v_code, p_reglages); end if;
  if v_solo then
    if not public._qz_partie(v_code) then delete from public.qz_salons where code = v_code; return jsonb_build_object('ok', false, 'raison', 'banque'); end if;
    return jsonb_build_object('ok', true, 'code', v_code, 'salon', public._qz_vue(v_code, v_j));
  end if;
  return jsonb_build_object('ok', true, 'code', v_code);
exception when check_violation or invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('ok', false, 'raison', 'reglages');
end $$;
create or replace function public.qz_rejoindre(p_code text, p_joueur text, p_pseudo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.qz_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_pseudo text := public._amis_pseudo(p_pseudo); v_cours boolean; v_siege int; v_equipe int := 0; v_camp int;
begin
  select * into s from public.qz_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if length(v_j) < 6 or length(v_pseudo) < 1 then return jsonb_build_object('ok', false, 'raison', 'pseudo'); end if;
  if exists (select 1 from public.qz_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', true, 'deja', true); end if;
  if s.solo then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if public._amis_bloque(s.hote, v_j) or public._amis_bloque(v_j, s.hote) then return jsonb_build_object('ok', false, 'raison', 'refuse'); end if;
  if (select count(*) from public.qz_membres where salon = s.code) >= s.max_membres then return jsonb_build_object('ok', false, 'raison', 'complet'); end if;
  if exists (select 1 from public.qz_membres where salon = s.code and lower(pseudo) = lower(v_pseudo)) then return jsonb_build_object('ok', false, 'raison', 'pseudo_pris'); end if;
  v_cours := s.phase not in ('attente', 'fin');
  select min(k) into v_siege from generate_series(0, s.max_membres - 1) k where not exists (select 1 from public.qz_membres where salon = s.code and siege = k);
  if s.mode = 'equipes' then select k into v_equipe from generate_series(0, s.nb_equipes - 1) k order by (select count(*) from public.qz_membres where salon = s.code and equipe = k), k limit 1; end if;
  v_camp := case when s.mode = 'equipes' then v_equipe else v_siege end;
  insert into public.qz_membres (salon, joueur, siege, pseudo, equipe, joue, camp) values (s.code, v_j, v_siege, v_pseudo, v_equipe, v_cours, v_camp);
  -- Arrivé en pleine partie : il joue aussitôt, avec 0 point ou dans l'équipe la moins nombreuse.
  if v_cours then insert into public.qz_camps (salon, camp, porte) values (s.code, v_camp, v_siege) on conflict (salon, camp) do nothing; end if;
  update public.qz_salons set expire_le = now() + interval '30 days' where code = s.code;
  if s.phase = 'attente' then perform public._qz_prevenir(s.code, v_j); end if;
  return jsonb_build_object('ok', true);
end $$;
create or replace function public.qz_reglages(p_code text, p_joueur text, p_reglages jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.qz_salons; v_j text := left(coalesce(p_joueur, ''), 24);
begin
  select * into s from public.qz_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if s.hote <> v_j then return jsonb_build_object('ok', false, 'raison', 'pas_hote'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  if s.phase not in ('attente', 'fin') then return jsonb_build_object('ok', false, 'raison', 'en_cours', 'salon', public._qz_vue(s.code, v_j)); end if;
  perform public._qz_regler(s.code, p_reglages);
  delete from public.revanches where jeu = 'quiz' and code = s.code;   -- règles changées : une revanche déjà acceptée est à accepter à nouveau
  return jsonb_build_object('ok', true, 'salon', public._qz_vue(s.code, v_j));
exception when check_violation or invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('ok', false, 'raison', 'reglages');
end $$;
create or replace function public.qz_equipe(p_code text, p_joueur text, p_equipe int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.qz_salons; v_j text := left(coalesce(p_joueur, ''), 24);
begin
  select * into s from public.qz_salons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found or not exists (select 1 from public.qz_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.phase not in ('attente', 'fin') then return jsonb_build_object('ok', false, 'raison', 'en_cours', 'salon', public._qz_vue(s.code, v_j)); end if;
  if s.mode <> 'equipes' or p_equipe is null or p_equipe not between 0 and s.nb_equipes - 1 then return jsonb_build_object('ok', false, 'raison', 'reglages'); end if;
  update public.qz_membres set equipe = p_equipe, vu_le = now() where salon = s.code and joueur = v_j;
  return jsonb_build_object('ok', true, 'salon', public._qz_vue(s.code, v_j));
end $$;
create or replace function public.qz_pret(p_code text, p_joueur text, p_pret boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.qz_salons;
begin
  select * into s from public.qz_salons where code = v_code for update;
  if not found or not exists (select 1 from public.qz_membres where salon = v_code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme', 'salon', public._qz_vue(v_code, v_j)); end if;
  if s.jeu = 'tout' and not exists (select 1 from public._qz_tirables(s.familles)) then return jsonb_build_object('ok', false, 'raison', 'banque', 'salon', public._qz_vue(v_code, v_j)); end if;
  if s.phase = 'attente' then
    update public.qz_membres set pret = coalesce(p_pret, false), vu_le = now() where salon = v_code and joueur = v_j;
    perform public._qz_avancer(v_code);
    if exists (select 1 from public.qz_salons where code = v_code and partie > 0) then perform public._qz_prevenir(v_code, v_j); end if;
  end if;
  return jsonb_build_object('ok', true, 'salon', public._qz_vue(v_code, v_j));
end $$;
-- Contrôles communs à un geste de jeu : membre, salon ouvert, partie remise à l'heure, écran à jour. null : le geste est
-- recevable. Si le porte-parole a disparu, celui qui fait le geste le remplace.
create or replace function public._qz_refuser(p_code text, p_joueur text, p_pas int, p_phases text[]) returns text
language plpgsql set search_path to '' as $$
declare s public.qz_salons; m public.qz_membres;
begin
  select * into s from public.qz_salons where code = p_code for update;
  if not found then return 'pas_membre'; end if;
  update public.qz_membres set vu_le = now() where salon = p_code and joueur = p_joueur returning * into m;
  if m.joueur is null then return 'pas_membre'; end if;
  if s.expire_le <= now() then return 'ferme'; end if;
  perform public._qz_avancer(p_code);
  select * into s from public.qz_salons where code = p_code;
  if s.pas is distinct from p_pas or not s.phase = any(p_phases) then return 'retard'; end if;
  if not m.joue then return 'pas_membre'; end if;
  update public.qz_camps k set porte = m.siege where k.salon = p_code and k.camp = m.camp and k.porte is distinct from m.siege
    and not exists (select 1 from public.qz_membres o where o.salon = p_code and o.siege = k.porte and o.joue and o.camp = k.camp and o.vu_le > now() - interval '12 seconds');
  return null;
end $$;
-- Une note (1 à 10) ou une réponse. p_valider faux : une simple proposition, que l'équipe voit et qui compte si personne ne
-- valide à temps. Vrai : c'est le choix du camp ; en équipes, seul le porte-parole le peut, sauf en manche éclair, où le
-- premier qui touche répond pour l'équipe. p_ms : le temps mesuré par le téléphone depuis que la question est affichée, pour
-- qu'un réseau lent ne coûte rien ; jamais plus de 4 secondes en dessous de ce que voit le serveur.
create or replace function public.qz_repondre(p_code text, p_joueur text, p_pas int, p_valeur text, p_valider boolean, p_ms int default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.qz_salons; m public.qz_membres; c public.qz_camps; q public.qz_questions; v_non text; v text; v_ms int;
begin
  v_non := public._qz_refuser(v_code, v_j, p_pas, '{note,question}');
  if v_non is null then
    select * into s from public.qz_salons where code = v_code; select * into m from public.qz_membres where salon = v_code and joueur = v_j; select * into c from public.qz_camps where salon = v_code and camp = m.camp;
    v := left(btrim(regexp_replace(coalesce(p_valeur, ''), '[[:space:][:cntrl:]<>]+', ' ', 'g')), 60);
    if s.phase = 'note' then v_non := case when c.note is not null then 'deja' when v !~ '^([1-9]|10)$' then 'note' end;
    else
      if c.note <= 5 then select * into q from public.qz_questions where id = c.question; end if;
      if s.nombre is not null and v <> '' then v := coalesce(public._qz_nombre(v)::text, '?'); end if;
      v_non := case when c.repondu_le is not null then 'deja' when s.eclair is not null then case when v = '' or not s.eclair -> 'c' ? v then 'choix' end when s.nombre is null and c.note is null then 'attends' when s.nombre is not null and v = '?' then 'nombre' when v = '' and coalesce(p_valider, false) then 'vide'
        when c.note <= 5 and s.nombre is null and v <> '' and not v = any(q.fausses || q.reponse) then 'choix' end;
    end if;
    if v_non is null and coalesce(p_valider, false) and s.eclair is null and c.porte is distinct from m.siege then v_non := 'porte'; end if;
    if v_non is null then
      if s.eclair is null and not coalesce(p_valider, false) then update public.qz_membres set prop = nullif(v, '') where salon = v_code and joueur = v_j;
      else
        if s.phase = 'note' then perform public._qz_noter(v_code, m.camp, v::int);
        else
          v_ms := extract(epoch from now() - s.phase_le) * 1000;
          update public.qz_camps set reponse = v, repondu_le = now(), ms = case when p_ms between 0 and v_ms then greatest(p_ms, v_ms - 4000) else v_ms end where salon = v_code and camp = m.camp;
        end if;
        perform public._qz_avancer(v_code);
      end if;
    end if;
  end if;
  return jsonb_build_object('ok', v_non is null, 'raison', v_non, 'salon', public._qz_vue(v_code, v_j));
end $$;
-- L'ancien « Voir 4 réponses » : les écrans restés ouverts depuis la version d'avant le demandent encore. Toujours refusé.
create or replace function public.qz_aide(p_code text, p_joueur text, p_pas int) returns jsonb
language sql security definer set search_path to '' as $$
  select jsonb_build_object('ok', false, 'raison', 'retard', 'salon', public._qz_vue(upper(btrim(coalesce(p_code, ''))), left(coalesce(p_joueur, ''), 24)))
$$;
create or replace function public.qz_suite(p_code text, p_joueur text, p_pas int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); v_non text;
begin
  v_non := public._qz_refuser(v_code, v_j, p_pas, '{resultat}');
  if v_non is null then update public.qz_membres set suite = true where salon = v_code and joueur = v_j; perform public._qz_avancer(v_code); end if;
  return jsonb_build_object('ok', v_non is null, 'raison', v_non, 'salon', public._qz_vue(v_code, v_j));
end $$;
-- Une bonne réponse comptée fausse. Pour son propre camp : demander aux autres (seul : on se fait confiance). Pour un autre
-- camp qui l'a demandé : accepter. Il faut plus de la moitié des autres joueurs présents.
create or replace function public.qz_accorder(p_code text, p_joueur text, p_pas int, p_camp int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.qz_salons; m public.qz_membres; c public.qz_camps; v_non text; v_oui boolean;
begin
  v_non := public._qz_refuser(v_code, v_j, p_pas, '{resultat}');
  if v_non is null then
    select * into s from public.qz_salons where code = v_code; select * into m from public.qz_membres where salon = v_code and joueur = v_j; select * into c from public.qz_camps where salon = v_code and camp = p_camp;
    if c.camp is null or s.nombre is not null or s.eclair is not null or c.note <= 5 or c.juste or c.reponse is null or (c.camp <> m.camp and not c.conteste) then v_non := 'accord'; end if;
  end if;
  if v_non is null then
    if c.camp = m.camp then
      update public.qz_camps set conteste = true where salon = v_code and camp = p_camp;
      if not s.solo then update public.qz_salons set phase_fin = greatest(phase_fin, now() + interval '15 seconds') where code = v_code; end if;
    else update public.qz_camps set accords = array(select distinct x from unnest(accords || m.siege) x) where salon = v_code and camp = p_camp; end if;
    select s.solo or count(*) filter (where o.siege = any(k.accords)) * 2 > count(*) into v_oui from public.qz_camps k join public.qz_membres o on o.salon = k.salon and o.joue and o.camp <> k.camp and (o.vu_le > now() - interval '12 seconds' or o.siege = any(k.accords))
      where k.salon = v_code and k.camp = p_camp;
    if v_oui or s.solo then
      update public.qz_camps set juste = true where salon = v_code and camp = p_camp; perform public._qz_points(v_code);
      update public.qz_questions set reussie = reussie + 1 where id = c.question;
    end if;
  end if;
  return jsonb_build_object('ok', v_non is null, 'raison', v_non, 'salon', public._qz_vue(v_code, v_j));
end $$;
-- Signaler la question qu'on vient de voir. Une fois par question et par appareil, 30 par jour au plus.
create or replace function public.qz_signaler(p_code text, p_joueur text, p_question int, p_motif text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.qz_salons; v_j text := left(coalesce(p_joueur, ''), 24); v_ref int;
begin
  select * into s from public.qz_salons where code = upper(btrim(coalesce(p_code, '')));
  if not found or s.phase <> 'resultat' or not exists (select 1 from public.qz_membres where salon = s.code and joueur = v_j) then return jsonb_build_object('ok', false, 'raison', 'retard'); end if;
  if p_motif is null or p_motif not in ('fausse', 'ambigue', 'ecrite', 'niveau') then return jsonb_build_object('ok', false, 'raison', 'motif'); end if;
  if s.nombre is not null then v_ref := s.nombre; else select question into v_ref from public.qz_camps where salon = s.code and question = p_question limit 1; end if;
  if v_ref is null then return jsonb_build_object('ok', false, 'raison', 'retard'); end if;
  if (select count(*) from public.qz_signalements where joueur = v_j and cree_le > now() - interval '1 day') >= 30 then return jsonb_build_object('ok', false, 'raison', 'trop'); end if;
  insert into public.qz_signalements (sorte, ref, joueur, motif) values (case when s.nombre is not null then 'nombre' else 'question' end, v_ref, v_j, p_motif)
    on conflict (sorte, ref, joueur) do update set motif = excluded.motif, cree_le = now(), traite_le = null;
  return jsonb_build_object('ok', true);
end $$;
create or replace function public.qz_abandonner(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_j text := left(coalesce(p_joueur, ''), 24); s public.qz_salons; m public.qz_membres;
begin
  select * into s from public.qz_salons where code = v_code for update;
  select * into m from public.qz_membres where salon = v_code and joueur = v_j;
  if m.joueur is null then return jsonb_build_object('ok', false, 'raison', 'pas_membre'); end if;
  if s.expire_le > now() and s.phase not in ('attente', 'fin') and m.joue then
    update public.qz_membres set joue = false, prop = null where salon = v_code and joueur = v_j;
    if s.solo or (select count(distinct camp) from public.qz_membres where salon = v_code and joue) < 2 then perform public._qz_finir(v_code, false);
    else perform public._qz_avancer(v_code); end if;
  end if;
  return jsonb_build_object('ok', true, 'salon', public._qz_vue(v_code, v_j));
end $$;
create or replace function public.qz_etat(p_code text, p_joueur text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_j text := left(coalesce(p_joueur, ''), 24); v_code text := upper(btrim(coalesce(p_code, ''))); v_du boolean;
begin
  -- Toujours le salon avant ses membres, comme les autres fonctions : sinon deux téléphones qui appellent en même temps se
  -- bloquent l'un l'autre. Quand rien n'est à faire avancer, le salon n'est pas touché ; ce qui change ici attend l'appel suivant.
  select public._qz_du(s) into v_du from public.qz_salons s where s.code = v_code;
  if v_du then perform 1 from public.qz_salons where code = v_code for update; end if;
  update public.qz_membres set vu_le = now() where salon = v_code and joueur = v_j;
  if found then update public.amis_invitations set etat = 'acceptee' where vers = v_j and jeu = 'quiz' and code = v_code and etat = 'envoyee'; end if;
  if v_du then perform public._qz_avancer(v_code); end if;
  return public._qz_vue(v_code, v_j);
end $$;
-- Appelée par rv_repondre quand tout le monde a accepté la revanche.
create or replace function public._qz_relancer(p_code text, p_joueur text, p_partie int) returns jsonb
language plpgsql set search_path to '' as $$
declare s public.qz_salons;
begin
  select * into s from public.qz_salons where code = p_code for update;
  if not found or s.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'ferme'); end if;
  update public.qz_membres set vu_le = now() where salon = p_code and joueur = p_joueur;
  if s.phase = 'fin' and s.partie = p_partie and not public._qz_partie(p_code) then return jsonb_build_object('ok', false, 'raison', 'seul'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Tableau de bord (admin.html, code vérifié par _verifier_admin) ----------
create or replace function public.a_quiz(code text) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  perform public._verifier_admin(code);
  return jsonb_build_object('themes', (select count(*) from public._qz_tirables('{scolaire,science,culture,actu,loisir,mature,improbable}')), 'nombres', (select count(*) from public.qz_nombres where actif),
    'signalements', (select coalesce(jsonb_agg(jsonb_build_object('sorte', x.sorte, 'ref', x.ref, 'nb', x.nb, 'motifs', x.motifs, 'le', x.le, 'traite', x.traite, 'actif', coalesce(q.actif, n.actif), 'theme', coalesce(t.titre, 'Au plus près'), 'niveau', q.niveau,
        'question', coalesce(q.question, n.question), 'reponse', coalesce(q.reponse, n.valeur || ' ' || n.unite), 'source', coalesce(q.source, n.source), 'lien', coalesce(q.lien, n.lien), 'posee', q.posee, 'reussie', q.reussie) order by x.traite, x.nb desc, x.le desc), '[]'::jsonb)
      from (select sorte, ref, count(*)::int as nb, max(cree_le) as le, bool_and(traite_le is not null) as traite, (select jsonb_object_agg(y.motif, y.nb) from (select z.motif, count(*)::int as nb from public.qz_signalements z where z.sorte = g.sorte and z.ref = g.ref group by z.motif) y) as motifs
            from public.qz_signalements g group by sorte, ref order by bool_and(traite_le is not null), max(cree_le) desc limit 100) x
      left join public.qz_questions q on x.sorte = 'question' and q.id = x.ref left join public.qz_themes t on t.id = q.theme left join public.qz_nombres n on x.sorte = 'nombre' and n.id = x.ref));
end $$;
-- Charger ou corriger la banque depuis admin.html : le fichier préparé à part ({ themes: [{ id, famille, ico, titre, questions:
-- [[question, réponse, autres, fausses, explication, source, lien], … dix] }], nombres: [{ id, famille, ico, question, valeur,
-- unite, explication, source, lien }] }), envoyé par morceaux. Tout ou rien par morceau. Une question retirée le reste, sauf si
-- son texte a changé ; le compte des réussites est gardé, sauf dans le même cas.
create or replace function public.a_quiz_charger(code text, p_banque jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare t jsonb; q jsonb; i int; v_themes int := 0; v_nombres int := 0; l constant text := 'https://';
begin
  perform public._verifier_admin(code);
  for t in select x from jsonb_array_elements(coalesce(p_banque -> 'themes', '[]'::jsonb)) x loop
    if jsonb_array_length(t -> 'questions') <> 10 then raise exception 'Le thème % n''a pas dix questions.', t ->> 'titre'; end if;
    insert into public.qz_themes (id, famille, titre, ico) values ((t ->> 'id')::int, t ->> 'famille', t ->> 'titre', t ->> 'ico')
      on conflict (id) do update set famille = excluded.famille, titre = excluded.titre, ico = excluded.ico;
    for i in 1..10 loop
      q := t -> 'questions' -> (i - 1);
      if coalesce(q ->> 6, '') <> '' and left(q ->> 6, 8) <> l then raise exception 'Lien refusé : %', q ->> 6; end if;
      insert into public.qz_questions as o (id, theme, niveau, question, reponse, autres, fausses, explication, source, lien)
        values ((t ->> 'id')::int * 100 + i, (t ->> 'id')::int, i, q ->> 0, q ->> 1, array(select jsonb_array_elements_text(q -> 2)), array(select jsonb_array_elements_text(q -> 3)), q ->> 4, q ->> 5, coalesce(q ->> 6, ''))
        on conflict (id) do update set question = excluded.question, reponse = excluded.reponse, autres = excluded.autres, fausses = excluded.fausses, explication = excluded.explication, source = excluded.source, lien = excluded.lien,
          actif = o.actif or o.question <> excluded.question, posee = case when o.question = excluded.question then o.posee else 0 end, reussie = case when o.question = excluded.question then o.reussie else 0 end;
    end loop;
    v_themes := v_themes + 1;
  end loop;
  for t in select x from jsonb_array_elements(coalesce(p_banque -> 'nombres', '[]'::jsonb)) x loop
    if coalesce(t ->> 'lien', '') <> '' and left(t ->> 'lien', 8) <> l then raise exception 'Lien refusé : %', t ->> 'lien'; end if;
    insert into public.qz_nombres as o (id, famille, ico, question, valeur, unite, explication, source, lien)
      values ((t ->> 'id')::int, t ->> 'famille', t ->> 'ico', t ->> 'question', (t ->> 'valeur')::bigint, t ->> 'unite', t ->> 'explication', t ->> 'source', coalesce(t ->> 'lien', ''))
      on conflict (id) do update set famille = excluded.famille, ico = excluded.ico, question = excluded.question, valeur = excluded.valeur, unite = excluded.unite, explication = excluded.explication, source = excluded.source, lien = excluded.lien,
        actif = o.actif or o.question <> excluded.question;
    v_nombres := v_nombres + 1;
  end loop;
  return jsonb_build_object('ok', true, 'themes', v_themes, 'nombres', v_nombres);
end $$;
-- p_actif faux : la question (et donc son thème) n'est plus tirée. Le signalement est rangé.
create or replace function public.a_quiz_traiter(code text, p_sorte text, p_ref int, p_actif boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  perform public._verifier_admin(code);
  if p_sorte = 'question' then update public.qz_questions set actif = coalesce(p_actif, true) where id = p_ref; else update public.qz_nombres set actif = coalesce(p_actif, true) where id = p_ref; end if;
  update public.qz_signalements set traite_le = now() where sorte = p_sorte and ref = p_ref;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Droits ----------
do $$
declare v record;
begin
  for v in select p.oid::regprocedure::text as f, p.proname not like '\_%' as publique from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'qz\_%' or p.proname like '\_qz\_%' or p.proname in ('a_quiz', 'a_quiz_traiter', 'a_quiz_charger')) loop
    execute format('revoke all on function %s from public, anon, authenticated', v.f);
    if v.publique then execute format('grant execute on function %s to anon', v.f); end if;
  end loop;
end $$;

-- ---------- Les fonctions communes apprennent le jeu « quiz » ----------
do $patch$
declare v record; d text;
begin
  for v in select * from (values
    (1, '_conv_salon', $a$from public.fx_salons s left join public.fx_membres m on m.salon = s.code where s.code = p_code group by s.code;
$a$, $b$from public.fx_salons s left join public.fx_membres m on m.salon = s.code where s.code = p_code group by s.code;
  elsif p_jeu = 'quiz' then
    select jsonb_build_object('ouvert', s.expire_le > now(), 'max', s.max_membres, 'nb', count(m.joueur)::int, 'membre', coalesce(bool_or(m.joueur = p_joueur), false), 'a_moi', false) into r
    from public.qz_salons s left join public.qz_membres m on m.salon = s.code where s.code = p_code and not s.solo group by s.code;
$b$),
    (2, '_conv_bilan', $a$from public.fx_membres where salon = p_code and parties > 0;
$a$, $b$from public.fx_membres where salon = p_code and parties > 0;
  elsif p_jeu = 'quiz' then
    select s.finies into v_n from public.qz_salons s where s.code = p_code;
    select jsonb_agg(jsonb_build_object('j', joueur, 'p', pseudo, 'v', victoires) order by victoires desc, pseudo) into v_scores from public.qz_membres where salon = p_code and parties > 0;
$b$),
    (3, 'am_inviter', $a$    when 'semblant' then exists$a$, $b$    when 'quiz' then exists (select 1 from public.qz_membres m join public.qz_salons s on s.code = m.salon where m.salon = v_code and m.joueur = v_j and s.expire_le > now() and not s.solo)
    when 'semblant' then exists$b$),
    (4, '_amis_bloquer', $a$and exists (select 1 from public.fx_membres where salon = s.code and joueur = p_cible);
$a$, $b$and exists (select 1 from public.fx_membres where salon = s.code and joueur = p_cible);
  update public.qz_salons s set expire_le = now() where s.expire_le > now() and s.hote in (p_qui, p_cible)
    and exists (select 1 from public.qz_membres where salon = s.code and joueur = p_qui) and exists (select 1 from public.qz_membres where salon = s.code and joueur = p_cible);
$b$),
    (5, '_amis_cible', $a$  elsif p_cible ->> 'jeu' = 'semblant' then$a$, $b$  elsif p_cible ->> 'jeu' = 'quiz' then
    select pseudo into v_moi from public.qz_membres where salon = v_salon and joueur = p_joueur;
    if not found then return null; end if;
    select joueur, pseudo into v_cible, v_pseudo from public.qz_membres where salon = v_salon and lower(pseudo) = lower(btrim(coalesce(p_cible ->> 'pseudo', '')));
  elsif p_cible ->> 'jeu' = 'semblant' then$b$),
    (7, 'am_signaler', $a$               union all   -- depuis une conversation$a$, $b$               union all
               select k.camp, k.reponse from public.qz_camps k join public.qz_membres m on m.salon = k.salon and m.camp = k.camp where p_cible ->> 'jeu' = 'quiz' and k.reponse is not null and m.salon = c ->> 'salon' and m.joueur = c ->> 'joueur'
               union all   -- depuis une conversation$b$),
    (8, '_rv_salon', $a$    when 'semblant' then$a$, $b$    when 'quiz' then v_table := 'qz_membres'; select jsonb_build_object('partie', partie, 'finie', phase = 'fin', 'hote', hote, 'min', case when solo then 1 else 2 end) into r from public.qz_salons where code = p_code;
    when 'semblant' then$b$),
    (9, '_rv_etat', $a$ when 'semblant' then$a$, $b$ when 'quiz' then public._qz_vue(p_code, p_joueur) when 'semblant' then$b$),
    (10, 'rv_repondre', $a$ when 'semblant' then public._fx_relancer$a$, $b$ when 'quiz' then public._qz_relancer(v_code, v_j, p_partie::int) when 'semblant' then public._fx_relancer$b$),
    (11, 'rv_repondre', $a$ when 'semblant' then perform$a$, $b$ when 'quiz' then perform public._qz_prevenir(v_code, v_j); when 'semblant' then perform$b$)
  ) t(n, f, a, b) order by n loop
    select pg_catalog.pg_get_functiondef(p.oid) into strict d from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = v.f;
    if position(v.b in d) > 0 then continue; end if;   -- déjà fait
    if (length(d) - length(replace(d, v.a, ''))) <> length(v.a) then raise exception 'Quiz éclair : texte attendu absent ou en double dans % (%). Rejouer sql/2026-12-27_poker.sql, puis ce fichier.', v.f, v.n; end if;
    execute replace(d, v.a, v.b);
  end loop;
end $patch$;

commit;
