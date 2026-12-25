<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue';
import { chanceOf, checkedStep, fractureChances, maxPerSide as sideLimit, modChances, modWeight, palierChance, tierShares, type Desecration, type DesecrationOmen, type EssenceUse, type Flux, type Omen, type Orb, type OrbUse, type Result, type Step, type Strength } from '../../engine/orbs.ts';
import { fillRanges, rangesOf, type ParsedItem, type Rolled, type Stack, type UniqueItem } from '../../engine/parseItem.ts';
import { itemCost, priceLabel, stepsCost, type Prices } from '../../engine/prices.ts';
import { TRADE_URL } from '../../engine/trade.ts';
import type { Item, Tier } from '../../engine/types.ts';
import { higherChance, vaalRange, type VaalOutcome } from '../../engine/vaal.ts';
import type { Market } from '../../main/market.ts';
import BuildTab from './BuildTab.vue';
import SearchTab from './SearchTab.vue';
import TheoryTab from './TheoryTab.vue';
import VersusCard from './VersusCard.vue';
import type { Copied } from '../../engine/copied.ts';
import type { Versus } from '../../main/game.ts';

// label : texte avec « # » (clé des mods voulus) ; shown : avec les plages de tous les paliers ; all : ces plages ; unknown : poids inconnu (D5)
type ModInfo = { label: string; shown: string; all: number[][]; side: 'prefix' | 'suffix'; tiers?: Tier[]; unknown?: boolean; estimated?: boolean };
type Outcomes = { kind: VaalOutcome; p: number }[];
// Orbe Vaal (null : objet déjà corrompu ou bloqué) : résultats et enchantements possibles
type Vaal = { outcomes: Outcomes; enchants: { label: string }[] } | null;
type View =
  | { error: string }
  | { unique: UniqueItem; vaal: Vaal; trade: object; copied?: Copied }
  | {
    item: ParsedItem; copied?: Copied; itemClass: string; uses: OrbUse[]; essences: (EssenceUse & { en: string })[]; fluxes: { flux: Flux; results: Result[] }[]; mods: Record<string, ModInfo>;
    // omens : mods profanés encore possibles avec chaque omen de désécration (null : pas sur cette classe)
    desecrations: (Desecration & { omens: Record<DesecrationOmen, string[] | null> })[];
    desecrationOmens: { id: DesecrationOmen; en: string; name: string }[];
    steps: { orbs: { orb: Orb; strength: Strength; omen?: Omen }[]; essences: { name: string; omen?: Crystal; label: string }[] };
    coe: string; // lien d'import vers Craft of Exile
    trade: object; // recherche à pré-remplir sur le site d'échange
    unknown: string[]; // textes des mods de cette classe au poids inconnu
    estimated: string[]; // au poids estimé (1.0 : pas encore publié par poe2db)
    vaal: Vaal;
  };
type Crystal = 'sinistral' | 'dextral';
/** floor : niveau minimum des paliers (null pour une suite d'orbes : il change à chaque étape) ; palier : celui d'une essence. */
type Choice = {
  i: number; group: 'orb' | 'essence' | 'suite'; text: string; steps: Step[]; results: Result[]; floor: number | null; verified: boolean; palier?: number; approx?: boolean;
};
type StepOption = { group: 'orb' | 'essence'; step: Step; text: string };

type ItemView = Extract<View, { item: ParsedItem }>;
const view = ref<View | null>(null);
const selected = ref(0);
const wanted = ref<string[]>([]); // textes des mods voulus
const rankAll = ref(false);
const maxPalier = ref(0); // palier voulu ou meilleur pour les mods voulus (1 = le meilleur) ; 0 : tous
const open = ref<string | null>(null); // mod dont les paliers sont affichés
const desOmen = ref<DesecrationOmen | ''>(''); // omen de désécration choisi : filtre la liste des mods profanés
const DES_OMEN: Record<DesecrationOmen, string> = {
  sinistral: 'préfixes seulement', dextral: 'suffixes seulement', liege: 'un mod d\'Amanamu', sovereign: 'un mod d\'Ulaman', blackblooded: 'un mod de Kurgal',
};
const desList = (d: { mods: string[]; omens: Record<DesecrationOmen, string[] | null> }) => (desOmen.value && d.omens[desOmen.value]) || d.mods;
const history = ref<ItemView[]>([]); // 10 derniers objets lus, le plus récent en premier
const steps = ref<StepOption[]>([]); // suite du simulateur, gardée d'un objet à l'autre
const stepPick = ref(0);
type Suite = { text: string; steps: Step[]; results: Result[]; skipped: number[]; approx: boolean };
const suite = shallowRef<Suite | null>(null); // résultat de la suite pour l'objet affiché ; shallowRef : jusqu'à 70 000 objets
const simBusy = ref(false);
const simError = ref('');
const itemKey = ({ item: i }: ItemView) => [i.classId, i.baseName, i.ilvl, i.rarity, i.corrupted, ...i.modIds, ...(i.fractured ?? [])].join('|');
// Mods voulus et palier voulu retenus par type d'objet (« Boots ») : choisis une fois, retrouvés à chaque objet de ce type.
// Confort du joueur gardé sur ce PC (localStorage) ; stockage illisible ou indisponible : rien n'est retenu, le panneau marche pareil.
type Goal = { wanted: string[]; palier: number };
const GOALS = 'wantedByClass';
const loadGoals = (): Record<string, Goal> => { try { return JSON.parse(localStorage.getItem(GOALS) ?? '{}'); } catch { return {}; } };
function saveGoal(cls: string, goal: Goal) {
  try {
    const all = loadGoals();
    if (goal.wanted.length) all[cls] = goal; else delete all[cls];
    localStorage.setItem(GOALS, JSON.stringify(all));
  } catch { /* stockage indisponible : rien de retenu */ }
}

// Mods voulus retenus que l'objet affiché ne peut pas avoir (Évasion voulue sur des bottes Dex, objet affiché : bottes Int) :
// pas cochés, mais gardés en mémoire pour le prochain objet de ce type.
let hidden: string[] = [];
let restoring = false; // show() remet les mods voulus retenus : pas un choix du joueur, rien à enregistrer
function show(v: View) {
  view.value = v;
  selected.value = 0;
  open.value = null;
  desOmen.value = '';
  suite.value = null;
  simError.value = '';
  simBusy.value = false;
  // mods voulus retenus pour ce type d'objet, seulement ceux qu'il a ou peut obtenir
  const goal = 'item' in v ? loadGoals()[v.itemClass] : undefined;
  const known = new Set('item' in v ? [...v.item.modIds.map((id) => v.mods[id]!.label), ...reachable.value.map((m) => m.label)] : []);
  hidden = goal ? goal.wanted.filter((w) => !known.has(w)) : [];
  restoring = true;
  wanted.value = goal ? goal.wanted.filter((w) => known.has(w)) : [];
  maxPalier.value = goal?.palier ?? 0;
  nextTick(() => (restoring = false)); // après le passage des watchers déclenchés ci-dessus
}
watch([() => wanted.value.join('\n'), maxPalier], () => {
  if (!restoring && ok.value) saveGoal(ok.value.itemClass, { wanted: [...wanted.value, ...hidden], palier: maxPalier.value });
});
const clearWanted = () => { hidden = []; wanted.value = []; }; // « Tout décocher » : oublie aussi ceux de l'autre variante

// Suivi de craft : le même objet (même classe, base et niveau) recopié après une orbe. Ce qui a changé ; et si le résultat est l'un
// de ceux du choix affiché juste avant, la chance qu'avait chaque mod obtenu et le coût estimé cumulé sur cet objet.
type Track = { key: string; item: string; added: string[]; removed: string[]; wantedHit: boolean[]; choice?: string; pAdded?: number[]; spent: number; counted: number };
const track = ref<Track | null>(null);
const objKey = ({ item: i }: ItemView) => `${i.classId}|${i.baseName}|${i.ilvl}`;
function follow(prev: ItemView | null, prevUse: Choice | undefined, next: ItemView) {
  if (!prev || objKey(prev) !== objKey(next)) return void (track.value = null);
  const before = new Set(prev.item.modIds), after = new Set(next.item.modIds);
  const added = next.item.modIds.filter((id) => !before.has(id)), removed = prev.item.modIds.filter((id) => !after.has(id));
  if (!added.length && !removed.length) return; // même objet recopié sans changement
  const same = (ids: string[]) => ids.length === after.size && ids.every((id) => after.has(id));
  const res = prevUse && prevUse.group !== 'suite' ? prevUse.results.find((r) => same(r.item.modIds) && r.item.rarity === next.item.rarity) : undefined;
  const chances = res ? modChances(prevUse!.results) : null;
  const cost = res && prices.value ? stepsCost(prices.value, prevUse!.steps)?.div ?? 0 : 0;
  const old = track.value?.key === objKey(next) ? track.value : null;
  track.value = {
    key: objKey(next), item: itemKey(next),
    added: added.map((id) => next.item.shown[id] ?? next.mods[id]!.shown),
    removed: removed.map((id) => prev.item.shown[id] ?? prev.mods[id]!.shown),
    wantedHit: added.map((id) => wanted.value.includes(next.mods[id]!.label)),
    choice: res ? prevUse!.text : undefined,
    pAdded: chances ? added.map((id) => chances.get(id) ?? 0) : undefined,
    spent: (old?.spent ?? 0) + cost, counted: (old?.counted ?? 0) + (res ? 1 : 0),
  };
}

// Onglets du mini-panneau (choix du joueur, 22/12/2026) ; le dernier ouvert est retenu sur ce PC. icon : tracé SVG 24 × 24.
const TABS = [
  { id: 'objet', label: 'Objet', icon: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z' },
  { id: 'craft', label: 'Craft', icon: 'M5 4h10l4 4h-4v3H5zM10 11v10' },
  { id: 'prix', label: 'Prix', icon: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 8v8M9 12h6' },
  { id: 'build', label: 'Build', icon: 'M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c0-4 4-6 8-6s8 2 8 6' },
  { id: 'chercher', label: 'Chercher', icon: 'M10 4a6 6 0 100 12 6 6 0 000-12zM15 15l5 5' },
  { id: 'theorie', label: 'Théorie', icon: 'M9 18h6M10 21h4M12 3a6 6 0 00-4 10c1 1 1 2 1 3h6c0-1 0-2 1-3a6 6 0 00-4-10z' },
  { id: 'reglages', label: 'Réglages', icon: 'M4 7h10M18 7h2M16 5v4M4 17h2M10 17h10M8 15v4' },
] as const;
type Tab = (typeof TABS)[number]['id'];
// Onglets Chercher et Théorie : fiche à ouvrir, et chose dont partent les idées.
/** Build suivi et son étape : l'onglet Théorie se refait quand l'un change. */
const followed = computed(() => { const b = builds.value.builds.find((x) => x.key === builds.value.current); return b ? { key: `${b.key}|${b.stage}`, name: b.name } : null; });
const openEntry = ref<number | null>(null);
const theoryStart = shallowRef<{ i: number; name: string } | null>(null);
const tab = ref<Tab>((() => { try { return TABS.find((t) => t.id === localStorage.getItem('tab'))?.id ?? 'craft'; } catch { return 'craft'; } })());
watch(tab, (t) => {
  try { localStorage.setItem('tab', t); } catch { /* stockage indisponible */ }
  if (t === 'build' && !pushed) window.overlay.refreshBuilds(); // un fichier .build a peut-être été ajouté au dossier du planificateur
  pushed = false;
});
let pushed = false; // onglet Build ouvert par un message : la liste vient d'arriver, la redemander effacerait ce message
const builds = ref<BuildsView>({ builds: [] });
window.overlay.onBuilds((s) => {
  builds.value = s;
  if ((s.open || s.message) && tab.value !== 'build') pushed = true, tab.value = 'build'; // build qui vient d'être importé, ou message (lien cassé…) : visible seulement là
});

// ESSAI lecture d'écran : ce que l'overlay a lu sur l'info-bulle survolée (copie de développement seulement)
const ecran = ref<Parameters<Parameters<typeof window.overlay.onEcran>[0]>[0] | null>(null);
window.overlay.onEcran((t) => { ecran.value = t; tab.value = 'craft'; });

const stack = ref<Stack | null>(null); // pile d'orbes, d'essences ou d'omens copiée en dernier
const stackCost = computed(() => (stack.value && prices.value ? itemCost(prices.value, stack.value.en) : null));
window.overlay.onItem((v) => {
  // Orbe, essence, omen : son prix dans l'onglet Prix ; l'objet affiché reste en place (suivi et dépenses compris).
  if ('stack' in (v as object)) {
    stack.value = (v as { stack: Stack }).stack;
    tab.value = 'prix';
    return;
  }
  const next = v as View;
  tab.value = 'unique' in next ? 'objet' : 'craft'; // objet copié en jeu : c'est lui que le joueur veut voir
  // le dernier objet copié (un plus ancien a pu être rouvert dans « Objets récents »), et le choix affiché pour lui avant cette copie
  const prev = ok.value && history.value[0]!, prevUse = !prev || itemKey(prev) !== itemKey(ok.value!) ? undefined : compact.value ? best.value?.c : use.value;
  show(next);
  if ('item' in next) {
    follow(prev, prevUse, next);
    history.value = [next, ...history.value.filter((h) => itemKey(h) !== itemKey(next))].slice(0, 10);
  } else track.value = null;
});
const prices = ref<Prices | null>(null);
window.overlay.onPrices((p) => (prices.value = p as Prices));
// version plus récente : dans le dossier release du projet, ou publiée sur GitHub (web : page ouverte dans le navigateur)
const update = ref<{ version: string; web: boolean } | null>(null);
window.overlay.onUpdate((version, web) => (update.value = { version, web }));
const patch = ref<{ game: string; data: string } | null>(null); // le jeu a changé de version depuis nos données
window.overlay.onPatch((p) => (patch.value = p));
const installUpdate = () => window.overlay.installUpdate();
const rankBy = ref<'chance' | 'cost'>('chance');
const hotkey = ref('F2');
const capturing = ref(false);
window.overlay.onHotkey((label) => {
  hotkey.value = label;
  capturing.value = false;
});
const changeHotkey = () => {
  capturing.value = true;
  window.overlay.captureHotkey();
};

// Mini-panneau : l'essentiel seulement ; « Détails » (Craft et Build) montre tout, jusqu'à la fermeture de l'overlay.
const compact = ref(true);
// La fenêtre prend la hauteur du contenu (« fit » du processus principal, 780 au plus ; au-delà, .body défile).
let fitTimer = 0;
const refit = () => {
  clearTimeout(fitTimer);
  fitTimer = window.setTimeout(() => {
    const main = document.querySelector('main')!, body = main.querySelector('.body')!;
    window.overlay.fit(main.offsetHeight - body.clientHeight + body.scrollHeight);
  }, 50);
};
onMounted(() => {
  refit();
  window.addEventListener('resize', refit); // la barre de défilement a pu fausser la première mesure
  // « open » : bloc <details> déplié ou replié
  new MutationObserver(refit).observe(document.querySelector('main')!, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['open'] });
});

const hide = () => window.overlay.hide(); // `window` n'est pas accessible dans le template Vue
const quit = () => window.overlay.quit();
window.addEventListener('keydown', (e) => e.key === 'Escape' && hide());

const ok = computed(() => (view.value && 'item' in view.value ? view.value : null));
const uniq = computed(() => (view.value && 'unique' in view.value ? view.value.unique : null));
const vaal = computed(() => (view.value && 'vaal' in view.value ? view.value.vaal : null));
// La ligue vient de poe.ninja : pas de lien tant que les prix ne sont pas lus.
const tradeUrl = computed(() => (view.value && 'trade' in view.value && prices.value
  ? `${TRADE_URL}${encodeURIComponent(prices.value.league)}?q=${encodeURIComponent(JSON.stringify(view.value.trade))}` : null));
// Annonces du site d'échange, si le joueur les a activées : une recherche par objet copié (gardée par src/main/index.ts).
const prefs = ref<Prefs>({ hover: true, market: false, collect: null, hoverError: '', account: '' });
window.overlay.onPrefs((p) => (prefs.value = p));
const setPref = (key: 'hover' | 'market' | 'collect', on: boolean) => window.overlay.setPref(key, on);
const sales = ref<Sales>({ busy: false, total: 0, list: [] });
window.overlay.onSales((s) => (sales.value = s));
const accountDraft = ref<string | null>(null); // null : pas en cours de saisie
const accountBad = ref(false);
function saveAccount() {
  const v = (accountDraft.value ?? prefs.value.account).trim();
  accountBad.value = !!v && !/^[^#\s][^#]{0,40}#\d{4,5}$/.test(v);
  if (accountBad.value) return;
  window.overlay.setAccount(v);
  accountDraft.value = null;
}
const priceSales = () => window.overlay.priceSales();
const market = ref<Market | { error: string } | null>(null);
let marketAsk = 0;
async function loadMarket(min?: number) {
  const v = view.value;
  const ask = ++marketAsk;
  market.value = null;
  if (!v || !('trade' in v) || !prefs.value.market) return;
  if (!prices.value) return void (market.value = { error: 'prix poe.ninja pas encore lus (nouvel essai tout seul)' });
  const r = await window.overlay.market(JSON.parse(JSON.stringify(v.trade)), min);
  if (ask === marketAsk) market.value = r;
}
watch([view, () => prefs.value.market, () => !!prices.value], () => void loadMarket());
watch(tab, (t) => { if (t === 'prix' && market.value && 'error' in market.value) void loadMarket(); }); // recherche ratée : rouvrir l'onglet réessaie
const offerText = (o: { amount: number; currency: string }) => `${num(o.amount)} ${CURRENCY[o.currency] ?? prices.value?.ids[o.currency] ?? o.currency}`;
// valeur d'une annonce en divines, d'après poe.ninja ; null : monnaie sans prix connu
const offerDiv = (o: { amount: number; currency: string }) => {
  const p = prices.value!;
  const unit = o.currency === 'divine' ? 1 : o.currency === 'exalted' ? 1 / p.exPerDiv : p.items[p.ids[o.currency] ?? '']?.div;
  return unit ? o.amount * unit : null;
};
const ago = (iso: string) => {
  const h = (Date.now() - Date.parse(iso)) / 3_600_000;
  return !Number.isFinite(h) ? '' : h < 1 ? 'moins d\'1 h' : h < 48 ? `${Math.floor(h)} h` : `${Math.floor(h / 24)} j`;
};
const VAAL: Record<VaalOutcome, string> = {
  nothing: "rien : l'objet est seulement corrompu", reroll: '1 à 3 mods remplacés au hasard', values: 'valeurs des mods relancées (78 % à 122 % de l\'actuelle)',
  enchant: 'un enchantement ajouté', socket: 'une châsse de plus, même au-delà du maximum', quality: "qualité augmentée (jusqu'à 23 %)",
};
const enchantShare = () => vaal.value!.outcomes.find((o) => o.kind === 'enchant')!.p / vaal.value!.enchants.length;
const num = (x: number) => x.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
const divineText = (m: { values: Rolled[] }) => m.values.map((x) => pct(higherChance(x))).join(' / ');
const vaalText = (m: { values: Rolled[] }) => m.values.map((x) => vaalRange(x).map(num).join(' à ')).join(' / ');

// Orbes et essences dans une seule liste, toutes recoupées avec Craft of Exile (INCERTITUDES R2 à R4, R6, R9, R13, R14) ;
// une suite d'étapes aussi depuis la 0.0.25 : enchaînement recoupé par un tirage au hasard répété (suites.test.ts, R11).
const choices = computed<Choice[]>(() => {
  if (!ok.value) return [];
  const known = !ok.value.item.classId.startsWith('Tablets'); // tablettes : limite de mods lue dans un seul guide, rien de recoupé (R24)
  const orbs = ok.value.uses.map((u) => ({
    group: 'orb' as const, text: ORB[u.orb] + STRENGTH[u.strength] + omenText(u.orb, u.omen), results: u.results, floor: u.floor,
    steps: [{ kind: 'orb' as const, orb: u.orb, strength: u.strength, omen: u.omen }],
    verified: known,
  }));
  // alliages : même calcul qu'une essence parfaite, mais pas recoupés (Craft of Exile ne les calcule pas, R6) ;
  // Infinite : quel attribut elle donne (Force, Dextérité ou Intelligence) n'est publié nulle part (D3)
  const essences = ok.value.essences.map((e) => ({
    group: 'essence' as const, text: e.name + crystalText(e.omen), results: e.results, floor: 0, verified: checkedStep({ kind: 'essence', name: e.en }), palier: e.palier,
    steps: [{ kind: 'essence' as const, name: e.en, omen: e.omen }],
  }));
  // Flux : règle des fichiers du jeu 1.0, mais aucun outil de référence ne la calcule encore (D7) ; palier d'arrivée non calculé (floor null)
  const fluxes = ok.value.fluxes.map((f) => ({
    group: 'orb' as const, text: FLUX[f.flux], results: f.results, floor: null, verified: false, steps: [{ kind: 'flux' as const, flux: f.flux }],
  }));
  const sim = suite.value ? [{ group: 'suite' as const, text: suite.value.text, steps: suite.value.steps, results: suite.value.results, floor: null, verified: known && suite.value.steps.every(checkedStep), approx: suite.value.approx }] : [];
  return [...orbs, ...fluxes, ...essences, ...sim].map((c, i) => ({ ...c, i }));
});

// Chance d'avoir les mods voulus avec ce choix, au palier voulu (maxPalier, 0 = tous) ; null : pas calculable (Flux, palier d'arrivée inconnu).
// Mods voulus repérés par leur texte : la Vie d'une essence compte comme la Vie d'une orbe (ids différents).
function chance(c: Choice, all = false): number | null {
  const { mods } = ok.value!;
  const max = maxPalier.value;
  if (max && c.steps.some((s) => s.kind === 'flux')) return null;
  // mod resté sur l'objet : son palier lu en jeu ; retiré puis remis (Chaos) ou ajouté : la part des bons paliers ; mod d'essence : son palier fixe
  return chanceOf(c.results, target(all), all, (id, r) => (max ? palierChance(mods[id]!.tiers, r, id, max) : 1), (id) => mods[id]!.label);
}
const GROUPS = [{ id: 'orb', label: 'Orbes' }, { id: 'essence', label: 'Essences et alliages' }, { id: 'suite', label: 'Simulateur' }] as const;

// Liste « Je veux » : chaque amélioration qu'un choix (orbe, omen, essence, suite) peut ajouter, une fois par texte (clé des mods voulus),
// sans celles déjà sur l'objet. La choisir la rend voulue, sans chercher d'abord le bon choix.
const reachable = computed(() => {
  if (!ok.value) return [];
  const { item, mods } = ok.value;
  const had = new Set(item.modIds.map((id) => mods[id]!.label));
  const seen = new Map<string, ModInfo>();
  for (const c of choices.value) for (const r of c.results) for (const id of r.item.modIds) if (!had.has(mods[id]!.label) && !seen.has(mods[id]!.label)) seen.set(mods[id]!.label, mods[id]!);
  return [...seen.values()].sort((a, b) => a.shown.localeCompare(b.shown, 'fr'));
});
const want = (e: Event) => {
  const s = e.target as HTMLSelectElement;
  if (s.value && !wanted.value.includes(s.value)) wanted.value.push(s.value);
  s.value = '';
  if (!compact.value) nextTick(() => document.querySelector('.sum')?.scrollIntoView({ block: 'start', behavior: 'smooth' })); // le classement est sous le tableau
};
const shownOf = (label: string) => Object.values(ok.value!.mods).find((m) => m.label === label)?.shown ?? label;

// Mods que le build suivi vise pour ce type d'objet. « Mettre dans Je veux » les ajoute, sans rien retirer ; ceux que cet
// objet ne peut pas avoir sont gardés pour le prochain objet de ce type, comme les autres mods voulus retenus.
const buildWant = ref<BuildWanted | null>(null);
watch([() => ok.value?.itemClass, () => builds.value], async ([cls]) => {
  buildWant.value = cls ? await window.overlay.buildWanted(cls) : null;
});
// L'objet copié face à celui du build suivi (null : pas de build, ou rien à cet emplacement).
const versus = ref<Versus | null>(null);
watch([view, builds], async ([v]) => {
  const c = v && 'copied' in v ? v.copied : undefined;
  const found = c ? await window.overlay.gameVersus(JSON.parse(JSON.stringify(c))).catch(() => null) : null;
  if (view.value === v) versus.value = found;
});
const versusText = computed(() => versus.value?.against.map((x) => {
  const n = (s: number) => x.diff.filter((d) => d.sign === s).length;
  return `face à ${x.name}, plus sur ${n(1)} chiffre${n(1) > 1 ? 's' : ''}, moins sur ${n(-1)}`;
}).join(' ; '));
function addBuildWanted() {
  const v = ok.value!;
  const known = new Set([...v.item.modIds.map((id) => v.mods[id]!.label), ...reachable.value.map((m) => m.label)]);
  for (const l of buildWant.value!.labels) {
    if (known.has(l)) { if (!wanted.value.includes(l)) wanted.value.push(l); } else if (!hidden.includes(l)) hidden.push(l);
  }
  saveGoal(v.itemClass, { wanted: [...wanted.value, ...hidden], palier: maxPalier.value });
}
const use = computed(() => choices.value[selected.value]);
// Objectif atteint : l'objet a déjà tous les mods voulus, au palier voulu (lu en jeu) : plus besoin d'orbe pour eux.
const held = (w: string) => {
  const { item, mods } = ok.value!;
  return item.modIds.some((id) => mods[id]!.label === w && (!maxPalier.value || (item.paliers[id] ?? Infinity) <= maxPalier.value));
};
const reached = computed(() => !!ok.value && wanted.value.length > 0 && wanted.value.every(held));
// « Au moins un » ne compte que les mods voulus encore absents : sinon un mod déjà sur l'objet donnerait 100 % à presque tous les choix.
const target = (all: boolean) => (all || reached.value ? wanted.value : wanted.value.filter((w) => !held(w)));

// Mods dont la chance change avec le choix : ceux qu'il peut ajouter, et ceux qu'il peut retirer.
const rows = computed(() => {
  if (!ok.value || !use.value) return [];
  const before = new Set(ok.value.item.modIds);
  const chances = modChances(use.value.results);
  for (const id of before) if (!chances.has(id)) chances.set(id, 0); // retiré à coup sûr (Lumière, Whittling) : affiché à 0 %
  return [...chances]
    .filter(([id, p]) => !before.has(id) || p < 1 - 1e-9)
    .sort((a, b) => b[1] - a[1])
    .map(([id, p]) => {
      const m = ok.value!.mods[id]!;
      // poids au tirage : pas pour un mod gardé, d'essence (sans paliers) ou d'une suite (niveau minimum différent à chaque étape)
      const w = before.has(id) || !m.tiers || use.value!.floor === null ? null : modWeight(m.tiers, ok.value!.item.ilvl, use.value!.floor);
      // valeurs : celles lues en jeu pour un mod gardé, sinon la plage des paliers que ce choix peut donner
      const tiers = w === null ? [] : tierShares(m.tiers!, ok.value!.item.ilvl, use.value!.floor!).filter((s) => s.share).map((s) => s.tier);
      const text = before.has(id) ? ok.value!.item.shown[id] ?? m.shown : tiers.length ? fillRanges(m.label, rangesOf(tiers), m.all) : m.shown;
      return { id, p, kept: before.has(id), w, text, ...m };
    });
});
// Orbe qui ajoute un seul mod : chance d'un mod = son poids ÷ ce total (colonne « Weight % » de Craft of Exile).
const ONE_ADD: Orb[] = ['transmutation', 'augmentation', 'regal', 'exalted'];
const totalWeight = computed(() => {
  const s = use.value?.steps;
  return s?.length === 1 && s[0]!.kind === 'orb' && ONE_ADD.includes(s[0]!.orb) && s[0]!.omen !== 'greater' ? rows.value.reduce((t, r) => t + (r.w ?? 0), 0) : null;
});

// Prix d'un essai (orbe + omen, ou essence + omen), d'après poe.ninja ; null si inconnu.
const costOf = (c: Choice) => (prices.value ? stepsCost(prices.value, c.steps) : null);

// Les choix classés selon la chance d'avoir les mods voulus, ou selon le coût moyen (prix d'un essai ÷ chance).
const ranking = computed(() => {
  if (!wanted.value.length) return [];
  const all = choices.value
    .map((c) => ({ c, p: chance(c, rankAll.value) ?? 0, cost: costOf(c) }))
    .filter((x) => x.p > 0)
    .map((x) => ({ ...x, avg: x.cost ? x.cost.div / x.p : Infinity }));
  // À chance égale (trois essences à 100 %), la moins chère d'abord ; prix inconnu en dernier.
  const byCost = (a: { avg: number }, b: { avg: number }) => (a.avg === b.avg ? 0 : a.avg - b.avg);
  return all.sort((a, b) => (rankBy.value === 'cost' ? byCost(a, b) : 0) || b.p - a.p || byCost(a, b)).slice(0, 5);
});

// Mini-panneau : le meilleur choix, et ce qui rend sa chance peu sûre.
const best = computed(() => ranking.value[0]);
const sure = computed(() => (best.value && !best.value.c.verified ? ranking.value.find((x) => x.c.verified) : undefined)); // meilleur choix vérifié, si le premier ne l'est pas
// mods de l'objet que ce choix retire à coup sûr (Flux : la résistance changée)
const bestLost = computed(() => {
  if (!best.value) return [];
  const chances = modChances(best.value.c.results), { item, mods } = ok.value!;
  return item.modIds.filter((id) => !chances.has(id)).map((id) => item.shown[id] ?? mods[id]!.shown);
});
const bestFlag = computed(() => (wanted.value.some((w) => ok.value!.unknown.includes(w)) ? 'poids inconnu, chance pas fiable'
  : wanted.value.some((w) => ok.value!.estimated.includes(w)) ? 'poids estimé, non vérifié' : best.value?.c.verified === false ? 'non vérifié' : ''));

// Paliers d'un mod ajouté : chance de chaque palier (chance du mod × part du palier) et cumul « ce palier ou meilleur ».
function tierRows(r: { p: number; tiers?: Tier[] }) {
  const ilvl = ok.value!.item.ilvl;
  let cum = 0;
  return tierShares(r.tiers!, ilvl, use.value!.floor ?? 0).map(({ palier, tier, share }) => {
    cum += r.p * share;
    return {
      palier, ilvl: tier.ilvl, w: tier.weight, p: r.p * share, cum,
      values: tier.ranges.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(' / '),
      why: share ? '' : tier.ilvl > ilvl ? `objet niveau ${tier.ilvl} requis` : 'exclu par cette orbe',
      unknown: tier.weight <= 1, // poids inconnu (D5) : sa chance affichée est presque nulle
      estimated: tier.weight > 1 && !!tier.weightSource, // estimé par POE2_HTC (D6)
    };
  });
}

// Simulateur : toutes les orbes et les essences de cette classe, applicables ou non à l'objet actuel.
const stepOptions = computed<StepOption[]>(() => !ok.value ? [] : [
  ...ok.value.steps.orbs.map((s) => ({ group: 'orb' as const, step: { kind: 'orb' as const, ...s }, text: ORB[s.orb] + STRENGTH[s.strength] + omenText(s.orb, s.omen) })),
  ...ok.value.steps.essences.map((e) => ({ group: 'essence' as const, step: { kind: 'essence' as const, name: e.name, omen: e.omen }, text: e.label + crystalText(e.omen) })),
]);
watch(stepOptions, (o) => { if (stepPick.value >= o.length) stepPick.value = 0; }); // moins d'étapes sur ce type d'objet : sinon « Ajouter » mettait une étape vide
const MAX_STEPS = 8;
let simAsk = 0;
async function simulate() {
  const v = ok.value!;
  const plain = <T,>(x: T): T => JSON.parse(JSON.stringify(x)); // l'IPC ne copie pas les objets réactifs de Vue
  const asked = steps.value.map((s) => s.step); // la liste peut changer pendant le calcul
  const text = 'Suite : ' + steps.value.map((s) => s.text).join(' → ');
  const ask = ++simAsk;
  simError.value = '';
  simBusy.value = true;
  const r = (await window.overlay.simulate(plain(v.item), plain(asked))) as { results: Result[]; skipped: number[]; approx: boolean; mods: Record<string, ModInfo> } | { error: string };
  if (ok.value !== v || ask !== simAsk) return; // un autre objet, ou une autre suite, est arrivé pendant le calcul
  simBusy.value = false;
  if ('error' in r) return void (simError.value = r.error);
  Object.assign(v.mods, r.mods);
  suite.value = { text, steps: asked, results: r.results, skipped: r.skipped, approx: r.approx };
  selected.value = choices.value.length - 1;
  open.value = null;
}

// Enchaînements de deux étapes pour les mods voulus, cherchés par le processus principal (bestPairs) dès que les mods voulus changent.
// Gardés seulement s'ils font mieux que la meilleure étape seule ; sans palier voulu (chaque étape a son propre niveau minimum).
type Pair = { steps: Step[]; p: number; approx: boolean };
const pairs = shallowRef<Pair[] | null>(null);
const pairError = ref('');
let pairAsk = 0;
// sources légères : la liste des mods voulus en texte, « tous », l'objet affiché (pas de suivi profond de ses milliers de résultats)
watch([() => wanted.value.join('\n'), rankAll, ok, maxPalier], async () => {
  pairs.value = null;
  pairError.value = '';
  const v = ok.value;
  const ask = ++pairAsk; // avant la sortie : une réponse en route pour l'ancien choix ne compte plus
  if (!v || !wanted.value.length) return;
  const r = (await window.overlay.plan(JSON.parse(JSON.stringify(v.item)), [...target(rankAll.value)], rankAll.value, maxPalier.value)) as { pairs: Pair[] } | { error: string };
  if (ask !== pairAsk) return; // une demande plus récente est partie
  if ('pairs' in r) pairs.value = r.pairs; else pairError.value = r.error;
});
const stepText = (s: Step) => s.kind === 'orb' ? ORB[s.orb] + STRENGTH[s.strength] + omenText(s.orb, s.omen) : s.kind === 'flux' ? FLUX[s.flux]
  : (ok.value!.steps.essences.find((e) => e.name === s.name)?.label ?? s.name) + crystalText(s.omen);
const pairRanking = computed(() => {
  if (!pairs.value || !ok.value) return [];
  const single = Math.max(0, ...choices.value.filter((c) => c.group !== 'suite').map((c) => chance(c, rankAll.value) ?? 0));
  const byCost = (a: { avg: number }, b: { avg: number }) => (a.avg === b.avg ? 0 : a.avg - b.avg);
  return pairs.value.filter((x) => x.p > single + 1e-9)
    .map((x) => { const cost = prices.value ? stepsCost(prices.value, x.steps) : null; return { ...x, cost, avg: cost ? cost.div / x.p : Infinity, verified: !ok.value!.item.classId.startsWith('Tablets') && x.steps.every(checkedStep) }; })
    .sort((a, b) => (rankBy.value === 'cost' ? byCost(a, b) : 0) || b.p - a.p || byCost(a, b)).slice(0, 5);
});
// Un enchaînement choisi : mis dans le simulateur et calculé, affiché dans « Choix » comme une suite.
function usePair(x: { steps: Step[] }) {
  steps.value = x.steps.map((s) => ({ group: s.kind === 'essence' ? 'essence' as const : 'orb' as const, step: s, text: stepText(s) }));
  compact.value = false; // le détail (tableau, Choix) n'est que dans le panneau complet
  simulate();
}
// Un des meilleurs choix cliqué : affiché dans « Choix », donc dans le panneau complet.
function pick(i: number) {
  selected.value = i;
  compact.value = false;
}

// Orbe de fracture : un mod au hasard, chances égales (non vérifié).
const fracture = computed(() => (ok.value ? fractureChances(ok.value.item) : []));

const sideCount = (side: ModInfo['side']) => ok.value!.item.modIds.filter((id) => ok.value!.mods[id]!.side === side).length;
const maxPerSide = computed(() => (!ok.value || ok.value.item.rarity === 'normal' ? 0 : sideLimit(ok.value.item)));

const ORB: Record<Orb, string> = {
  transmutation: 'Orbe de transmutation', augmentation: "Orbe d'augmentation", regal: 'Orbe royal',
  alchemy: "Orbe d'alchimie", exalted: 'Orbe exalté', chaos: 'Orbe du chaos', annulment: "Orbe d'annulation",
};
const STRENGTH = { base: '', greater: ' majeur', perfect: ' parfait' };
// noms du jeu en français (site d'échange officiel, fr.pathofexile.com, 13/12/2026)
const FLUX: Record<Flux, string> = { fire: 'Flux flamboyant', cold: 'Flux glaçant', lightning: 'Flux crépitant', chaos: 'Flux du néant' };
const CURRENCY: Record<string, string> = { exalted: 'ex', divine: 'div', chaos: 'chaos', regal: 'royale', annul: 'annulation', vaal: 'vaal', alch: 'alchimie', aug: 'augmentation', transmute: 'transmutation' };
const RARITY = { normal: 'normal', magic: 'magique', rare: 'rare' };
function omenText(orb: Orb, omen?: Omen) {
  if (!omen) return '';
  if (omen === 'whittling') return ' + omen : retire le mod de plus bas niveau';
  if (omen === 'light') return ' + omen de Lumière : retire seulement le mod profané';
  const verb = orb === 'chaos' || orb === 'annulment' ? 'retire' : 'ajoute';
  return omen === 'greater' ? ` + omen : ${verb} 2 mods` : ` + omen : ${verb} un ${omen === 'sinistral' ? 'préfixe' : 'suffixe'}`;
}
// Prix en divines affiché en exaltées, ou en divines au-delà d'une divine.
const money = (div: number) => priceLabel(div, prices.value!.exPerDiv);
const costText = (cost: ReturnType<typeof costOf>) => (cost ? money(cost.div) + (cost.unsure ? ' ?' : '') : 'prix inconnu');
const crystalText = (omen?: Crystal) => (omen ? ` + omen : retire un ${omen === 'sinistral' ? 'préfixe' : 'suffixe'}` : '');
const pct = (p: number) => `${(p * 100).toFixed(2).replace('.', ',')}\u00a0%`;
const choiceText = (c: Choice) => {
  const p = wanted.value.length ? chance(c) : null;
  return c.text + (p === null ? '' : ` — ${pct(p)}`);
};
</script>

<template>
  <main>
    <header>
      <h1>Overlay PoE2 <span class="drag">non affilié à GGG · glisser ici</span></h1>
      <span>
        <button v-if="tab === 'craft' || tab === 'build'" class="small" :aria-expanded="!compact" @click="compact = !compact">{{ compact ? 'Détails' : 'Réduire' }}</button>
        <button class="close" aria-label="Masquer le panneau (Échap)" @click="hide">×</button>
      </span>
    </header>

    <div class="body">
    <p v-if="update" class="update">
      <template v-if="update.web">Version {{ update.version }} disponible : sa page de téléchargement s'ouvre dans ton navigateur.</template>
      <template v-else>Version {{ update.version }} téléchargée : elle s'installe à la fermeture de l'overlay, ou tout de suite (l'overlay se ferme puis se relance).</template>
      <button @click="installUpdate">{{ update.web ? 'Télécharger' : 'Installer' }}</button>
    </p>
    <p v-if="patch" class="warn small">Le jeu est passé en {{ patch.game }}, les données de l'overlay sont celles de la {{ patch.data }} : des chances ou des paliers ont peut-être changé.</p>

    <button v-if="prefs.market && (ok || uniq) && (tab === 'objet' || tab === 'craft')" class="asked" title="Voir les annonces" @click="tab = 'prix'">
      <template v-if="!market">Recherche des annonces…</template>
      <template v-else-if="'error' in market">Annonces non lues : {{ market.error }}</template>
      <template v-else-if="!market.offers.length">Aucune annonce semblable</template>
      <template v-else>Annonces semblables : <strong>{{ market.offers.slice(0, 3).map(offerText).join(' · ') }}</strong></template>
    </button>

    <!-- gardé en place quand on change d'onglet : la recherche en cours reste là -->
    <div v-show="tab === 'chercher'" class="body-in">
      <SearchTab :open="openEntry" @opened="openEntry = null" @ideas="(i, name) => { theoryStart = { i, name }; tab = 'theorie'; }" />
    </div>

    <!-- gardé en mémoire : ouvrir une fiche puis revenir ne perd ni la question ni la réponse -->
    <KeepAlive><TheoryTab v-if="tab === 'theorie'" :build="followed" :start="theoryStart" :unique="uniq?.name ?? null" @start="theoryStart = $event" @open="openEntry = $event; tab = 'chercher'" /></KeepAlive>

    <template v-if="tab === 'objet'">
    <label v-if="history.length > 1" class="pick">
      Objets récents
      <select :value="ok ? history.findIndex((h) => itemKey(h) === itemKey(ok!)) : -1" @change="show(history[Number(($event.target as HTMLSelectElement).value)]!)">
        <option v-if="!ok" :value="-1" disabled>choisir…</option>
        <option v-for="(h, k) in history" :key="itemKey(h)" :value="k">
          {{ h.item.baseName }} · niv. {{ h.item.ilvl }} · {{ RARITY[h.item.rarity] }} · {{ h.item.modIds.length }} mod(s)
        </option>
      </select>
    </label>

      <p v-if="!view" class="hint">Survole un objet en jeu et appuie sur <kbd>{{ hotkey }}</kbd> (ou <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>C</kbd>) : ses mods et leurs paliers s'affichent ici.</p>
      <p v-else-if="'error' in view" class="error">Objet non lu : {{ view.error }}</p>
    <template v-else-if="uniq">
      <p class="name">{{ uniq.name }}</p>
      <p class="meta">
        {{ uniq.baseName }} · unique · niveau {{ uniq.ilvl }}<span v-if="uniq.corrupted"> · corrompu</span><span v-if="uniq.locked"> · {{ uniq.locked.toLowerCase() }}</span><span v-if="uniq.corrupted || uniq.locked"> : les orbes ne le modifient plus</span>
      </p>
      <table>
        <thead>
          <tr><th>Mod</th><template v-if="vaal"><th class="num">Divine : plus haut</th><th class="num">Vaal</th></template></tr>
        </thead>
        <tbody>
          <tr v-for="(m, k) in uniq.mods" :key="k">
            <td><span v-if="m.implicit" class="tier">implicite </span>{{ m.line }}</td>
            <template v-if="vaal"><td class="num">{{ divineText(m) }}</td><td class="num">{{ m.implicit ? '' : vaalText(m) }}</td></template>
          </tr>
        </tbody>
      </table>
      <p v-if="vaal" class="meta small">
        Divine : chance que chaque valeur relancée soit plus haute qu'aujourd'hui, toutes les valeurs de la plage supposées aussi probables ; implicites relancés aussi d'après le texte de l'orbe <span class="nv">non vérifié</span>. Avec le Présage du Béni, la Divine ne relance que les implicites.
        Vaal : nouvelle valeur possible si l'orbe relance les valeurs, même hors de la plage.
      </p>
      <VersusCard v-if="versus" :v="versus" />
    </template>
    <template v-else-if="ok">
      <p class="name">{{ ok.item.baseName }}</p>
      <p class="meta">
        {{ RARITY[ok.item.rarity] }} · niveau {{ ok.item.ilvl }}<span v-if="ok.item.corrupted"> · corrompu</span><span v-if="ok.item.locked"> · {{ ok.item.locked.toLowerCase() }} : les orbes ne le modifient plus</span><span v-if="ok.item.extra?.length"> · rune sertie : {{ ok.item.extra.length }} mods de plus dans les tirages</span>
      </p>
      <ul class="current">
        <li v-for="id in ok.item.modIds" :key="id">
          <span class="side">{{ ok.mods[id]!.side === 'prefix' ? 'P' : 'S' }}</span>{{ ok.item.shown?.[id] ?? ok.mods[id]!.shown }}<span v-if="ok.item.paliers[id]" class="tier">palier {{ ok.item.paliers[id] }}</span><span v-if="ok.item.fractured?.includes(id)" class="nv"> fissuré, jamais retiré</span><span v-if="ok.item.desecrated?.includes(id)" class="nv"> profané</span>
        </li>
      </ul>
      <p v-if="maxPerSide" class="meta">Préfixes {{ sideCount('prefix') }}/{{ maxPerSide }} · Suffixes {{ sideCount('suffix') }}/{{ maxPerSide }}</p>
      <p v-for="w in ok.item.warnings" :key="w" class="warn">Données différentes du jeu : {{ w }}</p>
      <VersusCard v-if="versus" :v="versus" />
      <p class="meta"><a :href="ok.coe" target="_blank" title="Ouvre cet objet dans Craft of Exile (navigateur, site en anglais)">Ouvrir dans Craft of Exile</a></p>
    </template>
    </template>

    <template v-else-if="tab === 'craft'">
    <section v-if="ecran" class="ecran">
      <p class="warn">ESSAI lecture d'écran, sans touche : non vérifié. Niveau de l'objet inconnu, valeurs parfois mal lues, aucune probabilité calculée.</p>
      <p class="meta"><strong>{{ ecran.name }}</strong> · {{ ecran.base }} ({{ ecran.classId }})</p>
      <ul>
        <li v-for="(r, k) in ecran.rows" :key="k" :class="{ nv: !r.detail }">{{ r.label ?? r.text }}<span v-if="r.detail" class="meta"> — {{ r.detail }}</span></li>
      </ul>
    </section>
      <p v-if="!view" class="hint">Survole un objet en jeu et appuie sur <kbd>{{ hotkey }}</kbd> (ou <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>C</kbd>) : la meilleure façon d'obtenir ce que tu veux s'affiche ici, avec sa chance.</p>
      <p v-else-if="'error' in view" class="error">Objet non lu : {{ view.error }}</p>
      <p v-else-if="uniq" class="hint">{{ uniq.name }} est un objet unique : ses valeurs et l'Orbe divin sont dans l'onglet Objet.</p>
    <template v-else-if="ok">
      <div class="top">
        <div>
          <p class="name">{{ ok.item.baseName }}</p>
          <p class="meta small">{{ RARITY[ok.item.rarity] }} · niveau {{ ok.item.ilvl }}<span v-if="ok.item.corrupted"> · corrompu</span><span v-if="ok.item.locked"> · {{ ok.item.locked.toLowerCase() }}</span></p>
        </div>
        <p v-if="compact && best && !reached" class="big">{{ best.c.approx ? '≈ ' : '' }}{{ pct(best.p) }}</p>
      </div>
      <p v-if="versus" class="meta small">Ton build : <button class="link" title="Voir les chiffres dans l'onglet Objet" @click="tab = 'objet'">{{ versusText }}</button></p>
      <p v-if="reached" class="goal">
        Objectif atteint : cet objet a déjà {{ wanted.map((w) => ok!.item.shown[ok!.item.modIds.find((id) => ok!.mods[id]!.label === w)!] ?? shownOf(w)).join(' · ') }}<template v-if="maxPalier"> (palier {{ maxPalier }} ou meilleur)</template>. Plus besoin d'orbe pour ça.
      </p>
      <div v-if="track?.item === itemKey(ok)" class="track">
        <p>
          Depuis la copie précédente :
          <span v-for="(a, k) in track.added" :key="'a' + k" class="gain"> obtenu {{ a }}<b v-if="track.wantedHit[k]"> (voulu)</b></span>
          <span v-for="(r, k) in track.removed" :key="'r' + k" class="loss"> · perdu {{ r }}</span>
        </p>
        <p v-if="track.choice && track.pAdded?.length" class="meta">
          Avec « {{ track.choice }} », choisi juste avant : {{ track.added.map((a, k) => `${pct(track!.pAdded![k]!)} de chances`).join(', ') }} pour ce que tu as obtenu.
        </p>
        <p v-else-if="!track.choice" class="meta">Ce résultat ne vient pas du choix affiché juste avant : chances non calculées.</p>
        <p v-if="track.spent" class="meta">Dépensé sur cet objet (estimé d'après les choix reconnus, {{ track.counted }} essai{{ track.counted > 1 ? 's' : '' }}) : {{ money(track.spent) }}</p>
      </div>
      <p v-for="w in ok.item.warnings" :key="w" class="warn">Données différentes du jeu : {{ w }}</p>
      <p v-if="!choices.length" class="hint">Aucune orbe ni essence gérée ne s'applique à cet objet.</p>
      <template v-if="compact && choices.length">
        <template v-if="wanted.length && !reached">
          <p v-if="best">
            <button class="link" title="Voir le détail de ce choix" @click="pick(best.c.i)">{{ best.c.text }}</button>
            <span v-if="prices" class="meta"> · {{ costText(best.cost) }} l'essai</span>
            <span v-if="bestFlag" class="nv">{{ bestFlag }}</span>
          </p>
          <p v-else class="meta">Aucun choix ne donne ces mods en une fois.</p>
          <p v-if="bestLost.length" class="loss small">Retire à coup sûr : {{ bestLost.join(' · ') }}</p>
          <p v-if="sure" class="meta small">
            Meilleur choix vérifié : <button class="link" @click="pick(sure.c.i)">{{ sure.c.text }}</button> <b>{{ pct(sure.p) }}</b>
          </p>
          <p v-if="pairRanking.length" class="meta small">
            Mieux en 2 étapes : <button class="link" @click="usePair(pairRanking[0]!)">{{ pairRanking[0]!.steps.map(stepText).join(' → ') }}</button> <b>{{ pairRanking[0]!.approx ? '≈ ' : '' }}{{ pct(pairRanking[0]!.p) }}</b><span v-if="!pairRanking[0]!.verified" class="nv">non vérifié</span>
          </p>
        </template>
        <p v-if="wanted.length" class="chips">
          <button v-for="w in wanted" :key="w" :aria-label="`Ne plus vouloir : ${shownOf(w)}`" @click="wanted = wanted.filter((x) => x !== w)">{{ shownOf(w) }} <span aria-hidden="true">×</span></button>
          <span v-if="maxPalier" class="meta small">palier {{ maxPalier }}{{ maxPalier > 1 ? ' ou meilleur' : '' }}</span>
          <select v-if="wanted.length > 1" v-model="rankAll" aria-label="Chance affichée">
            <option :value="false">au moins un</option>
            <option :value="true">tous</option>
          </select>
        </p>
      </template>
      <p v-if="buildWant && !compact" class="goal">
        Ton build (« {{ buildWant.build }} », {{ buildWant.stage }}) vise : {{ buildWant.lines.join(' · ') }}
        <button v-if="buildWant.labels.length" class="small" @click="addBuildWanted">Mettre dans Je veux</button>
      </p>
      <label v-if="reachable.length" class="pick">
        Je veux
        <select value="" @change="want">
          <option value="">choisir une amélioration…</option>
          <template v-for="s in (['prefix', 'suffix'] as const)" :key="s">
            <optgroup :label="s === 'prefix' ? 'Préfixes' : 'Suffixes'">
              <option v-for="m in reachable.filter((m) => m.side === s)" :key="m.label" :value="m.label" :disabled="wanted.includes(m.label)">{{ m.shown }}</option>
            </optgroup>
          </template>
        </select>
      </label>


      <template v-if="!compact">
      <p v-if="ok.estimated.length" class="warn">
        Jeu en 1.0 : poids de {{ ok.estimated.length }} mods de cette classe estimés (poe2db ne les publie pas encore). Leurs chances sont non vérifiées.
      </p>
      <p v-if="ok.unknown.length" class="warn">
        Poids inconnu dans nos données : {{ ok.unknown.join(', ') }}. Leur chance affichée est trop basse (presque nulle si aucun palier n'est connu), et celle des autres mods un peu trop haute.
      </p>

      <template v-if="choices.length">
        <label class="pick">
          Choix
          <select v-model.number="selected">
            <template v-for="g in GROUPS" :key="g.id">
              <optgroup v-if="choices.some((c) => c.group === g.id)" :label="g.label">
                <option v-for="c in choices.filter((c) => c.group === g.id)" :key="c.i" :value="c.i">{{ choiceText(c) }}</option>
              </optgroup>
            </template>
          </select>
        </label>
        <p v-if="use && !use.verified" class="badge">non vérifié</p>
        <p v-if="use?.approx" class="meta">Trop d'objets possibles : chances approchées (≈).</p>
        <p v-if="use && prices" class="meta">Prix d'un essai : {{ costText(costOf(use)) }}</p>

        <table>
          <thead><tr><th>Voulu</th><th>Mod après usage</th><th class="num">Poids</th><th>Chance</th></tr></thead>
          <tbody>
            <template v-for="r in rows" :key="r.id">
              <tr>
                <td><input :id="r.id" v-model="wanted" type="checkbox" :value="r.label" /></td>
                <td>
                  <label :for="r.id"><span class="side">{{ r.side === 'prefix' ? 'P' : 'S' }}</span>{{ r.text }}</label>
                  <span v-if="r.unknown" class="nv">poids inconnu</span>
                  <span v-else-if="r.estimated" class="nv">poids estimé</span>
                  <span v-if="r.kept" class="kept">{{ r.p ? ' (gardé)' : ' (retiré à coup sûr)' }}</span>
                  <button v-else-if="r.tiers && use!.floor !== null" class="small" :aria-expanded="open === r.id" @click="open = open === r.id ? null : r.id">paliers</button>
                </td>
                <td class="num">{{ r.w === null ? '' : num(r.w) }}</td>
                <td class="num">{{ pct(r.p) }}</td>
              </tr>
              <tr v-if="open === r.id && r.tiers && !r.kept">
                <td colspan="4">
                  <table class="tiers">
                    <thead><tr><th>Palier</th><th>Niv.</th><th>Valeurs</th><th class="num">Poids</th><th class="num">Chance</th><th class="num">Cumul</th></tr></thead>
                    <tbody>
                      <tr v-for="t in tierRows(r)" :key="t.palier" :class="{ off: t.why }">
                        <td>P{{ t.palier }}</td><td>{{ t.ilvl }}</td><td>{{ t.values }}<span v-if="t.unknown" class="nv"> poids inconnu</span><span v-else-if="t.estimated" class="nv"> poids estimé</span></td><td class="num">{{ num(t.w) }}</td>
                        <td v-if="t.why" colspan="2" class="num">{{ t.why }}</td>
                        <template v-else><td class="num">{{ pct(t.p) }}</td><td class="num">{{ pct(t.cum) }}</td></template>
                      </tr>
                    </tbody>
                  </table>
                  <p class="meta">Cumul : ce palier ou un meilleur.</p>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
        <p v-if="totalWeight" class="meta">Poids total des mods possibles : {{ num(totalWeight) }}. Chance d'un mod = son poids ÷ ce total.</p>
        <p v-else-if="rows.some((r) => r.w !== null)" class="meta">Poids d'un mod : somme de ses paliers possibles. Cette orbe retire un mod ou en ajoute plusieurs : la chance ne se lit pas directement sur le poids.</p>
        <div v-if="wanted.length && use" class="sum">
          <p>Voulu : {{ wanted.map(shownOf).join(' · ') }}</p>
          <label class="pick">
            Palier voulu
            <select v-model.number="maxPalier">
              <option :value="0">tous les paliers</option>
              <option v-for="k in 5" :key="k" :value="k">{{ k === 1 ? 'palier 1 (le meilleur)' : `palier ${k} ou meilleur` }}</option>
            </select>
          </label>
          <p v-if="wanted.some((w) => ok!.unknown.includes(w))" class="warn">Un mod voulu a un poids inconnu : ses chances ci-dessous ne sont pas fiables.</p>
          <p v-else-if="wanted.some((w) => ok!.estimated.includes(w))" class="warn">Un mod voulu a un poids estimé : ses chances ci-dessous sont non vérifiées.</p>
          <p v-if="chance(use) === null" class="meta">Palier non calculé pour un Flux : le palier d'arrivée n'est écrit nulle part.</p>
          <p v-else>
            Avec ce choix, au moins un des mods voulus{{ !reached && wanted.some(held) ? ' encore absents' : '' }} : <b>{{ pct(chance(use)!) }}</b><br />
            Tous : <b>{{ pct(chance(use, true)!) }}</b>
          </p>
          <p class="rank-title">
            Meilleurs choix pour
            <select v-if="wanted.length > 1" v-model="rankAll" aria-label="Classer selon">
              <option :value="false">au moins un</option>
              <option :value="true">tous</option>
            </select>
            <span v-else>ce mod</span>,
            <select v-if="prices" v-model="rankBy" aria-label="Classer par">
              <option value="chance">par chance</option>
              <option value="cost">par coût moyen</option>
            </select>
            <span v-else>par chance (prix indisponibles)</span> :
          </p>
          <ul v-if="ranking.length" class="rank">
            <li v-for="x in ranking.slice(0, 5)" :key="x.c.i">
              <button class="link" @click="pick(x.c.i)">{{ x.c.text }}</button><b class="pc">{{ x.c.approx ? '≈ ' : '' }}{{ pct(x.p) }}</b><span v-if="!x.c.verified" class="nv">non vérifié</span>
            </li>
          </ul>
          <p v-else class="meta">Aucun choix ne donne ces mods en une fois.</p>
          <p class="rank-title">Enchaînements de 2 étapes qui font mieux :</p>
          <p v-if="pairError" class="error">Recherche impossible : {{ pairError }}</p>
          <p v-else-if="!pairs" class="meta">Recherche…</p>
          <ul v-else-if="pairRanking.length" class="rank">
            <li v-for="(x, k) in pairRanking.slice(0, 5)" :key="k">
              <button class="link" @click="usePair(x)">{{ x.steps.map(stepText).join(' → ') }}</button><b class="pc">{{ x.approx ? '≈ ' : '' }}{{ pct(x.p) }}</b><span v-if="!x.verified" class="nv">non vérifié</span>
            </li>
          </ul>
          <p v-else class="meta">Aucun enchaînement de 2 étapes ne fait mieux qu'une seule.</p>
          <p v-if="pairRanking.some((x) => x.approx)" class="meta small">≈ : trop d'objets possibles après l'alchimie, chance mesurée sur 300 d'entre eux. Clique l'enchaînement pour un calcul plus précis.</p>
          <p v-if="pairRanking.length" class="meta small">Les autres mods de l'objet peuvent changer en route : coche aussi ceux à garder, avec « tous ».</p>
          <p v-if="maxPalier" class="meta small">
            Avec un palier voulu, une essence dont le palier n'est pas connu (parfaite, par exemple) ne compte pas.
          </p>
          <p v-if="prices && rankBy === 'cost'" class="meta small">
            Coût moyen = prix d'un essai ÷ chance : juste seulement si chaque essai repart du même objet.
            « ? » : peu d'échanges sur poe.ninja, prix peu fiable.
          </p>
          <button class="small" @click="clearWanted">Tout décocher</button>
        </div>
      </template>

      <p v-if="fracture.length" class="meta">
        Orbe de fracture : chaque mod a 1 chance sur {{ fracture.length }} ({{ pct(fracture[0]!.p) }}) d'être fracturé, non vérifié<template v-if="prices">
        · {{ costText(itemCost(prices, 'Fracturing Orb')) }}</template>.
      </p>
      <p v-if="ok.item.modIds.length && !ok.item.corrupted && !ok.item.locked" class="meta">
        Forge de la ligue (Fer, Peau, Or, Pierre de sang, Fiole de sang) : le mod choisi devient un mod fissuré tiré au hasard. GGG ne publie ni les mods possibles ni leurs chances : pas calculé.
      </p>

      <details class="sim">
        <summary>Simulateur : plusieurs orbes à la suite</summary>
        <p class="meta">Chaque étape s'applique à tous les objets possibles après la précédente. Si une étape ne peut pas servir sur l'un d'eux, il reste tel quel : on suppose que tu sautes cette étape.</p>
        <ol v-if="steps.length" class="steps">
          <li v-for="(s, k) in steps" :key="k">
            {{ s.text }}<button class="small" :aria-label="`Retirer l'étape ${k + 1}`" @click="steps.splice(k, 1)">×</button>
          </li>
        </ol>
        <label class="pick">
          Étape
          <select v-model.number="stepPick">
            <template v-for="g in GROUPS" :key="g.id">
              <optgroup v-if="stepOptions.some((o) => o.group === g.id)" :label="g.label">
                <template v-for="(o, k) in stepOptions" :key="k">
                  <option v-if="o.group === g.id" :value="k">{{ o.text }}</option>
                </template>
              </optgroup>
            </template>
          </select>
          <button :disabled="steps.length >= MAX_STEPS" @click="steps.push(stepOptions[stepPick]!)">Ajouter</button>
        </label>
        <p>
          <button :disabled="!steps.length || simBusy" @click="simulate">{{ simBusy ? 'Calcul en cours…' : 'Calculer la suite' }}</button>
          <button v-if="steps.length" class="small" @click="steps = []">Vider</button>
        </p>
        <p v-if="suite" class="meta">Résultat affiché plus haut, dans « Choix » : {{ suite.text }}.</p>
        <p v-if="suite?.approx" class="meta">Trop d'objets possibles : chances approchées, sur 10 000 objets par étape (0,6 point d'écart au plus dans nos essais).</p>
        <template v-if="suite">
          <p v-for="(q, k) in suite.skipped.map((x, n) => ({ x, n })).filter((s) => s.x > 1e-9)" :key="k" :class="q.x > 1 - 1e-9 ? 'warn' : 'meta'">
            Étape {{ q.n + 1 }} : {{ q.x > 1 - 1e-9 ? 'ne sert jamais ici, elle est ignorée' : `sautée dans ${pct(q.x)} des cas` }}.
          </p>
        </template>
        <p v-if="simError" class="error">Calcul impossible : {{ simError }}</p>
      </details>

      <details v-if="ok.desecrations.length">
        <summary>Désécration : chances inconnues</summary>
        <p class="meta">Poids des mods et nombre de choix au Puits des âmes non publiés ; le Puits peut aussi proposer des mods ordinaires.</p>
        <label class="pick">
          Omen
          <select v-model="desOmen">
            <option value="">aucun</option>
            <option v-for="o in ok.desecrationOmens" :key="o.id" :value="o.id" :disabled="!ok.desecrations[0]!.omens[o.id]">
              {{ o.name }} : {{ DES_OMEN[o.id] }}<template v-if="!ok.desecrations[0]!.omens[o.id]"> (armes et bijoux seulement)</template><template v-if="prices"> · {{ costText(itemCost(prices, o.en)) }}</template>
            </option>
          </select>
        </label>
        <p v-for="d in ok.desecrations" :key="d.bone">{{ d.bone }} : {{ desList(d).length }} mod(s) profané(s) possible(s)</p>
        <ul class="current">
          <li v-for="id in desList(ok.desecrations[0]!)" :key="id">
            <span class="side">{{ ok.mods[id]!.side === 'prefix' ? 'P' : 'S' }}</span>{{ ok.mods[id]!.shown }}
          </li>
        </ul>
        <p v-if="ok.desecrations[0]!.removal.length" class="meta">
          Objet plein : un mod actuel est retiré au hasard ({{ pct(ok.desecrations[0]!.removal[0]!.p) }} chacun, non vérifié).
        </p>
      </details>
      </template>
    </template>

    <details v-if="vaal?.outcomes.length && (uniq || !compact)">
      <summary>Orbe Vaal : chances non publiées</summary>
      <p class="meta">GGG ne publie pas les chances : parts égales supposées entre les résultats <span class="nv">non vérifié</span>. L'objet devient corrompu dans tous les cas.</p>
      <table>
        <thead><tr><th>Résultat</th><th class="num">Chance</th></tr></thead>
        <tbody>
          <tr v-for="o in vaal.outcomes" :key="o.kind"><td>{{ VAAL[o.kind] }}</td><td class="num">{{ pct(o.p) }}</td></tr>
        </tbody>
      </table>
      <template v-if="vaal.enchants.length">
        <p class="meta">
          Enchantement : 1 parmi {{ vaal.enchants.length }}, chacun aussi probable comme dans Craft of Exile, soit {{ pct(enchantShare()) }} chacun <span class="nv">non vérifié</span> :
        </p>
        <ul class="current">
          <li v-for="e in vaal.enchants" :key="e.label">{{ e.label }}</li>
        </ul>
      </template>
      <p v-if="prices" class="meta">Prix de l'Orbe Vaal : {{ costText(itemCost(prices, 'Vaal Orb')) }}</p>
    </details>
    </template>

    <template v-else-if="tab === 'prix'">
    <p v-if="stack" class="card">
      {{ stack.name }} :
      <template v-if="stackCost"><strong>{{ costText(stackCost) }}</strong><template v-if="stack.count > 1"> l'unité · {{ stack.count }} = <strong>{{ money(stackCost.div * stack.count) }}{{ stackCost.unsure ? ' ?' : '' }}</strong></template>
        <span class="meta small"> (poe.ninja, {{ prices!.league }}<template v-if="stackCost.unsure"> ; « ? » : peu d'échanges, prix peu fiable</template>)</span></template>
      <template v-else-if="prices">prix inconnu. L'overlay relève les prix des orbes, essences, omens et Flux échangés sur poe.ninja.</template>
      <template v-else>prix indisponibles (poe.ninja pas encore lu, ou pas de connexion).</template>
    </p>
      <p v-else class="hint">Survole une orbe, une essence ou un omen et appuie sur <kbd>{{ hotkey }}</kbd> : son prix s'affiche ici.</p>
      <div v-if="ok || uniq" class="card">
        <p class="name">{{ uniq ? uniq.name : ok!.item.baseName }}</p>
        <template v-if="!prefs.market">
          <p class="meta small">Voir ici les annonces d'objets semblables : l'overlay interroge le site d'échange officiel, sans ton compte. GGG n'autorise pas officiellement les outils tiers à le faire : c'est à toi de choisir.</p>
          <p><button @click="setPref('market', true)">Activer les prix des annonces</button></p>
        </template>
        <p v-else-if="!market" class="meta">Recherche des annonces…</p>
        <p v-else-if="'error' in market" class="warn">Annonces non lues : {{ market.error }}</p>
        <template v-else>
          <p v-if="market.mods" class="meta small">
            <select :value="market.min" aria-label="Mods en commun au moins" @change="loadMarket(Number(($event.target as HTMLSelectElement).value))">
              <option v-for="k in market.mods" :key="k" :value="k">au moins {{ k }} mod{{ k > 1 ? 's' : '' }} sur {{ market.mods }}</option>
            </select>
            au même palier ou mieux
          </p>
          <table v-if="market.offers.length">
            <thead><tr><th>Prix demandé</th><th class="num">Environ</th><th v-if="market.mods" class="num">Mods</th><th class="num">Depuis</th></tr></thead>
            <tbody>
              <tr v-for="(o, k) in market.offers" :key="k">
                <td>{{ offerText(o) }}</td>
                <td class="num">{{ offerDiv(o) === null ? '?' : money(offerDiv(o)!) }}</td>
                <td v-if="market.mods" class="num">{{ o.common }}/{{ market.mods }}</td>
                <td class="num">{{ ago(o.indexed) }}</td>
              </tr>
            </tbody>
          </table>
          <p v-else class="meta">Aucune annonce. Essaie avec moins de mods en commun.</p>
          <p v-if="market.offers.length" class="meta small">{{ market.total }} annonce{{ market.total > 1 ? 's' : '' }}, les moins chères d'abord : prix demandés, pas prix de vente.</p>
        </template>
        <a v-if="tradeUrl" :href="tradeUrl" target="_blank" title="Ouvre la recherche dans ton navigateur : achat immédiat, les moins chers d'abord">Voir sur le site d'échange</a>
        <span v-else class="meta">Lien indisponible : la ligue n'est pas encore lue sur poe.ninja.</span>
      </div>
      <div class="card">
        <p class="name">Mes objets en vente</p>
        <p v-if="!prefs.market || !prefs.account" class="meta small">Le prix de tous tes objets mis en vente, d'un seul appui. Active les annonces et écris ton nom de compte dans <button @click="tab = 'reglages'">Réglages</button></p>
        <template v-else>
          <p><button :disabled="sales.busy" @click="priceSales">{{ sales.busy ? 'Recherche en cours…' : 'Chercher les prix' }}</button> <span class="meta small">ou <kbd>F3</kbd> en jeu<template v-if="sales.list.length"> · {{ sales.list.filter((s) => s.text !== undefined).length }}/{{ sales.list.length }}</template></span></p>
          <p v-if="sales.busy && sales.wait" class="meta small">Le site d'échange demande d'attendre : reprise toute seule à {{ new Date(sales.wait).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) }}.</p>
          <p v-if="sales.error" class="warn small">Recherche arrêtée : {{ sales.error }}</p>
          <table v-if="sales.list.length">
            <thead><tr><th>Objet</th><th class="num">Ton prix</th><th class="num">Semblables</th></tr></thead>
            <tbody>
              <tr v-for="(s, k) in sales.list" :key="k">
                <td>{{ s.name }}<br /><span class="meta small">{{ s.tab }}, colonne {{ s.x + 1 }}, ligne {{ s.y + 1 }}</span></td>
                <td class="num">{{ s.asked ? offerText(s.asked) : '?' }}</td>
                <td class="num">{{ s.text === undefined ? '…' : s.text ?? 'aucune annonce' }}</td>
              </tr>
            </tbody>
          </table>
          <p v-if="sales.list.length" class="meta small">Prix demandés par les autres vendeurs, pas prix de vente. Orbes et gemmes non comptées.<template v-if="sales.total > 100"> Le site ne donne que 100 de tes {{ sales.total }} objets.</template></p>
        </template>
      </div>
    </template>

    <template v-else-if="tab === 'build'">
      <BuildTab :builds="builds" :compact="compact" />
      <div v-if="buildWant && ok && compact" class="card">
        <p class="meta small">Vise sur cet objet ({{ ok.item.baseName }})</p>
        <ul class="current"><li v-for="l in buildWant.lines" :key="l">{{ l }}</li></ul>
        <button v-if="buildWant.labels.length" @click="addBuildWanted(); tab = 'craft'">Mettre dans Je veux</button>
      </div>
    </template>

    <template v-else-if="tab === 'reglages'">
    <p class="hotkey">
      <span v-if="capturing">Appuie sur la touche ou le bouton de souris voulu (pas Ctrl, Alt ni C ; Échap : annuler)…</span>
      <span v-else>Touche de copie dans le jeu : <kbd>{{ hotkey }}</kbd></span>
      <button v-if="!capturing" @click="changeHotkey">Changer</button>
    </p>
    <label class="set"><input type="checkbox" :checked="prefs.hover" @change="setPref('hover', ($event.target as HTMLInputElement).checked)" /> Prix affichés sur les objets, sans touche (orbes, essences, présages, runes… ; objets uniques : au survol)</label>
    <p v-if="prefs.hoverError" class="warn small">{{ prefs.hoverError }}</p>
    <label class="set"><input type="checkbox" :checked="prefs.market" @change="setPref('market', ($event.target as HTMLInputElement).checked)" /> Annonces du site d'échange dans l'onglet Prix (non autorisé officiellement par GGG)</label>
    <label v-if="prefs.market && prefs.collect" class="set"><input type="checkbox" :checked="prefs.collect.on" @change="setPref('collect', ($event.target as HTMLInputElement).checked)" /> Réserve de prix, remplie quand le jeu est fermé ({{ prefs.collect.count.toLocaleString('fr-FR') }} annonces)</label>
    <form v-if="prefs.market" class="set" @submit.prevent="saveAccount">
      <input :value="accountDraft ?? prefs.account" placeholder="Nom#1234" aria-label="Nom de compte Path of Exile" @input="accountDraft = ($event.target as HTMLInputElement).value" />
      <button>Enregistrer</button>
    </form>
    <p v-if="accountBad" class="warn small">Écris le nom complet, avec # et les chiffres (exemple : Nom#1234).</p>
    <p v-if="prefs.market" class="meta small">Ton nom de compte sert au prix de tes objets en vente (<kbd>F3</kbd>). Il est envoyé au site d'échange officiel, et nulle part ailleurs. Jamais de mot de passe. Vide : rien n'est envoyé.</p>
    <footer>
      <span>
        Outil non affilié à Grinding Gear Games. Données de jeu © GGG. Builds : codes Path of Building (PoB2, licence MIT).
        <template v-if="prices"><br />Prix : poe.ninja, ligue {{ prices.league }}, relevés à {{ new Date(prices.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) }}.</template>
      </span>
      <button @click="quit">Quitter</button>
    </footer>
    </template>
    </div>

    <nav aria-label="Onglets">
      <button v-for="t in TABS" :key="t.id" :aria-current="tab === t.id ? 'page' : undefined" @click="tab = t.id">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="t.icon" /></svg>{{ t.label }}
      </button>
    </nav>
  </main>
</template>

<style>
:root { color-scheme: dark; }
body { margin: 0; background: #15171c; color: #e6e1d6; font: 14px/1.4 'Segoe UI', system-ui, sans-serif; }
main { display: flex; flex-direction: column; max-height: 100vh; box-sizing: border-box; border: 1px solid #3a3f4a; }
/* hauteur minimum : les onglets, en bas, bougent le moins possible d'un onglet à l'autre */
.body { display: flex; flex-direction: column; gap: 8px; min-height: 130px; padding: 4px 12px 12px; overflow-y: auto; overflow-x: hidden; }
.body > * { flex-shrink: 0; }
.body-in { display: flex; flex-direction: column; gap: 8px; }
nav { display: flex; flex-shrink: 0; background: #0f1115; border-top: 1px solid #3a3f4a; }
nav button { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 6px 2px; background: none; border: 0; border-top: 2px solid transparent; border-radius: 0; color: #a9a49a; font-size: 11px; }
nav button:hover { color: #e6e1d6; }
nav button[aria-current] { color: #e3c27e; border-top-color: #e3c27e; background: #1d2027; }
nav svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.set { display: flex; gap: 6px; align-items: baseline; }
.asked { display: block; width: 100%; text-align: left; margin-bottom: 8px; padding: 6px 10px; }
.asked strong { color: #e3c27e; }
.name { font-size: 16px; font-weight: 600; }
.top { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.big { font-size: 26px; font-weight: 600; line-height: 1.1; color: #e3c27e; white-space: nowrap; }
.card { background: #20242c; border-radius: 6px; padding: 8px 10px; }
.card a { color: #c8a96b; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.chips button { text-align: left; font-size: 12px; }
.chips select { flex: none; }
header { flex-shrink: 0; padding: 8px 12px; display: flex; justify-content: space-between; align-items: center; -webkit-app-region: drag; }
h1 { margin: 0; font-size: 15px; color: #c8a96b; }
button { -webkit-app-region: no-drag; background: #2a2e37; color: inherit; border: 1px solid #444a56; border-radius: 4px; padding: 2px 10px; cursor: pointer; }
button:focus-visible, select:focus-visible, input:focus-visible { outline: 2px solid #c8a96b; }
.close { font-size: 18px; margin-left: 8px; }
footer button { color: #e6e1d6; }
.drag { font-size: 11px; font-weight: 400; color: #7d796f; margin-left: 6px; }
p { margin: 0; }
.meta { color: #a9a49a; }
.meta a { color: #c8a96b; }
.hint { color: #a9a49a; }
.error, .warn { color: #e8846b; }
.current { margin: 0; padding: 0; list-style: none; }
.side { display: inline-block; width: 18px; color: #8fa9d6; font-weight: 600; }
.pick { display: flex; gap: 8px; align-items: center; }
select { flex: 1; min-width: 0; background: #2a2e37; color: inherit; border: 1px solid #444a56; border-radius: 4px; padding: 3px; }
.badge { align-self: flex-start; background: #5a3d1e; color: #f0c98a; border-radius: 4px; padding: 1px 8px; font-size: 12px; }
table { border-collapse: collapse; width: 100%; }
th { text-align: left; font-weight: 500; color: #a9a49a; border-bottom: 1px solid #333; padding: 0 4px; }
td { padding: 2px 4px; border-bottom: 1px solid #23262d; vertical-align: top; }
.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.kept { color: #a9a49a; }
.sum { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; background: #1f2a1f; border-radius: 4px; padding: 6px 8px; }
.sum select { flex: none; }
.rank { margin: 0; padding-left: 20px; }
.link { background: none; border: none; padding: 0; color: #c8a96b; text-align: left; text-decoration: underline; }
.pc, .nv { margin-left: 6px; }
.nv { color: #f0c98a; font-size: 11px; }
.goal { margin: 0; padding: 6px 8px; border-radius: 4px; background: #24331f; color: #cfe3c0; }
.track { display: flex; flex-direction: column; gap: 2px; padding: 6px 8px; border-radius: 4px; background: #1d2230; }
.gain { color: #9fd38a; }
.loss { color: #e8846b; }
.update { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0; padding: 6px 8px; border-radius: 4px; background: #24331f; color: #cfe3c0; }
.tier { margin-left: 6px; color: #a9a49a; font-size: 11px; white-space: nowrap; }
button.small { font-size: 11px; padding: 0 6px; margin-left: 4px; }
.tiers { font-size: 12px; }
.tiers .off { color: #7d796f; }
.steps { margin: 0; padding-left: 20px; }
.small { font-size: 12px; }
summary { cursor: pointer; color: #c8a96b; }
details { display: flex; flex-direction: column; gap: 4px; }
.hotkey { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
kbd { background: #2a2e37; border: 1px solid #444a56; border-radius: 3px; padding: 0 4px; font: inherit; }
footer { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 11px; color: #7d796f; }
</style>
