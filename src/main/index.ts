// Processus principal : affiche le panneau quand un objet PoE2 arrive dans le presse-papiers.
// Passif (CLAUDE.md, règle 1) : il lit le presse-papiers et, seulement quand le joueur appuie sur SA touche
// dans le jeu, envoie UNE copie Ctrl+Alt+C (un appui = une action). Aucune autre touche, rien dans le jeu.
import { app, BrowserWindow, clipboard, ipcMain, screen, shell } from 'electron';
import { readTooltip, startScreenReader } from './screenread.ts';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { uIOhook, UiohookKey } from 'uiohook-napi';
import { attributeCounts, buildModIds, classOfItem, decodePob, iconOf, itemLines, parseBuild, parseBuildFile, type Build } from '../engine/build.ts';
import { makeGame, type BoostView, type BuildAsk, type IdeaOpt } from './game.ts';
import { makeDamage } from './damage.ts';
import type { EnginePart, EngineStep, Goal } from '../engine/damage.ts';
import type { Topic } from '../engine/survival.ts';
import { loadBuildData, loadGame, loadIcons, loadLang, loadPatch, loadTree } from '../engine/loadPatch.ts';
import { allDesecrations, allEssences, allFluxes, allOrbs, DESECRATION_OMENS, desecrationOmen, essenceSteps, estimatedWeight, orbSteps, pairSearch, playSuite, unknownWeight, type DesecrationOmen, type Step } from '../engine/orbs.ts';
import { readCopied, type Copied } from '../engine/copied.ts';
import { fillRanges, labeler, parseItem, parseStack, parseUnique, rangesOf } from '../engine/parseItem.ts';
import { gemLevel, iconTags, menuOpen, onlyBest, steady, pricedNames, priceTags, titleKey, uncovered, type PriceTag, type ScreenLine } from '../engine/pricetags.ts';
import { priceLabel } from '../engine/prices.ts';
import { TRADE_URL, tradeQuery } from '../engine/trade.ts';
import { listingLines, tooltipReader } from '../engine/tooltip.ts';
import { enchantsFor, vaalOutcomes } from '../engine/vaal.ts';
import type { Item, Mod } from '../engine/types.ts';
import { importBuild, readCapped, readClipboardBuild, readPlannerFiles, stageFiles, writeBuildFiles, writtenFor, type StoredBuild, type Written } from './builds.ts';
import { writeWhole } from './files.ts';
import { cleanBuilds, cleanSettings, type Builds, type Settings } from './saved.ts';
import { collector } from './collect.ts';
import { foregroundTitle, foregroundWindow, stopForeground, windowOpen } from './foreground.ts';
import { DEFAULT_HOTKEY, SALES_KEY, hotkeyLabel, onePerPress, usableHotkey } from './hotkey.ts';
import { buildBigIcons, buildIcons, cellSize, iconName, iconsKey, type BigIcon, type IconName } from './icons.ts';
import { type Asked, type Market, accountSales, eachItem, exchangeReady, isAccount, findSimilar, marketWait, patient, searchExchange, searchMarket, tradeStatic, typicalPrice } from './market.ts';
import { panelArea, panelBounds, WIDTH, type Area } from './panel.ts';
import { fetchPrices } from './ninja.ts';
import { tagWindow } from './tagwindow.ts';
import electronUpdater from 'electron-updater';
import { gamePatch, githubRelease, REPO } from './update.ts';

// Dossier release du projet, fixé à la construction (electron.vite.config.ts).

const GAME_TITLE = 'Path of Exile 2'; // titre de la fenêtre du jeu (INCERTITUDES T5)
const PATCH = '1.0.0'; // data/patches/0.5.0 reste figé pour les tests
const data = loadPatch(PATCH);
const bd = loadBuildData(PATCH);
const icons = loadIcons(PATCH); // images des objets, onglet Build
const lang = loadLang('fr');
const label = labeler(lang, data);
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

/** Ce que le panneau affiche : la pile d'orbes (pour son prix), ou l'objet, les orbes, essences et os utilisables, le texte des mods concernés, ou l'erreur de lecture. */
function view(text: string) {
  try {
    const stack = parseStack(text, lang);
    if (stack) return { stack };
    const unique = parseUnique(text, lang);
    if (unique) return { trade: tradeQuery(unique, data, lang), unique: { ...unique, baseName: fr(unique.baseName) }, copied: readCopied(text, unique.baseName, unique.name, true, lang), vaal: unique.corrupted || unique.locked ? null : vaalView(unique.baseName, true) };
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
    return { item: { ...item, baseName: fr(item.baseName) }, copied: readCopied(text, item.baseName, fr(item.baseName), false, lang), itemClass, uses, essences, fluxes, desecrations, desecrationOmens, mods, steps, unknown, estimated, vaal, trade: tradeQuery(item, data, lang), coe: COE + encodeURIComponent(item.english) };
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
  // Liens « Ouvrir dans Craft of Exile » et « Voir sur le site d'échange » : dans le navigateur du joueur, jamais dans l'overlay ; tout autre lien est ignoré.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(COE) || url.startsWith(TRADE_URL)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else win.loadFile(fileURLToPath(new URL('../renderer/index.html', import.meta.url)));

  // Réglages gardés entre deux lancements : touche de copie, position du panneau si le joueur l'a déplacé.
  const settingsFile = join(app.getPath('userData'), 'settings.json');
  // hover : prix au survol (oui par défaut) ; market : annonces du site d'échange dans l'overlay (non tant que le joueur ne l'active pas).
  // buildFiles : fichiers .build écrits par l'overlay dans le dossier du planificateur du jeu, avec leur empreinte.
  let settings: Settings = { hotkey: DEFAULT_HOTKEY };
  try { settings = cleanSettings(settings, JSON.parse(readFileSync(settingsFile, 'utf8'))); } catch { /* premier lancement */ }
  if (!usableHotkey(settings.hotkey)) settings.hotkey = DEFAULT_HOTKEY; // choisie avec une version d'avant
  const save = () => writeWhole(settingsFile, JSON.stringify(settings));
  let hotkey = settings.hotkey;

  // Panneau à l'endroit où le joueur l'a glissé (par son titre), s'il est encore sur un écran ;
  // sinon au bord droit de l'écran où est la souris (celui du jeu quand on vient de copier un objet).
  let fit: number | null = null; // hauteur du contenu demandée par le panneau ; null : pas encore reçue
  let spot: { at: { x: number; y: number }; area: Area } | null = null; // endroit voulu : le panneau y revient quand son contenu rétrécit
  const setBounds = () => win.setBounds(panelBounds(spot!.at, spot!.area, fit));
  const place = () => {
    const at = settings.position, area = at && panelArea(at, screen.getAllDisplays().map((d) => d.workArea));
    if (at && area) spot = { at, area };
    else {
      const { workArea: a } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
      spot = { at: { x: a.x + a.width - WIDTH - 16, y: a.y + 16 }, area: a };
    }
    setBounds();
  };
  // Le panneau demande la hauteur de son contenu : la fenêtre la prend sur place, sans sortir de l'écran.
  ipcMain.on('fit', (_e, height: number | null) => {
    fit = typeof height === 'number' && height > 0 ? Math.max(120, Math.ceil(height)) : null;
    if (spot) setBounds(); else place();
  });
  win.on('moved', () => { // Windows : seulement quand le joueur a fini de glisser le panneau, pas pour setBounds
    const [x, y] = win.getPosition();
    settings.position = { x: x!, y: y! };
    spot = { at: settings.position, area: screen.getDisplayMatching(win.getBounds()).workArea };
    save();
  });
  win.on('closed', () => app.quit()); // Alt+F4 sur le panneau : sinon l'overlay continuait sans fenêtre, en erreur à chaque copie
  win.once('ready-to-show', () => { place(); win.showInactive(); }); // au lancement : le mode d'emploi, sans voler le focus
  app.on('second-instance', () => { place(); win.showInactive(); checkUpdate(); }); // relancer l'overlay réaffiche le panneau

  let capturing = false;
  const sendHotkey = () => win.webContents.send('hotkey', hotkeyLabel(hotkey));
  // « Changer » puis panneau quitté sans choisir : annulé, sinon la prochaine touche tapée en jeu devenait la touche de copie
  const stopCapture = () => { if (capturing) { capturing = false; sendHotkey(); } };
  win.webContents.on('did-finish-load', sendHotkey);

  // Prix poe.ninja : au lancement puis toutes les heures ; sans connexion, le panneau affiche les chances sans les prix.
  let prices: Awaited<ReturnType<typeof fetchPrices>> | null = null;
  let names = new Map<string, string>(); // noms lisibles à l'écran qui ont un prix
  // Ce que poe.ninja ne cote pas (matériaux de forge, sceaux…) : image et annonces du site d'échange, si le joueur l'a activé. Le prix d'un objet
  // n'est demandé que s'il est vu à l'écran, un à la fois, dans les limites du site, puis gardé 2 h.
  const tradeIds = new Map<string, string>(), asks = new Map<string, { at: number; asked: Asked | null }>();
  const seenMissing = new Set<string>(), ASK_AGAIN = 2 * 3600_000;
  let stock: Awaited<ReturnType<typeof tradeStatic>> | null = null, asking = false;
  const addMissing = async (p: NonNullable<typeof prices>) => {
    if (!settings.market) return;
    try { stock ??= await tradeStatic(); } catch (e) { return console.error((e as Error).message); }
    for (const [name, { id, image }] of stock) {
      if (p.items[name] || p.images[name]) continue;
      p.images[name] = image;
      tradeIds.set(name, id);
      const known = asks.get(name)?.asked;
      if (known) p.items[name] = { div: known.low, volume: 0 }; // volume 0 : « ? », un prix demandé n'est pas un prix de vente
    }
  };
  const askMissing = async () => {
    const p = prices, name = [...seenMissing].find((n) => tradeIds.has(n) && Date.now() - (asks.get(n)?.at ?? 0) > ASK_AGAIN);
    if (!p || !name || asking || !settings.market || !inGame || !exchangeReady()) return;
    asking = true;
    try {
      const asked = await searchExchange(tradeIds.get(name)!, p.league, (c) => (c === 'divine' ? 1 : c === 'exalted' ? 1 / p.exPerDiv : 0));
      asks.set(name, { at: Date.now(), asked });
      if (asked && prices) prices.items[name] = { div: asked.low, volume: 0 };
      seenMissing.delete(name);
    } catch (e) { console.error((e as Error).message); asks.set(name, { at: Date.now() - ASK_AGAIN + 60_000, asked: asks.get(name)?.asked ?? null }); } // nouvel essai dans une minute
    asking = false;
  };
  setInterval(() => void askMissing(), 11_000); // le site accepte 30 demandes en 5 minutes
  // Équipements déjà cherchés : leur prix revient à côté de leur nom dès que l'info-bulle s'affiche (utile à la manette, où la souris est ailleurs).
  const rares = new Map<string, { id: string; text: string; price: { div: number; volume: number } }>(), titles = new Map<string, string>();
  const sendPrices = () => prices && win.webContents.send('prices', prices);
  const refreshPrices = (): Promise<void> => fetchPrices().then(async (p) => { await addMissing(p); prices = p; names = pricedNames(p, lang); for (const [k, r] of rares) { names.set(k, r.id); p.items[r.id] = r.price; } markets.clear(); sendPrices(); return 60; }, (e) => { console.error(e.message); return 1; }) // sans connexion : nouvel essai dans une minute
    .then((minutes) => void setTimeout(refreshPrices, minutes * 60_000));
  win.webContents.on('did-finish-load', sendPrices);
  void refreshPrices();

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

  // Mise à jour automatique (electron-updater, décision du joueur le 14/12/2026) : la dernière version des Releases GitHub du dépôt public
  // (latest.yml, sans clé), téléchargée en arrière-plan, installée à la fermeture de l'overlay ou tout de suite par « Installer ».
  // Seulement l'overlay installé (pas en développement). Au lancement puis toutes les heures.
  const { autoUpdater } = electronUpdater; // module CommonJS : lu par sa valeur par défaut en ESM (doc d'electron-builder)
  let ready: string | null = null; // version téléchargée, prête à installer
  let web: ReturnType<typeof githubRelease> = null; // secours si le téléchargement échoue : la page de la version, ouverte dans le navigateur
  const checkUpdate = () => {
    if (ready) win.webContents.send('update', ready, false);
    else if (web) win.webContents.send('update', web.version, true);
  };
  autoUpdater.on('update-downloaded', (info) => { ready = info.version; checkUpdate(); });
  // Échec (réseau, fichier absent de la version) : on se rabat sur la page GitHub, un fichier public lu, rien n'est envoyé.
  autoUpdater.on('error', (e) => {
    console.error(e.message);
    void fetch(`https://api.github.com/repos/${REPO}/releases/latest`).then((r) => (r.ok ? r.json() : null))
      .then((j) => { web = githubRelease(j, app.getVersion()); checkUpdate(); }, (err) => console.error(err.message));
  });
  const checkGithub = () => { if (app.isPackaged) autoUpdater.checkForUpdates().then((r) => r?.downloadPromise).catch(() => {}); }; // vérification ou téléchargement raté : passe aussi par 'error'
  checkGithub();
  setInterval(checkGithub, 60 * 60 * 1000);
  win.webContents.on('did-finish-load', checkUpdate);
  // Installateur NSIS « un clic », en silence, puis l'overlay relancé ; sinon la page de la version dans le navigateur.
  ipcMain.on('install-update', () => {
    if (ready) autoUpdater.quitAndInstall(true, true);
    else if (web) void shell.openExternal(web.url);
  });

  // Prix au survol (décision du joueur, 22/12/2026) : quand le jeu est au premier plan et que la souris s'arrête, l'overlay lit l'écran
  // et pose le prix sur les objets reconnus à leur image, et à côté des noms qu'il connaît (info-bulle, liste d'Expédition). Aucun clic.
  let hoverError = '';
  let pressed: { x: number; y: number; id: number; t: number } | null = null; // dernier appui, tant que l'objet copié n'est pas arrivé
  let copiedAt: { x: number; y: number; id: number } | null = null; // où était la souris quand la touche a copié l'objet
  const priceText = (t: PriceTag) => `${priceLabel(t.div, prices!.exPerDiv)}${t.unsure ? ' ?' : ''}`;
  // « 2 à 3 ex » : l'unité une seule fois, pour tenir sur la case
  const span = (a: string, b: string) => `${a.replace(/ (ex|div)$/, (u) => (b.includes(u) ? '' : u))} à ${b}`;
  const tags = tagWindow(priceText);
  let reader: ReturnType<typeof startScreenReader> | null = null;
  let shown = false; // des étiquettes sont affichées
  let scanned: PriceTag[] = [], fresh: PriceTag[] = [], pinned: PriceTag | null = null; // pinned : prix d'un équipement copié avec la touche, posé là où est la souris
  const draw = () => {
    const all = pinned ? [...scanned, pinned] : scanned;
    if (!all.length && !shown) return;
    shown = all.length > 0;
    tags.show(all).catch((e) => console.error(e.message));
  };
  const hideTags = () => { scanned = []; fresh = []; pinned = null; draw(); };
  // objets passés à la touche : leur prix reste affiché tant qu'on les voit (screenread.ts les retient par leur image)
  const kept = new Map<number, PriceTag>();
  let keptId = 0;
  // images des objets cotés, à la taille des cases de cet écran ; refaites si la liste ou l'écran change
  type Models = { file: string; cell: number; names: IconName[]; big?: string; uniques: BigIcon[] } | null;
  let models: Models = null, iconKey = '';
  let iconsFor: { prices: unknown; cell: number } | null = null, retryIcons = 0;
  let building = false; // une préparation à la fois : deux écriraient les mêmes fichiers
  const prepareIcons = (cell: number) => {
    if (building || (iconsFor?.prices === prices && iconsFor?.cell === cell) || Date.now() < retryIcons) return;
    iconsFor = { prices, cell };
    const key = iconsKey(prices!, cell);
    if (key === iconKey) return;
    building = true;
    const dir = join(app.getPath('userData'), 'icones'), p = prices!, missing: string[] = [];
    // les images d'avant servent jusqu'à ce que les nouvelles soient prêtes : écrites dans l'autre fichier, sinon leurs numéros ne correspondraient plus
    const spare = (name: string, used?: string) => { const [a, b] = ['', '-b'].map((x) => join(dir, `${name}${x}.bin`)); return used === a ? b! : a!; };
    const file = spare(`modeles-${cell}`, models?.file), big = spare('uniques', models?.big), miss = (url: string) => missing.push(url);
    buildIcons(p, cell, dir, file, tags.pixels, miss).then(async (names) => {
      models = { file, cell, names, big: models?.big, uniques: models?.uniques ?? [] };
      const uniques = await buildBigIcons(p, dir, big, tags.pixels, miss);
      if (uniques.length) models = { file, cell, names, big, uniques };
      iconKey = missing.length ? '' : key; // il en manque : nouvel essai à la prochaine liste de prix, dans l'heure
      if (missing.length) console.error(`${missing.length} images d'objets pas téléchargées`);
    }).catch((e) => { // sans connexion, par exemple : nouvel essai dans une minute
      console.error(e.message);
      iconsFor = null;
      retryIcons = Date.now() + 60_000;
    }).finally(() => { building = false; });
  };
  let askedModels: Models = null;
  // Équipement magique, rare ou commun dont l'info-bulle est à l'écran (demande du joueur, 23/12/2026) : cherché sur le site d'échange,
  // sans touche, si les annonces sont activées. Vu une fois, puis relu seul et en grand ; cherché dès que tous ses mods sont reconnus, sinon quand deux lectures en grand disent pareil.
  const readTip = tooltipReader(data, lang);
  // Prix trouvés, gardés d'un lancement à l'autre : un objet déjà vu a le sien tout de suite, refait après 30 minutes sans l'enlever de l'écran.
  type Tip = { key: string; text: string; note?: string; at: number };
  const tipsFile = join(app.getPath('userData'), 'prix-lus.json'), tips = new Map<string, Tip>();
  try { for (const [k, t] of JSON.parse(readFileSync(tipsFile, 'utf8')) as [string, Tip][]) if (typeof t?.text === 'string' && Date.now() - t.at < 12 * 3600_000) tips.set(k, t); } catch { /* premier lancement */ }
  // À chercher : le dernier objet regardé d'abord. Ceux d'avant suivent dès que le site le permet, même s'ils ne sont plus à l'écran.
  const queue = new Map<string, { key: string; query: Parameters<typeof searchMarket>[0] }>();
  let tipKey = '', searching = '', pumping = false, tipSpot: ReturnType<typeof readTip.spot> = null;
  const tipWait = () => marketWait(20); // F2 et F3 gardent quelques demandes
  const pump = async () => {
    if (pumping) return;
    pumping = true;
    while (queue.size && settings.market && prices) {
      const wait = tipWait();
      if (wait > 0) { await new Promise((r) => setTimeout(r, Math.min(wait, 1000))); continue; }
      const [id, w] = [...queue].at(-1)!, p = prices;
      queue.delete(id);
      searching = w.key;
      try {
        const r = await findSimilar(w.query, (q, min) => marketFor(q, p.league, min));
        const price = typicalPrice(valuesOf(r, p)), few = r.offers.length < 3 ? `${r.offers.length} annonce${r.offers.length > 1 ? 's' : ''}` : undefined;
        tips.set(id, { key: w.key, at: Date.now(), ...(price === null ? { text: 'aucune annonce' } : { text: `≈ ${priceText({ name: '', count: 1, div: price, unsure: true, best: false, line: { t: '', x: 0, y: 0, w: 1, h: 1 } })}`, note: r.loose ? 'à peu près' : few }) });
        if (queue.get(id)?.key === w.key) queue.delete(id); // redemandé entre-temps
        writeWhole(tipsFile, JSON.stringify([...tips].filter(([, t]) => Date.now() - t.at < 12 * 3600_000)));
      } catch (e) {
        console.error((e as Error).message);
        if (marketWait()) queue.set(id, w); // le site a dit d'attendre : on reprend après
        else tips.set(id, { key: w.key, text: 'site muet', at: Date.now() - 29 * 60_000 }); // nouvel essai dans une minute
      }
      searching = '';
      asked = 0;
    }
    pumping = false;
  };
  const tipTag = (lines: ScreenLine[], zoomed: ScreenLine[] | null | undefined, h: number): PriceTag | null => {
    const was = tipSpot, before = tipKey;
    tipKey = '';
    const spot = tipSpot = settings.market && prices ? readTip.spot(lines, h) : null;
    if (!spot) return null;
    if (!zoomed) asked = 0; // relire en grand tout de suite
    const tip = zoomed && was && Math.abs(spot.zone[0]! - was.zone[0]!) < 30 && Math.abs(spot.zone[1]! - was.zone[1]!) < 30 ? readTip.read(zoomed, h) : null;
    const id = spot.id ?? tip?.key, had = id ? tips.get(id) : undefined, age = had ? Date.now() - had.at : 0;
    const tag = (text: string, note?: string): PriceTag => ({ name: `lu:${id}`, count: 1, div: 0, unsure: true, best: false, line: spot.title, text, note });
    const old = had && tag(had.text, [had.note, age > 3600_000 ? `il y a ${Math.floor(age / 3600_000)} h` : ''].filter(Boolean).join(' · '));
    if (!tip || !id) return old ?? null;
    tipKey = tip.key;
    if (tip.known * 3 < tip.mods * 2) return old ?? tag('mods mal lus'); // moins de 2 mods sur 3 : un prix serait trompeur
    const all = tip.known === tip.mods;
    if (had && age < 30 * 60_000 && (had.key === tip.key || !all)) return old!;
    if (!all && before !== tip.key) asked = 0; // tout n'est pas reconnu : une lecture de contrôle
    else if (searching !== tip.key) {
      queue.delete(id);
      queue.set(id, { key: tip.key, query: tip.query as Parameters<typeof searchMarket>[0] });
      if (queue.size > 15) queue.delete(queue.keys().next().value!);
      void pump();
    }
    const wait = tipWait();
    if (had?.key === tip.key) return old!;
    return tag('recherche…', wait > 10_000 ? `le site fait attendre ${wait > 90_000 ? `${Math.ceil(wait / 60_000)} min` : `${Math.ceil(wait / 1000)} s`}` : undefined); // objet modifié (orbe) : son ancien prix ne vaut plus
  };
  // cases recouvertes depuis le début de la lecture en cours : elle les montre encore, leur prix ne doit pas revenir
  let covered: { x: number; y: number; at: number }[] = [];
  const isCovered = (t: PriceTag, since: number) => !!t.onItem && covered.some((c) => c.at >= since && Math.abs(c.x - t.line.x) < 3 && Math.abs(c.y - t.line.y) < 3);
  let mouse = { x: 0, y: 0 }, read = { x: 0, y: 0 }, asked = 0, askedHeight = 1440, readAt = 0, inGame = false, inMenu = false;
  const watchScreen = async () => {
    const off = settings.hover === false || !!hoverError;
    if (!prices || (off && !pinned)) return hideTags();
    const front = await foregroundWindow();
    inGame = front.title === GAME_TITLE;
    if (!inGame) return hideTags();
    const p = screen.dipToScreenPoint(screen.getCursorScreenPoint());
    const display = screen.getDisplayNearestPoint(screen.screenToDipPoint(front)); // l'écran du jeu, même si la souris est ailleurs (manette)
    const away = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id !== display.id; // souris sur un autre écran : ses mouvements ne comptent pas
    const still = away || Math.hypot(p.x - mouse.x, p.y - mouse.y) < 8;
    mouse = p;
    if (pinned && Math.hypot(p.x - pinned.line.x, p.y - pinned.line.y) > 60) { pinned = null; draw(); } // souris partie sur un autre objet
    if (off) { fresh = []; if (scanned.length) { scanned = []; draw(); } return; }
    const at = away ? front : p;
    prepareIcons(cellSize(display.size.height * display.scaleFactor));
    // souris en mouvement (combat) : pas de lecture, sauf pour retirer des étiquettes devenues fausses
    if (!still && !shown) return;
    // objet suivant : lecture immédiate ; même endroit : presque en continu dans un menu, toutes les 600 ms sur la carte pour ne pas charger le PC
    if (Date.now() - asked < (inMenu ? 350 : 600) && (!still || away || Math.hypot(p.x - read.x, p.y - read.y) < 20)) return;
    if (reader?.dead() && Date.now() - asked > 30_000) reader = null; // lecteur arrêté : relancé
    reader ??= startScreenReader((lines, seen) => {
      if (!inGame || !prices || settings.hover === false) return hideTags();
      inMenu = menuOpen(lines, seen.icons.length + seen.uniques.length, askedHeight, seen.top);
      if (!inMenu) return hideTags(); // sur la carte : rien
      const b = win.isVisible() ? screen.dipToScreenRect(win, win.getBounds()) : null; // pas les noms écrits dans notre propre panneau
      const m = askedModels; // ceux de cette lecture : la liste a pu changer depuis
      const h = askedHeight, cell = cellSize(h); // l'échelle vient de l'écran, même si les images sont encore celles d'un autre
      const objects = m ? iconTags([
        ...seen.icons.flatMap(([n, x, y, bars, side, ...alt]) => {
          let name = iconName(m.names[n!], bars!);
          if (name && /^Uncut \w+ Gem$/.test(name)) { const level = gemLevel(x!, y!, lines, cell); name = level === null ? null : `${name} (Level ${level})`; }
          return name ? [{ name, x: x!, y: y!, w: side, h: side, alt: alt.flatMap((k) => iconName(m.names[k], bars!) ?? []) }] : [];
        }),
        ...seen.uniques.flatMap(([n, x, y, w, h]) => { const u = m.uniques[n]; return u?.name ? [{ name: u.name, x, y, w, h, unsure: u.unsure }] : []; }),
      ], cell, prices, (n) => seenMissing.add(n)) : [];
      const all = [...objects, ...seen.pins.flatMap((id) => (kept.has(id) && !(pinned && kept.get(id)!.line.x === pinned.line.x && kept.get(id)!.line.y === pinned.line.y) ? [kept.get(id)!] : [])), ...priceTags(lines.filter((l) => !b || l.x + l.w < b.x || l.x > b.x + b.width || l.y + l.h < b.y || l.y > b.y + b.height), names, prices, cell, (n) => seenMissing.add(n))].map((t) => {
        if (t.name.startsWith('rare:')) return { ...t, text: rares.get(t.name.slice(5))?.text, unsure: false };
        if (t.high) return { ...t, text: span(priceText({ ...t, unsure: false }), priceText({ ...t, div: t.high })) };
        const ask = asks.get(t.name), asked = ask?.asked;
        if (ask && Date.now() - ask.at > ASK_AGAIN) seenMissing.add(t.name); // prix demandé trop vieux, objet vu : redemandé, l'ancien reste en attendant
        // demandes très écartées : la fourchette, pas un chiffre faux
        return asked && !t.text && asked.mid > asked.low * 1.5 ? { ...t, text: span(priceText({ ...t, unsure: false }), priceText({ ...t, div: asked.mid * t.count })) } : t;
      });
      const tip = tipTag(lines, seen.zone, h);
      if (tip && !all.some((t) => Math.abs(t.line.y - tip.line.y) < 50 && Math.abs(t.line.x - tip.line.x) < 300 && !t.onItem)) all.push(tip); // un prix déjà connu (F2) passe avant
      const heads = all.filter((t) => !t.onItem && t.line.t === t.line.t.toUpperCase()).map((t) => t.line); // noms en capitales : info-bulles
      if (tipSpot) heads.push(tipSpot.title);
      const next = onlyBest(uncovered(all, heads, lines, h)), s = steady(uncovered(fresh, heads, lines, h), next, lines);
      fresh = next.filter((t) => !isCovered(t, readAt));
      scanned = s.tags.filter((t) => !isCovered(t, readAt));
      covered = [];
      if (s.again) asked = 0;
      draw();
    }, () => { hoverError = 'La lecture du français n\'est pas installée dans Windows (Paramètres, Heure et langue, Langue : Français).'; sendPrefs(); }, (cells) => {
      const at = Date.now();
      covered.push(...cells.map(([x, y]) => ({ x, y, at })));
      fresh = fresh.filter((t) => !isCovered(t, at));
      scanned = scanned.filter((t) => !isCovered(t, at));
      asked = 0; // une info-bulle vient de s'ouvrir : lue tout de suite
      draw();
    });
    const using = models;
    if (reader.ask(at.x, at.y, using ? { ...using, zone: tipSpot?.zone } : undefined)) { asked = readAt = Date.now(); read = p; askedModels = using; askedHeight = display.size.height * display.scaleFactor; }
  };
  setInterval(() => void watchScreen(), 100);
  // Réserve d'annonces (collect.ts) : seulement là où le fichier existe, annonces activées, jeu fermé, et aucune autre recherche en cours.
  const reserveFile = join(app.getPath('userData'), 'reserve.jsonl');
  const collect = collector(reserveFile, () => prices?.league, async () => !!settings.market && settings.collect !== false && !marketWait(14) && !queue.size && !sales.busy && !await windowOpen(GAME_TITLE),
    (item) => readTip.read(listingLines(item), 1440), (c) => (c === 'divine' ? 1 : prices!.items[prices!.ids[c] ?? '']?.div ?? (c === 'exalted' ? 1 / prices!.exPerDiv : 0)));
  setInterval(() => void collect.tick().then(() => { if (win.isVisible()) sendPrefs(); }), 8000);
  app.on('will-quit', () => reader?.stop());

  const sendPrefs = () => win.webContents.send('prefs', { hover: settings.hover !== false, market: !!settings.market, collect: existsSync(reserveFile) ? { on: settings.collect !== false, count: collect.count() } : null, hoverError, account: settings.account ?? '' });
  win.webContents.on('did-finish-load', sendPrefs);
  ipcMain.on('pref', (_e, key: unknown, on: unknown) => {
    if ((key !== 'hover' && key !== 'market' && key !== 'collect') || typeof on !== 'boolean') return;
    settings[key] = on;
    save();
    if (key === 'market' && !on) queue.clear(); // sinon ces recherches jamais faites bloqueraient la réserve
    sendPrefs();
    if (key === 'market' && on && prices) { const p = { ...prices }; void addMissing(p).then(() => { prices = p; names = pricedNames(p, lang); for (const [k, r] of rares) names.set(k, r.id); }); }
  });
  const markets = new Map<string, { r: Market; at: number }>(); // un objet recopié dans la demi-heure ne refait pas la recherche
  const marketFor = async (query: Parameters<typeof searchMarket>[0], league: string, min?: number) => {
    const key = JSON.stringify([query, min]);
    const had = markets.get(key);
    if (had && Date.now() - had.at < 30 * 60_000) return had.r;
    const r = await searchMarket(query, league, min, settings.account);
    markets.set(key, { r, at: Date.now() });
    return r;
  };
  /** Prix des annonces en divines, du moins cher au plus cher. */
  const valuesOf = (r: Market, p: NonNullable<typeof prices>) => r.offers.flatMap((o) => {
    const unit = o.currency === 'divine' ? 1 : p.items[p.ids[o.currency] ?? '']?.div ?? (o.currency === 'exalted' ? 1 / p.exPerDiv : 0);
    return unit ? [o.amount * unit] : [];
  }).sort((a, b) => a - b);
  /** Du moins cher au prix du milieu des 10 premières annonces ; null : aucune annonce lisible. */
  const rangeOf = (r: Market, p: NonNullable<typeof prices>) => {
    const values = valuesOf(r, p);
    if (!values.length) return null;
    const tag: PriceTag = { name: '', count: 1, div: values[0]!, unsure: false, best: true, onItem: true, line: { t: '', x: 0, y: 0, w: 1, h: 1 } };
    const low = priceText(tag), middle = priceText({ ...tag, div: values[values.length >> 1]! });
    return { tag, text: `${low === middle ? `≈ ${low}` : `${low} à ${middle}`}${r.mods ? ` · ${r.min}/${r.mods} mods` : ''}` };
  };
  /** Retenu pour l'info-bulle de ce rare. */
  const keepRare = (title: string, text: string, div: number) => {
    const rare = { id: `rare:${title}`, text, price: { div, volume: 1 } };
    rares.set(title, rare);
    names.set(title, rare.id);
    if (prices) prices.items[rare.id] = rare.price; // la liste en cours : elle a pu être remplacée pendant la recherche
  };

  // Prix de tous les objets que le joueur a mis en vente (sa demande, 23/12/2026) : un appui, son nom de compte (écrit par lui dans Réglages)
  // envoyé au site d'échange officiel, puis une recherche par objet au rythme permis par le site. Rien n'est envoyé au jeu.
  let sales: { busy: boolean; wait?: number; error?: string; total: number; list: { name: string; base: string; tab: string; x: number; y: number; asked: { amount: number; currency: string } | null; text?: string | null }[] } = { busy: false, total: 0, list: [] };
  const sendSales = () => win.webContents.send('sales', sales);
  win.webContents.on('did-finish-load', sendSales);
  const priceSales = async () => {
    const account = settings.account, league = prices?.league;
    if (sales.busy) return;
    const stop = () => !settings.market || settings.account !== account;
    const pause = async () => { for (let ms = marketWait(); ms > 0; ms = marketWait()) { sales.wait = Date.now() + ms; sendSales(); await new Promise((r) => setTimeout(r, ms + 200)); } sales.wait = undefined; };
    if (!settings.market || !account || !league) { sales = { ...sales, error: !settings.market ? 'active d\'abord les annonces dans Réglages' : !account ? 'écris d\'abord ton nom de compte dans Réglages' : 'prix poe.ninja pas encore lus' }; return sendSales(); }
    sales = { busy: true, total: 0, list: [] };
    sendSales();
    try {
      const found = await accountSales(account, league, pause);
      const list: typeof sales.list = stop() ? [] : found.sales.map(({ query: _q, rare: _r, ...s }) => s); // gardée ici : effacer son compte remplace sales
      if (!stop()) sales = { busy: true, total: found.total, list };
      sendSales();
      const error = await eachItem(found.sales, stop, async (s, k) => {
        const cached = markets.has(JSON.stringify([s.query, undefined]));
        const range = rangeOf(await patient(pause, () => marketFor(s.query, league)), prices!);
        if (stop()) return;
        list[k]!.text = range?.text ?? null;
        if (range && s.rare) keepRare(titleKey(s.name, s.base), range.text, range.tag.div);
        sendSales();
        if (!cached) await new Promise((r) => setTimeout(r, found.sales.length > 12 ? 12_000 : 3000)); // garde quelques recherches pour F2
      }, (_s, k) => { list[k]!.text = 'recherche ratée'; sendSales(); });
      if (error && !stop()) sales.error = error;
    } catch (e) { sales.error = (e as Error).message; }
    sales.busy = false;
    sendSales();
  };
  ipcMain.on('price-sales', () => void priceSales());
  ipcMain.on('account', (_e, name: unknown) => {
    const v = typeof name === 'string' ? name.trim() : '';
    if (v && !isAccount(v)) return sendPrefs();
    const changed = settings.account !== (v || undefined);
    settings.account = v || undefined;
    if (changed) sales = { busy: sales.busy, total: 0, list: [] };
    save();
    markets.clear();
    sendPrefs();
    sendSales();
  });
  ipcMain.handle('market', async (_e, query: Parameters<typeof searchMarket>[0], min?: number) => {
    if (!settings.market || !prices) return { error: 'Annonces désactivées, ou ligue pas encore lue sur poe.ninja.' };
    const was = copiedAt;
    copiedAt = null;
    // souris sur un autre écran que le jeu (manette) : elle ne montre pas l'objet, le prix n'est mis qu'à côté du nom
    const at = was && screen.getDisplayNearestPoint(screen.screenToDipPoint(was)).id === screen.getDisplayNearestPoint(screen.screenToDipPoint(await foregroundWindow())).id ? was : null;
    try {
      const p = prices, r = await marketFor(query, p.league, min), range = rangeOf(r, p);
      if (range) { // posé sur l'équipement et retenu pour son info-bulle
        const { text } = range, tag = { ...range.tag, line: { ...range.tag.line, x: at?.x ?? 0, y: at?.y ?? 0 } };
        const title = titles.get(JSON.stringify(query));
        if (title) keepRare(title, text, tag.div);
        if (at) {
          pinned = { ...tag, text };
          kept.set(at.id, { ...pinned, best: false });
          draw();
        }
      }
      return r;
    } catch (e) { return { error: (e as Error).message }; }
  });

  ipcMain.on('hide', () => win.hide());
  win.on('hide', stopCapture);
  win.on('blur', stopCapture);
  ipcMain.on('quit', () => app.quit());
  ipcMain.on('capture-hotkey', () => { capturing = true; });
  // Longs calculs par tranches de 15 ms : F2, les prix au survol et le panneau continuent de répondre. undefined : plus demandé.
  async function inSlices<T>(work: Generator<void, T>, wanted: () => boolean): Promise<T | undefined> {
    for (;;) {
      for (const end = performance.now() + 15; performance.now() < end;) { const r = work.next(); if (r.done) return r.value; }
      await new Promise((r) => setImmediate(r));
      if (!wanted()) return undefined;
    }
  }
  let simAsk = 0, planAsk = 0;
  ipcMain.handle('simulate', async (_e, item: Item, steps: Step[]) => {
    const ask = ++simAsk;
    try {
      const r = await inSlices(playSuite(data, item, steps, 10_000), () => ask === simAsk);
      if (!r) return { error: 'remplacé par un calcul plus récent' };
      const ids = new Set<string>();
      for (const x of r.results) for (const id of x.item.modIds) ids.add(id);
      // le panneau ne lit que les mods de chaque objet et leurs paliers : jusqu'à 170 000 objets, envoyés allégés
      return { ...r, results: r.results.map((x) => ({ item: { modIds: x.item.modIds, ilvl: x.item.ilvl, levels: x.item.levels, floors: x.item.floors, essencePaliers: x.item.essencePaliers }, p: x.p })), mods: modInfo(ids) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  });
  // Enchaînements de deux étapes pour les mods voulus (textes avec « # », comme le panneau) ; « all » : tous les mods voulus.
  ipcMain.handle('plan', async (_e, item: Item, wanted: string[], all: boolean, max: number) => {
    const ask = ++planAsk;
    try {
      // toutes les paires : le panneau les classe aussi par coût, la moins chère peut être loin derrière en chance
      const pairs = await inSlices(pairSearch(data, item, wanted, { all, key: keyOf, top: Infinity, max }), () => ask === planAsk);
      return pairs ? { pairs } : { error: 'remplacé par une recherche plus récente' };
    } catch (e) {
      return { error: (e as Error).message };
    }
  });

  // Onglets Chercher et Théorie (docs/superpowers/specs/2026-12-24-recherche-et-theorie-design.md) : tout est sur ce PC, lu à la première demande.
  let game: ReturnType<typeof makeGame> | undefined;
  const theGame = () => (game ??= makeGame(loadGame(PATCH), loadTree(PATCH)));
  ipcMain.handle('game-search', (_e, query: string, kind: string) => theGame().search(query, kind));
  ipcMain.handle('game-entry', (_e, i: number) => theGame().card(i));
  ipcMain.handle('game-idea', (_e, opt: IdeaOpt) => theGame().idea(opt));
  ipcMain.handle('game-ask', (_e, q: unknown) => theGame().ask(String(q).slice(0, 300)));
  ipcMain.handle('game-partners', (_e, i: number) => theGame().partners(i));
  ipcMain.handle('game-find', (_e, name: string) => theGame().find(name));

  // Suivi de build (docs/superpowers/specs/2026-11-24-suivi-de-build-design.md) : builds gardés sur ce PC (code PoB brut,
  // relu à chaque lancement), et leurs fichiers .build dans le dossier du planificateur du jeu (Documents, peut-être sur OneDrive).
  const buildsFile = join(app.getPath('userData'), 'builds.json');
  // fileStages : étape choisie pour chaque fichier .build d'un site (clé « file:<nom> »), ces fichiers n'étant pas gardés ici.
  let stored: Builds = { builds: [] };
  try { stored = cleanBuilds(JSON.parse(readFileSync(buildsFile, 'utf8'))); } catch { /* aucun build encore */ }
  const saveBuilds = () => writeWhole(buildsFile, JSON.stringify(stored));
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
      title: st.title, passives: st.passives.length, attributes: attributeCounts(st), unknownPassives: st.unknownPassives, otherTree: st.tree !== PATCH.split('.', 2).join('.') ? st.tree : undefined, skills: st.skills,
      items: st.items.map((i) => ({
        slot: i.slot, rarity: i.rarity,
        name: i.rarity === 'unique' ? lang.uniques?.[i.name] ?? i.name : i.name === i.base ? fr(i.name) : i.name,
        base: i.base && fr(i.base), note: i.note, lines: itemLines(i, lang), ...iconOf(i, icons),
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
    const files = stageFiles(s, bd, lang);
    showBuilds({ open: s.key, message: writeFiles(files, writtenFor(s.name, settings.buildFiles ?? {}).filter((f) => !(f in files))) });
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
  // Idées de synergie pour le build suivi, à l'étape choisie (onglet Théorie).
  ipcMain.handle('game-build', (_e, opt: BuildAsk) => {
    const b = allBuilds().list.find((x) => x.key === stored.current), stage = b && (b.build.stages[b.stage] ?? b.build.stages[0]);
    return stage ? theGame().buildIdea(b.name, b.build, stage, bd, lang, opt) : null;
  });
  // Ce qui met le build suivi en danger, et les solutions.
  ipcMain.handle('game-survival', (_e, opt: { topic?: Topic; start?: number }) => {
    const b = allBuilds().list.find((x) => x.key === stored.current), stage = b && (b.build.stages[b.stage] ?? b.build.stages[0]);
    return stage ? theGame().survival(b.name, b.build, stage, bd, lang, opt ?? {}) : null;
  });
  // Les dégâts du build suivi, par le vrai moteur de Path of Building (src/main/damage.ts), et ce qui les augmenterait. Gardés tant que l'overlay tourne.
  const damage = makeDamage(), boosts = new Map<string, BoostView>();
  app.on('will-quit', () => damage.stop()); // luajit.exe encore ouvert bloquerait une mise à jour
  let boosting = '';
  const engineBuild = () => {
    const s = stored.builds.find((x) => x.key === stored.current), b = s && allBuilds().list.find((x) => x.key === s.key), stage = b && (b.build.stages[b.stage] ?? b.build.stages[0]);
    return stage ? { s, b, stage, key: `${s.key}|${stage.title}|${s.code.length}` } : null;
  };
  ipcMain.handle('game-damage', async () => {
    const x = engineBuild();
    if (!x) return stored.current?.startsWith('file:') ? { error: 'Un fichier .build ne donne pas les vraies valeurs des objets : les dégâts ne peuvent pas être calculés. Importe le build par code ou lien Path of Building.' } : null;
    try {
      if (boosting && !boosting.startsWith(`${x.key}|`)) damage.cancel();
      const load = await damage.load(x.key, decodePob(x.s.code), x.stage.sets ?? {});
      return load.groups.length ? theGame().damage(x.key, x.b.name, x.stage, load) : { error: 'Path of Building ne sait calculer les dégâts d’aucune compétence de cette étape.' };
    } catch (e) { return { error: `Dégâts non calculés : ${(e as Error).message}` }; }
  });
  ipcMain.handle('game-boost', async (_e, group: unknown, goal: Goal = 'damage') => {
    const x = engineBuild();
    if (!x || !Number.isInteger(group) || !['damage', 'survive', 'plan'].includes(goal)) return null;
    const id = `${x.key}|${goal}|${group as number}`, known = boosts.get(id);
    if (known) return known;
    try {
      // une autre compétence choisie : le calcul en cours ne sert plus
      if (boosting && boosting !== id) damage.cancel();
      if (boosting === id) return null;
      boosting = id;
      await damage.load(x.key, decodePob(x.s.code), x.stage.sets ?? {});
      const parts: EnginePart[] = [], steps: EngineStep[] = [], view = (left: number): BoostView => ({ key: x.key, group: group as number, goal, left, ...theGame().boost(x.b.build, x.stage, bd, lang, parts, goal === 'plan' ? steps : undefined) });
      if (goal === 'plan') await damage.plan(group as number, (s) => { steps.push(s); win.webContents.send('boost', view(1)); });
      else await damage.solve(group as number, goal, (p) => { parts.push(p); win.webContents.send('boost', view((goal === 'survive' ? 5 : 6) - parts.length)); });
      boosts.set(id, view(0));
      return boosts.get(id)!;
    } catch (e) { return boosting === id ? { error: `Solutions non calculées : ${(e as Error).message}` } : null; } finally { if (boosting === id) boosting = ''; }
  });
  // L'objet copié face à celui du build suivi, au même emplacement.
  ipcMain.handle('game-versus', (_e, c: Copied) => {
    const b = allBuilds().list.find((x) => x.key === stored.current), stage = b && (b.build.stages[b.stage] ?? b.build.stages[0]);
    return stage ? theGame().versus(b.name, b.build, stage, bd, lang, c) : null;
  });
  ipcMain.on('build-delete', (_e, key: unknown) => {
    const s = stored.builds.find((b) => b.key === key);
    if (!s) return;
    const files = writtenFor(s.name, settings.buildFiles ?? {});
    stored.builds = stored.builds.filter((b) => b !== s);
    if (stored.current === s.key) stored.current = stored.builds.at(-1)?.key;
    saveBuilds();
    sendBuilds({ message: writeFiles({}, files) });
  });
  // Mods que le build suivi vise pour ce type d'objet (« Boots ») : l'objet rare de l'étape choisie, s'il y en a un.
  ipcMain.handle('build-wanted', (_e, itemClass: unknown) => {
    if (typeof itemClass !== 'string') return null;
    const { list } = allBuilds();
    const s = list.find((b) => b.key === stored.current) ?? list.at(-1); // le même que celui de l'onglet Build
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
  let last = await clipboard.readText().catch(() => ''); // ce qui était copié avant le lancement ne s'affiche pas
  setInterval(async () => {
    const text = await clipboard.readText().catch(() => last); // presse-papiers tenu par un autre programme : relu au tour suivant
    if (text === last) return;
    last = text;
    const found = readClipboardBuild(text);
    if (found) return void importFrom(found);
    if (!/^Rareté\s*:/m.test(text)) return; // pas un objet PoE2 (client français)
    const v = view(text);
    copiedAt = pressed && 'trade' in v && Date.now() - pressed.t < 2000 ? pressed : null; // une orbe, ou une copie faite sans la touche : pas de prix d'équipement à poser là
    pressed = null;
    if ('item' in v && v.item?.rarity === 'rare') { // magique : son nom n'est pas unique
      const lines = text.split(/\r?\n/).map((l) => l.trim()), r = lines.findIndex((l) => /^Rareté\s*:/.test(l));
      titles.set(JSON.stringify(v.trade), titleKey(lines[r + 1]!, lines[r + 2]!));
    }
    win.webContents.send('item', v);
    checkUpdate();
    place();
    win.showInactive();
  }, 300);

  // ESSAI lecture d'écran (copie de développement lancée avec OVERLAY_ECRAN=1 seulement, voir screenread.ts)
  if (process.env.OVERLAY_ECRAN === '1') {
    let last = '';
    const trial = startScreenReader((lines) => {
      const t = readTooltip(lines.map((l) => l.t), data, lang);
      const key = t ? t.base + t.rows.map((r) => r.text).join('|') : '';
      if (!t || key === last) return;
      last = key;
      win.webContents.send('ecran', t);
      place();
      win.showInactive();
    });
    setInterval(async () => {
      if ((await foregroundTitle()) !== GAME_TITLE) return;
      const p = screen.dipToScreenPoint(screen.getCursorScreenPoint());
      trial.ask(p.x, p.y);
    }, 400);
  }

  async function copyHovered() {
    if ((await foregroundTitle()) !== GAME_TITLE) return; // hors du jeu, la touche ne fait rien
    await clipboard.writeText('');
    last = ''; // le même objet recopié s'affichera de nouveau
    pressed = { ...screen.dipToScreenPoint(screen.getCursorScreenPoint()), id: ++keptId, t: Date.now() };
    if (settings.hover !== false) reader?.remember(pressed.id, pressed.x, pressed.y);
    uIOhook.keyTap(UiohookKey.C, [UiohookKey.Ctrl, UiohookKey.Alt]);
  }

  const presses = onePerPress();
  const onPress = (id: string) => {
    if (!presses.press(id)) return;
    if (!capturing) return void (id === hotkey ? copyHovered() : id === SALES_KEY && settings.account && settings.market && foregroundTitle().then((t) => { if (t === GAME_TITLE) void priceSales(); }));
    if (!usableHotkey(id)) return;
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
