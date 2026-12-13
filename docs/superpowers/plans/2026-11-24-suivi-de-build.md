# Suivi de build : plan de travail

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** importer un build Path of Building (code ou lien copié), l'afficher étape par étape dans un onglet « Build » de l'overlay, écrire un `.build` par étape pour le planificateur du jeu, et proposer les mods visés dans « Je veux ».

**Architecture :**
- La lecture du code PoB, la traduction, le rapprochement des mods et le contenu des `.build` vont dans le moteur pur, `src/engine/build.ts`, testé par vitest.
- Le réseau, le stockage (`userData/builds.json`) et l'écriture des fichiers vont dans `src/main/builds.ts`, branché sur la boucle du presse-papiers de `src/main/index.ts`.
- L'affichage va dans `src/renderer/src/BuildTab.vue`, avec des onglets dans `App.vue`.

**Tech Stack :** Electron 45, TypeScript, Vue 3, vitest, `node:zlib`, nouvelle dépendance `fast-xml-parser`.

**Spec :** `docs/superpowers/specs/2026-11-24-suivi-de-build-design.md` (à lire avant chaque tâche).

## Global Constraints

- **Règle 1.**
  - Aucune touche de plus, aucune lecture de mémoire.
  - Seule écriture permise hors de `userData` : les `.build` de l'overlay, dans `app.getPath('documents')` + `My Games/Path of Exile 2/BuildPlanner`.
  - Un fichier qui n'est pas de l'overlay, ou dont le contenu a changé depuis qu'il l'a écrit, n'est jamais remplacé ni effacé.
- **Règle 3.** Une valeur non vérifiée en jeu est marquée « non vérifié » dans le panneau (classe CSS `nv` existante).
- **Données.** Mêmes commits figés que `scripts/fetch-data.ts` : RePoE `1bd177d5…`, EE2 `cca30662…`. Les copies de PoB2 viennent du commit `601768bd105869618c3d6581b883e5d7aeec91b2` (licence MIT, à citer en commentaire).
- **Langue.**
  - Textes affichés en français, sans jargon ; commentaires du code en français, comme le reste du projet.
  - Nombres à virgule : `1,5`, comme `fillRanges`.
- **Téléchargement.** Seulement les adresses de code brut des sites de PoB2 (tâche 4), 2 Mo au plus, en-tête `User-Agent: OverlayPoE2`. Rien d'autre n'est envoyé.
- **Livraison.**
  - `npm test` et `npm run typecheck` passent avant chaque commit.
  - Petits commits, message en français, terminé par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Texte ordinaire copié** (phrase, adresse web quelconque, texte en base64 qui n'est pas un build) : il ne doit jamais déclencher d'import, de requête réseau ou de message. Test dans la tâche 4 (`readClipboardBuild`).
2. **Dossier du planificateur absent ou fichier déjà présent** (jeu jamais lancé, fichier d'un autre outil au même nom, fichier modifié) : le build est quand même importé, avec un message, et le fichier étranger reste intact. Tests dans la tâche 4 (`writeBuildFiles`).
3. **Gemme ou passif inconnu de nos données** (gemme sans `gemId` comme « Thorns », compétence donnée par un unique, passif d'un arbre plus récent) : affiché en anglais, absent du `.build`, sans planter. Tests dans les tâches 2 et 3.
4. **Build sans étapes nommées** (un seul arbre « Default ») : une seule étape, affichée « Build complet ». Test dans la tâche 2 (fixture `pob-titan-midnight`).
5. **Même build importé deux fois, ou deux builds au même nom** : le même code remplace l'ancien ; deux codes différents donnent « Titan Séisme (pobb.in) » puis « Titan Séisme (pobb.in) (2) », avec des fichiers distincts. Tests dans les tâches 2 (`buildName`) et 4 (`importBuild`).

---

### Task 1 : Données des gemmes, passifs et ascendances

**Files :**
- Modify: `scripts/fetch-data.ts`
- Modify: `src/engine/types.ts`, `src/engine/loadPatch.ts`, `src/engine/parseItem.ts:8` (interface `Lang`)
- Create: `data/patches/0.5.0/build.json` (produit par le script)
- Modify: `data/lang/fr.json` (produit par le script)
- Test: `src/engine/build.test.ts`

**Interfaces :**
- Produces :
  - `interface BuildData { passives: Record<string, string>; gems: Record<string, { en: string; type: 'active' | 'spirit' | 'support' }>; ascendancies: Record<string, string> }` dans `types.ts` :
    - `passives` : numéro (hash) → id texte ;
    - `gems` : `gemId` → nom anglais et type ;
    - `ascendancies` : nom anglais → id, par exemple `Titan` → `Warrior1`.
  - `loadBuildData(patch: string): BuildData` dans `loadPatch.ts`.
  - `Lang` gagne `gems?: Record<string, string>` et `uniques?: Record<string, string>` (nom anglais → nom français).

- [ ] **Step 1 : écrire le test qui échoue** (`describe('données de build')`)

```ts
const bd = loadBuildData('0.5.0');
const lang = loadLang('fr');
expect(bd.passives['4']).toBe('lightning14');
expect(bd.gems['Metadata/Items/Gems/SkillGemEarthquake']).toEqual({ en: 'Earthquake', type: 'active' });
expect(bd.ascendancies['Titan']).toBe('Warrior1');
expect(Object.keys(bd.ascendancies).some((k) => k.startsWith('[DNT'))).toBe(false);
expect(lang.gems!['Earthquake']).toBe('Séisme');
expect(lang.gems!['Fire Attunement']).toBe('Harmonie avec le feu');
```

- [ ] **Step 2 : lancer `npx vitest run src/engine/build.test.ts`.** Attendu : échec, `loadBuildData` n'existe pas.

- [ ] **Step 3 : modifier `scripts/fetch-data.ts`.**
  - Lire depuis RePoE, avec la fonction `repoe()` existante :
    - `passive_skill_trees/Default.json` → `passives[hash] = id` ;
    - `skill_gems.json` → `gems[clé] = { en: base_item.display_name, type: gem_type }` ;
    - `ascendancies.json` → `ascendancies[name] = clé`, sans les noms qui commencent par `[DNT`.
  - Écrire `build.json`, avec un champ `source` qui cite le commit.
  - Dans le même parcours que `items.ndjson` d'EE2, remplir `gems` (`namespace === 'GEM'`) et `uniques` (`'UNIQUE'`) de `fr.json`, sous la forme `refName → name`.
  - Ajouter `loadBuildData` à `loadPatch.ts`, comme `read()`.

- [ ] **Step 4 : lancer `npm run fetch-data` puis `git diff --stat data/`.**
  - Attendu : `build.json` créé, et `fr.json` modifié.
  - Si `fr.json` change ailleurs que dans `gems`, `uniques` et la date de `source` (textes du site de trade changés), s'arrêter et le signaler.

- [ ] **Step 5 : lancer `npx vitest run src/engine/build.test.ts`, puis `npm test`, puis `npm run check-data`.** Attendu : tout passe.

- [ ] **Step 6 : commit** « Données du suivi de build : passifs, gemmes et ascendances (RePoE), noms français des gemmes et des uniques (EE2) ».

---

### Task 2 : Lecture d'un code PoB

**Files :**
- Create: `src/engine/build.ts`
- Create: `src/engine/fixtures/pob-titan-seisme-leveling.txt`, `src/engine/fixtures/pob-titan-midnight.txt`
- Modify: `src/engine/parseItem.ts` (exporter `enNorm`), `package.json` (dépendance)
- Test: `src/engine/build.test.ts`

**Interfaces :**
- Consumes : `BuildData`, `Lang` (tâche 1), `fillRanges` et `enNorm` de `parseItem.ts`.
- Produces (dans `build.ts`) :

```ts
export interface BuildGem { id?: string; name: string; support: boolean } // id : gemId présent dans BuildData.gems (exportable) ; name : français, sinon anglais
export interface BuildSkill { gem: BuildGem; supports: BuildGem[] }
export interface BuildItem { slot: string; rarity: 'normal' | 'magic' | 'rare' | 'unique'; name: string; base?: string; implicits: string[]; mods: string[]; runes: string[] } // lignes anglaises sans « {…} »
export interface Stage { title: string; passives: { id: string; weaponSet: 0 | 1 | 2 }[]; unknownPassives: number; skills: BuildSkill[]; items: BuildItem[] }
export interface Build { className: string; ascendancy: string; ascendancyId?: string; level: number; mainSkill: string; notes: string; stages: Stage[] }
export function decodePob(code: string): string;
export function parseBuild(xml: string, bd: BuildData, lang: Lang): Build;
export function parsePobItem(text: string, slot: string): BuildItem;
export function frLine(line: string, lang: Lang): string | null;
export function buildName(b: Build, site: string, taken: string[]): string;
```

- [ ] **Step 1 : ajouter la dépendance et les fixtures.**
  - `npm i fast-xml-parser`, puis vérifier qu'elle est dans `dependencies` (et non `devDependencies`) : le processus principal s'en sert à l'exécution.
  - Télécharger les fixtures :
    - `curl -s -A OverlayPoE2 https://pobb.in/pob/6DPWD6-3huZ5 -o src/engine/fixtures/pob-titan-seisme-leveling.txt`
    - `curl -s -A OverlayPoE2 https://pobb.in/pob/xdW0PHMywVTm -o src/engine/fixtures/pob-titan-midnight.txt`
  - Noter la source (pobb.in, le 24/11/2026) en tête des tests.

- [ ] **Step 2 : écrire les tests qui échouent** (`describe('code PoB')`).
  - Lecture du build à étapes (`L = parseBuild(decodePob(read('pob-titan-seisme-leveling.txt')), bd, lang)`) :
    - `L.stages.map((s) => s.title)` vaut `['Act 2', 'Act 3', 'Act 4', 'Interludes', 'Early Maps']` ;
    - `L.stages.map((s) => s.passives.length)` vaut `[42, 60, 74, 103, 132]` ;
    - dans `Interludes`, 12 passifs ont `weaponSet === 1` et 12 ont `weaponSet === 2` ;
    - `L.ascendancy` vaut `'Titan'`, `L.ascendancyId` `'Warrior1'`, `L.level` `80` et `L.mainSkill` `'Séisme'`.
  - Gemmes de `Act 2` :
    - 8 compétences ;
    - celle dont `gem.name === 'Séisme'` a pour supports `['Durée écourtée I', 'Brutalité I', 'Surabondance I']` ;
    - la première vaut `gem.name === 'Mace Strike'` (pas de nom français connu), avec `supports[0].name === 'Harmonie avec le feu'` ;
    - la dernière vaut `gem.name === 'Thorns'`, sans `id`.
  - Objets de `Act 2` :
    - 12 objets ;
    - l'objet `slot === 'Amulet'` vaut `{ rarity: 'rare', name: 'Rage Heart', base: 'Stellar Amulet', implicits: ['+5 to all Attributes'], mods: ['+13 to maximum Life', '+34 to maximum Mana', '+18 to Strength'], runes: [] }` ;
    - l'objet `Gloves` a une ligne qui commence par `Bonded:` dans `runes`, et aucune dans `implicits` ou `mods`.
  - Lecture du build sans étapes (`M`, à partir de `pob-titan-midnight.txt`) :
    - une seule étape, de titre `'Default'`, avec 125 passifs ;
    - `M.level` vaut `91` et `M.mainSkill` `'Soaring Midnight'`.
  - Traduction :
    - `frLine('+13 to maximum Life', lang)` vaut `'13 de Vie maximale'` ;
    - `frLine('+5 to all Attributes', lang)` vaut `'5 à tous les Attributs'` ;
    - `frLine('Ligne inconnue 12', lang)` vaut `null`.
  - Nom du build :
    - `buildName(L, 'pobb.in', [])` vaut `'Titan Séisme (pobb.in)'` ;
    - `buildName(L, 'pobb.in', ['Titan Séisme (pobb.in)'])` vaut `'Titan Séisme (pobb.in) (2)'`.
  - Erreurs :
    - `decodePob('bonjour')` lève `'Code Path of Building illisible'` ;
    - un XML racine `<PathOfBuilding>` (PoE1), recompressé dans le test avec `deflateSync`, lève `'Build de Path of Exile 1 : seul PoE2 est lu'`.

- [ ] **Step 3 : lancer `npx vitest run src/engine/build.test.ts`.** Attendu : échec, `decodePob` n'existe pas.

- [ ] **Step 4 : implémenter `build.ts`.**
  - **Décodage.**
    - `decodePob` : `-` devient `+` et `_` devient `/`, puis base64, puis `inflateSync` de `node:zlib` (vérifié : les codes commencent par `eN`, format zlib).
    - La racine doit être `PathOfBuilding2`.
  - **Analyse XML.** `fast-xml-parser` avec `ignoreAttributes: false`, `attributeNamePrefix: ''`, et `isArray` pour `Spec`, `SkillSet`, `Skill`, `Gem`, `ItemSet`, `Slot`, `Item`. Les entités (`&apos;`) sont décodées.
  - **Étapes** (règle de PoB2 `Build.lua` `SyncLoadouts`, ramenée à l'essentiel) :
    - un titre absent vaut `'Default'` ;
    - chaque `Spec` qui a un `SkillSet` de même titre (ou un seul `SkillSet`) et un `ItemSet` de même titre (ou un seul `ItemSet`) devient une étape ;
    - aucune étape trouvée : chaque `Spec` devient une étape, avec le `SkillSet` `activeSkillSet` et l'`ItemSet` `activeItemSet`.
    - Écrire en commentaire : `shortcut: liens {id} des titres PoB non gérés (repli ci-dessus), à faire si un build réel en utilise`.
  - **Passifs.**
    - `nodes` donne les passifs, traduits par `bd.passives`. Un numéro inconnu est ignoré et compté dans `unknownPassives`.
    - `weaponSet` vaut 1 ou 2 si le numéro est dans l'enfant `WeaponSet1` ou `WeaponSet2` du `Spec`, sinon 0.
  - **Compétences.**
    - Chaque `Skill` avec `enabled !== 'false'`.
    - La gemme principale est la première gemme active non désactivée.
    - Les supports sont les gemmes de `type === 'support'` actives.
    - `gem.id` vient de `gemId`, seulement s'il est connu de `bd.gems`.
    - Le nom vient de `lang.gems[bd.gems[gemId].en]`, sinon de `nameSpec`.
  - **Objets.** `ItemSet.Slot` dont `itemId !== '0'` → `parsePobItem(texte de l'Item, nom du Slot)`. Sans `ModRange`.
  - **`parsePobItem`.**
    - La ligne 1 donne la rareté (`Rarity: X`).
    - Rare ou unique : nom, puis base. Magique ou normal : une seule ligne, mise dans `name`, sans `base` pour un magique et avec `base = name` pour un normal.
    - Les lignes `Clé: valeur` sont ignorées jusqu'à `Implicits: N`.
    - Viennent ensuite les N implicites, puis les mods.
    - Une ligne qui contient `{rune}` ou `{enchant}` va dans `runes`.
    - Les préfixes `{…}` sont retirés.
    - Les lignes `Corrupted` et `Mirrored` sont ignorées.
  - **`frLine`.**
    - `lang.en[enNorm(line)]`, puis remplir les `#` avec les nombres de la ligne, dans l'ordre, par `fillRanges(texte, nombres.map((n) => [n, n]))`.
    - Ajouter `export` à `enNorm` dans `parseItem.ts`.
  - **`mainSkill`.** Nom de la gemme principale du `Skill` n° `mainSocketGroup` (en partant de 1) dans le `SkillSet` `activeSkillSet`.
  - **`buildName`.** `${ascendancy} ${mainSkill} (${site})`, puis ` (2)`, ` (3)`… tant que le nom est pris.
  - **`ascendancyId`.** `ascendancyInternalId` du premier `Spec`, sinon `bd.ascendancies[ascendancy]`.
  - **`notes`.** Texte de `Notes`, sans les espaces de début et de fin.

- [ ] **Step 5 : lancer `npx vitest run src/engine/build.test.ts`, puis `npm test` et `npm run typecheck`.** Attendu : tout passe.

- [ ] **Step 6 : commit** « Lecture d'un code Path of Building : étapes, passifs, gemmes en français, objets ».

---

### Task 3 : Mods visés pour le craft et contenu des fichiers `.build`

**Files :**
- Modify: `src/engine/build.ts`
- Test: `src/engine/build.test.ts`

**Interfaces :**
- Consumes : `Build`, `Stage`, `BuildItem`, `frLine` (tâche 2), et `PatchData`, `BaseClass` (`types.ts`).
- Produces :

```ts
export const INVENTORY_SLOTS: Record<string, { id: string; slot_x: number }>; // copie de PoB2 src/Data/InventorySlots.lua (commit 601768bd, MIT)
export function classOfItem(item: BuildItem, data: PatchData): BaseClass | undefined; // par item.base ; undefined sans base
export function buildModIds(item: BuildItem, data: PatchData): string[]; // mods de craft de la classe que l'objet porte
export interface ItemLine { text: string; kind: 'implicit' | 'mod' | 'rune'; translated: boolean }
export function itemLines(item: BuildItem, lang: Lang): ItemLine[]; // implicites, mods, runes : frLine, sinon l'anglais (translated: false)
export interface BuildFile { name: string; ascendancy?: string; passives: { id: string; weapon_set: number }[]; skills: { id: string; support_skills?: string[] }[]; inventory_slots: { inventory_id: string; slot_x: number; additional_text: string }[] }
export function toBuildFile(b: Build, stage: Stage, name: string, lang: Lang): BuildFile;
```

- [ ] **Step 1 : écrire les tests qui échouent** (`describe('craft et fichier .build')`, avec `data = loadPatch('0.5.0')`).
  - Classe d'objet :
    - `classOfItem(amulette Act 2, data)!.class` vaut `'Amulets'` ;
    - `classOfItem({ ...amulette, base: undefined }, data)` vaut `undefined`.
  - Mods visés : `buildModIds(amulette Act 2, data).sort()` vaut `['Amulets/IncreasedLife', 'Amulets/IncreasedMana', 'Amulets/Strength']`. Valeur relevée le 24/11/2026 ; l'implicite `+5 to all Attributes` n'en fait pas partie.
  - Lignes affichées : `itemLines(amulette Act 2, lang)[0]` vaut `{ text: '5 à tous les Attributs', kind: 'implicit', translated: true }`, et `itemLines(amulette Act 2, lang).length` vaut `4`.
  - Fichier de l'étape `Act 2` (`f = toBuildFile(L, L.stages[0], 'Titan Séisme (pobb.in) - Act 2', lang)`) :
    - `f.ascendancy` vaut `'Warrior1'`, et `f.passives.length` vaut `42` ;
    - `f.skills.length` vaut `7` : « Thorns », sans id, n'y est pas ;
    - `f.skills[0].id` vaut `'Metadata/Items/Gem/SkillGemPlayerDefault2HMace'`, et `f.skills[0].support_skills![0]` vaut `'Metadata/Items/Gems/SupportGemFireInfusion'` ;
    - l'emplacement `inventory_id === 'Amulet1'` a `slot_x === 0`, et son `additional_text` contient `'Rage Heart'` et `'13 de Vie maximale'` ;
    - l'objet `Charm 1` donne `{ inventory_id: 'Flask1', slot_x: 2 }`.
  - Fichier de l'étape `Interludes` : 12 passifs ont `weapon_set === 1`.
  - Le JSON se relit à l'identique : `JSON.parse(JSON.stringify(f))` égale `f`.

- [ ] **Step 2 : lancer `npx vitest run src/engine/build.test.ts`.** Attendu : échec, les fonctions n'existent pas.

- [ ] **Step 3 : implémenter.**
  - `buildModIds` : ids des listes `normal` et `desecrated` de la classe dont chaque ligne de `mod.text`, une fois passée par `enNorm`, figure parmi les `enNorm` de `item.mods`. Pas de doublon.
  - `toBuildFile` suit PoB2 `BuildExportPoE2.lua` (`BuildTable`). L'objet racine est écrit tel quel, sans enveloppe :
    - `skills` : seulement les gemmes avec `id`, et des `support_skills` en ids simples, omis s'il n'y en a aucun ;
    - `inventory_slots` : un emplacement par objet dont le slot est dans `INVENTORY_SLOTS` ;
    - `additional_text` : le nom, puis la base, puis les `itemLines(...).map((l) => l.text)`. Le tout est joint par `\n`, sans balises de couleur.

- [ ] **Step 4 : lancer `npx vitest run src/engine/build.test.ts`, puis `npm test` et `npm run typecheck`.** Attendu : tout passe.

- [ ] **Step 5 : commit** « Suivi de build : mods visés par emplacement et contenu des fichiers .build (format de PoB2) ».

---

### Task 4 : Import, stockage et fichiers (processus principal)

**Files :**
- Create: `src/main/builds.ts`
- Test: `src/main/builds.test.ts`

**Interfaces :**
- Consumes : `decodePob`, `parseBuild`, `buildName`, `toBuildFile` (tâches 2 et 3).
- Produces :

```ts
export const BUILD_SITES: { label: string; match: RegExp; raw: (id: string) => string }[]; // copie de PoB2 src/Modules/BuildSiteTools.lua (commit 601768bd, MIT)
export function readClipboardBuild(text: string): { code: string } | { url: string; site: string } | null;
export interface StoredBuild { key: string; name: string; site: string; code: string; at: string; stage: number } // key : empreinte sha1 du code
export function importBuild(list: StoredBuild[], code: string, site: string, bd: BuildData, lang: Lang): StoredBuild[]; // remplace la même clé, sinon ajoute avec buildName
export type Written = Record<string, string>; // nom de fichier → sha1 du contenu écrit
export function writeBuildFiles(dir: string, files: Record<string, string>, written: Written, remove?: string[]): { written: Written; refused: string[] };
export function buildFileName(name: string, stage: string): string; // `Overlay - ${name} - ${stage}.build`, caractères \/:*?"<>| remplacés par _
```

- [ ] **Step 1 : écrire les tests qui échouent.**
  - Reconnaissance des liens :
    - `readClipboardBuild('https://pobb.in/6DPWD6-3huZ5')` vaut `{ url: 'https://pobb.in/pob/6DPWD6-3huZ5', site: 'pobb.in' }` ;
    - `https://maxroll.gg/poe2/pob/abc123` donne `https://maxroll.gg/poe2/api/pob/abc123` ;
    - `https://poe.ninja/poe2/pob/abc` donne `https://poe.ninja/poe2/pob/raw/abc` ;
    - `https://poe2db.tw/pob/abc` donne `https://poe2db.tw/pob/abc/raw` ;
    - `https://pastebin.com/AbC12` donne `https://pastebin.com/raw/AbC12` ;
    - `https://rentry.co/abc` donne `https://rentry.co/paste/abc/raw`.
  - Reconnaissance d'un code : le contenu de `pob-titan-midnight.txt` donne `{ code }`.
  - Rien n'est reconnu (`null`) pour :
    - `'bonjour'` ;
    - `'https://www.pathofexile.com/forum'` ;
    - `'Rareté : Rare\n…'` ;
    - `'QUJD'.repeat(50)` (base64 qui ne se décompresse pas) ;
    - une ligne de 2 Mo.
  - Import :
    - importer deux fois le même code donne une liste de longueur 1 ;
    - importer le second fixture donne une liste de longueur 2, avec des noms distincts.
  - Écriture des fichiers, dans un dossier temporaire (`mkdtempSync`) :
    - écrire `{ 'a.build': '{}' }` donne `written['a.build']` égal au sha1 de `'{}'` ;
    - un fichier `b.build` écrit par un autre (absent de `written`) donne `refused: ['b.build']`, et son contenu reste intact ;
    - `a.build` modifié à la main, puis `remove: ['a.build']`, donne `refused: ['a.build']`, et le fichier existe encore ;
    - `remove` d'un fichier intact l'efface et le retire de `written` ;
    - un dossier absent donne `refused` égal à tous les noms, sans exception.
  - Nom de fichier : `buildFileName('Titan: Séisme', 'Act 2')` vaut `'Overlay - Titan_ Séisme - Act 2.build'`.

- [ ] **Step 2 : lancer `npx vitest run src/main/builds.test.ts`.** Attendu : échec, le module n'existe pas.

- [ ] **Step 3 : implémenter `builds.ts`.**
  - `readClipboardBuild` :
    - vide les espaces au début et à la fin ;
    - essaie les liens de `BUILD_SITES` ;
    - sinon, accepte un code de 100 caractères à 2 Mo, fait seulement de `[A-Za-z0-9_\-+/=]`, que `decodePob` lit sans erreur ;
    - sinon renvoie `null`.
  - `writeBuildFiles` :
    - écrit si le fichier est absent, ou présent avec le sha1 noté dans `written` ;
    - efface seulement dans ce même cas ;
    - n'utilise que `node:fs` et `node:crypto`.
  - Pas de réseau dans ce module : le téléchargement est dans la tâche 5.

- [ ] **Step 4 : lancer `npx vitest run src/main/builds.test.ts`, puis `npm test` et `npm run typecheck`.** Attendu : tout passe.

- [ ] **Step 5 : commit** « Suivi de build : reconnaissance des codes et liens, liste des builds, écriture prudente des fichiers .build ».

---

### Task 5 : Branchement dans l'overlay (processus principal et pont)

**Files :**
- Modify: `src/main/index.ts` (boucle du presse-papiers, l. 210-219 ; nouveaux `ipcMain`)
- Modify: `src/preload/index.ts`, `src/renderer/src/env.d.ts`

**Interfaces :**
- Consumes : tout `builds.ts`, `parseBuild`, `buildModIds`, `classOfItem`, `keyOf` (déjà dans `index.ts`).
- Produces (pont `window.overlay`) :
  - `onBuilds(cb: (s: BuildsView) => void)` ;
  - `setStage(key: string, stage: number)` ;
  - `deleteBuild(key: string)` ;
  - `buildWanted(itemClass: string): Promise<{ build: string; stage: string; labels: string[]; lines: string[] } | null>`.
- `BuildsView` vaut `{ builds: { key, name, site, stage, view: Build }[]; current?: string; message?: string; open?: string }`.
  - `current` : clé du build suivi, c'est-à-dire le dernier importé ou le dernier dont le joueur a changé l'étape. Elle est gardée dans `builds.json`.
  - `open` : clé du build qui vient d'être importé, pour que le panneau ouvre l'onglet « Build ».
  - Dans `view`, chaque objet est envoyé prêt à afficher : `{ slot, rarity, name, base, lines: ItemLine[] }`.
    - `name` d'un unique : `lang.uniques[name]`, sinon `name`.
    - `base` en français, par `fr()` (déjà dans `index.ts`).
    - `lines` : `itemLines`.
  - Le panneau n'a donc pas besoin des données de langue.

- [ ] **Step 1 : brancher.**
  - **Chargement.** Au démarrage, `bd = loadBuildData('0.5.0')`, puis lecture de `userData/builds.json`, sous la forme `{ builds: StoredBuild[]; current?: string }`. Les `Written` vont dans `settings.buildFiles`.
  - **Presse-papiers.** Avant le test `Rareté`, appeler `readClipboardBuild(text)`.
    - Lien : `fetch(url, { headers: { 'User-Agent': 'OverlayPoE2' } })`, réponse de 2 Mo au plus. Puis le même chemin qu'un code.
    - Code : `importBuild` puis `saveBuilds`, écriture des fichiers de toutes ses étapes, envoi de `'builds'` avec `open`, puis `place()` et `win.showInactive()`.
  - **Messages d'erreur** (dans `message`) :
    - échec réseau : `« Build non téléchargé (<site>) : <raison>. Copie plutôt son code PoB. »` ;
    - `decodePob` : son message ;
    - fichiers refusés : `« Fichiers non écrits (dossier du jeu absent ou fichier d'un autre outil) : … »`.
  - **Fichiers.**
    - Dossier : `join(app.getPath('documents'), 'My Games', 'Path of Exile 2', 'BuildPlanner')`.
    - Pour chaque étape : `buildFileName(name, titre)`, avec pour contenu `JSON.stringify(toBuildFile(...), null, 2)`.
    - `deleteBuild` retire le build de la liste et passe ses fichiers dans `remove`.
  - **`setStage(key, stage)`.** Enregistre l'étape, et fait de `key` le build `current`.
  - **`buildWanted(itemClass)`.**
    - Build pris : `current` ; étape : celle qu'il garde.
    - Objet pris : premier objet rare de l'étape dont `classOfItem(...)?.class === itemClass`.
    - Renvoie `labels` (`buildModIds(...).map(keyOf)`) et `lines` (tous les mods, en français par `frLine`, sinon en anglais).
  - **Envoi.** `'builds'` part aussi à `did-finish-load`.

- [ ] **Step 2 : lancer `npm run typecheck` et `npm test`.** Attendu : tout passe.

- [ ] **Step 3 : essai dans une copie de test** (suivre `overlay-poe2-methodes`).
  - Sauvegarder le presse-papiers. `npx electron-vite build`, puis `npx electron . --remote-debugging-port=9222 --user-data-dir=<scratchpad>\ud`.
  - Mettre dans le presse-papiers `https://pobb.in/6DPWD6-3huZ5`.
  - Vérifier, avec `node scripts/dev/cdp.mjs eval`, que l'événement `builds` est arrivé, avec 5 étapes.
  - Vérifier que 5 fichiers `Overlay - Titan Séisme (pobb.in) - *.build` sont apparus dans le dossier du planificateur.
  - Supprimer le build depuis le pont : les 5 fichiers disparaissent.
  - Remettre le presse-papiers.

- [ ] **Step 4 : commit** « Suivi de build : import depuis le presse-papiers, fichiers du planificateur du jeu, pont vers le panneau ».

---

### Task 6 : Onglet « Build » et lien avec « Je veux »

**Files :**
- Create: `src/renderer/src/BuildTab.vue`
- Modify: `src/renderer/src/App.vue` (en-tête l. 384, zone de contenu, pied de page l. 670)

**Interfaces :**
- Consumes : le pont de la tâche 5, `wanted` et `ok.itemClass` (déjà dans `App.vue`).

- [ ] **Step 1 : onglets.**
  - Deux boutons dans l'en-tête, « Craft » et « Build », avec `aria-pressed`.
  - Le contenu actuel du panneau s'affiche seulement sous « Craft ».
  - L'onglet choisi est gardé dans `localStorage` (`tab`).
  - Un `open` reçu bascule sur « Build ».

- [ ] **Step 2 : écrire `BuildTab.vue`,** d'après le croquis du §4 de la spec, dans le style existant (`.meta`, `.nv`, `select`, `details`).
  - **Sélecteurs.** Build, étape (« Build complet » si l'étape s'appelle `Default`), bouton « Supprimer » qui demande confirmation dans le panneau.
  - **Arbre.**
    - Ligne `« Arbre : N points → dans le jeu : touche P, build « <nom> - <étape> » »`.
    - Si `unknownPassives > 0` : « N passifs inconnus de nos données ».
    - Marque « non vérifié » tant que le joueur n'a pas confirmé l'affichage dans le jeu.
  - **Gemmes.** Une ligne par compétence : `gemme — supports, séparés par des virgules`. Un nom resté en anglais est marqué « nom anglais ».
  - **Objets.**
    - Par emplacement : emplacement en français (table locale `Weapon 1` → « Arme 1 », `Body Armour` → « Armure », etc.), puis nom, base et `lines`, tels qu'envoyés par le processus principal.
    - Une ligne dont `translated` est faux garde l'anglais, avec la marque `nv` « non traduit ». Les runes sont précédées de « rune : ».
  - **Notes.** Dans un `<details>`, en texte brut (`{{ }}`, jamais `v-html`).
  - **Sans build.** « Copie le code ou le lien Path of Building d'un build (poe.ninja, Maxroll, pobb.in, poe2db, Mobalytics : bouton du code PoB) : il s'affiche ici. »

- [ ] **Step 3 : lien avec le craft, dans `App.vue`.**
  - Quand `ok` change, appeler `buildWanted(ok.itemClass)`.
  - Si le résultat n'est pas `null`, au-dessus de « Je veux » : « Ton build (« <build> », <étape>) vise : <lines joints par · > ».
  - Bouton « Mettre dans Je veux » : ajoute à `wanted` chaque `label` absent. Rien n'est retiré.
  - Bouton masqué si `labels` est vide.

- [ ] **Step 4 : mentions.** Au pied de page, après la mention de GGG : « Builds : codes Path of Building (PoB2, licence MIT). »

- [ ] **Step 5 : lancer `npm run typecheck` et `npm test`, puis essai dans une copie de test.**
  - Importer `https://pobb.in/6DPWD6-3huZ5` : l'onglet « Build » s'ouvre, l'étape « Act 2 » montre « Séisme — Durée écourtée I, Brutalité I, Surabondance I », et l'amulette montre « 13 de Vie maximale ».
  - Faire une capture (`cdp.mjs shot`), puis la regarder.
  - Mettre `src/engine/fixtures/ceinture-normale.txt` dans le presse-papiers. L'étape « Act 2 » vise une ceinture rare (« Soul Bind », Wide Belt) : la ligne « Ton build … vise » s'affiche.
  - Le bouton « Mettre dans Je veux » ajoute à « Je veux » les mods de cette ceinture qui sont dans nos données (au moins la Vie).

- [ ] **Step 6 : commit** « Onglet Build : étapes, gemmes, objets et mods en français ; mods du build dans Je veux ».

---

### Task 7 : Doutes, version et essai dans le jeu

**Files :**
- Modify: `docs/INCERTITUDES.md`, `package.json` (`version`)

- [ ] **Step 1 : `docs/INCERTITUDES.md`.** Nouvelle section « B, suivi de build », une entrée par doute, numérotées B1 à B6, au format des entrées existantes (source, ce qui est vérifié, ce qui ne l'est pas) :
  - B1 : format `.build` expérimental (v1) ;
  - B2 : retard d'OneDrive (Documents redirigé) ;
  - B3 : adresses de code brut des sites, reprises de PoB2 ;
  - B4 : règle d'étapes simplifiée (liens `{id}` non gérés) ;
  - B5 : mods non rapprochés, essences non incluses dans `buildModIds` ;
  - B6 : nom de l'ascendance en anglais (pas de source française).

- [ ] **Step 2 : version 0.0.48, puis `npm run dist`** (les tests passent d'abord).
  - Mettre l'installateur 0.0.47 à la corbeille.
  - Refaire le zip du code source (`overlay-poe2-methodes`, point 6).

- [ ] **Step 3 : demander l'essai au joueur.**
  - F2, puis « Installer ».
  - Copier le lien d'un build sur un site.
  - Dans le jeu : touche P, icône du planificateur, choisir « Titan Séisme (pobb.in) - Act 2 ».
  - Il dit si l'arbre et les gemmes s'affichent. Selon sa réponse, retirer ou garder « non vérifié » (tâche 6), et noter le résultat dans B1.

- [ ] **Step 4 : commit** « Version 0.0.48 : suivi de build ».
