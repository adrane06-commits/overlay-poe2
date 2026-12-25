# Overlay PoE2 — probabilités de crafting

Overlay passif pour Path of Exile 2 : copie un objet en jeu (Ctrl+Alt+C), l'overlay affiche ce que chaque orbe peut faire, avec les probabilités.

Outil non affilié à Grinding Gear Games. Données de jeu © Grinding Gear Games.

## Installer (joueurs)
1. Ouvrir l'onglet **Releases** du dépôt (à droite sur GitHub), prendre la dernière version et télécharger `Overlay-PoE2-Setup-<version>.exe` (jusqu'à la 1.0.1 : `Overlay.PoE2.Setup.<version>.exe`). Depuis la 1.0.2, l'overlay se met ensuite à jour seul.
2. Le lancer. Il n'est pas signé : Windows (SmartScreen) avertit, cliquer « Informations complémentaires » puis « Exécuter quand même ». L'overlay s'installe et démarre, sans autre question.
3. Jeu en **plein écran fenêtré**, **client en français**. Survoler un objet et appuyer sur **F2** (ou Ctrl+Alt+C) : le panneau s'ouvre à droite de l'écran.
4. Nouvelle version : elle se télécharge seule et s'installe à la fermeture de l'overlay, ou tout de suite par « Installer » dans le panneau.

Ce que fait l'overlay, et ce qu'il ne fait pas : il lit le texte de l'objet copié (presse-papiers), lit l'écran du jeu pour poser les prix dans les menus (désactivable dans Réglages ; image jamais enregistrée ni envoyée), et affiche des chiffres. Jamais de clic, jamais d'orbe appliquée, aucune lecture de la mémoire du jeu ; F2 envoie un seul Ctrl+Alt+C, et seulement si la fenêtre au premier plan est Path of Exile 2.

Jeu 1.0 : une partie des poids des mods ne sont pas encore publiés (épées, dagues, boucliers, armes de lanceur…). Ils sont estimés et marqués « poids estimé » dans le panneau ; ces chances sont non vérifiées jusqu'à la prochaine version.

## État
Moteur de calcul sans interface : lecture des objets (client français), 7 orbes avec forces et omens (dont Whittling), essences (dont la Brèche, mod fissuré), Flux de résistance (1.0), paliers, suites d'orbes (simulateur), Orbe de fracture et la liste des mods de désécration, objets uniques (Orbe divine) et Orbe Vaal avec ses enchantements (`src/engine`). Prix des orbes, omens, essences et Flux d'après poe.ninja. Panneau overlay Electron + Vue (`src/main`, `src/renderer`). Doutes ouverts : [docs/INCERTITUDES.md](docs/INCERTITUDES.md).

## Utilisation
Lancer l'overlay (`npm run build` puis `npm start`), mettre le jeu en plein écran fenêtré, survoler un objet et appuyer sur F2 (ou Ctrl+Alt+C ; la touche se change dans le panneau, un bouton de souris marche aussi). Un mini-panneau s'ouvre à droite de l'écran (le glisser par son titre pour le déplacer : il restera là), avec sept onglets : **Objet** (mods actuels et paliers), **Craft** (choisir ce qu'on veut dans « Je veux » : le meilleur choix et sa chance), **Prix**, **Build**, **Chercher** (gemmes, uniques, passifs, runes, monnaies, mods et bases, en français ou en anglais, hors ligne), **Théorie** (idées de synergie, faites pour ton build s'il y en a un dans l'onglet Build ; chaque lien est expliqué par deux textes du jeu ; force non calculée, idées non testées) et **Réglages** (touche, « Quitter »). « Détails », dans Craft et Build, montre tout : orbes utilisables, chance de chaque mod ; « paliers » détaille la chance de chaque palier et le niveau d'objet requis. Cocher les mods voulus donne la chance d'en avoir au moins un, ou tous, et classe les 5 meilleurs orbes ou essences pour les obtenir, par chance ou par coût moyen (prix poe.ninja ÷ chance) ; « Palier voulu » ne compte que ce palier ou un meilleur. « Objets récents » rouvre un des 10 derniers objets copiés. Sur une orbe, une essence ou un omen, F2 affiche son prix (poe.ninja). Sans touche : le prix à l'unité s'affiche sur les objets cotés et les uniques visibles à l'écran (réserve, inventaire, marchand), dans l'échange de monnaies, et à côté du nom dans l'info-bulle (objets uniques compris) ou la liste d'Expédition (lecture de l'écran par Windows, rien n'est enregistré ni envoyé ; à couper dans Réglages). Équipements : F2 affiche les annonces d'objets semblables les moins chères, et le prix reste posé sur l'objet tant qu'il ne bouge pas, le détail est dans l'onglet Prix, si tu les actives (l'overlay interroge alors le site d'échange officiel, ce que GGG n'autorise pas officiellement aux outils tiers). « Voir sur le site d'échange » ouvre dans le navigateur une recherche déjà remplie d'objets semblables. « Ouvrir dans Craft of Exile » ouvre l'objet dans ce site, dans le navigateur (le site s'affiche alors en anglais : son import ne lit pas le français). « Simulateur » enchaîne plusieurs orbes ou essences et ajoute le résultat à « Choix ». × ou Échap masque le panneau, « Quitter » ferme l'overlay. Une seule copie de l'overlay tourne à la fois.

## Installer
`npm run dist` lance d'abord les tests et la vérification des types (une version cassée n'est jamais construite), puis construit l'installateur Windows `release/Overlay-PoE2-Setup-<version>.exe` (avec `latest.yml`) (le dossier intermédiaire `release/win-unpacked` est effacé à la fin). Il installe l'overlay pour l'utilisateur courant, sans question, avec un raccourci. Il n'est pas signé : Windows (SmartScreen) avertit au premier lancement, cliquer « Informations complémentaires » puis « Exécuter quand même ». Mise à jour automatique (depuis la 1.0.2, electron-updater) : l'overlay installé lit la dernière version des Releases du dépôt GitHub (au lancement puis toutes les heures, sans clé), la télécharge en arrière-plan et l'installe à sa fermeture, ou tout de suite par « Installer » dans le panneau. Si le téléchargement échoue, « Télécharger » ouvre la page de la version. Publier une version : `gh release create v<version> release/Overlay-PoE2-Setup-<version>.exe release/Overlay-PoE2-Setup-<version>.exe.blockmap release/latest.yml` (les trois fichiers sont nécessaires).

## Commandes
- `npm run dev` : overlay en mode développement (rechargement à chaud).
- `npm run build` puis `npm start` : compile et lance l'overlay.
- `npm run fetch-data` : télécharge les données du patch dans `data/patches/` (1.0.0 ; `0.5.0` reste figé pour les tests). Puis `npm run fetch-game` : les données des onglets Chercher et Théorie.
- `npm run check-data` : compare nos paliers à RePoE (fichiers du jeu à jour), pour voir ce qu'un patch a changé.
- `node scripts/dev/check-game.ts` : vérifie que les listes de mods de chaque classe (tirages, désécration) sont celles du jeu.
- `node scripts/dev/fg.ts` : titre de la fenêtre au premier plan (avant une copie de test) ; `node scripts/dev/cdp.mjs eval|shot` pilote une copie de test lancée avec `--remote-debugging-port=9222`.
- `npm test` : lance les tests ; `npm run typecheck` : vérifie les types.

## Sources et licence
- Structure des mods, paliers et poids : [POE2_HTC](https://github.com/Dboire9/POE2_HTC) (AGPL-3.0), poids issus de [poe2db](https://poe2db.tw) (« DropChance », estimations communautaires).
- Prix : [poe.ninja](https://poe.ninja/poe2) (marché d'échange de la ligue en cours), récupérés au lancement puis toutes les heures ; rien du joueur n'est envoyé.
- Annonces (désactivées par défaut, non autorisées officiellement par GGG) : site d'échange officiel, sans compte. Seule exception : le nom de compte que le joueur écrit lui-même dans Réglages, envoyé à ce site quand il demande le prix de ses objets en vente (F3).
- Textes du client français : [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2) (MIT, licence dans `data/lang/LICENSE-ExiledExchange2.txt`).
- Recoupement, et enchantements de corruption de l'Orbe Vaal : [RePoE](https://repoe-fork.github.io/poe2/) (export des fichiers du jeu, version figée dans `scripts/fetch-data.ts`).
- Lignes des objets uniques (onglets Chercher et Théorie) : [Path of Building 2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2) (MIT, licence dans `data/patches/1.0.0/LICENSE-PathOfBuilding.txt`).
- Textes des mods « de Sang » de la ligue de la 1.0 : relevés le 14/12/2026 sur le site d'échange officiel et gardés dans `conquerors.json` ; le script (`scripts/fetch-league.ts`) n'appelle pas ce site.
- Dégâts du build (onglet Théorie) : moteur de calcul de [Path of Building 2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2), copié sans modification (MIT, licence dans `data/moteur/pob/LICENSE.md`), lancé par [LuaJIT](https://github.com/LuaJIT/LuaJIT) (MIT, `data/moteur/LICENSE-LuaJIT.txt`).
- Licence : AGPL-3.0 (voir [LICENSE](LICENSE)).
