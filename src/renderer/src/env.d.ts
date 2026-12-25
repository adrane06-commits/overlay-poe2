declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent;
  export default component;
}

/** Un build tel que le processus principal l'envoie (src/main/index.ts, buildView) : textes déjà en français. */
/** icon, w, h : image officielle (serveur d'images de GGG) et taille dans l'inventaire, si l'objet est connu. */
interface BuildItemView { slot: string; rarity: 'normal' | 'magic' | 'rare' | 'unique'; name: string; base?: string; note?: string; lines: import('../../engine/build.ts').ItemLine[]; icon?: string; w?: number; h?: number }
/** otherTree : version de l'arbre du build, si ce n'est pas celle de nos données. */
interface StageView { title: string; passives: number; attributes: string; unknownPassives: number; otherTree?: string; skills: import('../../engine/build.ts').BuildSkill[]; items: BuildItemView[] }
interface BuildEntry {
  key: string; name: string; site: string; stage: number;
  file: boolean; // fichier .build d'un site, mis par le joueur dans le dossier du planificateur (lu, jamais modifié)
  view: Omit<import('../../engine/build.ts').Build, 'stages'> & { stages: StageView[] };
}
/** current : build suivi ; open : build qui vient d'être importé ; message : erreur ou fichiers non écrits ; fileErrors : .build illisibles. */
interface BuildsView { builds: BuildEntry[]; current?: string; message?: string; open?: string; fileErrors?: string[] }
/** Mods que le build suivi vise pour un type d'objet : labels (clés de « Je veux »), lines (textes affichés). */
interface BuildWanted { build: string; stage: string; labels: string[]; lines: string[] }

/** hover : prix au survol ; market : annonces du site d'échange dans l'overlay ; hoverError : pourquoi le survol ne marche pas. */
interface Prefs { hover: boolean; market: boolean; collect: { on: boolean; count: number } | null; hoverError: string; account: string }
/** Prix des objets mis en vente. text : prix d'annonces semblables ; undefined : pas encore cherché ; null : aucune annonce. */
interface Sales { busy: boolean; wait?: number; error?: string; total: number; list: { name: string; base: string; tab: string; x: number; y: number; asked: { amount: number; currency: string } | null; text?: string | null }[] }

/** Pont exposé par src/preload/index.ts. */
interface Window {
  overlay: {
    onItem(cb: (view: unknown) => void): void;
    onEcran(cb: (t: { name: string; base: string; classId: string; rows: { text: string; label?: string; detail?: string }[] }) => void): void;
    onHotkey(cb: (label: string) => void): void;
    onPrices(cb: (prices: unknown) => void): void;
    onUpdate(cb: (version: string, web: boolean) => void): void;
    onPatch(cb: (p: { game: string; data: string }) => void): void;
    onBuilds(cb: (s: BuildsView) => void): void;
    refreshBuilds(): void;
    setStage(key: string, stage: number): void;
    deleteBuild(key: string): void;
    buildWanted(itemClass: string): Promise<BuildWanted | null>;
    installUpdate(): void;
    captureHotkey(): void;
    simulate(item: unknown, steps: unknown): Promise<unknown>;
    plan(item: unknown, wanted: string[], all: boolean, max: number): Promise<unknown>;
    onPrefs(cb: (p: Prefs) => void): void;
    setPref(key: 'hover' | 'market' | 'collect', on: boolean): void;
    setAccount(name: string): void;
    priceSales(): void;
    onSales(cb: (s: Sales) => void): void;
    market(query: unknown, min?: number): Promise<import('../../main/market.ts').Market | { error: string }>;
    gameSearch(query: string, kind: string): Promise<import('../../main/game.ts').Hits>;
    gameEntry(i: number): Promise<import('../../main/game.ts').Card | null>;
    gameSurvival(opt: { topic?: import('../../engine/survival.ts').Topic; start?: number }): Promise<import('../../main/game.ts').SurvivalView | null>;
    gameDamage(): Promise<import('../../main/game.ts').DamageView | { error: string } | null>;
    gameBoost(group: number, goal: import('../../engine/damage.ts').Goal): Promise<import('../../main/game.ts').BoostView | { error: string } | null>;
    /** Les solutions déjà trouvées, pendant le calcul. Rend de quoi arrêter d'écouter. */
    onBoost(cb: (b: import('../../main/game.ts').BoostView) => void): () => void;
    gameAsk(q: string): Promise<import('../../engine/question.ts').Asked | null>;
    gameIdea(opt: import('../../main/game.ts').IdeaOpt): Promise<import('../../main/game.ts').IdeaView | null>;
    gameBuild(opt: import('../../main/game.ts').BuildAsk): Promise<import('../../main/game.ts').BuildIdea | null>;
    gameVersus(copied: import('../../engine/copied.ts').Copied): Promise<import('../../main/game.ts').Versus | null>;
    gamePartners(i: number): Promise<import('../../main/game.ts').Hit[]>;
    gameFind(name: string): Promise<number | null>;
    hide(): void;
    fit(height: number | null): void;
    quit(): void;
  };
}
