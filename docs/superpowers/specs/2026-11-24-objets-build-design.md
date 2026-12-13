# Onglet Build : objets affichés comme sur les sites de build (24/11/2026)

Complète docs/superpowers/specs/2026-11-24-suivi-de-build-design.md.

## Intention
Le joueur veut voir les objets du build « un peu comme sur les différents sites de build ». Trois présentations lui ont été dessinées ; il a choisi **A + C** : les objets placés comme dans l'inventaire du jeu, avec leurs icônes (A), et au clic sur un objet, sa bulle « comme en jeu » avec ses mods (C).

## Ce qui existe
- EE2 (`items.ndjson`, commit figé dans `scripts/fetch-data.ts`, MIT) donne, pour chaque base (2 358) et chaque unique (835) : le nom anglais, l'adresse de son image officielle sur le serveur d'images de GGG (`web.poecdn.com`, PNG), et sa taille dans l'inventaire (`w` × `h` cases). Vérifié le 24/11/2026 : toutes ont une image ; une image fait environ 18 Ko.
- L'onglet Build liste aujourd'hui les objets en texte (nom, base, lignes de mods).

## Conception (choix de Claude, carte blanche du joueur)
- **Données** : `fetch-data` écrit `data/patches/0.5.0/icons.json`, qui contient pour chaque base et chaque unique, par nom anglais, l'adresse de l'image et la taille. Le moteur gagne `iconOf(item, icons)` : l'image de l'unique si elle est connue, sinon celle de la base, sinon rien (objet magique de PoB, dont la base est mêlée au nom).
- **Images** : chargées par le panneau depuis `web.poecdn.com`, seulement cette adresse (règle de sécurité du panneau élargie à ce seul site). Sans connexion, la case reste vide, avec le nom de l'emplacement.
- **A, l'équipement** : une grille qui reprend la disposition du jeu. Arme à gauche, casque en haut, bouclier ou 2e arme à droite, armure au centre, anneaux de part et d'autre, amulette, gants, ceinture, bottes, puis flacons et charmes en bas. Le 2e jeu d'armes est sur une ligne à part. Chaque case montre l'icône, avec un bord de la couleur de la rareté. Un emplacement inconnu de la grille va dans une rangée « autres ».
- **C, la bulle** : sous la grille, l'objet choisi (le premier au départ). Nom et base en haut, dans la couleur de la rareté du jeu, puis des traits de séparation. Viennent ensuite les implicites, les mods (en bleu comme en jeu), les lignes « optionnel » et les runes. Les marques « non traduit » sont gardées.
- Le reste de l'onglet ne change pas : étapes, arbre, gemmes, notes.

## Non-objectifs
- Télécharger les images une fois pour toutes, ou les mettre dans l'installateur. Ce serait plus lourd ; on le fera si le joueur le demande.
- Afficher les valeurs exactes des mods d'un fichier de site : l'auteur n'écrit que « # ».
