# Incertitudes

Chaque doute sur les données ou les règles de calcul est noté ici, avec sa source et son statut.

## Données

### D1. Les poids des mods ne viennent pas du jeu (ouvert)
- RePoE PoE2 0.5.5.7 : tous les `spawn_weights` valent 0 ou 1 (mesuré le 10/11/2026 sur https://repoe-fork.github.io/poe2/mods.min.json).
- poe2db : « Modifier weight information cannot be obtained from game files » (https://poe2db.tw/us/Rings).
- Craft of Exile : poids PoE2 estimés (recombinateurs, Prohibited Library + annonces du trade), biais reconnus (https://www.craftofexile.com/weightings?game=poe2).
- Choix retenu : poids « DropChance » de poe2db, tels que rassemblés par POE2_HTC (AGPL-3.0, https://github.com/Dboire9/POE2_HTC, `data/patches/0.5.0/mods.json`).
- Conséquence : nos probabilités ne sont pas plus justes que ces estimations. Non prouvé que poe2db et Craft of Exile utilisent les mêmes poids → l'étape 1 le teste.
- Vérification complète du 12/11/2026 : tableaux de poids de CoE relevés sur 21 classes (bottes, gants, casques, armures, bagues aux niveaux 82 et 45, amulettes, ceintures, arcs, baguettes, bâtons, carquois, sceptres, focus, lances, arbalètes, masses à une et deux mains, bâtons de combat, rondaches, boucliers) : **poids identiques pour tous les mods**, totaux compris, sauf les 5 mods à poids inconnu (D5). Au niveau 45, CoE retient les mêmes paliers que nous.

### D2. Décalage de patch (ouvert)
- Poids POE2_HTC : patch 0.5.0 (générés le 04/07/2026). RePoE : 0.5.5.7. CLAUDE.md (d'après Craft of Exile) : 0.5.5.5.
- Mesuré le 10/11/2026 avec `npm run check-data` (RePoE 0.5.5.7) : sur 7 170 paliers, 6 812 identiques, 310 dans une autre unité (régénération par minute, etc.), 0 à un autre niveau ; les 48 introuvables sont tous des Tablettes. Les 1 488 paliers d'équipement de RePoE sont tous dans nos données, sauf 33 de bases qu'on ne gère pas (armures Force/Dextérité/Intelligence, canons, cannes à pêche, restes Elder/Shaper). La structure (niveaux, valeurs) est donc celle de 0.5.5.7.
- Reste inconnu : les poids ont pu changer entre 0.5.0 et 0.5.5.x (RePoE ne les a pas, D1).
- 12/11/2026, RePoE 0.5.5.8 (version actuelle du jeu) : 6 812 paliers identiques, 298 dans une autre unité, 12 « autres valeurs » qui sont le vol de vie d'une rune écrit en centièmes, 0 à un autre niveau. Dans l'autre sens, les 1 326 paliers d'équipement du jeu sont tous dans nos données, et sur 50 classes les listes de mods de nos tirages sont exactement celles que les règles du jeu (tags des bases) permettent. Poids : voir D1 (identiques à CoE).
- 16/11/2026, passage à RePoE 0.5.5.9 (commit 1bd177d5) : aucun mod du jeu changé par rapport à 0.5.5.8 (seul ajout : le champ « grants_skill_gems », vide, inutilisé). `npm run check-data` et `check-game.ts` donnent les mêmes chiffres qu'au 12/11 (6 812 identiques, 0 à un autre niveau ; 0 absent, 0 en trop). POE2_HTC n'a changé que ses prix, EE2 rien. Poids non recomparés : CoE affiche encore 0.5.5.5, donc les mêmes poids qu'à la comparaison du 12/11. Non vérifié : un changement de poids sans changement de mod (les poids ne sont pas dans RePoE).

### D3. Essences (ouvert)
- RePoE PoE2 n'a pas de `essences.json` (il existe pour PoE1). Le lien essence → mod garanti vient de POE2_HTC (`essences.json`, construit depuis poe2db).
- Recoupé le 11/11/2026 avec la liste d'essences de CoE (0.5.5.5) : identique sur le bouclier (Pavois vaal), et sur ceinture et bague sauf l'Essence of the Infinite (Lesser, normale, Greater), que CoE propose sur ceintures et bagues et que nos données n'ont pas (seulement Perfect sur amulette ; bottes et gants l'ont). Les fichiers du jeu (RePoE 0.5.5.7) ne la décrivent que par « essence_grants_additional_attributes » (9-12, 17-20, 25-27) : quel attribut, et avec quelle chance, n'est pas dit. Pas ajoutée ce jour-là ; ajoutée le 12/11/2026 (plus bas).
- Le dossier « 0.5 » de POE2_HTC (juillet 2026, « values NOT yet verified ») l'a sur bagues et amulettes mais pas sur ceintures : pas repris.
- Corrigé le 12/11/2026 : quand une essence a plusieurs mods possibles sur une classe (Essence of the Infinite sur une base Dex/Int, For/Dex, For/Int : 37 cas), l'overlay ne prenait que le premier (Dextérité à 100 %). Il les répartit maintenant à parts égales, comme CoE (1500 / 1500 sur un bouclier For/Int).
- Couverture complétée le 12/11/2026 (0.0.43, `essences_extra.json`) : sur poe2db, une page par essence et par niveau (82 pages, alliages exclus), comparée classe par classe avec nos données. Les 1 204 couples (classe, niveau) déjà présents ont le même côté et les mêmes valeurs. Manquaient seulement :
  - Essence of Enhancement (Lesser, normale, Greater) sur boucliers, rondaches et focus : préfixe 27-42 / 56-67 / 68-79 %, comme sur les armures ;
  - Essence of the Infinite (Lesser, normale, Greater) sur 16 classes : masses à une et deux mains, lances, arcs, bâtons de combat, bâtons, baguettes, sceptres, bagues, amulettes, ceintures, carquois, arbalètes, boucliers, rondaches, focus ;
  - Essence of Hysteria sur les focus : suffixe « (20—23)% increased Energy Shield Recharge Rate ».
  Ajoutés : 86 mods, chaque palier avec le lien de sa page ; le mod du jeu (« codes ») et son niveau viennent de la page poe2db de la classe (18 pages). Même forme que les mods de POE2_HTC pour la même essence sur une armure (contrôlé).
- Cause : POE2_HTC ne garde une ligne de poe2db que si elle porte l'attribut d'une armure (« str_armour »…). Les lignes de ces essences portent ces tags : les classes sans variante d'attribut (bijoux, ceintures, armes, rondaches, focus) et les boucliers (« str_shield ») les perdaient.
- Infinite, attribut donné : poe2db liste Force, Dextérité et Intelligence sur toutes les classes, les mêmes trois mods partout, sans dire lequel sort. Nos données gardent sur une armure l'attribut de sa base (For/Int : Force ou Intelligence), comme CoE (1500 / 1500 sur un bouclier For/Int) : même règle pour les boucliers ; ailleurs, les trois à parts égales (une ceinture n'a pourtant que la Force en mod normal). Les deux règles sont des suppositions : l'Infinite, à tous les niveaux, est marquée « non vérifié » dans le panneau. Le mod affiché (« +# to Strength, Dexterity or Intelligence ») est le même quel que soit l'attribut : seule la suite d'un craft en dépend (famille Force, Dextérité ou Intelligence déjà prise).
- Pas recoupé avec CoE : sa liste d'essences sur une ceinture, une bague, un focus.
- 13/12/2026, jeu 1.0.0 : les essences de POE2_HTC 1.0.0 n'ont toujours aucun de ces 256 couples (même cause). `essences_extra.json` est repris tel quel (boucliers renommés en Tower_Shields, Targes, Crest_Shields), pas revérifié sur poe2db 1.0. Les notes officielles 1.0.0 ne changent aucune essence, sauf la Brèche (D6).
- Écart relevé, non corrigé : poe2db liste « Mark of the Abyssal Lord » (Essence of the Abyss) en préfixe et en suffixe, et le jeu a deux mods (EssenceAbyssPrefix, EssenceAbyssSuffix, RePoE). Nos données n'ont que le préfixe. Quand le jeu donne l'un ou l'autre n'est pas écrit.

### D4. Désécration (ouvert)
- 303 mods désécrés d'objets dans RePoE, poids 0/1. POE2_HTC fixe tous leurs poids à 2500 « par hypothèse » (pas une mesure). Tout calcul de désécration sera marqué « non vérifié ».
- POE2_HTC ne donne pas leurs ids de stats : reliés par texte anglais à EE2 (R16), comme ceux des mods d'essence (`stats_by_text.json` : 220 textes sur 227).
- Listes complétées le 12/11/2026 depuis RePoE 0.5.5.8 : 72 mods profanés du jeu manquaient à POE2_HTC (surtout les mods « Abyss » d'armure : gants, casques, armures, boucliers, rondaches ; CoE les liste aussi), ajoutés (`desecrated_extra.json`) ; 12 autres avaient des ids de stats absents ou différents, remplacés par ceux du jeu. Contrôle : sur 736 mods profanés possibles d'après le jeu, aucun absent, aucun en trop. Sans ce complément, un tel mod révélé sur un objet empêchait sa lecture.

### D5. Dix mods ont un poids de 1 (signalé dans le panneau)
- Dans `mods.json` 0.5.0, 10 mods normaux ont des paliers à poids 1 : Vitesse d'incantation (bagues, amulettes), Recharge du bouclier d'énergie (armures int, dex/int, str/int), Flèche supplémentaire (carquois) sur tous leurs paliers ; vol de vie et de mana (arcs, arbalètes) sur leur palier 1 seulement.
- C'est un poids inconnu, pas « très rare » : le tableau de CoE donne 1000 par palier à la Vitesse d'incantation des bagues (11/11/2026). poe2db n'affiche pas ces poids sur ses pages. On ne reprend pas le chiffre de CoE (CLAUDE.md, règle 2).
- 11/11/2026 : le panneau marque ces mods et paliers « poids inconnu », prévient pour toute la classe (leur chance affichée est presque nulle, celle des autres mods un peu trop haute : jusqu'à environ 5 % sur une bague si le vrai poids est 5000) et quand un mod voulu en fait partie.
- 12/11/2026 : ce sont les seuls écarts de poids avec CoE sur 21 classes (D1). poe2db ne les donne toujours pas : pas de source autorisée pour les compléter.

### D6. Données du jeu 1.0.0 (13/12/2026, overlay 1.0.0)
- Sources : POE2_HTC branche « beta », commit 622e4e8c (13/12/2026, dossier `data/patches/1.0.0`, pas encore sur sa branche principale) ; RePoE 5fd57bd5 (export 1.0.0.2.8, le client dont POE2_HTC tire sa structure) ; EE2 275b5aa1 (données 1.0). `data/patches/0.5.0` reste figé : les tests y gardent leurs chiffres exacts ; l'installateur n'emporte que la 1.0.0.
- Poids estimés : poe2db n'avait pas encore publié tous les poids 1.0. POE2_HTC les estime (même mod sur d'autres armes, même mod en 0.5.0, anciens boucliers) et marque chaque palier estimé (`weightSource`) : 1 008 paliers sur 16 classes (épées, dagues, boucliers, baguettes, bâtons…) ; 34 classes sur 58 ont au moins un mod estimé ou inconnu. 124 paliers sans équivalent restent à 1 (poids inconnu, D5). Le panneau marque « poids estimé » sur ces mods et paliers, prévient pour la classe, et quand un mod voulu en fait partie. À refaire quand POE2_HTC publiera les vrais poids : changer le commit dans `scripts/fetch-data.ts`, `npm run fetch-data`.
- Structure : `npm run check-data` (RePoE 1.0) : 7 554 paliers, 7 167 identiques, 322 dans une autre unité, 17 « autres valeurs » qui sont des unités aussi (charges de flacon par minute / par seconde, vol de vie en centièmes), 0 à un autre niveau, 48 introuvables (Tablettes, comme avant). `check-game.ts` : listes des tirages normaux identiques au jeu sur toutes les classes.
- Désécration : POE2_HTC (pages de poe2db) gardait sur les Pavois et les Écus la parade (passée aux Targes en 1.0) et sur les Pavois et Targes la recharge du Bouclier d'énergie, que les fichiers du jeu n'y autorisent plus : 8 mods retirés de ces listes (`desecrated_extra.json`, `removed`). Reste un écart : le mod profané d'Amanamu des baguettes « #% more Spell Damage / Minions deal #% increased Damage » n'a pas d'ids de stats (texte absent d'EE2) : compté dans les chances, mais pas reconnu sur un objet lu en jeu.
- Textes français : EE2 1.0 regroupe parfois plusieurs stats sous une ligne (Évasion locale ou globale) ; `fetch-data` les lit toutes. Il ne marque plus « plus rapide » (Activation des Malédictions, rune des gants) comme valeur négative : marque remise dans le script. Jusqu'au 24/12/2026, 42 puis 30 bases n'avaient pas de nom français (il en reste 9, T3) ; au départ, 42 sur 1 644 n'avaient pas de nom français dans EE2 (surtout des « Runeforged »/« Runemastered », et Winged Dagger, Fine Bracers, Chain Vestments…) : un tel objet n'est pas reconnu.
- Notes officielles 1.0.0 (https://pathofexile2.com/community/post/683, lues le 13/12/2026, hotfixes 1 à 7 compris) : aucune orbe, aucun omen d'artisanat, aucun os ni aucune essence ne change, sauf : Orbe de fracture (R10) et Essence of the Breach (« now applies +20% to Maximum Quality as a Fractured Modifier ») . Modélisé depuis l'overlay 1.0.1 : texte de l'objet dans les fichiers du jeu (RePoE 5fd57bd5) « Removes a random modifier and augments a Rare item with a new guaranteed Fractured Crafted modifier » ; le mod garanti est donc fissuré (jamais retiré ensuite) et d'artisanat (pas proposé si l'objet a déjà un mod d'artisanat, comme les alliages, R21). Les chances restent marquées « non vérifié » : aucun outil de référence ne calcule encore cette essence. Le nouveau matériau de la ligue (remplace des mods par des mods fissurés au hasard) n'est pas nommé ni chiffré : pas modélisé.

- Mise à jour du 22/12/2026 (jeu 1.0.0.5.3) : POE2_HTC edfe733f, RePoE 789d4e61, EE2 153d8ecf. Mods ordinaires (hors rune) : aucun poids, palier, niveau ni valeur changé ; 58 classes sans écart de liste avec le jeu (check-game). Changé : mods de rune « Destruction » et « âme » séparés (feu, froid, foudre, élémentaire ; Esprit ou Mana) au lieu d'un seul mod mélangé ; Essence de l'Infini nommée par attribut ; 3 mods de Sang retirés des boucliers et focus ; drain des coups d'ouverture de Sang de 1 % à 30 %. Les poids estimés le restent : poe2db ne les a pas encore publiés.
- Les scripts n'interrogent plus l'API du site d'échange : 40 textes français relevés avant sont figés dans data/lang/fr-site.json, ceux des mods de Sang dans conquerors.json.
- Corrigé le 22/12/2026 : EE2 range les variantes d'une stat dans un ordre différent en anglais et en français (« Arc » → « Orage », « Allocates Bounty Hunter » → « Chair augmentée »). 1 449 textes remis d'après les fichiers français du jeu (RePoE), hors mods de craft. « Summon Spectre » et « Tamed Companion » restent en anglais : pas de nom de gemme correspondant.
- Prix sur les objets (images) : sur une vraie capture de réserve (1440 de haut), 11 objets visibles sur 11 reconnus ; réduite à 1080, 8 sur 11, aucun faux. Non reconnus : images partagées par plusieurs objets (Orbe exalté / supérieur / parfait, gemmes brutes par niveau…), objets cachés sous une info-bulle, réserves à petites cases. Pas encore vus en jeu : fenêtre de Rituel, onglets spéciaux (Monétaires, Essences…).
- Échange de monnaies en jeu (« Je veux ») : jusqu'à la 1.0.9, un nom sur deux lignes (« Rune de la Résolution / majeure ») recevait le prix de la version normale. Corrigé dans la 1.0.10 d'après l'écran du joueur (page des runes : 37 noms sur 38 lus, aucun faux ; le 38e, « Rune de Charge mineure », n'est peut-être pas coté) ; les autres pages n'ont pas été vues. Si la 2e ligne risque de ne pas avoir été lue, rien n'est affiché. Image réduite à 1080 : 25 à 32 noms sur 38, aucun faux.
- Uniques au survol : prix des annonces relevées par poe.ninja (774 variantes, nom et base exigés car une base runeforgée change tout), pas des ventes ; ne tient pas compte des valeurs tirées. « ? » si moins de 10 annonces ou objet corrompu. Essayé sur des info-bulles fabriquées seulement, pas encore en jeu.
- Réserve à la manette (capture du joueur, 1440 de haut, onglet Monétaires) : autre disposition et autre éclairage ; 26 objets reconnus sur 34 (5 avant correction), même résultat sur 23 images. Manquent : 4 objets sans image ressemblante chez poe.ninja, 2 présages trop ressemblants, la pierre à aiguiser et l'Etcher (coins de la case presque cachés). Orbes simple, supérieure et parfaite : départagées par « II » / « III », vu pour « II » seulement. Info-bulle à la manette : pas encore vue. Clignotement signalé par le joueur : pas reproduit ; un prix reste maintenant affiché si une seule lecture le rate.
- Uniques à l'image (506 images) : pages fabriquées à 1440 de haut, 503 sur 506 reconnus, aucun faux ; réduites à 1080, 117 sur 149, aucun faux. Sur une vraie capture de marchand (fond rouge), 2 uniques reconnus, vérifiés à l'œil. Il faut au moins deux cases à fond bleu nuit à l'écran pour trouver la grille. « ? » quand la base normale et la runeforgée ont des prix éloignés (258 images sur 506), car l'image ne les distingue pas toujours ; l'image ne dit pas non plus si l'objet est corrompu ni ses valeurs. Pas encore vu dans un vrai onglet Uniques.
- Objets magiques et rares : leur image ne dit rien de leur prix. Prix gardé affiché après F2, tant que l'objet et les cases autour ne changent pas (200 au plus, oubliés à la fermeture de l'overlay) ; si un voisin bouge, refaire F2.
- Équipements : prix d'après les 10 annonces les moins chères ayant tous les mods au même palier ou mieux (3 sur 4 s'il y en a moins de 3) : du moins cher au prix du milieu. Ne tient pas compte des valeurs exactes ni de l'attrait d'une combinaison de mods.
- Prix au survol : reconnaissance essayée sur une image fabriquée (10 noms sur 10, 0,2 s), pas encore en jeu. Fenêtre de Rituel : que des images, donc seulement le prix de l'objet survolé. Annonces : prix demandés par les vendeurs, pas prix de vente ; « Mods » compte les mods de même type, sans vérifier leur valeur.
- **Passage à la 1.0.1 (24/12/2026)** : RePoE a81cb433 (jeu 1.0.1.2.2), POE2_HTC c2dd71e7 (branche beta). Avant, 22 paliers de dégâts (sorts, feu, froid, foudre, chaos, sur bagues et amulettes) avaient d'autres valeurs que le jeu. Après : `check-repoe.ts` 7 594 paliers, 7 169 identiques, 322 dans une autre unité, 17 « autres valeurs » (unités, comme avant), 0 à un autre niveau, 86 introuvables (tablettes, dont 5 nouvelles) ; `check-game.ts` 0 absent, 0 en trop.
  - Notes officielles 1.0.1 (23/12/2026, pathofexile2.com/community/post/24252, pas lue directement : site bloqué depuis le cloud ; phrases recoupées par une recherche sur patchbot.io, dsogaming.com et mmoexp.com) : dégâts élémentaires et du chaos des bagues « roughly 50% more often », régénération de Vie des bagues et amulettes « 20% less often ». POE2_HTC applique ces facteurs aux poids de poe2db (500 → 750, 1000 → 800) : repris, marqués « poids estimé ». Aucun changement de règle d'orbe ou d'omen trouvé.
  - Vitesse d'incantation « 25% more often » : le poids de départ de POE2_HTC vient de Craft of Exile, comme 112 autres paliers (`craft-of-exile`). Pas repris (D5, règle 2) : ces mods restent « poids inconnu » (`scripts/fetch-data.ts`).
  - Dagues : poids publiés par poe2db, plus estimés. Mods de rune : poids d'un tableau de joueurs sans auteur ni taille d'échantillon (POE2_HTC, `rune_weights.json`), à la place d'un poids égal pour tous.
  - Mods d'une essence Sanguar (armes, bâtons et baguettes) et limite de Créatures temporaires (bottes) : absents d'EE2, reliés par les fichiers du jeu ; un objet qui les porte est lu. « Runemastered Reefsteel Greaves » n'a pas de nom français dans nos sources.
  - Un bijou tombé avant la 1.0.1 garde ses anciennes valeurs : lu au bon palier, avec l'écart signalé.

### D7. Nouveautés d'artisanat de la 1.0 (13/12/2026, overlay 1.0.1)
Sources : fichiers du jeu 0.5.5.9 et 1.0.0.2.8 comparés (RePoE 1bd177d5 et 5fd57bd5, base_items.json et mods.json), notes officielles 1.0.0, pages poe2db des Flux, noms français du site d'échange officiel (fr.pathofexile.com/api/trade2/data/static).
- **Flux** (flamboyant, glaçant, crépitant, du néant) : modélisés, marqués « non vérifié ». Texte 0.5 « Transforms all […] Resistance modifiers », texte 1.0 « Transforms a random […] Resistance modifier on an item to an equivalent […] Resistance modifier » ; notes 1.0 « can no longer create multiple modifiers of the same type ». Calcul : un des mods de résistance d'un autre élément, à chances égales. Mods concernés, d'après le tableau « Mod Equivalencies » de poe2db (lu par un assistant, pas en jeu) : résistance simple, résistance maximale, résistance hybride avec le chaos. Les résistances à tous les éléments ne sont pas concernées.
  Non écrit, donc Flux pas proposé :
  - le mod d'arrivée est déjà sur l'objet : le Flux est-il refusé, ou ce mod écarté du tirage ?
  - un des mods à transformer est fissuré, profané, d'essence ou d'artisanat ;
  - Flux du néant sur une résistance hybride ;
  - la classe a zéro ou plusieurs mods d'arrivée de cette famille.
  Le palier du mod obtenu n'est pas calculé : même palier selon poe2db, mais le Flux du néant a une autre échelle de valeurs. Avec un palier voulu, le Flux n'a donc pas de chance affichée. Objets magiques et rares seulement : le texte dit « an item », poe2db dit magique ou rare.
- **Forge de la ligue Conquerors of Wraeclast** : Fer cramoisi/sanguin/souverain (armes, carquois), Peau écarlate/incurable/immortelle (armures, ceintures), Or vermillon/aurique/éternel (bijoux), Pierre de sang brute (joyaux) ; Cuivre, Cuir et Argent cramoisis : monter le palier d'un mod. Noms français : site d'échange officiel (catégorie « Forgemarks & Bloodmarks »). Texte du jeu : « Applies a [Greater/Perfect] Forgemark in place of a modifier of your choice ». Notes officielles : le mod marqué est remplacé par un mod fissuré tiré au hasard. Ni la liste des mods possibles, ni leurs poids, ni l'effet exact de Greater et Perfect ne sont publiés. Des guides tiers donnent des niveaux minimum de 35 et 50, non vérifiés. Pas calculé : le panneau le dit en une ligne. Les mods « Reforged » des fichiers du jeu n'ont aucun texte (choix fait par le serveur).
- **Fioles de sang** (Komaki, Eldra, Rithva, Sévira) : « Applies a Bloodmark in place of a suffix modifier of your choice ». 70 mods « of Blood » (domaine conquerors des fichiers du jeu), poids 0/1 dans RePoE, donc chances inconnues. Lus depuis l'overlay 1.0.2 (scripts/fetch-league.ts → data/patches/1.0.0/conquerors.json) : 58 sur 70 reliés à leur texte anglais et français par l'API publique du site d'échange officiel (www. et fr.pathofexile.com/api/trade2/data/stats, qui les liste aussi en « fractured »). Overlay 1.0.3 : 65 sur 70. 4 de plus par les textes français d'Exiled Exchange 2 (poison, hébètement, emplacement de charme, Héritage de flacon) ; le singulier du site (« time », « second ») accepté. Trois n'ont qu'un texte anglais, même sur le site français (empalement des Heurts, Hanté, sang corrompu en embuscade) : lus seulement si le client français les affiche en anglais, non vérifié. Cinq n'ont de texte nulle part (deux sans texte dans le jeu, effet du Maître marionnettiste, Éclats d'os et Lame enterrée déclenchés) : un objet qui en porte un n'est toujours pas lu (« mod introuvable »). Hors de toute liste de tirage, jamais ajoutés par une orbe. Pas encore vus sur un objet réel : la forme de l'en-tête (« Fissuré Suffixe », avec ou sans palier) est supposée ; le test lit les deux. Raccourci : chaque ligne française pointe vers toutes les stats du mod (le site ne dit pas laquelle).
- Prospero's Coin (nouvel objet à mods propres) et runes « Legacy » (à sertir, effet fixe) : pas d'amélioration au hasard, rien à calculer.

## Règles de calcul

### R1. Effets des orbes, omens, forces Basic/Greater/Perfect (en partie résolu)
- Textes du jeu relevés sur poe2db le 10/11/2026 (https://poe2db.tw/us/Stackable_Currency, https://poe2db.tw/us/Omen) ; le wiki poe2wiki.net bloque les robots (non consulté).
- « Minimum Modifier Level » : Transmutation et Augmentation 44 (Greater) / 70 (Perfect) ; Régal, Exaltée, Chaos 35 / 50. Seuls les paliers de niveau ≥ ce minimum peuvent sortir, mais un mod sans aucun palier à ce niveau sort à son plus haut palier (corrigé le 11/11/2026, R13 ; POE2_HTC et nous l'excluions).
- Codé dans `src/engine/orbs.ts` : Transmutation, Augmentation, Régal, Alchimie, Exaltée, Chaos, Annulation ; omens de côté (Exaltation, Erasure, Annulment), Greater Exaltation. Retirés le 11/11/2026 car plus obtenables (R12) : omens de Coronation et d'Alchemy, Greater Annulment.
- Ajoutés le 10/11/2026 : Omen of Whittling (R9), Orbe de fracture (R10).
- Pas codé, faute de données ou de règle chiffrable : Homogenising (retiré du jeu, R12), Catalysing (qualité de catalyseur), Abyssal Echoes (désécration, R7). Light, Necromancy et les seigneurs : codés en 0.0.37 (R12) ; alliages : 0.0.38 (R6) ; Vaal (R19) et Divine sur un unique (R20) : 0.0.30, chances non publiées.

### R3. Retrait d'un mod « au hasard » (Chaos recoupé)
- Annulation et Chaos : « Removes a random modifier ». Hypothèse : chaque mod a la même chance d'être retiré.
- Recoupé le 10/11/2026 (calculateur de CoE, ceinture lourde rare niveau 100 : Armure P1, Mana P1, Épines P7, Force P7 ; Vie voulue) : CoE 8,4 %, nous 7,98 %. Si le Chaos choisissait d'abord le côté (un préfixe une fois sur deux), ce serait 5,32 % : CoE retire donc lui aussi chaque mod à chances égales. L'écart restant (+5 %) est celui du calculateur de CoE sur un seul tirage (R2). Annulation : même règle, pas recoupée à part.
- Chaos : on retire d'abord, puis on ajoute ; le mod retiré peut donc revenir.

### R4. Alchimie (recoupé)
- « Upgrades a Normal or Magic item to a Rare item with 4 random modifiers. » Hypothèse : 4 tirages successifs, comme 4 Exaltées sur un rare vide (même modèle que POE2_HTC).
- Recoupé le 10/11/2026 (calculateur de CoE, ceinture lourde niveau 100, Vie voulue) : CoE 33,2 %, nous 33,75 %. L'autre règle possible (1, 2 ou 3 préfixes à chances égales, puis les tirages) donnerait 39,34 % : CoE suit la même règle que nous.
- Sur un objet magique, le texte ne dit pas ce que deviennent ses mods : l'alchimie n'est proposée que sur un objet normal.
- Omens Sinistral/Dextral Alchemy : plus obtenables depuis 0.3.0, retirés de l'overlay (R12).

### R6. Essences (recoupé le 11/11/2026)
- Textes du jeu (https://poe2db.tw/us/Essence, 10/11/2026) : Lesser / normale / Greater = « Upgrades a Magic item to a Rare item, adding a guaranteed modifier » ; Perfect et essences corrompues (Hysteria, Abyss…) = « Removes a random modifier and augments a Rare item with a new guaranteed modifier ». Mod garanti par classe : `essences.json` de POE2_HTC.
- Règles : retrait à chances égales (R3) ; si le côté du mod garanti est plein, le mod retiré est de ce côté ; omens de Crystallisation = retrait côté préfixe/suffixe.
- Recoupé dans le calculateur de CoE, Essence of Hysteria (ajoute un préfixe « Block chance ») sur des boucliers niveau 78 :

  | Cas | Nous | CoE | Autre règle |
  |---|---|---|---|
  | Bouclier réel (2 préfixes, 2 suffixes), un suffixe gardé | 75 % | 75 % | |
  | + Sinistral Crystallisation | 100 % | 100 % | |
  | + Dextral Crystallisation | 50 % | 50 % | |
  | 3 préfixes (dont Vie) + 1 suffixe, Vie gardée | 66,67 % | 66,7 % | retrait parmi les 4 : 75 % |

- Mêmes essences proposées par CoE et par nous sur ce bouclier (Hysteria, Abyss) ; Lesser/normale/Greater : 100 %, par le texte du jeu.
- Conflit de famille : CoE propose Greater Essence of the Body sur une ceinture magique qui a déjà la Vie, et POE2_HTC a vu des objets réels porter les deux ; l'overlay les laisse cohabiter. Non vérifié en jeu.
- Non vérifié : exigence de niveau d'objet des essences.
- 24/12/2026 : une essence parfaite (ou un alliage) dont l'objet a déjà exactement le mod n'est plus proposée ; avant, le mod était compté deux fois (chance jusqu'à 200 % dans une suite). Deux guides tiers, trouvés par une recherche (résumés lus, pas les pages), vont plus loin : une essence serait refusée dès que l'objet a un mod du même type (xboxplay.games, conquestcapped.com). Cela contredit CoE et POE2_HTC sur la Vie (ligne « Conflit de famille ») : pas appliqué, **à essayer en jeu**.
- Alliages (0.0.38) : « Removes a random modifier and augments a Rare item with a new guaranteed modifier » (poe2db, les 13 pages lues le 12/11/2026), le texte des essences parfaites : même calcul (retrait au hasard, côté plein → retrait de ce côté). Mods garantis : ceux de POE2_HTC, identiques aux pages de poe2db. Pas d'omen de Crystallisation (« Perfect or Corrupted Essence »). Les mods d'alliage sont des mods d'artisanat (« new crafted modifiers », notes 0.5.0) et un objet n'en a qu'un : sur un objet qui a déjà un mod « Artisanat », l'alliage n'est pas proposé (règle non écrite). **Non vérifié** avec Craft of Exile ; niveau d'objet minimum (13, 25, 45 ou 65 d'après RePoE) non appliqué, comme pour les essences.
- Texte des mods d'essence : pas d'ids de stats dans les données ; on reprend le texte français du mod normal au même texte anglais, sinon l'anglais.

### R7. Désécration (ouvert, pas de chances calculées)
- Textes du jeu (https://poe2db.tw/us/Desecrated_Modifiers) : Jawbone = arme ou carquois, Rib = armure, Collarbone = amulette, anneau, ceinture ; Gnawed = objet de niveau ≤ 64 ; Ancient = mods de niveau ≥ 40 ; objet plein = un mod retiré au hasard ; objet déjà profané = impossible.
- Inconnus : poids des mods (POE2_HTC met 2500 partout, par hypothèse), nombre de choix au Puits des âmes, choix préfixe/suffixe ; le Puits peut aussi proposer des mods ordinaires. L'overlay liste donc les mods profanés de nos données, sans pourcentage.
- Nos données ne contiennent que les mods de boss (Ulaman, Amanamu, Kurgal), tous de niveau 65 : avec un os rongé (objet ≤ 64), aucun n'est possible.
- Focus classé « armure » (Rib) par hypothèse.
- Corrigé le 24/12/2026 : depuis les données 1.0, Pavois, Targes et Écus (nouveaux noms de classe) étaient pris pour des armes : mâchoire au lieu de côte, et omens des seigneurs proposés à tort.
- Retrait sur un objet plein (chances égales, « non vérifié » dans le panneau) : pas recoupable, le calculateur de CoE répond « No handler for crafting this method » pour la désécration (essayé le 11/11/2026, Preserved Rib sur des bottes pleines).
- Objet déjà profané : plus aucun os proposé (« Items with Desecrated Modifiers cannot be Desecrated again », poe2db ; appliqué depuis la 0.0.17).
- Runes : voir R18 (mods de rune ajoutés aux tirages et à cette liste depuis la 0.0.22).

### R5. Omens qui ajoutent ou retirent deux mods (recoupé en partie)
- Greater Exaltation (« add two random modifiers ») : codé comme deux tirages successifs (Greater Annulment, plus obtenable, est retiré : R12). Recoupé avec CoE (R14). S'il ne reste qu'une place, un seul mod est ajouté : comportement réel inconnu.

### R2. Orbe Exaltée : tirage préfixe/suffixe (ouvert)
- Hypothèse : un seul tirage pondéré sur tous les mods éligibles des côtés libres (préfixes + suffixes ensemble).
- Recoupement du 10/11/2026 sur le bouclier réel (Pavois vaal, ilvl 78, 4 mods), dans Craft of Exile (objet reconstruit à la main) :
  - **Le tableau de CoE colle exactement** : mêmes mods éligibles, mêmes poids par palier, et sa colonne « % de poids » vaut poids / 69 125, notre dénominateur. Vie = 15,91 % des deux côtés.
  - **Le calculateur de CoE (« Chance de succès ») diffère** :

    | Mod | Poids (tableau CoE = nous) | Nous | Calculateur CoE |
    |---|---|---|---|
    | + Vie maximale | 11 000 | 15,91 % | 16,2 % |
    | + Force | 8 000 | 11,57 % | 11 % |
    | + Seuil d'Étourdissement | 8 000 | 11,57 % | 11,7 % |
    | % Armure | 8 000 | 11,57 % | ≈ 11,6 % (Vie ou Armure : 27,8 %) |
    | + Résistance au chaos | 1 250 | 1,81 % | 1,77 % |

  - Force et Seuil d'Étourdissement ont le même poids affiché par CoE mais des chances différentes dans son calculateur : il utilise donc autre chose que les poids qu'il affiche (peut-être des poids bruts avant arrondi, cf. « normalization script » sur craftofexile.com/weightings). Ni un partage 50/50 des côtés, ni une exclusion de famille n'expliquent ces écarts.
  - Cause exacte inconnue sans lire le code de CoE (exclu : pas de scraping).
  - Même constat le 10/11/2026 sur une ceinture lourde niveau 100 : la Vie vaut 8,313 % du poids dans le tableau de CoE (nous : 8,31 % avec la Transmutation), mais 8,84 % dans son calculateur.
- L'import d'objet de CoE ne lit pas le texte français (seule la base est reconnue) ; l'import en anglais échoue quand le site est en français.
  - Solution (11/11/2026, bouton « Ouvrir dans Craft of Exile ») : l'overlay réécrit l'objet en anglais avec nos données (classe, base, niveau, nom et palier de chaque affixe, texte anglais du mod) et ajoute `language=us` au lien. Ce paramètre affiche le site en anglais sans changer la langue enregistrée du joueur (aucun cookie de langue posé, vérifié).
  - Format vérifié en ouvrant le lien : la ligne « Item Class » est nécessaire pour un magique, une ligne de nom pour un rare (sinon l'import s'arrête sur sa fenêtre). Le bouclier rare, l'arc magique et la ceinture normale du joueur s'ouvrent avec la bonne base, le bon niveau et les mêmes paliers.
  - Ordre des lignes (signalé par le joueur le 11/11/2026, « du Foyer » sur une bague) : le jeu peut afficher les lignes d'un mod hybride dans un autre ordre que nos données (Mana avant Rayonnement lumineux). Ce n'est pas un changement de patch : chaque plage de nos données est maintenant cherchée parmi celles du jeu, sans avertissement, et les valeurs sont remises dans notre ordre. Limite : deux lignes de même plage (Vie et Mana 19-189) peuvent échanger leurs valeurs dans le texte anglais (le palier reste juste).
  - Texte anglais de nos données : pour 60 mods, une valeur fixe au plus bas palier y est écrite en clair (« Adds 1 to # Lightning Damage », « 5% increased Light Radius ») ; on remplace alors chaque nombre (testé sur toutes les données ; vérifié dans CoE avec « Vapourising » et « of the Hearth »). 5 mods écrivent « an additional » (carreau supplémentaire, Tablettes) : texte laissé tel quel.
  - Non vérifié : un mod dont le jeu affiche « réduit » au lieu d'« augmenté » (valeur négative). Le clic lui-même (ouverture du navigateur du joueur) n'a pas été essayé, pour ne pas ouvrir son navigateur pendant le test.
- Paliers (ajout du 10/11/2026) : chance d'un palier = chance du mod × poids du palier / poids du mod. Pour l'Orbe exaltée de base, cela donne poids du palier / 69 125, la colonne « % de poids » du tableau de CoE (Vie palier 1 : 1,45 %, testé). Pour les autres orbes, même règle, non recoupée.

### R9. Omen of Whittling (10/11/2026)
- Texte (poe2db, Omen) : « your next Chaos Orb will remove the lowest level modifier ». Niveau d'un mod = niveau de son palier dans nos données, lu sur l'objet copié (palier affiché par le jeu).
- Hypothèse : à égalité de niveau, chaque mod a la même chance d'être retiré. Puis ajout comme un Chaos normal (le mod retiré peut revenir).
- Recoupé le 10/11/2026 (même ceinture que R3, « Présage d'Amenuisement » dans CoE) : CoE 11,2 %, nous 10,83 % (Épines, niveau 1, retirées). Retirer la Force (le suffixe) rendrait la Vie impossible (0 %).
- Pas dans le simulateur : le niveau d'un mod ajouté par le calcul n'est pas connu. Pas combiné avec un omen de côté (un seul omen par usage dans notre modèle).

### R10. Orbe de fracture (10/11/2026)
- Texte (poe2db, Stackable_Currency) : « Fracture a random modifier on a rare item with at least 4 modifiers, locking it in place ». Hypothèse : chances égales (comme R3). Un objet déjà fissuré est lu depuis le 11/11/2026 (R15) ; l'orbe n'y est alors pas proposée (hypothèse : pas de seconde fracture).
- 11/11/2026 : pas recoupable avec CoE, son calculateur n'a pas de règle pour cette orbe (« No handler for crafting this method »). Le texte dit « a random modifier », comme le Chaos et l'Annulation, dont le tirage à chances égales est recoupé (R3, R13) : même lecture, mais toujours marqué « non vérifié ».
- 1.0.0 (notes officielles) : « at least 4 Fracturable Modifiers (previously 4 Modifiers) » et « Desecrated Modifiers now state that they cannot be Fractured ». Un mod profané révélé n'est plus ni compté ni tiré. Hypothèse : les autres mods (artisanat, runes) restent fracturables, les notes ne disent rien d'autre.

### R11. Simulateur, suite d'étapes (10/11/2026)
- Chaque étape s'applique à tous les objets possibles après la précédente. Si une étape ne peut pas servir sur l'un d'eux (plus de place, mauvaise rareté), il reste tel quel : on suppose que le joueur la saute. Le coût de la suite compte pourtant toutes les étapes.
- Pas de tableau « paliers » pour une suite. Avec un palier voulu, sa chance est calculée depuis le 24/12/2026 : chaque mod retient le niveau minimum de l'orbe qui l'a tiré, ou le palier de son essence. Recoupé par 40 000 tirages au hasard écrits à part, sur deux suites aux forces mélangées (suites.test.ts) ; le contrôle échoue bien si cette force est oubliée. Pas calculé : Flux, et essence au palier inconnu (elle compte pour 0).
- Recoupé le 11/11/2026 (0.0.25, `src/engine/suites.test.ts`) : CoE ne calcule qu'une méthode à la fois, donc chaque suite est jouée 40 000 fois au hasard par un code séparé (effet de chaque orbe réécrit d'après les textes du jeu ; seuls le tirage d'un mod et le résultat d'une essence, déjà recoupés avec CoE, viennent du moteur). Cinq suites (ceinture, bouclier, arc, bottes du joueur avec rune et mod fissuré ; Transmutation à Chaos, Alchimie, omens, forces, essences, étape impossible sautée) : plus grand écart 2,5 erreurs-types (ex. 28,89 % calculé, 29,46 % tiré), le bruit normal. Un calcul exact faussé exprès (étape oubliée) est bien détecté. Le panneau ne marque plus les suites « non vérifié » ; l'hypothèse « étape impossible = sautée » reste écrite sous le simulateur.
- Relecture du 24/12/2026 (663 490 étapes jouées au hasard sur toutes les classes 1.0 : somme des chances toujours 1, jamais trop de mods d'un côté) :
  - Une suite avec un alliage, une Essence of the Infinite ou of the Breach reste « non vérifié » (l'étape seule l'était déjà : R6, D3). Elle s'affichait comme vérifiée.
  - Le panneau dit dans quelle part des cas chaque étape est sautée, et si elle ne sert jamais (essence d'un autre type d'objet, restée dans la liste).
  - Plus de 10 000 objets possibles avant une étape (après une Orbe d'alchimie) : 10 000 pris à intervalle régulier dans les chances cumulées, chances marquées « ≈ ». Écart maximal avec le calcul exact, mesuré sur 6 suites de 2 à 4 étapes : 0,56 point. Au-delà de 4 étapes : non mesuré (calcul exact trop long).
  - Le coût d'une suite compte toujours toutes ses étapes, même celles qui sont sautées.

### P1. Prix poe.ninja (10/11/2026)
- Source : `https://poe.ninja/poe2/api/economy/exchange/current/overview` (types Currency, Ritual pour les omens, Essences), l'API qu'utilise le site ; non documentée, elle peut changer. Valeurs en divines, converties en exaltées avec le taux du même relevé.
- Ligue : la première ligue d'économie ni Standard ni hardcore (« Forbidden Rites » le 10/11/2026).
- Le 10/11/2026, 24 des 113 objets utilisés n'y sont pas (omens de Coronation et d'Alchemy, Greater Annulment, plusieurs essences) : « prix inconnu ». Les essences s'échangent peu (volume < 1 divine) : prix marqués « ? », souvent absurdes.
- Coût moyen = prix d'un essai ÷ chance : juste seulement si chaque essai repart du même objet (une base neuve, par exemple), pas pour une Exaltée ratée sur un objet qu'on garde.

### P2. Prix d'une orbe, essence ou omen avec F2 (22/12/2026)
- Textes « Rareté: Objet monétaire » et « Taille de l'ensemble: 436/20 » : vérifiés sur une vraie copie du jeu (Orbe exalté, 22/12/2026, `src/engine/fixtures/orbe-exalte.txt`). Essences et omens : même forme supposée, pas encore vue.
- Non vérifié : que Ctrl+Alt+C copie un objet dans la fenêtre des faveurs du Rituel.
- Runes, catalyseurs, fragments… : poe.ninja a leurs prix (types Runes, Breach, Fragments…), pas relevés ; le panneau dit « prix inconnu ».

### P3. Lien vers le site d'échange (22/12/2026)
- Adresse `https://pathofexile2.com/fr/trade/search/poe2/<ligue>?q=<recherche>` : ouverte par le joueur le 22/12/2026, recherche remplie. Noms en français et ids de mods repris d'Exiled Exchange 2. Claude n'a pas vu la page lui-même (Cloudflare y demande de cocher « Vérifiez que vous êtes humain ») : chaque filtre reste à contrôler.
- Choix : achat immédiat, même base, même rareté, corrompu ou non comme l'objet, au moins la moitié des mods au bas de leur palier. Ce sont des prix demandés, pas des prix de vente. Implicites et runes ignorés.
- Mod à valeur négative ou « réduit » : cherché sans valeur minimale.

### R12. Omens retirés du jeu (11/11/2026)
- Notes officielles du patch 0.3.0 (pathofexile.com/forum/view-thread/3826682) : « The following Omens can no longer be obtained » : Greater Annulment, Dextral/Sinistral Alchemy, Dextral/Sinistral Coronation. L'overlay les proposait encore : retirés des choix et du simulateur.
- Homogenising Exaltation / Coronation : retirés des butins en 0.4 (annonce de GGG reprise sur le forum officiel, fil 3883588, et sur des wikis ; pas trouvé dans le texte des notes officielles). Aucun des deux n'est échangé dans la ligue actuelle (poe.ninja, 11/11/2026) : pas codé.
- Les fichiers du jeu (RePoE 0.5.5.7) gardent ces objets « released » : un exemplaire gardé en Standard marche peut-être encore. L'overlay vise la ligue en cours et ne les propose pas.
- Catalysing Exaltation (poe2db : « consume all Catalyst Quality to increase the chance of the corresponding type of Modifier ») : de combien la qualité augmente la chance n'est publié nulle part (les guides le disent eux-mêmes) ; pas codé, pour ne pas inventer de formule.
- Omen of Corruption : « can no longer be obtained » (notes officielles du patch 0.5.0, pathofexile.com/forum/view-thread/3932540), échangé seulement en Standard depuis le 25/05/2026. Pas proposé (R19).
- Omens de la ligue (poe.ninja, 10/11/2026), textes de poe2db relevés le 12/11/2026, ajoutés en 0.0.37 :
  - Light (« your next Orb of Annulment will remove only Desecrated modifiers ») : codé, Annulation qui retire le mod profané révélé (un seul possible depuis la 0.5). Sans mod profané : pas proposé.
  - Sinistral/Dextral Necromancy (désécration : « add only prefix / suffix modifiers »), Liege/Sovereign/Blackblooded (« Weapon or Jewellery Desecration attempt will guarantee a random Amanamu / Ulaman / Kurgal modifier », tags amanamu_mod, ulaman_mod, kurgal_mod de nos données) : la liste des mods profanés possibles est filtrée ; les chances restent inconnues (R7). Non vérifié : ce que fait Necromancy sur un objet dont ce côté est plein ; « Weapon » appliqué à tout ce qui prend une mâchoire (carquois compris).
  - Blessed (« your next Divine Orb will only reroll Implicit Modifiers ») : mentionné sous le tableau d'un unique.
- Non codés, faute de règle publiée : Catalysing Exaltation (gain de chance inconnu), Sanctification (« will Sanctify it » : multiplicateur non publié), Abyssal Echoes et Putrefaction (désécration, chances inconnues), Chance et Ancients (Orbe de hasard, non calculée). Les autres omens de la liste (Gambling, Refreshment, Reinforcements, Waystones…) ne touchent pas au crafting d'équipement. (Corruption figurait ici par erreur jusqu'au 11/11/2026 : absent de la liste de poe.ninja.)

### R13. Forces Greater / Perfect et Régal, Augmentation, Annulation (recoupé le 11/11/2026)
- Règle du niveau minimum : un mod dont aucun palier n'atteint le minimum n'est pas exclu, il sort à son plus haut palier permis par l'ilvl de l'objet. Sources : fil du forum officiel 3863566 (Perfect Exalted Orb, oct. 2025 : le texte d'aide de l'orbe en jeu le précise ; wiki cité : « at least one tier of each mod will always be eligible to roll, respecting item level ») ; Craft of Exile fait de même (Vie de ceinture : 1 palier sur 10 gardé, niveau 65, avec l'Augmentation parfaite à 70). Pas de réponse de GGG dans ce fil.
- Avant correction, l'Augmentation parfaite donnait 0 % de Vie sur une ceinture (CoE 12,9 %).
- Relevés dans le calculateur de CoE (objets importés par le lien de l'overlay) :

  | Cas | Nous | CoE | Autre règle |
  |---|---|---|---|
  | Régal, ceinture lourde magique niv. 100 (Mana, Force), Vie | 9,78 % | 9,96 % | côté d'abord : 12,32 % |
  | Régal majeure / parfaite | 9,12 / 8,12 % | 9,46 / 8,54 % | |
  | Augmentation, même ceinture avec Force seule, Vie | 20,16 % | 19,5 % | |
  | Augmentation majeure / parfaite | 18,69 / 13,51 % | 18 / 12,9 % | parfaite sans le plus haut palier : 0 % |
  | Exaltée, bouclier réel, Blocage | 4,34 % | 3,88 % | |
  | Exaltée majeure / parfaite | 2,43 / 3,60 % | 2,29 / 3,35 % | sans minimum : 4,34 % |
  | Chaos, bouclier réel, Blocage | 3,93 % | 3,66 % | |
  | Chaos majeur / parfait | 2,21 / 3,33 % | 2,12 / 3,13 % | |
  | Annulation, bouclier réel, un mod gardé | 75 % | 75 % | |

- Mêmes règles : les écarts (−10 % à +5 %) sont ceux, déjà connus, du calculateur de CoE (R2), et les variations d'une force à l'autre vont dans le même sens. Transmutation et omens : R14.
- CoE propose encore les omens de Coronation et Homogenising (retirés du jeu, R12).

### R14. Omens et Transmutation majeure/parfaite (recoupé le 11/11/2026)
- Calculateur de CoE, bouclier réel du joueur (2 préfixes, 2 suffixes) sauf la Transmutation (ceinture lourde normale niveau 100) :

  | Cas | Nous | CoE | Sans l'omen (nous) |
  |---|---|---|---|
  | Exaltée + Sinistral Exaltation, Vie | 39,29 % | 38,9 % | 15,91 % |
  | Exaltée + Dextral Exaltation, Force | 19,45 % | 19 % | 11,57 % |
  | Exaltée + Dextral Exaltation, Vie (préfixe) | 0 % | 0 % | |
  | Exaltée + Greater Exaltation, Vie | 39,29 % | 39,5 % | 15,91 % |
  | Chaos, « Armure appliquée aux dégâts élémentaires » gardée | 76,69 % | 76,6 % | |
  | Chaos + Sinistral Erasure, même mod | 100 % | 100 % | 76,69 % |
  | Chaos + Dextral Erasure, même mod | 53,37 % | 53,1 % | 76,69 % |
  | Annulation + Dextral Annulment, même mod | 50 % | 50 % | 75 % |
  | Annulation + Sinistral Annulment, même mod | 100 % | 100 % | 75 % |
  | Transmutation normale / majeure / parfaite, Vie | 8,31 / 7,25 / 4,19 % | 8,84 / 7,28 / 4,07 % | |

- Greater Exaltation sur ce bouclier : un préfixe et un suffixe sont forcément ajoutés, d'où la même chance que l'omen Sinistral (identité exacte). Ajouter un seul mod donnerait 15,91 %.
- Transmutation parfaite : la Vie de ceinture n'a aucun palier au niveau 70, elle sort à son palier 1 (R13) ; sans cette règle, 0 %.
- Essences : R6. Force Greater/Perfect combinée à un omen, recoupé ensuite (même bouclier) :

  | Cas | Nous | CoE | Autre lecture |
  |---|---|---|---|
  | Exaltée parfaite + Sinistral Exaltation, Blocage | 9,09 % | 8,62 % | |
  | Exaltée parfaite + Greater Exaltation, Blocage | 9,09 % | 8,92 % | seuil au 1er mod seulement : 10,07 % |
  | Exaltée parfaite + Greater Exaltation, Résistance max. au feu | 2,98 % | 3,09 % | seuil au 1er mod seulement : 2,28 % |
  | Chaos parfait + Dextral Erasure, Résistance max. au feu | 1,71 % | 1,61 % | |

- Le niveau minimum de l'orbe vaut pour les deux mods de Greater Exaltation (un joueur en doutait sur le forum officiel ; CoE fait comme nous). Non vérifié en jeu.

### R24. Tablettes (24/12/2026, ouvert)
- Une tablette rare a au plus 2 préfixes et 2 suffixes (guide Exiled Bench 0.5.5, exiledbench.com/blog/poe2-tablet-crafting-guide, lu par un résumé de recherche). L'overlay en comptait 3 et 3 : ses chances étaient fausses dès qu'un côté avait 2 mods. Corrigé ; toutes les chances des tablettes sont marquées « non vérifié » (une seule source, rien de recoupé).
- Le wiki poe2wiki.net (même recherche) dit qu'une tablette ne devient rare qu'avec un passif d'atlas. Peut-être ancien : pas appliqué.

### R23. Noms « … supérieur » et « Exceptionnel … » (22/12/2026)
- Un objet normal avec de la qualité était refusé (« base inconnue »). Formes françaises : ITEM_SUPERIOR et ITEM_EXCEPTIONAL d'Exiled Exchange 2. **Non vérifié** sur un objet réel du joueur.

### R22. Aides au craft (12/11/2026, 0.0.38 et 0.0.39)
- Enchaînements de deux étapes (bestPairs) : chance exacte, égale à celle du simulateur sur ces deux étapes (test), donc aussi juste que lui (R11). Les autres mods de l'objet peuvent changer en route ; avec un palier voulu aussi depuis le 24/12/2026 (R11).
  - 24/12/2026 : sur un objet normal, une Orbe d'alchimie donne jusqu'à 27 690 objets (anneau) et la recherche figeait l'overlay. Après elle, la chance de la 1re étape est exacte, l'effet de la 2e est mesuré sur 300 objets : « ≈ », écart maximal 1,30 point sur 40 enchaînements comparés au calcul exact (anneau et bottes). Les autres enchaînements restent exacts.
  - Classement par coût : toutes les paires sont comparées (avant : seulement les 30 plus probables, une paire bien moins chère pouvait manquer).
- Coût moyen (prix d'un essai ÷ chance), utilisé pour le classement « par coût moyen » : juste seulement si chaque essai repart du même objet (essence, ou orbe sur une copie identique). Les lignes de prix sous chaque choix (« l'essai · en moyenne », « 90 % de réussite : n essais ») ont été enlevées le 16/11/2026 à la demande du joueur.
- Suivi de craft : « même objet » = même classe, base et niveau d'objet (deux objets identiques sur ces trois points seraient confondus). L'overlay ne sait pas quelle orbe le joueur a utilisée : la chance et le coût ne sont donnés que si le nouvel objet fait partie des résultats du choix affiché juste avant, en supposant que c'est lui. Coût cumulé remis à zéro quand un autre objet est copié.
- Mods voulus retenus par type d'objet (« Boots ») sur ce PC ; seuls ceux que l'objet a ou peut obtenir sont repris.

### R21. Mods « Artisanat » (11/11/2026)
- Vu sur un objet réel du joueur (bottes corrompues) : « { Artisanat Suffixe : « de l'Ours polaire » (Palier : 3) … } ». « Artisanat » = CRAFTED_MODIFIER d'EE2, « Crafted » en anglais. Le mod est un palier ordinaire de nos données (Résistance au froid, palier 3) : lu comme les autres depuis la 0.0.31 (avant : objet refusé).
- **Non vérifié** : qu'une orbe (Chaos, Annulation) puisse retirer un mod d'artisanat comme un autre. L'overlay le traite comme un mod ordinaire. Sur un objet corrompu, la question ne se pose pas.

### R20. Objets uniques : lecture et Orbe divine (11/11/2026)
- Lus depuis la 0.0.30 (avant : refusés, « rien à calculer »). Format vu sur un objet réel du joueur (Chasseur de têtes) : « { Modificateur d'Objet unique — Attribut } » puis « +21(20-40) de Force » ; implicites sous « { Modificateur Implicite … } ». Les mods sont gardés tels qu'en jeu, avec leurs plages : pas besoin d'une base de données des uniques.
- Orbe divine (« Randomises the numeric values of modifiers on an item », poe2db) : chance que chaque valeur relancée soit plus haute, en supposant chaque valeur de la plage aussi probable. **Non vérifié** : la loi du tirage n'est pas publiée.
- Implicites : comptés comme relancés aussi (texte de l'orbe sans restriction ; l'Omen du Béni sert à ne relancer qu'eux). **Non vérifié.**
- Orbe de culture vaal, Orbe de l'Architecte, Orbe de hasard (quel unique sort) : pas faits, règles ou poids non publiés.

### R19. Orbe Vaal (11/11/2026)
- Résultats d'après Maxroll (corruption-outcomes, mis à jour le 24/05/2026, version 0.4) et le guide Timesaver 0.5 :
  - magique ou rare : rien / 1 à 3 mods remplacés au hasard / un enchantement de corruption / une châsse de plus (casques, gants, bottes, armures, boucliers, focus, armes martiales) ou de la qualité (baguettes, bâtons) ;
  - unique : rien / valeurs relancées entre 0,78 et 1,22 fois l'actuelle, même hors de la plage / un enchantement / châsse ou qualité comme ci-dessus.
  - Confirmé par les notes officielles du patch 0.5.0 : ce résultat « multiplies each modifier value based on the current value » au lieu de tirer une valeur au hasard. Les bornes 0,78 et 1,22 viennent de Maxroll seulement.
- **Chances non publiées** par GGG ; Craft of Exile répond « No handler for crafting this method » à l'Orbe Vaal. L'overlay suppose des parts égales entre les résultats (1 sur 4, ou 1 sur 3 sans châsse ni qualité), marquées « non vérifié ». Le « ≈ 25 % pour rien » de Game8 va dans ce sens, sans source.
- Corrigé le 24/12/2026 : depuis les données 1.0, Pavois, Targes et Écus perdaient le résultat « châsse » (3 résultats au lieu de 4). Une base absente des fichiers du jeu (12 noms, dont les 3 tablettes) n'affiche plus de résultats Vaal.
- Pas de 4e résultat cité pour les bijoux, carquois, sceptres, rondaches et talismans : 3 résultats supposés.
- Omen de Corruption (« always result in a change », retire « rien ») : proposé en 0.0.30 et 0.0.31, retiré en 0.0.32. Notes officielles du patch 0.5.0 : « Omen of Corruption can no longer be obtained », puis (25/05/2026) échangé seulement en Standard. Absent des omens de la ligue sur poe.ninja (10-11/11/2026). Voir R12.
- Enchantements possibles par base : RePoE 0.5.5.8 (mods « corrupted », premier tag de la base qui décide). Recoupé avec l'onglet « Corrupted Implicits » de CoE le 11/11/2026 : mêmes 10 sur les bottes du joueur, mêmes 12 sur une Ceinture lourde. CoE leur donne le même poids (1 chacun) : il ne connaît pas non plus leurs vraies chances. L'overlay fait de même, « non vérifié ».
- « 1 à 3 mods remplacés » : pas de chance par mod calculée (répartition entre 1, 2 et 3 inconnue).
- Objet normal : pas de résultats publiés, pas d'Orbe Vaal affichée.
- 16 enchantements sur 108 n'ont pas de texte français dans EE2 : affichés en anglais.

### R18. Runes qui ajoutent des mods (ligue Runes of Aldur, 11/11/2026)
- Six runes « Can roll X modifiers » (poe2db, Runes of Aldur) : Uhtred's Sidereus (bottes, Chronomancie), Medved's Tending (armures de corps, Âme), Kolr's Hunt (gants, Tireur d'élite), Katla's Gloom (gants, Décomposition), Vorana's Carnage (casques, Berserking), Thrud's Might (armes, Destruction).
- Sur l'objet : ligne « Peut générer des modificateurs de Chronomancie (rune) », stat du jeu `warping_rune_add_item_tag_1` à `_6` (textes d'EE2). La rune ajoute un tag à l'objet : les mods « Rune_<type> » de nos données (hors des tirages sinon) entrent dans les tirages des orbes et dans la liste de désécration. Poids : ceux de POE2_HTC (1000 par palier).
- Recoupé avec CoE sur les bottes du joueur, rune sertie dans le simulateur de CoE (Résistance au froid voulue) : Chaos 85,11 % (CoE 85,1 %), Chaos + Dextral Erasure 70,23 % (70,3 %). Sans la rune : 85,36 % (85,4 %) et 70,72 % (70,8 %). Jusqu'à la 0.0.21, l'overlay ignorait la rune.
- Limite : le bouton « Ouvrir dans Craft of Exile » n'emporte pas la rune (son import ignore cette ligne) ; il faut la sertir dans CoE (Socketables, puis « Simulate this outcome ») pour retrouver nos chiffres.

### R17. Objets reflétés, sanctifiés ou non modifiables (11/11/2026)
- Lignes du jeu (chaînes ItemPopupMirrored, ItemPopupSanctified, ItemPopupUnmodifiable, textes français d'EE2) : « Reflété », « Sanctifié », « Non modifiable ». Aucune orbe, essence, os ni fracture n'est alors proposé, comme pour « Corrompu ».
- Reflété : « Mirrored copies cannot be modified » (poe2db, Mirror of Kalandra).
- Sanctifié : « Most methods of item crafting and modification cannot be used on Sanctified items » (poe2db). Les exceptions ne sont pas nommées : on bloque tout, quitte à cacher une méthode qui marcherait encore.
- Jusqu'à la 0.0.20, ces objets recevaient des chances comme un objet normal. Aucune de ces lignes n'a encore été vue sur un objet réel.

### R16. Objet avec un mod profané révélé (11/11/2026)
- Format vu sur deux objets réels du joueur : « { Profané Suffixe : « de la Chronomancie » (Palier : 1) } » et « { Profané Préfixe : « Indistinctes » (Palier : 7) — Évasion, Bouclier d'énergie } ». Le mod peut être un mod profané propre (seigneurs), un mod ordinaire à paliers, ou un mod de rune.
- Reconnaissance : par les stats, comme les autres mods. Les ids de stats des mods profanés manquent dans POE2_HTC : ils sont reliés par leur texte anglais à ceux d'Exiled Exchange 2 (`data/patches/0.5.0/stats_by_text.json`, 146 textes de mods profanés sur 148). Contrôle sur tous les mods profanés à une ligne : 637 sur 641 relus exactement ; les 4 autres sont refusés avec un message.
- Deux variantes au même texte, à la même famille et aux mêmes plages (deux seigneurs) : la première est prise, les chances sont identiques.
- Calcul : un mod profané révélé se retire comme les autres. Recoupé avec CoE sur les bottes du joueur (Résistance au froid voulue) : Chaos 85,36 % (CoE 85,4 %), Chaos + Dextral Erasure 70,72 % (70,8 %), Annulation 83,33 % (83,3 %). CoE reconnaît le mod comme profané (« Desecrated Suffix Modifier »).
- Mod profané non révélé : toujours refusé (« révèle-le, puis recopie l'objet »).

### R15. Objet avec un mod fissuré (11/11/2026)
- Lecture : en-tête « { Fissuré Préfixe : … } » (mot « Fissuré » = chaîne ModDescriptionLineFractured du jeu) ou ligne de stat finie par « (fractured) » (marque anglaise, comme « (augmented) » que le client français garde). Sources : données et exemples anglais d'Exiled Exchange 2 ; aucun objet fissuré réel en français vu. Un autre format est refusé avec un message.
- « Objet fissuré » sans mod marqué (EE2 a un tel exemple) : refusé, car on ne saurait pas quel mod est bloqué.
- Calcul : un mod fissuré n'est jamais retiré (« locking it in place ») par le Chaos, l'Annulation, l'essence parfaite ou l'os sur un objet plein. Omen of Whittling : si le mod le plus bas est fissuré, le plus bas des autres part (règle de CoE, non vérifiée en jeu).
- Recoupé avec CoE (bouclier du joueur, Épines fissurées, Résistance au feu voulue) : Chaos 69,73 % (CoE 69,8 %), Annulation 66,67 % (66,7 %), Chaos + Whittling 100 % (100 %). Sans fissure : 77,30 % et 75 %.
- Texte pour CoE : marque « (fractured) » en fin de ligne et « Fractured Item » à la fin ; CoE marque alors le mod comme fissuré (vérifié). L'en-tête « Fractured Prefix Modifier » est aussi reconnu.
- Hypothèse : pas de seconde fracture sur un objet déjà fissuré (l'orbe n'est pas proposée).

### R8. Classement des choix pour les mods voulus (10/11/2026)
- Les mods voulus sont repérés par leur texte : la Vie d'une essence (mod d'essence, id différent) compte comme la Vie d'une orbe. Deux mods différents au même texte français sont confondus. Seul cas restant : la Rareté des objets, en préfixe et en suffixe (casques, amulettes), voulue des deux côtés. Jusqu'à la 0.0.17, une stat locale sans texte français disparaissait du libellé (58 mods) : « % de Bouclier d'énergie » et l'hybride « % + Bouclier d'énergie fixe » des armures de corps int étaient confondus. Corrigé en 0.0.18.
- Le classement par chance ne tient pas compte du prix ; le classement « par coût moyen » si (prix poe.ninja, P1).
- Palier voulu (11/11/2026) : un mod ajouté par une orbe compte pour la part de ses paliers voulus (même règle que le tableau « paliers », recoupée R13) ; un mod déjà sur l'objet garde le palier lu en jeu ; une essence donne son palier fixe, retrouvé en comparant ses valeurs aux paliers normaux de la classe (environ 70 % des essences Lesser/normale/Greater ; les parfaites n'ont pas de palier) : sinon elle est écartée. Les paliers de mods différents sont tirés à part. Une suite d'étapes n'est pas classée (niveau minimum différent à chaque étape).
- Corrigé le 24/12/2026 : un mod retiré puis remis par le Chaos était compté avec son palier d'origine. Vouloir un meilleur palier d'un mod déjà présent donnait donc 0 % avec un Chaos. Il compte maintenant comme un nouveau tirage (calcul exact, test ; pas recoupé avec CoE), et n'est plus tenu pour profané ou d'artisanat.
- Mod déjà sur l'objet sans paliers dans nos données (profané propre, mod d'essence) : ne compte pas quand un palier est voulu. Jusqu'à la 0.0.22, il aurait pris le palier de l'essence du choix affiché ; aucun cas possible avec nos données (une essence avec palier ne s'applique qu'à un objet magique, qui n'a que des mods ordinaires). Corrigé par prudence en 0.0.23.

## Technique

### T1. Panneau par-dessus le jeu (résolu)
- Le panneau n'utilise plus de click-through (voir « Décisions » dans CLAUDE.md), donc la limite UIPI de `setIgnoreMouseEvents` ne s'applique plus.
- Testé avec le vrai jeu les 10 et 11/11/2026 (captures d'écran du joueur, PoE2 en plein écran fenêtré) : le panneau s'ouvre au-dessus du jeu à chaque F2 ; forme confirmée par le joueur.
- Vérifié par le joueur le 11/11/2026 : après un clic dans le panneau, le jeu reprend le clavier tout de suite, sans recliquer dedans.
- Le panneau ne suit pas la fenêtre du jeu : il reste au-dessus de tout jusqu'à ce qu'on le masque (× ou Échap).
- Tout texte copié qui commence une ligne par « Rareté : » ouvre le panneau, même hors du jeu.

### T5. Touche de copie (en partie résolu)
- Testé dans le vrai jeu par le joueur le 10/11/2026 : F2 marche (titre de fenêtre « Path of Exile 2 » correct, Ctrl+Alt+C simulé accepté par PoE2 sur son clavier).
- Testé hors jeu le 10/11/2026 : la touche est captée partout, le choix d'une nouvelle touche est enregistré, et hors du jeu la touche ne fait rien (presse-papiers intact). Le chemin « dans le jeu » n'a pas pu être testé : Windows empêche une fausse fenêtre de test de passer au premier plan.
- Le module uiohook-napi voit toutes les touches du PC pendant que l'overlay tourne ; le code ne fait que les comparer à la touche choisie, rien n'est gardé ni envoyé.
- La touche choisie arrive aussi au jeu (elle n'est pas bloquée) : choisir une touche libre dans PoE2.
- Manette : pas encore fait.

### T6. Fermeture de l'overlay
- Le 10/11/2026, « Quitter » a une fois laissé l'overlay ouvert, bloqué sur `uIOhook.stop()`. Cet appel est retiré (Windows retire le hook à la fin du processus) ; fermeture propre vérifiée ensuite. Un seul essai après correction.

### T8. Plusieurs copies de l'overlay (10/11/2026)
- Vu le 10/11/2026 : la version installée et celle de `dist\win-unpacked` tournaient en même temps ; chaque copie envoyait son Ctrl+Alt+C au même appui sur F2 (contraire à la règle « une action par appui »).
- Corrigé : une seule copie à la fois (`requestSingleInstanceLock`) ; en relancer une réaffiche le panneau. Vérifié : une 2e copie se ferme en 1 s. Les anciennes versions déjà ouvertes n'ont pas ce verrou : les fermer avant d'installer la nouvelle.
- La version installée et `npm run dev`/`npm start` partagent le même dossier de réglages (`%APPDATA%\overlay-poe2`) donc le même verrou : pour tester pendant que l'overlay installé tourne, lancer avec `--user-data-dir=<autre dossier>`, jeu pas au premier plan.

### T4. Presse-papiers d'Electron 45
- `clipboard.readText()` renvoie une promesse (refonte du presse-papiers, doc « breaking changes » d'Electron). Corrigé le 10/11/2026 après une erreur au lancement.

### T3. Lecture des objets : client français seulement
- Relecture du 24/12/2026, sans le jeu : chaque mod de chaque classe (données 1.0), à chaque palier, écrit avec la phrase française des fichiers du jeu (RePoE 789d4e61), puis relu : 17 727 essais exacts sur 17 734. Les 7 autres : 5 lignes mal écrites par le script d'essai, 2 mods profanés jumeaux (même texte, mêmes valeurs). 123 textes pas essayés (surtout des mods d'essence, dont nos données n'ont pas toutes les stats). L'en-tête « { … } » est imité de vraies copies : ce n'est pas une preuve pour des objets jamais vus.
- Corrigé ce jour-là : mod ordinaire « Profané » refusé (ou pris pour un autre) sur les bâtons et baguettes d'un seul élément ; mod de rune posé par une orbe refusé ; 21 bases sans nom français, prises maintenant dans les fichiers du jeu ; 27 noms finissant par une espace dans EE2 (25 noyaux d'âme, un « Héritage » et un arc), jamais reconnus, donc sans prix avec F2 ; mod écrit sur deux lignes refusé ; faux avertissement « données différentes » pour « un Carreau supplémentaire » ; objet magique non identifié : mauvais message.
- « Rareté des Objets » s'affiche « cédés », comme le jeu l'écrit, au lieu de « trouvés ». Un ancien « Je veux » sur ce mod est à choisir de nouveau.
- Pas reconnus : Temporal Blade et Primordial Blade (sans nom français), Lame d'énergie (dans deux classes). Six noms français sont partagés par deux bases de la même classe (« Arc de protecteur », « Masse évasée »…) : une seule est retenue. Mêmes mods, donc mêmes chances, mais le lien et les annonces du site peuvent viser l'autre base.
- Libellés reconnus : « Rareté », « Niveau de l'objet », « Préfixe/Suffixe », « Palier ». Un client anglais n'est pas lu pour l'instant.
- Textes français → stats du jeu via Exiled Exchange 2 (MIT, `data/lang/fr.json`). Si EE2 a un texte faux ou manquant, l'objet est refusé avec un message (pas de chiffre faux).
- Vérifié sur 3 objets réels (10/11/2026) : les 6 mods lus ont exactement les plages de nos données 0.5.0.
- Mods fissurés (R15, sans exemple réel en français) et profanés révélés (R16, vus sur des objets réels) : lus depuis le 11/11/2026. Mods profanés cachés et toute autre forme : refusés avec un message plutôt qu'ignorés.
- Stats locales et globales au même texte (Bouclier d'énergie, Armure en %, Précision… : 8 paires) : EE2 n'en relie qu'une au texte français. Depuis la 0.0.17 les deux sont acceptées (paires tirées de nos données : même texte anglais). Contrôle sur tous les mods normaux : 1117 relus exactement, contre 1059 avant (51 introuvables, dont le Bouclier d'énergie fixe des bottes du joueur).
- Nombre écrit dans le texte (« conserver 40% de Gloire », « +1 to Level of all Skills ») : reconnu depuis la 0.0.17.
- Mods propres à une essence (« of the Essence », sans palier dans la copie : exemples anglais réels d'EE2, ex. « 20(20-25)% chance to gain Onslaught » sur un arc) : lus depuis la 0.0.20. Un en-tête sans « (Palier : n) » n'est cherché que parmi les mods d'essence de la classe, et le palier est celui dont les plages sont celles du jeu. Pas encore vu sur un objet réel en français. CoE reconnaît le texte anglais produit (« of the Essence » — Speed).
- Valeurs « réduit » (78 mods : prérequis d'attributs, durées subies…) : négatives dans nos données, positives en jeu (« 20% de Réduction »). Jusqu'à la 0.0.18, faux avertissement « Données différentes du jeu » et texte faux pour CoE ; corrigé en 0.0.19 (vu sur les bottes du marchand, 11/11/2026).
- Corruption : détectée par la ligne « Corrompu », vue sur un objet réel le 11/11/2026 (bottes rares du joueur). Les enchantements d'un objet corrompu ne sont pas lus (aucune orbe ne s'applique ensuite).
- Uniques : lus depuis la 0.0.30 (R20).
- 106 mods propres aux essences (« Mark of the Abyssal Lord », « +# to Strength, Dexterity or Intelligence ») et 3 mods profanés n'ont de texte français dans aucune de nos sources : affichés en anglais plutôt que traduits au jugé (relevé le 12/11/2026).
- Textes affichés (0.0.34) : les « # » sont remplacés par les valeurs. Mods de l'objet : lignes du jeu telles quelles. Mods possibles : plage des paliers que le choix peut donner, dans l'ordre de nos données (même ordre que le texte, vérifié sur tous les mods à plusieurs valeurs). Jusqu'à la 0.0.33, un mod « reduced » (valeur négative dans nos données, 78 mods) s'affichait avec le texte « Augmentation » : corrigé avec la marque « negate » des textes d'EE2 ; un test vérifie que chaque valeur négative a un texte de valeur négative. Un seul mod de rune change de signe d'un palier à l'autre : il garde ses « # ».
- Vérification du 11/11/2026 (0.0.35) : 30 mods profanés ou d'essence parfaite (« reduced Duration of Bleeding on You », « reduced effect of Curses on you »…) sont gardés en positif par POE2_HTC, à l'inverse des mods normaux : la 0.0.34 les affichait avec « Augmentation ». Le texte français vient maintenant d'abord du texte anglais du mod, traduit par EE2 au même rang (ou, si l'ordre diffère, par le premier texte français de même marque « negate »). Contrôle : les 123 lignes « reduced » de nos données ont un texte français de valeur négative. Cas particulier : « faster Curse Activation », marqué « negate » des deux côtés dans EE2, traduit « plus rapide » par le rang. 24 mods gardent des « # » (nombre fixe hors des plages, ex. « Adds 1 to # Lightning Damage »).
- Textes changés par GGG (16/11/2026, jeu 0.5.5.9) : un bâton du joueur refusé, le jeu écrit « d'Augmentation de Taux de Régénération de Mana » (« du Taux » le 11/11, test de la bague). EE2 n'est pas à jour (données du 06/09) et RePoE n'exporte pas le français. 100 stats ont un autre texte sur le site de trade officiel en français (dont la vitesse de déplacement des bottes, la récupération de vie, celle des flacons). Depuis la 0.0.46, ces 102 textes du site sont reconnus en plus (`fetch-data`, reliés par l'id de trade d'EE2 ; un texte déjà connu n'est pas touché). Non couvert : la forme « de Réduction » d'un texte changé (le site ne donne que la forme positive). Affichage (0.0.47) : 8 mods craftables montrent le texte du site (Vitesse de déplacement, régénération de mana…), dont « régénération du Mana en étant stationnaire », qu'EE2 écrivait à tort « de Réduction » ; ailleurs (uniques, cartes), le texte d'EE2 est gardé, le site donnant parfois une autre variante de la stat (« lignée de Medved » pour « de Vorana »). À refaire à chaque patch : `npm run fetch-data` relit le site.

### T7. Installateur (10/11/2026)
- electron-builder 26.18.0, cible NSIS, sans publication ni mise à jour automatique (`publish: null`), non signé.
- `npmRebuild: false` : uiohook-napi est livré précompilé (N-API) ; sans cette option, electron-builder tente une recompilation qui exige Visual Studio.
- Vérifié : l'application empaquetée (`dist/win-unpacked`) lit ses données, analyse un objet et se ferme proprement. Le programme d'installation lui-même n'a pas été lancé sur ce PC.

### T2. Mises à jour sans signature de code
- Depuis la 0.0.26, pas de dépôt public (refusé par le joueur) : l'overlay installé propose l'installateur plus récent trouvé dans `release` (src/main/update.ts). Fichier construit sur ce PC, donc sans « Mark of the Web » : pas d'avertissement SmartScreen attendu. Le relais (fermeture, installation, relance par l'installateur NSIS « un clic ») n'est vérifié qu'au premier essai réel. Premier essai (0.0.26 → 0.0.27) : le bandeau n'a pas pu s'afficher, la 0.0.26 ne regardait le dossier qu'au lancement puis toutes les 5 minutes ; depuis la 0.0.28, aussi à chaque affichage du panneau. Vérifié le 11/11/2026 : 0.0.28 → 0.0.29 par le bouton « Installer » (bandeau affiché au F2, overlay fermé, installé et relancé en une minute, aucun avertissement signalé par le joueur).
- electron-builder v27 : sans certificat, il faut `win.verifyUpdateCodeSignature: false` ; les mises à jour sont alors installées sans vérifier leur signature, et SmartScreen avertit à l'installation.

## Suivi de build (24/11/2026)

Conception : docs/superpowers/specs/2026-11-24-suivi-de-build-design.md.

### B1. Fichiers .build du planificateur du jeu (ouvert, « non vérifié » dans le panneau)
- Source : doc développeur de GGG, « Build Planner (PoE2 only) », format « Version: 1 (Experimental) » ; contenu calqué sur l'export de PoB2 (`src/Modules/BuildExportPoE2.lua`, commit 601768bd) : un fichier par étape, objet racine écrit tel quel, sans `level_interval`.
- Vérifié le 24/11/2026 dans une copie de test : 5 fichiers écrits dans `Documents\My Games\Path of Exile 2\BuildPlanner`, puis effacés à la suppression du build ; un fichier d'un autre outil ou modifié n'est jamais touché (tests).
- Pas vérifié : que le jeu charge NOS fichiers et dessine l'arbre. À vérifier en jeu par le joueur (touche P), puis retirer « non vérifié » de l'onglet Build.
- Vérifié le 24/11/2026 par le joueur : le planificateur du jeu (P, icône en haut à gauche) affiche un fichier exporté par Maxroll mis dans ce dossier (sur OneDrive chez lui). Le dossier est donc le bon ; reste le contenu de nos fichiers.
- Charmes : PoB2 (donc nos fichiers) les met dans `Flask1` aux places 2 à 4 ; un fichier exporté par Maxroll (24/11/2026) les met dans `Trinket1` aux places 2 à 4. L'un des deux est peut-être ignoré par le jeu.

- Attribut choisi par l'auteur sur un passif d'attribut : écrit depuis le 24/12/2026 dans `additional_text` (« Prendre : Force »), comme PoB2 (« Allocate Strength », `BuildExportPoE2.lua`), et compté dans l'onglet Build. Pas vérifié en jeu : ce texte doit apparaître au survol du passif ; le jeu ne choisit pas l'attribut à la place du joueur.
- Niveau et qualité des gemmes, notes de l'auteur (gemme, passif, emplacement d'objet) : lus dans le code PoB et écrits dans `additional_text` depuis le 24/12/2026, comme PoB2 (commit cce19dde), en français. Différence voulue : PoB2 remplace le niveau, l'attribut ou l'objet par la note ; ici les deux sont écrits. Une note sur un emplacement vide n'est pas reprise. Niveaux vérifiés sur 2 vrais builds ; notes testées seulement sur un build construit (aucune dans ces 2 builds). Pas vérifié en jeu. Un niveau 20 peut être la valeur par défaut de PoB, pas un choix de l'auteur.
- Build d'une autre version : le panneau le dit depuis le 24/12/2026 (`treeVersion` du code PoB). Un des 2 vrais builds (0.5) a 5 passifs absents de l'arbre 1.0.
- Messages de l'onglet Build (lien cassé, code illisible, fichiers non écrits) : effacés aussitôt affichés si un autre onglet était ouvert. Reproduit dans le vrai overlay, corrigé le 24/12/2026.
- Un fichier de l'overlay modifié par quelqu'un d'autre n'est toujours pas effacé avec son build ; depuis le 24/12/2026 il est ensuite montré comme un fichier du joueur, au lieu de rester caché.
- Les fichiers déjà écrits ne sont pas refaits seuls après une mise à jour de l'overlay : recopier le code du build les réécrit et retire ceux aux anciens titres.

### B2. Documents sur OneDrive (ouvert)
- Sur le PC du joueur, Documents est redirigé vers OneDrive (`%USERPROFILE%\OneDrive\Documentos`). Selon un guide non officiel (allthings.how), la synchronisation peut retarder l'apparition d'un nouveau fichier en jeu ; relancer le jeu peut être nécessaire. Le 24/11/2026, un fichier Maxroll mis là est apparu dans le jeu ; un éventuel délai n'a pas été mesuré.

### B3. Liens des sites de build (en partie vérifié)
- Adresses de code brut reprises de PoB2 (`src/Modules/BuildSiteTools.lua`, commit cce19dde) : Maxroll, pob.codes (ajouté le 24/12/2026, pas vérifié), pobb.in, poe.ninja, poe2db, pastebin, rentry. Un site peut les changer sans prévenir : le panneau dit alors « Build non téléchargé… Copie plutôt son code PoB ».
- Vérifié le 24/11/2026 : pobb.in (code renvoyé tel quel, lien inexistant → HTTP 404 affiché). Pas vérifié : Maxroll, poe.ninja, poe2db, pastebin, rentry. Mobalytics n'a pas de lien reconnu : copier son code PoB.

### B4. Étapes d'un build (règle simplifiée)
- Une étape = chaque arbre, avec le jeu de gemmes et le jeu d'objets de même titre, ou le seul jeu s'il n'y en a qu'un (règle des « loadouts » de PoB2, `Build.lua` SyncLoadouts) ; sans jeu de même titre, le jeu actif de PoB : aucun arbre n'est perdu. Liens `{id}` des titres (« Campagne {1} ») gérés depuis le 24/12/2026 : une étape par lien (testé sur un build construit). Vérifié sur 2 builds réels (5 étapes, 1 étape) et un build construit (titres en partie différents).
- Groupe à deux gemmes actives (Blasphème + une malédiction) : les supports vont à la gemme choisie dans PoB (`mainActiveSkill`), l'autre est montrée sans supports. Les deux vont dans le .build, alors que PoB2 n'exporte que la gemme choisie.
- Les compétences qu'un objet ou PoB ajoute (attribut `source` : « Item:6:… », « Thorns », « Explode ») ne sont ni affichées ni exportées : ce ne sont pas des gemmes à prendre.

### B5. Mods des objets du build
- Une ligne de mod anglaise est traduite par le texte d'EE2 (comme les mods de craft) ; sinon elle reste en anglais, marquée « non traduit ».
- « Mettre dans Je veux » ne propose que les mods tirés au hasard ou profanés de la classe de l'objet (rare) ; les mods d'essence, implicites, runes et enchantements n'y sont pas. Un objet magique n'est pas relié (sa base est mêlée à son nom).
- Un mod hybride (« #% increased Armour / +# to maximum Life ») n'est retenu que si aucun mod simple ne couvre ses lignes : quand l'objet a vraiment l'hybride ET ces lignes, l'overlay retient les mods simples.
- Unique à variantes (lignes `{variant:…}`, `{version:…}`, `{group:…}`, `{base:…}` de PoB) : depuis le 24/12/2026, seulement les mods choisis par l'auteur (règle de PoB2, `Item.lua` CheckModLineVariant, commit cce19dde). Testé sur des objets écrits à la main dans ce format : pas de vrai build avec un tel unique.
- Joyaux posés dans l'arbre : affichés depuis le 24/12/2026 (5 dans le vrai build Titan), absents de nos fichiers .build, comme dans ceux de PoB2 (pas d'emplacement prévu).
- Mods « Bonded: » des runes : le mot français affiché en jeu n'est pas connu, il reste en anglais ; la suite de la ligne est traduite.

### B6. Nom de l'ascendance en anglais
- « Titan », « Invoker »… : pas de source française dans nos données (EE2, RePoE). Le nom du build et le planificateur l'écrivent en anglais.

### B7. Fichiers .build des sites (Maxroll, Mobalytics) lus par l'overlay (24/11/2026)
- Conception : docs/superpowers/specs/2026-11-24-fichiers-build-design.md. Les `*.build` du dossier du planificateur qui ne sont pas de l'overlay sont lus (jamais modifiés) et affichés dans l'onglet Build.
- Vérifié sur un fichier Maxroll réel (Lich, variante « Late ») : 3 étapes par niveau (92-95, 96, 97-100), 155 à 157 passifs tous connus, 57 gemmes connues, gemmes et objets en français, 3 mods visés pour le casque ; le fichier est resté identique (empreinte SHA-1 avant et après). Vu aussi par le joueur dans la 0.0.49 installée, le 24/11/2026 : onglet Build identique.
- Lecture de Claude, non vérifiée : un `level_interval` d'un seul nombre veut dire « à partir de ce niveau ». Pas d'exemple dans un vrai fichier.
- Les lignes « Stat Priority » de l'auteur ne disent pas la valeur voulue (« # ») ni la rareté de l'objet ; « Pseudo +#% total Resistance » (stat du site de trade) reste en anglais. Pas vérifié sur un fichier de Mobalytics.
- Fichier .build exporté par PoB2 : objets lus depuis le 24/12/2026 (nom, base, lignes sans numéro), d'après `BuildExportPoE2.lua` ; pas de vrai fichier pour le vérifier. Implicites, runes et mods y sont mêlés : rien n'est proposé dans « Je veux » pour ces objets.

### P1. Prix demandés sur le marché d'échange du site (22/12/2026, ouvert)
Les matériaux de forge n'ont pas de cote chez poe.ninja. Relevé réel : Fer cramoisi, 14 vendeurs à 1 ex, 86 à 1 div, 1 à 50 ex. Beaucoup de vendeurs mettent « 1 » sans vouloir ce prix : la vraie valeur n'est pas connue. L'overlay montre donc « 1 ex à 1 div ? » (le plus bas demandé par 3 vendeurs, puis le vendeur du milieu), jamais un chiffre seul.

### P2. Uniques dont une autre version vaut plus (22/12/2026)
« ? » seulement si l'autre version (Runeforged, Runemastered) fait au moins 5 % des annonces : 12 uniques au lieu de 258. Une version rare de moins de 5 % reçoit donc le prix de la version courante, sans « ? ».

### P3. Objets en vente (23/12/2026)
Vérifié sur le vrai site, avec les annonces publiques d'un vendeur : 4 recherches construites sur 4 retrouvent exactement l'objet d'origine avec tous ses mods. Non vérifié : F3 dans le vrai jeu, et l'effet de F3 si le joueur l'a donnée à une action du jeu (l'overlay ne bloque pas la touche).

### P4. Reconnaissance à l'image, 5 minutes de jeu à la manette (23/12/2026, ouvert)
Mesuré sur 100 captures du joueur (2560 × 1440), rejouées dans le lecteur :
- La taille des cases dépend de l'onglet (60 à 72 px) : elle est lue sur l'écran.
- Des essences ont la même forme et presque la même couleur. À moins de 0,01 d'écart, la voisine sûre de la rangée départage ; sinon une fourchette et « ? ».
- Gemmes brutes : une seule image pour tous les niveaux. Le niveau vient du titre « NIVEAU : N » ; onglet trié autrement : pas de prix.
- Onglet Uniques et équipement porté : reconnus à l'image, à des seuils réglés sur ces seules captures. Places de l'équipement : interface manette, écran 16:9.
- Sans prix : tablettes, joyaux, objets magiques et rares jamais passés à F2 (l'image ne dit pas les mods) ; objets cachés par une info-bulle.

### P5. Prix des rares, magiques et communs lus à l'écran (23/12/2026, ouvert)
Demande du joueur : un prix sans touche, à la manette. L'info-bulle est lue (src/engine/tooltip.ts) et sert seulement à chercher des objets semblables sur le site d'échange.
- Garde-fous : rareté d'après la couleur du nom, info-bulle relue seule et en grand (une deuxième fois si un mod n'est pas reconnu), chaque valeur dans un palier réel du mod, « ? » toujours affiché, rien si moins de 2 mods sur 3 sont reconnus.
- Vérifié sur 5 info-bulles du joueur (3 rares, 1 joyau, 1 charme) : 20 mods sur 20 reconnus. Aucun commun dans ces captures.
- Pas de palier dans nos données pour joyaux, charmes et flacons : valeur lue moins 10 %, donc une valeur mal lue passe.
- Niveau d'objet absent de l'info-bulle : un commun au haut niveau peut valoir plus que le prix affiché.
- Aucun prix hors des menus (menuOpen, src/engine/pricetags.ts). À la souris, une fenêtre sans titre lu et avec moins de 3 objets n'aurait pas de prix.
- Depuis la 1.0.15, un rare est comparé à tout son type d'objet : armure/évasion/bouclier ou dégâts par seconde (88 %), total des résistances (90 %), autres mods (90 % de la valeur ou bas du palier). Mods jugés sans effet sur le prix (lumière, prérequis, étourdissement, régénération) ignorés : choix de Claude, non mesuré.
- Aucune annonce : mêmes critères un quart plus bas, puis 3 sur 4 (« à peu près »). Prix affiché : le plus bas que 3 annonces partagent à moitié près, sinon la 3e moins chère (1.0.17). Cette règle n'a PAS été comparée à de vrais prix : l'essai du 23/12/2026 a été arrêté, il bloquait le site pour le joueur. Mesuré avant ce choix : lâcher des critères d'abord donnait 1 ex pour une bague demandée 3 divines.
- Jusqu'à 3 recherches par objet, plus aucune nouvelle après 20 en 5 minutes (limites du site, communes à toute la connexion).
- Depuis la 1.0.16 : prix gardés d'un lancement à l'autre (prix-lus.json, 12 h au plus, refaits après 30 minutes), objets en attente cherchés même s'ils ne sont plus à l'écran. Un rare est retrouvé à son nom et sa base : deux rares de même nom et même base montreraient un instant le même prix, jusqu'à la lecture des mods.
- Mod de base oublié jusqu'à la 1.0.16 : l'Amulette solaire du joueur (13 d'Esprit) était donnée à 1 ex, un autre overlay disait 10,8 ex (2,94 à 34,5). Avec la base : 1, 5, 5, 10, 10, 10, 10, 11 ex, donc 10. Depuis la 1.0.17, même base pour amulettes, anneaux, ceintures, carquois, baguettes, bâtons, sceptres, sauf implicite déjà compté (résistances, attributs). Un seul objet comparé. Implicite des armes et armures toujours ignoré.
- Limites du site : celles qu'il annonce, plus une qu'il n'annonce pas (déduite, vue une fois au chronomètre : 30 demandes en 4 min 08, puis 10 minutes de refus). L'overlay reste sous 26 demandes en 5 minutes, tout compris (1.0.20) ; le vrai seuil n'est pas connu.
- Un rare jamais vu attend toujours la réponse du site : aucune source de prix téléchargeable d'avance pour les rares n'est connue.
- Estimation d'un rare sans le site, mesurée le 23/12/2026 sur 1 802 annonces (scripts/dev/estimation.mts, annonces cachées par dixièmes) : avec les paliers et l'importance des mods de StashSage (MIT), erreur typique ×2,5 à ×3,6 selon l'équipement, ×6 pour les joyaux ; 8 sur 10 à moins de ×8 à ×9. Pas affichée : le seuil est 8 sur 10 à moins de ×3. Depuis la 1.0.21, la réserve garde aussi emplacements de runes, corrompu, qualité, niveau, implicites, runes, palier de chaque mod et date de l'annonce ; effet mesuré le 24/12/2026 sur 1 618 annonces détaillées (environ 200 par type, mêmes objets avec et sans) : de paliers seuls à tout, gants ×3,9 → ×3,1, bagues ×3,1 → ×2,7, bottes ×3,4 → ×3,2, amulettes ×3,4 → ×3,0, ceintures ×2,7 → ×2,6, casques ×2,7 inchangés, joyaux ×6 → ×5 ; une partie du gain vient des anciennes annonces ajoutées à l'apprentissage. Environ la moitié des équipements à moins de ×3 (49 à 56 % ; joyaux 34 à 36 %) : toujours pas affichée. Même jour, 6 495 annonces, 24 types, sans l'âge de l'annonce (un objet du joueur n'en a pas) : équipement ×3,3 avec toutes les formules essayées par type (linéaire, noyau), ×3,2 en apprenant sur tous les types ensemble, 48 % à moins de ×3. Le prix demandé est lui-même très dispersé : entre deux annonces presque identiques (2 % des paires les plus proches, 83 paires), écart typique ×3,0, 8 sur 10 à moins de ×11,5 ; 14 paires aux mêmes mods à 15 % près : ×2,3 et ×21. Les annonces de moins de 12 h sont environ 2,4 fois moins chères que l'estimation, celles de plus de 5 jours plus chères : ce qui est bien placé part, le reste traîne. Le seuil « 8 sur 10 à moins de ×3 du prix demandé » n'est donc sans doute pas atteignable avec plus d'annonces seulement ; il faudrait savoir ce qui se vend. Depuis la 1.0.22, chaque annonce est redemandée une fois après 20 h (src/main/collect.ts). Non vérifié : comment le site signale une annonce disparue (« gone », ou absente de la réponse), et s'il accepte une recherche vieille d'un jour ; une annonce disparue peut aussi avoir été retirée ou son prix changé.

### P6. Relecture du code du 24/12/2026, sans le jeu (ouvert)
Corrigé dans la 1.0.23. Vérifié par des tests : menu reconnu quand l'écran du jeu est au-dessus ou au-dessous de l'écran principal ; « < 0,01 ex » au lieu de « 0 ex » ; un seul prix en évidence ; F3 continue quand le site refuse un objet (arrêt après 3 échecs de suite). Relu seulement, à voir en jeu : échelle prise sur l'écran tant que les images ne sont pas prêtes ; prix demandé redemandé après 2 h (il ne l'était jamais) ; prix d'un rare perdu si la liste poe.ninja changeait pendant sa recherche ; compte effacé ou changé pendant F3 ; réserve bloquée par des recherches en attente quand les annonces sont désactivées.
- Reconnaissance à l'image (src/main/icons.ts), relue le même jour. Le comparateur C# tourne aussi sous Linux avec Mono (paquet mono-mcs) : ses tests y passent, sur des écrans dessinés de 1080, 1440, 1600 et 2160 de haut, à la souris (70 pixels par case) et à la manette (72). Ce ne sont pas de vraies captures du jeu.
- Corrigé et testé : une image dont le téléchargement ratait n'était plus redemandée avant un changement de liste ou un redémarrage ; une page web reçue à la place d'une image était gardée pour toujours ; les images étaient refaites quand poe.ninja changeait seulement l'ordre de sa liste ; une gemme brute dont un seul niveau est coté donnait son prix à tous les niveaux.
- Relu seulement : les prix sur les images disparaissaient pendant cette remise à jour (les anciennes images servent maintenant jusqu'au bout).
- Pas corrigé : tant que les images ne sont pas prêtes (premier lancement), la couleur des noms n'est pas lue, donc pas de prix pour les rares, magiques et communs. À corriger dans le script PowerShell de screenread.ts, qui ne s'essaie que sous Windows.
- Suite de la relecture (24/12/2026) : fenêtre, touche, mise à jour, réserve. Le vrai overlay a été lancé sous Linux avec un écran virtuel (Electron 45.2.3), avant et après correction :
  - panneau glissé à moins de 300 points du bas de l'écran : sa place était oubliée au lancement suivant ; Alt+F4 sur le panneau laissait l'overlay tourner sans fenêtre, en erreur à chaque copie ; « Changer » puis × : la prochaine touche tapée en jeu devenait la touche de copie. Corrigés.
  - Non vérifié sous Windows : ces trois corrections, et le titre de fenêtre sur deux lignes (il décalait toutes les réponses suivantes du lecteur de titres, foreground.ts ; vu dans le code, pas reproduit).
  - Mise à jour : les versions 1.0.2 à 1.0.20 publiées ont bien leurs trois fichiers (liste lue sur GitHub). L'installation elle-même n'a pas été refaite ici (vérifiée le 14/12/2026 sur le PC du joueur).
  - Listes de mods comparées de nouveau aux fichiers du jeu (scripts/dev/check-game.ts) : 0 absent, 0 en trop. Comparaison des valeurs (check-repoe.ts) refaite ensuite, par GitHub : le jeu était passé en 1.0.1 (D6).

## Onglets Chercher et Théorie (24/12/2026)
- **G1. Textes** (`scripts/fetch-game.ts`, `game.json`) : 1 360 passifs notables sur 1 366 ont mot pour mot le texte de Path of Building ; les 6 autres sont des différences de mise en forme ou une valeur. Lignes des uniques : Path of Building (commit cce19dde), dont 120 sans texte du jeu retrouvé, gardées en anglais ; 14 uniques sans aucun texte, absents de la recherche. Les textes non traduits par le client sont marqués « non traduit ».
- **G2. Valeurs des compétences** : niveau 20, sans qualité ni soutien. Dégâts des attaques (multiplicateur) non affichés.
- **G3. Synergies** : lues par des règles sur le texte anglais (`src/engine/synergy.ts`), relues sur des échantillons de chaque thème, pas une par une. Un lien peut être vrai et faible, ou manquer. La puissance n'est jamais jugée ; rien n'a été essayé en jeu. Pas de contrôle des prérequis (attributs, niveau, Esprit) ni du nombre de points à dépenser dans l'arbre.
- **G4. Soutiens** : acceptés d'après les types du jeu ; plus de 95 % des soutiens que le jeu conseille passent ce filtre. Le reste vise surtout les créatures, dont les types ne sont pas dans la gemme.
- **G5. Pas dans la recherche** : monstres et quêtes (absents des fichiers exportés par RePoE, vérifié le 24/12/2026), zones, objets non sortis. Petits passifs : 3 545 points sur 3 548 ont le texte de Path of Building ; il manque « 4 points de passif » à deux passifs « Voie de… ».
- **G6. Idées pour le build importé** (`src/engine/mybuild.ts`) : lues sur les vraies lignes des objets, toutes les gemmes et tous les passifs pris ; les lignes « Bonded » ne comptent pas. Un petit passif n'est jamais proposé. Vérifié sur trois builds réels (deux codes Path of Building, un fichier Maxroll). L'ordre des idées est un choix de Claude (thème rare, manque comblé, lien avec la compétence choisie), pas une mesure de puissance. Non vérifié : distance dans l'arbre, prérequis, Esprit. « Ta seule source trouvée » : parmi les textes lus seulement ; Écart des chiffres (`src/engine/itemstats.ts`) : lignes sans condition seulement, du pire au meilleur tirage de l'unique ; ni dégâts des sorts, ni runes, ni effets spéciaux. Blocage d'un bouclier : (base + ajouts) × (1 + somme des %), coupé à l'entier, formule de Path of Building 2 (`Item.lua`), comparé au total affiché par le jeu à chaque objet copié (un seul vrai bouclier vérifié, sans % de blocage). Malus de vitesse de la pièce : à part, il se multiplie avec les % de vitesse. Blocage et malus : 1 254 bases identiques à celles de Path of Building ; 2 boucliers sans blocage dans RePoE (Runemastered Deified Crest Shield, Runemastered Laminate Buckler) : pas comparés. Défenses d'une pièce : (base + ajouts) × (1 + somme des %) × (1 + qualité), formule de Path of Building 2 (`Item.lua`), exacte sur les 24 valeurs de deux vrais builds ; 1 256 bases identiques à celles de Path of Building ; même qualité supposée des deux côtés (celle de l'objet porté) ; les % globaux (passifs, anneaux) ne sont pas appliqués aux points ; Thunderstep et 15 bases au nom partagé : non comparées. Dégâts d'arme : ce que le jeu affiche sur l'arme (sans passifs, ni rechargement des arbalètes) ; comparé à un grand nombre de vraies armes (dégâts, critique, attaques par seconde) : même valeur, à un arrondi près ; « Flared Mace » non comparée (48-72 affiché en jeu, 36-54 dans RePoE et Path of Building), ni 10 bases au nom partagé ; le plafond des résistances (75 %) n'est pas pris en compte ; 22 uniques à variantes : lignes propres à une variante non comptées.
- **G7. « Rien trouvé qui le donne »** veut dire : aucun texte lu. Une compétence de froid peut geler sans que sa fiche le dise.

### Relecture de la nuit du 24/12/2026, sans le jeu
- **Lignes d'objet du build** : un nombre écrit en clair dans le texte français doit être celui de la ligne ; sinon la ligne reste en anglais (avant : fausse valeur possible).
- **The Knight-errant** : ses deux bonus « en alternance » étaient comptés en même temps, armure 57-66 au lieu de 35-44. Un bonus qui n'agit qu'à tour de rôle n'est plus compté.
- **Tablettes** : la valeur fixe que le jeu n'affiche pas ne donne plus de faux avertissement.
- **Passifs à choix** (« Fils du chaos », « Gemmes incrustées »…) : le jeu les exporte sans texte ; les options viennent de Path of Building. Leur nom reste en anglais. Elles ne comptent pas dans Théorie : une seule est prise. « Maligaro's Perfection » n'a de texte nulle part.
- **« # » dans une fiche** : nombre que les fichiers du jeu ne donnent pas (incubateurs).
- **Passifs remplacés selon la classe** : Druid, Witch, Huntress, Shadow et Duelist partagent un départ de l'arbre avec une autre classe, mais 95 points n'y ont pas le même passif ; de même pour l'Abyssal Lich et la Lich. RePoE n'exporte que celui de l'autre classe, et l'overlay le comptait à tort dans Théorie. Textes pris dans Path of Building (`options` de tree.json), tous retrouvés en français dans les textes du jeu.
- **Réglages ou builds abîmés sur le disque** : les valeurs du mauvais type sont ignorées une par une (`src/main/saved.ts`), l'overlay démarre.

## Ce qui cloche dans un build (25/12/2026, sans le jeu)
Source des formules : Path of Building PoE2 (`src/Modules/CalcDefence.lua`, `CalcSetup.lua`). Les totaux viennent du code du build ; l'overlay ne calcule que l'écart.
- **Vérifié** : le plus gros coup encaissé (feu, froid, foudre, chaos) retombe sur le chiffre de Path of Building, à 0,5 % près, sur les builds d'essai qui portent ces chiffres. Sinon la carte dit « non vérifié ». Les petits passifs comptent moitié plus avec « Hulking Form » (Titan).
- **S1. Foulée infernale et barrière d'Égide magique** : la barrière encaisse les dégâts des Touches. Rien dans les textes ne dit si la Vie retirée par la compétence est une Touche. Affiché « à tester ».
- **S2. Rune sur un objet corrompu** : réglé le 25/12/2026 par les fichiers du jeu (champ CanSocketInCorruptedSanctified, relu dans les données de Path of Building) : 304 runes sur 319 sont acceptées, les 15 autres ne sont plus proposées.
- **S3. Rune d'Armure remplacée** : l'Armure perdue n'est pas recalculée ; dans ce cas aucun chiffre « après » n'est montré.
- **S4. Pénétration** : les coups élémentaires comptent 3 % de pénétration, le réglage de Path of Building pour les boss de fin de jeu.
- **S5. Points d'ascendance** : comptés sur l'arbre du build, 8 au plus ; l'overlay ne sait pas combien il en reste à gagner.
- **S6. Pas calculé** dans « Ce qui cloche » : Vie et Armure en plus, blocage, uniques proposés (leur effet est cité, sans « après »), Vie rendue par le Drain.
- **S7. Barre de questions** : reconnaît des mots, ne raisonne pas. Une phrase inhabituelle peut être mal rangée ; la ligne « J'ai compris » montre toujours ce qui a été retenu.

## Dégâts du build (onglet Théorie, « Dégâts et survie », 25/12/2026)

Calculés par le moteur de Path of Building PoE2 lui-même (data/moteur/pob, commit cce19dd du 24/12/2026, aucun fichier modifié), pas par une formule à nous. Contrôle : un build exporté avec la version actuelle retombe sur ses chiffres à la décimale ; luajit.exe (Wine) et la version Linux donnent 747 valeurs identiques sur 747.

- **DG1. Path of Building n'est pas le jeu** : ses erreurs et ses oublis deviennent les nôtres. Un effet qu'il ne connaît pas ne compte pas.
- **DG2. Réglages** : ceux écrits dans le code du build (charges, ennemi…). Sans réglage, l'ennemi est un boss de fin de jeu.
- **DG3. Code exporté par une ancienne version** : le chiffre recalculé peut être très différent de celui du code ; le panneau montre les deux.
- **DG4. Soutiens à condition** (Gloire, distance à parcourir, créature à sacrifier…) : Path of Building suppose la condition toujours remplie. Ils sont repérés par des mots de leur texte anglais et passent après les autres, avec un avertissement ; un soutien dont le texte n'emploie pas ces mots peut manquer.
- **DG5. Uniques proposés** : valeurs moyennes, sans rune. Ceux dont les lignes sont tirées au hasard dans une longue liste (Loreweave…) ne sont pas proposés.
- **DG6. Une solution à la fois** : passifs à 5 points au plus, un soutien, un unique ou une rune ; les combinaisons ne sont pas cherchées. Pour les passifs et les soutiens, un premier tri rapide garde les plus prometteurs : un effet qui ne sert qu'avec son voisin peut être manqué.
- **DG8. Compétences que Path of Building ne calcule pas** (Totem d'onde de choc, par exemple) : elles n'apparaissent pas dans la liste. Si aucune n'est calculable, le panneau le dit. Un build qu'il ne lit pas en entier ne donne aucun chiffre.
- **DG9. Une seule cible, une seule compétence** : le chiffre ne dit rien du nettoyage d'un groupe (Ricochet, Volt et Zone d'effet y servent, et l'outil propose parfois de les enlever). Pour une armée de créatures, chaque sorte est comptée à part, jamais ensemble. Écrit dans le panneau.
- **DG10. « Coup encaissé »** : moyenne géométrique du plus gros coup de chaque type (physique, feu, froid, foudre, chaos) que Path of Building dit supportable, Vie, Mana et barrières pleins. Rien sur les petits coups répétés, les dégâts sur la durée, le blocage ni la régénération. Peser les cinq types à égalité est notre choix, pas une règle du jeu.
- **DG11. Plan complet** : à chaque pas, le changement qui rapporte le plus (dégâts × coup encaissé) par point, une rune ou un soutien comptant pour un point ; ce n'est donc pas forcément la meilleure combinaison possible. Au plus 10 pas et 8 points de passif, 2 % de perte tolérés sur chaque chiffre ; ni unique, ni clé de voûte, ni soutien à condition ou de lignée ; prix non regardés. Les autres compétences du build ne sont pas mesurées.
- **DG12. Passifs qui donnent une compétence** : l'essai à blanc de Path of Building les oublie (barrière d'Égide magique) ; ils sont donc pris, mesurés, puis rendus. Vérifié : même chiffre qu'un build écrit avec ces passifs.
- **DG13. Niveau des gemmes** : monté d'un coup au plus haut que permet le niveau du personnage (20 au plus, sans corruption), dans toutes les compétences actives du build ; vérifié contre un build écrit à ce niveau. Les compétences données par un objet ne se montent pas et ne sont pas proposées. Un héraut, un étendard ou une posture dont la condition n'est pas cochée dans le build (charges, Rage, étendard posé…) compte pour zéro dans Path of Building : le monter n'est alors jamais proposé, même s'il aiderait en jeu.
- **DG14. Lignes à chercher sur un rare** : une seule ligne changée à la fois, à la place de la moins utile du même côté (préfixe ou suffixe), avec la valeur moyenne de l'avant-dernier palier que le niveau du personnage permet. « La moins utile » est jugée sur les dégâts et les coups encaissés seulement : la rareté d'objets, la vitesse de déplacement, le Mana ou la régénération peuvent être sacrifiés, la ligne perdue est donc toujours affichée. Quand le code ne dit pas les préfixes et suffixes, ils sont retrouvés par le texte ; une ligne qui peut être la moitié d'un mod double n'est pas remplacée. Un mod fracturé non plus. Rareté du mod et prix non comptés. Vérifié contre un build dont l'objet porte la ligne. Joyaux et objets magiques : pas couverts.
- **DG7. Jamais essayé sous un vrai Windows** : luajit.exe a seulement tourné sous Wine.
