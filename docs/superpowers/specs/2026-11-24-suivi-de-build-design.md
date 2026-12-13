# Suivi de build : conception (24/11/2026)

## Intention

Le joueur veut suivre en jeu des builds de la communauté trouvés sur divers sites de building. Ses trois besoins, dans ses mots :
1. « les étapes acte par acte » : il a précisé qu'il parle de la **progression du build** (quelles gemmes, quels points d'arbre, quels objets à chaque étape), pas du parcours de la campagne ;
2. « les objets à viser avec leurs mods » ;
3. « un import facile depuis n'importe quel site ».

Il a d'abord parlé de « créateur de build », mais sa demande porte sur le suivi de builds existants.

## Objectifs

- Importer un build en copiant son code Path of Building (PoB) ou son lien sur le site : poe.ninja, Maxroll, pobb.in, poe2db, pastebin, rentry. Mobalytics passe par son code PoB.
- Afficher dans l'overlay chaque étape du build, sous le nom que l'auteur lui a donné : gemmes et supports en français, nombre de points d'arbre, objets emplacement par emplacement avec leurs mods, notes de l'auteur.
- Faire dessiner le chemin dans l'arbre par le planificateur du jeu (touche P, depuis la 0.5) : l'overlay écrit un fichier `.build` par étape dans le dossier `BuildPlanner` du jeu.
- Relier le build au craft : sur un objet copié par F2, l'overlay montre les mods que le build vise pour ce type d'objet. Un bouton les met dans « Je veux ».

## Non-objectifs

- Créer ou modifier un build dans l'overlay : « seulement suivre », décidé par le joueur le 24/11/2026. PoB et les sites le font déjà.
- Le parcours de la campagne zone par zone : écarté par le joueur pour l'instant.
- Dessiner l'arbre des passifs dans l'overlay : le jeu le fait.
- Deviner le niveau du personnage : c'est impossible sans lire la mémoire (règle 1). Le joueur choisit lui-même son étape.
- Calculer les dégâts ou la défense du build : c'est le travail de PoB.
- Lire les pages des sites (scraping). On ne télécharge que le code brut, par l'adresse que PoB utilise lui-même.

## Anti-objectifs (échec même si « ça marche »)

- Un fichier du jeu modifié en dehors des `.build` de l'overlay, ou un `.build` du joueur écrasé ou effacé.
- Un nom de gemme ou un mod affiché faux sans marque « non vérifié » (règles 3 et 4).
- Une action dans le jeu : aucune touche de plus, et le planificateur du jeu n'équipe ni n'alloue rien.

## Contraintes

- **Règle 1, nouvelle exception décidée par le joueur le 24/11/2026 (choix A).** L'overlay peut écrire ses propres fichiers `.build` dans `Documents\My Games\Path of Exile 2\BuildPlanner`. GGG prévoit ce dossier pour les builds venus d'ailleurs (doc développeur, « Build Planner (PoE2 only) »). L'overlay n'y touche à aucun autre fichier. CLAUDE.md doit l'écrire et retirer « build planner » de « Hors sujet ».
- Sur ce PC, Documents est redirigé vers OneDrive : `%USERPROFILE%\OneDrive\Documentos\My Games\Path of Exile 2\BuildPlanner`. Ce dossier existe et il est vide. Il faut passer par `app.getPath('documents')`, jamais par un chemin écrit en dur. Selon un guide non officiel, OneDrive peut retarder l'apparition d'un nouveau fichier en jeu.
- Format `.build` : JSON, « Version: 1 (Experimental) » chez GGG. Il peut changer à un patch.
- Licences : PoB2 est sous licence MIT. On reprend sa liste de sites et sa table des emplacements, avec la source citée. EE2 (MIT) et RePoE sont déjà utilisés.
- Moteur en TypeScript pur, testé par vitest (`src/engine`). Les accès au disque et au réseau restent dans `src/main`.

## Approches

- **A. L'overlay et le planificateur du jeu ensemble (choisie par le joueur).** L'overlay affiche les étapes, les gemmes, les objets et les mods, et fait le lien avec le craft. Il écrit un `.build` par étape pour que le jeu dessine l'arbre et les gemmes. Pour : l'arbre est dessiné par le jeu, en français. Contre : une exception à la règle 1, et un format expérimental.
- **B. Tout dans l'overlay.** Pas de fichier dans le dossier du jeu ; l'arbre devient une liste de passifs. Écartée : une liste de noms d'arbre se suit mal, et dessiner l'arbre est un gros chantier que le jeu fait déjà.
- **C. Simple convertisseur PoB vers `.build`.** Écartée : le planificateur du jeu ne montre pas les mods des objets à viser. Des outils existent déjà pour ça, dont PoB2 lui-même.

## Ce qui existe déjà (vérifié le 24/11/2026)

- **Code PoB.** Du XML compressé par Deflate, puis encodé en base64 avec `-` et `_` à la place de `+` et `/` (PoB2 `src/Classes/ImportTab.lua`, ligne 263). Les éléments utiles :
  - `Tree/Spec` : `title`, `nodes` (numéros des passifs), `classInternalId`, `ascendancyInternalId` ;
  - `Skills/SkillSet` (`id`, `title`), qui contient `Skill`, qui contient `Gem` (`gemId` = id du jeu, du type `Metadata/Items/Gems/SkillGem…`) ;
  - `Items/Item` (texte de l'objet en anglais) et `ItemSet` (`id`, `title`), qui contient `Slot` (`name`, `itemId`) ;
  - `Notes`.
- **Export de PoB2 vers le jeu** (`src/Modules/BuildExportPoE2.lua`). PoB2 écrit **un fichier `.build` par « loadout »** : un arbre, un jeu de gemmes et un jeu d'objets de même nom. Il n'utilise pas `level_interval`. On fait pareil : une étape = un loadout = un fichier.
  - Les passifs prennent l'id texte du jeu (`lightning14`) et `weapon_set`.
  - Les gemmes prennent `gemId`.
  - Les objets vont dans `additional_text`, suivant la table `src/Data/InventorySlots.lua`.
- **Liens des sites** (`src/Modules/BuildSiteTools.lua`). Chaque lien a une adresse de code brut :
  - Maxroll : `maxroll.gg/poe2/pob/<id>` → `maxroll.gg/poe2/api/pob/<id>` ;
  - pobb.in : → `pobb.in/pob/<id>` ;
  - poe.ninja : → `poe.ninja/poe2/pob/raw/<id>` ;
  - poe2db : → `poe2db.tw/pob/<id>/raw` ;
  - pastebin : → `pastebin.com/raw/<id>` ;
  - rentry : → `rentry.co/paste/<id>/raw`.
- **Données** (RePoE, commit déjà figé `1bd177d5`) :
  - `passive_skill_trees/Default.json` : chaque passif a un numéro (`hash`) et un id texte (`id`), qui est la clé attendue par `.build` ;
  - `skill_gems.json` : clé = id de la gemme, avec son nom anglais ;
  - `ascendancies.json` : `Warrior1` = Titan, etc.
- **Noms français** dans EE2 (`fr/items.ndjson`, commit déjà figé) : 870 gemmes (`namespace: GEM`, de l'anglais `refName` vers le français `name`) et 835 uniques (`UNIQUE`). Les noms des passifs ne sont pas nécessaires, puisque l'overlay ne liste pas l'arbre.
- **Overlay.**
  - Le processus principal (`src/main/index.ts`) surveille le presse-papiers toutes les 300 ms et n'accepte que les objets (« Rareté : »).
  - Le panneau (`src/renderer/src/App.vue`) garde les mods voulus par classe d'objet dans `localStorage` (`wantedByClass`), sous forme de textes avec « # ».
  - Les réglages sont dans `userData/settings.json`.

## Conception

### 1. Import
- La boucle du presse-papiers reconnaît aussi :
  - un code PoB : texte d'un seul tenant, caractères base64 URL seulement, qui se décompresse en XML PoB2 ;
  - un lien d'un des sites ci-dessus.
- Un lien → téléchargement du code brut à l'adresse du site (seulement ces sites, 2 Mo au plus), puis le même chemin qu'un code.
- Le build est gardé (§5), le panneau s'affiche sur l'onglet « Build », et les fichiers `.build` sont écrits (§3).
- Code d'un build PoE1, XML illisible, site injoignable : message clair dans le panneau, rien n'est écrit. Lien d'un site non reconnu : rien ne se passe (c'est peut-être un lien ordinaire).
- Nom du build (choix de Claude). Un code PoB ne contient ni nom ni auteur : PoB2 l'appelle « Imported build » et demande les deux au joueur pour son export. L'overlay ne demande rien.
  - Il compose le nom à partir de l'ascendance et de la compétence principale, en français (« Titan Séisme »), suivies du site.
  - Si ce nom existe déjà, il ajoute « (2) », « (3) »…
  - L'auteur reste vide.
- Doublon : seul un code identique remplace l'ancien build. Deux builds de même nom restent deux builds distincts, avec des fichiers distincts.

### 2. Lecture (moteur, nouveau module `src/engine/build.ts`)
- Le module décode le code et lit le XML. Une petite dépendance d'analyse XML est nécessaire, car Node n'en a pas ; `fast-xml-parser` (MIT, sans dépendance) est proposé. Il renvoie :
  `Build { name, className, ascendancy, notes, stages: Stage[] }`
  `Stage { title, passives: {id, weaponSet}[], skills: {gemId, supports: gemId[]}[], items: {slot, item}[] }`
- Étapes : on reprend la règle d'appariement des loadouts de PoB2 (`Build.lua`, `SyncLoadouts`). Sans loadout, chaque arbre (`Spec`) est une étape, avec le jeu de gemmes et le jeu d'objets actifs.
- Objets : on lit le texte anglais de chaque objet (rareté, nom, base, lignes de mods). Chaque ligne est rapprochée d'un mod de nos données par son texte anglais, avec les nombres remplacés par « # », comme `stats_by_text.json` le fait déjà. Une ligne rapprochée prend son texte français ; une ligne non rapprochée reste en anglais, marquée « non traduit ».
- Noms français des gemmes et des uniques : EE2. À défaut, le nom anglais.

### 3. Fichiers `.build` (processus principal)
- Un fichier par étape, nommé `Overlay - <build> - <étape>.build`, dans `app.getPath('documents')/My Games/Path of Exile 2/BuildPlanner`.
- Contenu, comme PoB2 :
  - `name` = « <build> - <étape> », `author`, `ascendancy` ;
  - `passives` : id texte + `weapon_set` ;
  - `skills` : id + `support_skills` ;
  - `inventory_slots` : `inventory_id` de la table PoB2, avec un `additional_text` qui donne le nom de l'objet et ses mods (en français quand on les connaît).
- La liste des fichiers écrits est gardée dans les réglages, avec une empreinte de leur contenu. On n'écrit, ne remplace et n'efface que ceux-là, et seulement si leur contenu n'a pas changé depuis l'écriture (choix de Claude). GGG dit que le jeu ne modifie pas les builds, mais on ne le suppose pas. Un fichier du même nom qui n'est pas de l'overlay, ou qui a changé : on ne l'écrase pas, on le dit.
- Supprimer un build dans l'overlay efface ses fichiers.
- Dossier introuvable (jeu jamais lancé) : message, et l'overlay marche sans les fichiers.

### 4. Panneau
Deux onglets en haut du panneau : « Craft » (l'actuel) et « Build ».

```
[ Craft ] [ Build ]
Build : Titan Séisme (Maxroll)        ▼   [Supprimer]
Étape : Acte 1-2 ▼   (4 étapes)
Arbre : 24 points → dans le jeu : touche P, build « Titan Séisme - Acte 1-2 »
Gemmes
  Séisme — Brutalité, Vitesse accrue
  Cri d'endurance
Objets
  Arme 1 : Masse à deux mains rare
    +# Dégâts physiques… · #% Vitesse d'attaque…
  Bottes : unique « … »
Notes de l'auteur (texte brut, repliées)
```

- L'étape choisie est retenue pour chaque build.
- Le panneau s'ouvre aujourd'hui sur un objet copié. Pour voir le build en jeu, le joueur appuie sur F2 sur n'importe quel objet, puis clique sur « Build ». Pas de nouvelle touche dans cette version (choix de Claude).
- Mention « non affilié à GGG » inchangée. Ajouter la source PoB2 (MIT) dans le panneau, à côté des autres mentions.

### 5. Lien avec le craft
- Onglet « Craft », si l'étape choisie du build a un objet rare pour ce type d'objet (`itemClass`) :
  - une ligne « Ton build vise : … » avec ses mods ;
  - un bouton « Mettre dans Je veux », qui ajoute ceux qui sont dans nos données de craft. Rien n'est remplacé sans clic.
- Les mods hors craft (implicites, runes, enchantements) restent affichés sans case.

### 6. Stockage
- `userData/builds.json` garde, pour chaque build, le code PoB brut, la source (lien ou « code collé »), la date d'import et l'étape choisie.
- Le code est relu au lancement : une mise à jour des données améliore la traduction sans réimport.

### 7. Données (scripts/fetch-data.ts, mêmes commits figés)
- Ajouter un petit fichier `data/patches/0.5.0/build.json` qui contient :
  - le numéro de passif vers son id ;
  - l'id de gemme vers son nom anglais ;
  - les ascendances.
- Ajouter dans `data/lang/fr.json` les noms français des gemmes et des uniques.
- Table des emplacements et liste des sites : copiées de PoB2 dans le code, avec le commit et la licence en commentaire.

### 8. Tests et vérification
- Fixtures : au moins 2 codes PoB2 publics réels, dont un avec plusieurs loadouts, dans `src/engine/fixtures/` (choix de Claude). Le constructeur les prend lui-même sur pobb.in ou poe.ninja, sans attendre le joueur ; il note la source de chacun. Un code fourni plus tard par le joueur s'ajoute comme fixture de plus.
- Tests vitest :
  - décodage ;
  - étapes ;
  - gemmes, en français ;
  - mods rapprochés ou non ;
  - JSON `.build` produit, comparé à ce que PoB2 exporte pour le même code quand c'est possible.
- Un essai en jeu par le joueur : le build apparaît dans le planificateur (touche P), et l'arbre est dessiné. Jusqu'à cet essai, « non vérifié ».

## Laissé au constructeur

- Le découpage en commits, et le nom exact des fonctions et des fichiers.
- La présentation fine de l'onglet « Build », dans le style actuel du panneau.
- La règle exacte de reconnaissance d'un code PoB dans le presse-papiers, pourvu qu'un texte ordinaire ne déclenche jamais d'import.
- Le choix de la bibliothèque XML, si une autre petite bibliothèque MIT convient mieux.

## Doutes à noter dans docs/INCERTITUDES.md

- Format `.build` expérimental (version 1).
- Le retard possible d'OneDrive.
- L'adresse de code brut de chaque site : reprise de PoB2, elle peut changer sans prévenir.
- La règle d'appariement des loadouts de PoB2 : à relire dans `Build.lua`.
- Les mods d'objets PoB non rapprochés de nos données.
