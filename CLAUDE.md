# Overlay PoE2 : probabilités de crafting (type Craft of Exile)

## Objectif
Overlay Windows pour Path of Exile 2. Le joueur survole un objet en jeu et appuie sur un raccourci. L'overlay affiche, pour cet objet, ce que chaque orbe ou amélioration peut faire, avec les probabilités : mods possibles, paliers, poids, chance d'obtenir les mods voulus.
Inspiration : Craft of Exile (beta.craftofexile.com/?game=poe2), avec son calculateur, son simulateur et son émulateur. On ne copie pas le site : on recalcule nous-mêmes.

## Règles non négociables
1. L'overlay est passif. Il lit le texte d'un objet (presse-papiers) et affiche des chiffres. Jamais de clic, jamais d'orbe appliquée automatiquement, jamais de lecture de la mémoire du jeu, jamais de modification des fichiers du jeu (seule exception : les fichiers .build de l'overlay, voir « Décisions prises »), aucune injection. Au maximum UNE action clavier par raccourci (la copie de l'objet) : GGG applique la règle « une action serveur par appui ».
2. Pas de scraping de Craft of Exile : le site n'a pas d'API et n'en prévoit pas. Seule intégration prévue : un lien d'ouverture avec le paramètre eimport (https://beta.craftofexile.com?game=poe2&eimport=<texte de l'objet encodé>).
3. Les probabilités doivent être justes. Chaque règle de calcul est testée (vitest) et recoupée avec des cas connus (saisis à la main dans Craft of Exile, POE2_HTC, crafting_sim). Un chiffre non vérifié est marqué « non vérifié » dans l'interface.
4. Rien n'est inventé. Les mécaniques viennent des données et de la doc. En cas de doute, le dire et le noter dans docs/INCERTITUDES.md.
5. Aucune clé API dans le code ni dans git.
6. Mention visible dans l'appli : outil non affilié à Grinding Gear Games, données de jeu © GGG.

## Décisions prises (10/11/2026, priment sur le reste de ce fichier)
- Poids des mods : « DropChance » de poe2db, tels que rassemblés par POE2_HTC (github.com/Dboire9/POE2_HTC), copiés dans data/patches/<patch>/ à une version figée (scripts/fetch-data.ts). RePoE PoE2 n'a que des poids 0 ou 1 : il sert seulement à recouper la structure.
- Licence du projet : AGPL-3.0, imposée par la reprise des données de POE2_HTC.
- Récupération de l'objet : l'overlay surveille le presse-papiers. Le joueur fait Ctrl+Alt+C, ou appuie sur UNE touche de son choix (F2 par défaut, réglable dans le panneau, bouton de souris possible) : l'overlay envoie alors un seul Ctrl+Alt+C (uiohook-napi), seulement si la fenêtre au premier plan s'appelle « Path of Exile 2 », et une touche maintenue ne compte qu'une fois (décision du joueur, 10/11/2026).
- Affichage au simple survol, sans appui : refusé (il faudrait lire la mémoire ou l'écran, ou envoyer des touches sans action du joueur). Lecture d'écran essayée le 14/12/2026 (OCR français de Windows sur 4 info-bulles réelles du joueur) : l'info-bulle sans Alt n'affiche pas le niveau de l'objet, et 2 valeurs sur 27 lignes de mods ont été lues fausses sans erreur visible (+27 % lu « +2 % », +10 de Force lu « O ») : pas assez fiable, refusé à nouveau pour les MODS. Pour les PRIX : voir « Prix au survol ».
- Client du jeu en français : textes lus grâce aux données d'Exiled Exchange 2 (MIT, data/lang/).
- Dépôt GitHub public : refusé le 11/11/2026, puis ACCEPTÉ par le joueur le 13/12/2026 pour partager l'overlay avec ses amis. Historique publié neuf (sans son adresse mail ; l'ancien reste en local, branche `historique-prive`). Les installateurs sont publiés dans les Releases ; l'overlay des amis y lit la dernière version, sans clé (règle 5).
- Mises à jour automatiques (décision du joueur le 14/12/2026, vérifié par une vraie mise à jour 9.0.0 → 9.0.1) : electron-updater lit la dernière version des Releases GitHub, la télécharge et l'installe à la fermeture ou par « Installer » (src/main/index.ts) ; secours : « Télécharger » ouvre la page. Chaque Release doit contenir l'installateur, son .blockmap et latest.yml. Le dossier release local n'est plus lu depuis la 1.0.2. `npm run dist` refuse de construire si un test échoue. Les données de patch sont dans l'installateur : pas de téléchargement séparé.
- Forme de l'overlay (choix technique de Claude le 10/11/2026, confirmé par le joueur le 11/11/2026) : un panneau sans bordure, toujours au-dessus (niveau « screen-saver »), collé au bord droit de l'écran où est la souris, affiché sans voler le focus. Il ne couvre que le panneau : pas besoin de fenêtre plein écran transparente ni de click-through, et pas de module natif pour suivre la fenêtre du jeu.
- Suivi de build (décision du joueur, 24/11/2026). L'overlay importe des builds de la communauté (code ou lien Path of Building) pour les suivre, sans les créer ni les modifier. Il écrit ses propres fichiers .build dans Documents\My Games\Path of Exile 2\BuildPlanner, dossier prévu par GGG pour les builds venus d'ailleurs, et ne touche à aucun autre fichier de ce dossier. Conception : docs/superpowers/specs/2026-11-24-suivi-de-build-design.md.
- Apparence (choix du joueur parmi 5 maquettes, 22/12/2026) : mini-panneau qui prend la hauteur de son contenu, 5 onglets en bas (Objet, Craft, Prix, Build, Réglages), une seule réponse en gros ; tout le reste derrière « Détails ». « Non vérifié » et « poids estimé » restent à côté de la chance affichée.
- Prix avec F2 (décision du joueur, 22/12/2026) : une orbe, une essence ou un omen copié affiche son prix poe.ninja (unité et pile), sans toucher à l'objet affiché.
- Prix au survol, sans touche (décision du joueur, 22/12/2026) : quand le jeu est au premier plan et que la souris s'arrête, l'overlay lit l'écran autour d'elle (reconnaissance de texte de Windows, image jamais enregistrée ni envoyée) et pose le prix poe.ninja à côté des noms entiers qu'il connaît (src/engine/pricetags.ts). Jamais de valeur de mod. Désactivable dans Réglages. Le même jour, le joueur a demandé le prix « sur l'item », comme dans sa vidéo : les objets sont aussi reconnus à leur image (images de poe.ninja, src/main/icons.ts) et le prix à l'unité est posé dessus ; après F2 sur un équipement, « dès X » (annonce la moins chère) est posé là où est la souris. Plus tard le même jour, le joueur a demandé le prix de TOUS les objets à l'écran : les uniques sont aussi reconnus à leur image, et le prix d'un équipement passé à F2 reste affiché tant qu'il ne bouge pas (l'image d'un rare ne dit pas son prix ; lire tous les objets sans appui reste exclu, règle 1).
- « Tout doit avoir un prix et le bon » (demande du joueur, 22/12/2026) : ce que poe.ninja ne cote pas (matériaux de forge…) est cherché sur le marché d'échange du site officiel (src/main/market.ts, askedPrice), seulement si les annonces sont activées et si l'objet est vu à l'écran, une demande toutes les 11 s au plus. Ce sont des prix DEMANDÉS : fourchette et « ? ». Un rare passé à F2 retrouve son prix à côté de son nom dès que son info-bulle s'affiche. Un rare jamais passé à F2 n'a pas de prix.
- Prix de ses objets en vente (accord du joueur, 23/12/2026) : F3 en jeu, ou un bouton dans l'onglet Prix, cherche sur le site d'échange tous les objets mis en vente par le compte que le joueur a écrit lui-même dans Réglages (src/main/market.ts, accountSales), puis une recherche par objet au rythme du site. Rien n'est envoyé au jeu. Ses propres annonces ne comptent pas dans les prix. Le nom de compte reste dans settings.json : jamais dans git ni ailleurs.
- Site d'échange (décisions du joueur, 22/12/2026) : un lien ouvre la recherche dans son navigateur ; puis, le même jour et en connaissance du risque (GGG n'autorise pas son API aux outils tiers : pathofexile.com/developer/docs, « Available Resources »), les annonces aussi dans l'onglet Prix (src/main/market.ts). Désactivé par défaut : chaque joueur l'active lui-même. Sans compte, une recherche par objet copié (F2 : les 3 moins chères s'affichent aussitôt en haut du panneau, décision du joueur, 22/12/2026), limites du site respectées. Les scripts de données, eux, n'appellent pas cette API.
- Décompiler le jeu (Ghidra) : demandé puis refusé par Claude le 22/12/2026. Interdit par GGG, et inutile : les fichiers du jeu sont déjà lus par RePoE et n'ont que des poids 0 ou 1.
- Doutes ouverts : docs/INCERTITUDES.md.

## Stack
- Electron + TypeScript, Windows d'abord. Exiled Exchange 2 et Awakened PoE Trade sont de la même famille (Electron, TypeScript, Vue) : s'en inspirer, ne pas les copier sans vérifier leur licence. UI en Vue 3 (même famille qu'EE2 et APT, leur code se lit directement).
- Si un projet existe déjà dans ce dossier, l'inspecter et le reprendre plutôt que repartir de zéro.
- Overlay : fenêtre transparente, toujours au-dessus, click-through hors des panneaux, alignée sur la fenêtre « Path of Exile 2 » (titre configurable). Le jeu doit être en plein écran fenêtré.
- Moteur de probabilités : module TypeScript pur, sans interface, testé seul (src/engine).
- Mises à jour, deux niveaux : (1) l'appli se met à jour seule, avec un installateur à mise à jour automatique (par exemple electron-updater + GitHub Releases, à vérifier avec context7) ; (2) les données de patch sont un petit fichier JSON versionné, téléchargé séparément, pour qu'une nouvelle ligue n'oblige pas à tout retélécharger.

## Données (par ordre de préférence)
1. RePoE, export poe2 (repoe-fork.github.io) : mods.json, base_items.json, stat_translations.json. Vérifié le 10/11/2026 : paliers, niveaux et tags présents, mais poids tous à 0 ou 1 et pas d'essences.json pour PoE2 (voir « Décisions prises »).
2. poe2db.tw pour recouper et lire. Pas de scraping massif.
3. Secours : poe-dat-export (npm) pour extraire les tables du jeu.
Les effets des orbes (ce que fait chaque monnaie, omens, désécration, forces Basic/Greater/Perfect, etc.) ne sont probablement pas tous dans ces JSON. Les décrire dans des fichiers de règles versionnés par patch (data/patches/<patch>/), avec la source de chaque règle.
Patch courant au 22/12/2026 : 1.0.0, fichiers du jeu 1.0.0.5.3 (sortie complète le 11/12/2026, ligue Conquerors of Wraeclast). Données dans data/patches/1.0.0 ; data/patches/0.5.0 reste figé pour les tests (INCERTITUDES D6). Les données changent à chaque patch : prévoir un script de mise à jour des données et une CI.

## Règles de calcul à modéliser (à vérifier, d'après POE2_HTC)
Probabilité d'un mod = poids du mod / somme des poids des mods éligibles. Éligibilité : base et tags de l'objet, niveau d'objet, emplacement préfixe/suffixe libre, famille de mod déjà présente, mods fracturés, limites de slots, transitions de rareté, force de l'orbe, omens, essences, désécration. Chaque règle est documentée avec sa source.

## Fonctionnalités
- MVP : survol + raccourci → lecture de l'objet (copie avancée Ctrl+Alt+C, format à vérifier en jeu) → panneau avec les mods actuels, les affixes libres et, pour chaque orbe applicable, les résultats possibles avec leur %. L'utilisateur choisit les mods voulus et obtient la chance d'en avoir au moins un, ou tous, en une application.
- v2 : séquences multi-étapes (simulateur), coût estimé (prix poe.ninja), historique d'objets, bouton « Ouvrir dans Craft of Exile ».
- Suivi de build : voir « Décisions prises ».
- Hors sujet : achat ou vente (les prix sont affichés, voir « Décisions prises »), création ou modification de builds.

## Méthode
Plan d'abord. Étape 1 : prouver le parsing d'un objet réel et un calcul simple contre une valeur de référence. Puis moteur par orbe avec tests, puis overlay, puis mise à jour automatique, puis installateur Windows. Petits commits. Après chaque étape : ce qui marche, ce qui est vérifié, ce qui ne l'est pas.
