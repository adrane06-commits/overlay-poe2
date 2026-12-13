# Suivi de build : lire les fichiers .build des sites (24/11/2026)

Complète docs/superpowers/specs/2026-11-24-suivi-de-build-design.md.

## Intention
Le joueur a copié l'adresse d'un guide Maxroll : l'overlay n'a rien fait. Maxroll ne donne pas de code Path of Building sur ce guide (ni dans son planificateur), seulement un fichier `.build` pour le planificateur du jeu (bouton « Export Build File (GGG) »). Mobalytics en propose aussi. Le joueur a choisi (« Oui, fais-le ») que l'overlay lise ces fichiers et les montre dans l'onglet Build, avec le lien vers « Je veux ».

## Ce qui a été vu sur un vrai fichier (Maxroll, Lich, variante « Late », 24/11/2026)
- JSON au format GGG, objet racine sans enveloppe : `name`, `author`, `link`, `description`, `ascendancy` (« Witch3 »), `passives`, `skills`, `inventory_slots`. 57 gemmes et 160 passifs : tous connus de nos données.
- Une variante par fichier, découpée par niveau (`level_interval`) : ici 92-95, 96, 97-100.
- Texte en balises du jeu : `<b>{…}`, `<s>{…}`, `<rgb(…)>{…}`, imbriquées, sur plusieurs lignes, retours `\r\n`.
- Objets : `additional_text` = base (« Kamasan Tiara (Int Base) »), puis « Stat Priority », « Required: » / « Optional: » et des lignes « 1. # to maximum Energy Shield (local) », parfois « +(39-61) to Spirit » ou « Pseudo +#% total Resistance ». Un unique a `unique_name`.
- Charmes : `Trinket1` aux places 2 à 4, alors que PoB2 (et donc nos propres fichiers) les met dans `Flask1` aux places 2 à 4. Lequel le jeu lit : non vérifié (INCERTITUDES B1).

## Conception (choix de Claude, carte blanche du joueur)
- **Où** : les `*.build` du dossier du planificateur qui ne sont pas de l'overlay (absents de `settings.buildFiles`). Lecture seule : l'overlay ne les modifie ni ne les efface jamais (règle 1). Ni le dossier Téléchargements ni un autre dossier : le jeu demande de toute façon d'y mettre le fichier.
- **Quand** : relus à chaque envoi de la liste des builds (lancement, import, passage sur l'onglet Build). 2 Mo au plus par fichier ; un fichier illisible est signalé par son nom, sans bloquer les autres.
- **Étapes** : une par niveau de départ distinct des `level_interval` (« Niveaux 92 à 95 », « Niveau 96 », « Niveaux 97 à 100 ») ; un élément est dans une étape si son intervalle contient le premier niveau de l'étape. Sans intervalle : une étape « Build complet ».
- **Objets** : balises retirées ; nom = `unique_name` (en français si connu) sinon la première ligne ; base = cette ligne sans « (… Base) » ; lignes « Required » = mods visés (et pour « Je veux »), lignes « Optional » à part (marquées « optionnel »), sans numéro ni « (local) » ; une plage « (39-61) » est gardée comme plage. Sans « Required/Optional » (flacons) : toutes les lignes sont visées.
- **Panneau** : le build garde le nom donné par son auteur ; ligne « fichier du planificateur · auteur » ; pas de bouton Supprimer (« retire-le du dossier du planificateur ») ; l'étape choisie est retenue comme pour les autres builds.
- **Moteur** : `parseBuildFile(text, bd, lang): Build` dans `src/engine/build.ts`, testé sur un extrait réduit du vrai fichier (mêmes formes, texte du guide retiré).

## Non-objectifs
- Écrire ou corriger ces fichiers (format des charmes compris).
- Lire Téléchargements, ou des fichiers ailleurs que dans le dossier du planificateur.
- Lire les pages de Maxroll ou Mobalytics (pas de scraping).
