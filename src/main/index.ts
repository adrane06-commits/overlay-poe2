// Processus principal : affiche le panneau quand un objet PoE2 arrive dans le presse-papiers.
// Passif (CLAUDE.md, règle 1) : il lit le presse-papiers et, seulement quand le joueur appuie sur SA touche
// dans le jeu, envoie UNE copie Ctrl+Alt+C (un appui = une action). Aucune autre touche, rien dans le jeu.
import { app, BrowserWindow, clipboard, ipcMain, screen, shell } from 'electron';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { uIOhook, UiohookKey } from 'uiohook-napi';
import { buildModIds, classOfItem, decodePob, iconOf, itemLines, parseBuild, parseBuildFile, type Build } from '../engine/build.ts';
import { loadBuildData, loadIcons, loadLang, loadPatch } from '../engine/loadPatch.ts';
import { allDesecrations, allEssences, allFluxes, allOrbs, applySteps, bestPairs, DESECRATION_OMENS, desecrationOmen, essenceSteps, estimatedWeight, orbSteps, unknownWeight, type DesecrationOmen, type Step } from '../engine/orbs.ts';
import { fillRanges, labeler, parseItem, parseUnique, rangesOf } from '../engine/parseItem.ts';
import { enchantsFor, vaalOutcomes } from '../engine/vaal.ts';
import type { Item, Mod } from '../engine/types.ts';
import { importBuild, readCapped, readClipboardBuild, readPlannerFiles, stageFiles, writeBuildFiles, type StoredBuild, type Written } from './builds.ts';
import { foregroundTitle, stopForeground } from './foreground.ts';
import { DEFAULT_HOTKEY, hotkeyLabel, onePerPress } from './hotkey.ts';
import { fetchPrices } from './ninja.ts';
import { gamePatch, githubRelease, newestInstaller, REPO } from './update.ts';

// Dossier release du projet, fixé à la construction (electron.vite.config.ts).
declare const __RELEASE_DIR__: { oneDrive?: string; abs?: string };
const RELEASE_DIR = __RELEASE_DIR__.oneDrive && process.env.OneDrive ? join(process.env.OneDrive, __RELEASE_DIR__.oneDrive) : __RELEASE_DIR__.abs;

const GAME_TITLE = 'Path of Exile 2'; // titre de la fenêtre du jeu (INCERTITUDES T5)
const PATCH = '1.0.0'; // data/patches/0.5.0 reste figé pour les tests
const data = loadPatch(PATCH);
const bd = loadBuildData(PATCH);
const icons = loadIcons(PATCH); // images des objets, onglet Build
const lang = loadLang('fr');
const label = labeler(lang, data);
const WIDTH = 440;
// Seule intégration de Craft of Exile (CLAUDE.md, règle 2). language=us : son import ne lit que l'anglais, et ce paramètre
// ne change pas la langue enregistrée du joueur sur le site (vérifié le 11/11/2026).
const COE = 'https://beta.craftofexile.com/?game=poe2&language=us&eimport=';
const frName = new Map(Object.entries(lang.bases).map(([fr, en]) => [en, fr])); // essences et os en français
const fr = (en: string) => frName.get(en) ?? en;

// Plage de chaque valeur sur tous les paliers ; palier sans plage (« +1 to Level of all Skills ») : les nombres du texte anglais.
const allRanges = (mod: Mod) => (mod.tiers[0]!.ranges.length ? rangesOf(mod.tiers) : (mod.text.match(/\d+(?:\.\d+)?/g) ?? []).map((n) => [Number(n), Number(n)]));
// Texte local avec « # » (sert aussi de clé des mods voulus), choisi selon le signe des valeurs (« Réduction » pour une valeur négative).
const modLabel = (mod: Mod) => label({ text: mod.text, tiers: [{ stats: mod.tiers[0]!.stats, ranges: allRanges(mod) }] });
// Même texte, mis en cache par id : la recherche d'enchaînements le demande pour chaque mod de chaque objet possible.
const labels = new Map<string, string>();
const keyOf = (id: string) => labels.get(id) ?? labels.set(id, modLabel(data.mods.get(id)!)).get(id)!;

/** Texte (avec « # », et avec les plages de tous les paliers), côté et paliers des mods à afficher. */
function modInfo(ids: Iterable<string>) {
  return Object.fromEntries([...new Set(ids)].map((id) => {
    const mod = data.mods.get(id)!;
    const all = allRanges(mod);
    // Paliers : seulement pour les mods tirés au hasard (le palier d'une essence est fixé par l'essence).
    return [id, {
      label: modLabel(mod), shown: fillRanges(modLabel(mod), all), all, side: mod.type,
      tiers: mod.source === 'normal' ? mod.tiers : undefined, unknown: mod.source === 'normal' && unknownWeight(mod),
      estimated: mod.source === 'normal' && estimatedWeight(mod),
    }];
  }));
}

/** Orbe Vaal sur cette base (nom anglais) : résultats et enchantements possibles en français, avec leurs valeurs. */
function vaalView(baseName: string, unique: boolean) {
  const c = data.corruption;
  return {
    outcomes: vaalOutcomes(c, baseName, unique),
    enchants: enchantsFor(c, baseName).map((e) => ({ label: fillRanges(label({ text: e.text, tiers: [{ stats: e.stats, ranges: e.ranges }] }), e.ranges) })),
  };
}

/** Ce que le panneau affiche : l'objet, les orbes, essences et os utilisables, le texte des mods concernés, ou l'erreur de lecture. */
function view(text: string) {
  try {
    const unique = parseUnique(text, lang);
    if (unique) return { unique: { ...unique, baseName: fr(unique.baseName) }, vaal: unique.corrupted || unique.locked ? null : vaalView(unique.baseName, true) };
    const item = parseItem(text, data, lang);
    const uses = allOrbs(data, item);
    const essences = allEssences(data, item).map((e) => ({ ...e, name: fr(e.name), en: e.name }));
    const fluxes = allFluxes(data, item);
    // avec chaque omen de désécration : les mods profanés encore possibles (null : omen inutilisable sur cette classe)
    const omenIds = Object.keys(DESECRATION_OMENS) as DesecrationOmen[];
    const desecrations = allDesecrations(data, item).map((d) => ({
      ...d, bone: fr(d.bone), omens: Object.fromEntries(omenIds.map((o) => [o, desecrationOmen(data, item.classId, d.mods, o)])),
    }));
    const desecrationOmens = omenIds.map((id) => ({ id, en: DESECRATION_OMENS[id], name: fr(DESECRATION_OMENS[id]) }));
    const mods = modInfo([
      ...item.modIds,
      ...[...uses, ...essences, ...fluxes].flatMap((u) => u.results.flatMap((r) => r.item.modIds)),
      ...desecrations.flatMap((d) => d.mods),
    ]);
    // Étapes possibles du simulateur (nom anglais de l'essence pour le moteur, français pour l'affichage).
    // Pas de Whittling dans une suite : le niveau d'un mod ajouté par le calcul n'est pas connu.
    const steps = { orbs: orbSteps().filter((s) => s.omen !== 'whittling'), essences: essenceSteps(data, item.classId).map((e) => ({ ...e, label: fr(e.name) })) };
    // Mods de cette classe au poids inconnu : leur chance est faussée, et celle des autres un peu trop haute (D5).
    const pools = data.classes.find((c) => c.id === item.classId)!.pools.normal;
    const poolMods = [...pools.prefixes, ...pools.suffixes].map((id) => data.mods.get(id)!);
    const unknown = poolMods.filter(unknownWeight).map(modLabel);
    const estimated = poolMods.filter(estimatedWeight).map(modLabel);
    // Vaal : pas de résultats publiés pour un objet normal
    const vaal = item.corrupted || item.locked || item.rarity === 'normal' ? null : vaalView(item.baseName, false);
    const itemClass = data.classes.find((c) => c.id === item.classId)!.class; // « Boots » : clé des mods voulus retenus par le panneau
    return { item: { ...item, baseName: fr(item.baseName) }, itemClass, uses, essences, fluxes, desecrations, desecrationOmens, mods, steps, unknown, estimated, vaal, coe: COE + encodeURIComponent(item.english) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

// Une seule copie à la fois : sinon chaque copie enverrait son propre Ctrl+Alt+C au même appui (règle 1).
if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false, frame: false, resizable: false, skipTaskbar: true, backgroundColor: '#15171c',
    webPreferences: { preload: fileURLToPath(new URL('../preload/index.mjs', import.meta.url)), sandbox: false }, // preload ESM : sans sandbox (doc electron-vite)
  });
  win.setAlwaysOnTop(true, 'screen-saver'); // au-dessus du jeu en plein écran fenêtré
  // Lien « Ouvrir dans Craft of Exile » : dans le navigateur du joueur, jamais dans l'overlay ; tout autre lien est ignoré.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(COE)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else win.loadFile(fileURLToPath(new URL('../renderer/index.html', import.meta.url)));

  // Réglages gardés entre deux lancements : touche de copie, position du panneau si le joueur l'a déplacé.
  const settingsFile = join(app.getPath('userData'), 'settings.json');
  // buildFiles : fichiers .build écrits par l'overlay dans le dossier du planificateur du jeu, avec leur empreinte.
  let settings: { hotkey: string; position?: { x: number; y: number }; buildFiles?: Written } = { hotkey: DEFAULT_HOTKEY };
  try { settings = { ...settings, ...JSON.parse(readFileSync(settingsFile, 'utf8')) }; } catch { /* premier lancement */ }
  const save = () => writeFileSync(settingsFile, JSON.stringify(settings));
  let hotkey = settings.hotkey;

  // Panneau à l'endroit où le joueur l'a glissé (par son titre), s'il est encore sur un écran ;
  // sinon au bord droit de l'écran où est la souris (celui du jeu quand on vient de copier un objet).
  const MIN_HEIGHT = 300;
  let fit: number | null = null; // mode compact : hauteur du contenu demandée par le panneau ; null : panneau complet (780 au plus)
  const place = () => {
    const pos = settings.position;
    const home = pos && screen.getAllDisplays().map((d) => d.workArea)
      .find((a) => pos.x >= a.x && pos.x + WIDTH <= a.x + a.width && pos.y >= a.y && pos.y + MIN_HEIGHT <= a.y + a.height);
    if (pos && home) return win.setBounds({ ...pos, width: WIDTH, height: Math.min(fit ?? 780, 780, home.y + home.height - pos.y - 16) });
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    win.setBounds({ x: workArea.x + workArea.width - WIDTH - 16, y: workArea.y + 16, width: WIDTH, height: Math.min(fit ?? 780, 780, workArea.height - 32) });
  };
  // Le panneau compact demande la hauteur de son contenu : la fenêtre la prend sur place, sans sortir de l'écran.
  ipcMain.on('fit', (_e, height: number | null) => {
    fit = typeof height === 'number' && height > 0 ? Math.max(160, Math.ceil(height)) : null;
    const b = win.getBounds();
    const { workArea: a } = screen.getDisplayMatching(b);
    win.setBounds({ ...b, height: Math.min(fit ?? 780, 780, a.y + a.height - b.y - 16) }); // jamais plus haut que le panneau complet
  });
  win.on('moved', () => { // Windows : seulement quand le joueur a fini de glisser le panneau, pas pour setBounds
    const [x, y] = win.getPosition();
    settings.position = { x: x!, y: y! };
    save();
  });
  win.once('ready-to-show', () => { place(); win.showInactive(); }); // au lancement : le mode d'emploi, sans voler le focus
  app.on('second-instance', () => { place(); win.showInactive(); checkUpdate(); }); // relancer l'overlay réaffiche le panneau

  let capturing = false;
  const sendHotkey = () => win.webContents.send('hotkey', hotkeyLabel(hotkey));
  win.webContents.on('did-finish-load', sendHotkey);

  // Prix poe.ninja : au lancement puis toutes les heures ; sans connexion, le panneau affiche les chances sans les prix.
  let prices: Awaited<ReturnType<typeof fetchPrices>> | null = null;
  const sendPrices = () => prices && win.webContents.send('prices', prices);
  const refreshPrices = () => fetchPrices().then((p) => { prices = p; sendPrices(); }, (e) => console.error(e.message));
  win.webContents.on('did-finish-load', sendPrices);
  refreshPrices();
  setInterval(refreshPrices, 60 * 60 * 1000);

  // Version du jeu publiée par RePoE (mise à jour à chaque patch) : si elle diffère de nos données, le panneau prévient le joueur.
  // Un simple fichier public lu, rien n'est envoyé.
  let patch: string | null = null;
  const sendPatch = () => patch && win.webContents.send('patch', { game: patch, data: data.game });
  const checkPatch = () => fetch('https://repoe-fork.github.io/poe2/version.txt')
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`RePoE : HTTP ${r.status}`))))
    .then((t) => { patch = gamePatch(t, data.game); sendPatch(); }, (e) => console.error(e.message));
  win.webContents.on('did-finish-load', sendPatch);
  checkPatch();
  setInterval(checkPatch, 60 * 60 * 1000);

  // Nouvelle version dans release : au lancement, à chaque affichage du panneau (objet copié, overlay relancé) et toutes les 5 minutes ;
  // seulement l'overlay installé (pas en développement). Un simple coup d'œil au dossier : rien de lourd.
  let update: ReturnType<typeof newestInstaller> = null;
  let web: ReturnType<typeof githubRelease> = null; // version publiée sur GitHub : seule source chez les amis du joueur
  const checkUpdate = () => {
    if (!app.isPackaged) return;
    update = RELEASE_DIR ? newestInstaller(RELEASE_DIR, app.getVersion()) : null;
    if (update) win.webContents.send('update', update.version, false);
    else if (web) win.webContents.send('update', web.version, true);
  };
  // GitHub : au lancement puis toutes les heures (sans clé : 60 demandes par heure au plus). Un fichier public lu, rien n'est envoyé.
  const checkGithub = () => app.isPackaged && fetch(`https://api.github.com/repos/${REPO}/releases/latest`)
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => { web = githubRelease(j, app.getVersion()); checkUpdate(); }, (e) => console.error(e.message));
  checkGithub();
  setInterval(checkGithub, 60 * 60 * 1000);
  win.webContents.on('did-finish-load', checkUpdate);
  setInterval(checkUpdate, 5 * 60 * 1000);
  // Installateur NSIS « un clic » : il remplace l'overlay puis le relance. Le chemin vient d'ici, jamais du panneau.
  // Version de GitHub : sa page s'ouvre dans le navigateur, le joueur télécharge et lance l'installateur lui-même.
  ipcMain.on('install-update', () => {
    if (update) {
      spawn(update.path, [], { detached: true, stdio: 'ignore' }).unref();
      app.quit();
    } else if (web) void shell.openExternal(web.url);
  });

  ipcMain.on('hide', () => win.hide());
  ipcMain.on('quit', () => app.quit());
  ipcMain.on('capture-hotkey', () => { capturing = true; });
  ipcMain.handle('simulate', (_e, item: Item, steps: Step[]) => {
    try {
      const results = applySteps(data, item, steps);
      return { results, mods: modInfo(results.flatMap((r) => r.item.modIds)) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  });
  // Enchaînements de deux étapes pour les mods voulus (textes avec « # », comme le panneau) ; « all » : tous les mods voulus.
  ipcMain.handle('plan', (_e, item: Item, wanted: string[], all: boolean) => {
    try {
      return { pairs: bestPairs(data, item, wanted, { all, key: keyOf }) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  });

  // Suivi de build (docs/superpowers/specs/2026-11-24-suivi-de-build-design.md) : builds gardés sur ce PC (code PoB brut,
  // relu à chaque lancement), et leurs fichiers .build dans le dossier du planificateur du jeu (Documents, peut-être sur OneDrive).
  const buildsFile = join(app.getPath('userData'), 'builds.json');
  // fileStages : étape choisie pour chaque fichier .build d'un site (clé « file:<nom> »), ces fichiers n'étant pas gardés ici.
  let stored: { builds: StoredBuild[]; current?: string; fileStages?: Record<string, number> } = { builds: [] };
  try { stored = { ...stored, ...JSON.parse(readFileSync(buildsFile, 'utf8')) }; } catch { /* aucun build encore */ }
  const saveBuilds = () => writeFileSync(buildsFile, JSON.stringify(stored));
  const plannerDir = join(app.getPath('documents'), 'My Games', 'Path of Exile 2', 'BuildPlanner');
  const writeFiles = (files: Record<string, string>, remove: string[] = []) => {
    const r = writeBuildFiles(plannerDir, files, settings.buildFiles ?? {}, remove);
    settings.buildFiles = r.written;
    save();
    return r.refused.length ? `Fichiers non écrits (dossier du jeu absent, ou fichier d'un autre outil ou modifié) : ${r.refused.join(', ')}` : undefined;
  };
  // Tous les builds suivis : ceux importés par code ou lien PoB, et les fichiers .build que le joueur a mis dans le dossier du
  // planificateur (Maxroll, Mobalytics… : docs/superpowers/specs/2026-11-24-fichiers-build-design.md), relus à chaque fois,
  // jamais modifiés. fileErrors : fichiers illisibles, montrés dans l'onglet Build.
  type Entry = { key: string; name: string; site: string; stage: number; file: boolean; build: Build };
  const allBuilds = () => {
    const fileErrors: string[] = [];
    const list: Entry[] = stored.builds.flatMap((s) => {
      try { return [{ key: s.key, name: s.name, site: s.site, stage: s.stage, file: false, build: parseBuild(decodePob(s.code), bd, lang) }]; } catch { return []; } // code devenu illisible : ignoré
    });
    for (const f of readPlannerFiles(plannerDir, settings.buildFiles ?? {})) {
      const key = `file:${f.file}`;
      if ('error' in f) { fileErrors.push(`${f.file} : ${f.error}`); continue; }
      try {
        const build = parseBuildFile(f.text, bd, lang);
        list.push({ key, name: build.name || f.file.replace(/\.build$/i, ''), site: 'fichier', stage: stored.fileStages?.[key] ?? 0, file: true, build });
      } catch (e) {
        fileErrors.push(`${f.file} : ${(e as Error).message}`);
      }
    }
    return { list, fileErrors };
  };
  // Ce que le panneau affiche d'un build : textes déjà en français, nombre de passifs (l'arbre est dessiné par le jeu).
  const buildView = ({ build: b, ...e }: Entry) => {
    const stages = b.stages.map((st) => ({
      title: st.title, passives: st.passives.length, unknownPassives: st.unknownPassives, skills: st.skills,
      items: st.items.map((i) => ({
        slot: i.slot, rarity: i.rarity,
        name: i.rarity === 'unique' ? lang.uniques?.[i.name] ?? i.name : i.name === i.base ? fr(i.name) : i.name,
        base: i.base && fr(i.base), lines: itemLines(i, lang), ...iconOf(i, icons),
      })),
    }));
    return { ...e, view: { ...b, stages } };
  };
  const sendBuilds = (extra: { message?: string; open?: string } = {}) => {
    const { list, fileErrors } = allBuilds();
    win.webContents.send('builds', { builds: list.map(buildView), current: stored.current, fileErrors, ...extra });
  };
  win.webContents.on('did-finish-load', () => sendBuilds());
  ipcMain.on('builds-refresh', () => sendBuilds()); // onglet Build ouvert : un fichier a peut-être été ajouté au dossier
  const showBuilds = (extra: { message?: string; open?: string }) => { sendBuilds(extra); place(); win.showInactive(); };

  // Code ou lien copié sur un site de build : téléchargé s'il le faut (le seul envoi : le lien copié, vers son site), gardé,
  // et un fichier .build écrit par étape.
  // Lien pastebin ou rentry (quiet) qui n'est pas un build (filtre, script…) : rien ne s'affiche.
  async function importFrom(found: { code: string } | { url: string; site: string; quiet?: true }) {
    let code = '';
    const site = 'url' in found ? found.site : 'code collé';
    const quiet = 'url' in found && found.quiet;
    if ('url' in found) {
      try {
        const res = await fetch(found.url, { headers: { 'User-Agent': 'OverlayPoE2' }, signal: AbortSignal.timeout(15_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        code = (await readCapped(res, 2_000_000)).trim();
      } catch (e) {
        if (quiet) return;
        return showBuilds({ message: `Build non téléchargé (${site}) : ${(e as Error).message}. Copie plutôt son code PoB.` });
      }
    } else code = found.code;
    try {
      stored.builds = importBuild(stored.builds, code, site, bd, lang);
    } catch (e) {
      if (quiet) return;
      return showBuilds({ message: `Build non lu (${site}) : ${(e as Error).message}` });
    }
    const s = stored.builds.find((b) => b.code === code)!;
    stored.current = s.key;
    saveBuilds();
    showBuilds({ open: s.key, message: writeFiles(stageFiles(s, bd, lang)) });
  }
  ipcMain.on('build-stage', (_e, key: unknown, stage: unknown) => {
    if (typeof key !== 'string' || !Number.isInteger(stage) || (stage as number) < 0) return;
    const s = stored.builds.find((b) => b.key === key);
    if (s) s.stage = stage as number;
    else if (key.startsWith('file:')) stored.fileStages = { ...stored.fileStages, [key]: stage as number };
    else return;
    stored.current = key;
    saveBuilds();
    sendBuilds();
  });
  ipcMain.on('build-delete', (_e, key: unknown) => {
    const s = stored.builds.find((b) => b.key === key);
    if (!s) return;
    let files: string[] = [];
    try { files = Object.keys(stageFiles(s, bd, lang)); } catch { /* code devenu illisible : pas de fichier connu */ }
    stored.builds = stored.builds.filter((b) => b !== s);
    if (stored.current === s.key) stored.current = stored.builds.at(-1)?.key;
    saveBuilds();
    sendBuilds({ message: writeFiles({}, files) });
  });
  // Mods que le build suivi vise pour ce type d'objet (« Boots ») : l'objet rare de l'étape choisie, s'il y en a un.
  ipcMain.handle('build-wanted', (_e, itemClass: unknown) => {
    if (typeof itemClass !== 'string') return null;
    const s = allBuilds().list.find((b) => b.key === stored.current);
    if (!s) return null;
    try {
      const st = s.build.stages[s.stage] ?? s.build.stages[0];
      const item = st?.items.find((i) => i.rarity === 'rare' && classOfItem(i, data)?.class === itemClass);
      if (!st || !item) return null;
      return {
        build: s.name, stage: st.title, labels: [...new Set(buildModIds(item, data).map(keyOf))],
        lines: itemLines(item, lang).filter((l) => l.kind === 'mod').map((l) => l.text),
      };
    } catch {
      return null;
    }
  });

  // Electron 45 : clipboard.readText() renvoie une promesse (refonte du presse-papiers, doc « breaking changes »).
  let last = await clipboard.readText(); // ce qui était copié avant le lancement ne s'affiche pas
  setInterval(async () => {
    const text = await clipboard.readText();
    if (text === last) return;
    last = text;
    const found = readClipboardBuild(text);
    if (found) return void importFrom(found);
    if (!/^Rareté\s*:/m.test(text)) return; // pas un objet PoE2 (client français)
    win.webContents.send('item', view(text));
    checkUpdate();
    place();
    win.showInactive();
  }, 300);

  async function copyHovered() {
    if ((await foregroundTitle()) !== GAME_TITLE) return; // hors du jeu, la touche ne fait rien
    await clipboard.writeText('');
    last = ''; // le même objet recopié s'affichera de nouveau
    uIOhook.keyTap(UiohookKey.C, [UiohookKey.Ctrl, UiohookKey.Alt]);
  }

  const presses = onePerPress();
  const onPress = (id: string) => {
    if (!presses.press(id)) return;
    if (!capturing) return void (id === hotkey && copyHovered());
    if (id === 'mouse:1' || id === 'mouse:2') return; // clics gauche et droit : indispensables pour jouer
    capturing = false;
    if (id !== `key:${UiohookKey.Escape}`) {
      hotkey = settings.hotkey = id;
      save();
    }
    sendHotkey();
  };
  uIOhook.on('keydown', (e) => onPress(`key:${e.keycode}`));
  uIOhook.on('keyup', (e) => presses.release(`key:${e.keycode}`));
  uIOhook.on('mousedown', (e) => onPress(`mouse:${e.button}`));
  uIOhook.on('mouseup', (e) => presses.release(`mouse:${e.button}`));
  uIOhook.start();
  // Pas de uIOhook.stop() : il a bloqué la fermeture (10/11/2026) ; Windows retire le hook à la fin du processus.
  app.on('will-quit', stopForeground);
});
