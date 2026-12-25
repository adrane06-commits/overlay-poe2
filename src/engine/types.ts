// Formes des données de patch (data/patches/<patch>/), telles que publiées par POE2_HTC.
import type { Cost, Effect } from './effects.ts';

export interface Tier {
  name: string;
  ilvl: number;
  weight: number;
  ranges: number[][]; // [min, max] par valeur affichée
  stats: string[]; // ids de stats du jeu
  weightSource?: string; // poids estimé par POE2_HTC (« inferred:… ») ou inconnu (« placeholder:… ») : poe2db ne l'a pas encore publié
}

export interface Mod {
  id: string; // ex. "Rings/IncreasedLife"
  type: 'prefix' | 'suffix';
  family: string; // groupe d'exclusion : deux mods de la même famille ne cohabitent pas
  families?: string[]; // quand un mod appartient à plusieurs familles
  source: 'normal' | 'essence' | 'perfect_essence' | 'desecrated' | 'conquerors'; // conquerors : mods « de Sang » (1.0), lus seulement
  tags?: string[]; // ex. « amanamu_mod » : seigneur d'un mod profané
  text: string;
  tiers: Tier[]; // du plus bas au plus haut ilvl
  weightsAssumed?: boolean; // au moins un palier au poids estimé ou inconnu (weightSource)
}

type Pool = { prefixes: string[]; suffixes: string[] };

export interface BaseClass {
  id: string; // ex. "Rings"
  bases: string[]; // noms de bases ("Gold Ring", ...)
  class: string; // classe d'objet anglaise du jeu (« Body Armours »), lue par l'import de Craft of Exile
  pools: { normal: Pool; desecrated?: Pool };
}

/** Essence : nom anglais sans « Essence of » (ex. « the Body ») et, par force, les mods garantis de chaque classe. */
export interface Essence { name: string; tiers: Record<'LESSER' | 'NORMAL' | 'GREATER' | 'PERFECT', string[]> }

/** Enchantement de corruption (Orbe Vaal), RePoE. spawn : [tag, poids] dans l'ordre du jeu ; le premier tag que la base porte décide. */
export interface Enchant { id: string; text: string; stats: string[]; ranges: number[][]; spawn: [string, number][] }
/** Enchantements, et classe et tags de chaque base (nom anglais), pour savoir lesquels elle peut recevoir. */
export interface Corruption { enchants: Enchant[]; bases: Record<string, { cls: string; tags: string[] }> }

/**
 * Données du suivi de build (RePoE) : numéro d'un passif de l'arbre → son id du jeu (« lightning14 », clé des fichiers .build),
 * gemme (id du jeu) → nom anglais et type, ascendance (nom anglais) → id du jeu (« Warrior1 »).
 */
export interface BuildData {
  passives: Record<string, string>;
  gems: Record<string, { en: string; type: 'active' | 'spirit' | 'support' }>;
  ascendancies: Record<string, string>;
}

/** Image officielle d'un objet (serveur d'images de GGG, données d'EE2) et sa taille dans l'inventaire, en cases. */
export interface Icon { icon: string; w: number; h: number }
/** Images par nom anglais : des bases et des uniques. */
export interface Icons { bases: Record<string, Icon>; uniques: Record<string, Icon> }

/** game : version du jeu de ces données (« 0.5.5.8 », export RePoE). */
/** leagueStats : textes français des mods « de Sang » → ids de stats (absents d'Exiled Exchange 2, scripts/fetch-league.ts). */
export interface PatchData { mods: Map<string, Mod>; classes: BaseClass[]; essences: Essence[]; corruption: Corruption; game: string; leagueStats?: Record<string, string[]> }

/** Objet tel que lu : sa classe, son niveau, sa rareté, s'il est corrompu et les ids des mods présents. */
export interface Item {
  classId: string;
  ilvl: number;
  rarity: 'normal' | 'magic' | 'rare';
  corrupted: boolean; // un objet corrompu ne peut plus être modifié par les orbes
  extra?: string[]; // mods qu'une rune sertie ajoute aux tirages (« Peut générer des modificateurs de Chronomancie »)
  locked?: string; // ligne du jeu qui interdit aussi les orbes : « Reflété », « Sanctifié » ou « Non modifiable »
  modIds: string[];
  fractured?: string[]; // mods fissurés : « locking it in place », aucune orbe ne les retire
  desecrated?: string[]; // mods profanés révélés : retirables comme les autres, mais plus de désécration possible
  crafted?: string[]; // mods d'artisanat (« Artisanat » en jeu, ou ajoutés par un alliage) : un seul par objet depuis la 0.5
  /** Niveau du palier de chaque mod (« modifier level »), connu pour un objet lu en jeu, pas pour un mod ajouté par le calcul. */
  levels?: Record<string, number>;
  /** Mod ajouté par le calcul : niveau minimum de l'orbe qui l'a tiré (Greater, Perfect ; absent : 0), pour la chance de chaque palier. */
  floors?: Record<string, number>;
  /** Mod ajouté par une essence : son palier fixe (1 = le meilleur), s'il est connu. */
  essencePaliers?: Record<string, number>;
}

/** Ce qu'une ligne donne ou ce dont elle profite (src/engine/synergy.ts). limits : la ligne ne parle que d'attaques, de sorts… ; on : rune, classes d'objets où la ligne agit. */
export interface Role { theme: string; dir: 'give' | 'want'; line: number; limits?: string[]; weapons?: string[]; on?: string[] }
/** Une chose du jeu (data/patches/<patch>/game.json). lines : textes français du jeu, mots-clés entre crochets ([Clé|texte]). */
export interface GameEntry {
  kind: 'gem' | 'support' | 'unique' | 'passive' | 'small' | 'rune' | 'currency' | 'mod' | 'base';
  name: string; en: string; sub: string; lines: string[];
  /** Lignes restées en anglais, faute de texte français. */
  english?: number[];
  roles?: Role[];
  /** Compétence : types du jeu, armes acceptées, soutiens conseillés par le jeu (rangs dans entries). */
  types?: string[]; weapons?: string[]; advised?: number[];
  /** Types des autres compétences que donne la même gemme. */
  more?: string[][];
  /** Passif ou rune : ce qui change la survie et se calcule (effects.ts). */
  effects?: Effect[];
  /** Compétence ou soutien : ce qu'il coûte en Vie. Passif ou compétence : barrière qu'il donne. */
  costs?: Cost[]; guard?: { pct: number; max: number; seconds: number };
  /** Soutien : sa couleur ; compétence : les attributs qu'elle demande (r Force, g Dextérité, b Intelligence ; « rg » : deux). */
  color?: string;
  /** Donnée par un objet ou une ascendance, pas une gemme à trouver. */
  granted?: true;
  /** Soutien : types acceptés et refusés ; family : même soutien à un autre niveau. */
  allow?: string[]; exclude?: string[]; family?: string;
  ascendancy?: string; slot?: string;
  /** Passif : son identifiant dans l'arbre. Objet : sa classe dans le jeu (« Two Hand Mace »). */
  id?: string; cls?: string;
  /** Petit passif : tous les points de l'arbre qui ont ce même texte. */
  ids?: string[];
  /** Passif qui en remplace un autre, au même point de l'arbre, pour une classe (« Druid ») ou une ascendance (« Witch3b »). */
  only?: string;
  /** Unique, ou objet du build : chiffres comparables (itemstats.ts), sans les lignes propres à une variante (varies : il y en a). */
  stats?: Record<string, [number, number]>; varies?: true;
  rest?: string[]; // objet du build importé : ses lignes qui n'entrent dans aucun chiffre
  /** Base d'armure, ou unique posé dessus : défenses de la base (itemstats.ts, Defence). Objet du build : sa qualité ; noDef : pièce d'armure dont la base est inconnue ou a plusieurs valeurs. */
  def?: [number, number, number, number]; quality?: number; noDef?: true;
  /** Même base : blocage et malus de vitesse (itemstats.ts, Piece). */
  piece?: { block?: number; slow?: number };
  /** Arme d'attaque : ce qu'elle frappe sans mods (itemstats.ts, WeaponBase). noDef vaut aussi pour elle. */
  arm?: { ms: number; crit: number; dmg: Partial<Record<'Physical' | 'Fire' | 'Cold' | 'Lightning' | 'Chaos', [number, number]>> };
}
export interface Tree { links: [string, string][]; starts: Record<string, string[]> }
export interface GameData { source: string; terms: Record<string, [string, string]>; entries: GameEntry[] }
