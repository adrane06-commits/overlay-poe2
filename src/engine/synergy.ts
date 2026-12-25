// Synergies tirées des textes du jeu : ce qu'une ligne DONNE (gèle, génère de la Rage…) et ce dont elle PROFITE (« contre les ennemis gelés »,
// « par Rage »). Les règles lisent l'anglais, plus régulier ; scripts/fetch-game.ts range le résultat dans game.json. Rien n'est jugé fort ou faible.
import type { GameData, GameEntry, Role } from './types.ts';

interface Theme { fr: string; give: RegExp; want: RegExp }
/** Altération ou état mis sur l'ennemi. verb : « Freeze », adj : « Frozen », noun : « Freeze ». */
const state = (fr: string, verb: string, adj: string, noun = verb, extra?: { give?: string; want?: string }): Theme => ({
  fr,
  give: new RegExp(`chance to (?:\\w+ )?(?:inflict )?${verb}\\b|\\b(?:${verb}s|${verb}(?:ing)?) (?:nearby |all |the )?(?:enem|target)|\\b(?:inflict|appl|caus|spread)\\w*[^.]{0,40}\\b(?:${noun}|${adj})\\b|\\b${noun} (?:Buildup|chance|Magnitude)|Magnitude of ${noun}|contributes? to[^.]*\\b${noun}${extra?.give ? `|${extra.give}` : ''}`, 'i'),
  want: new RegExp(`\\b(?:against|to|on|from|of|by|hitting|killing|kill|near|if|while|when|each|per|consum\\w*)\\b[^.]{0,30}\\b${adj} (?:enem|target|monster)|consum\\w*[^.]{0,30}\\b(?:${noun}|${adj})\\b|\\b(?:when|if|each time|whenever|after)\\b[^.]{0,20}\\byou(?:'ve| have)? ${verb}\\b|enemies (?:you|that are|affected by)[^.]{0,8} ?(?:${verb}|${adj})\\b${extra?.want ? `|${extra.want}` : ''}`, 'i'),
});
/** Ressource du personnage : on la gagne, ou on s'en sert. */
const pool = (fr: string, noun: string, more?: { give?: string; want?: string }): Theme => ({
  fr,
  give: new RegExp(`\\b(?:gain|grant|generat|creat|obtain|build)\\w*\\b[^.]{0,30}\\b${noun}\\b|\\+\\S+ to (?:maximum )?${noun}\\b${more?.give ? `|${more.give}` : ''}`, 'i'),
  want: new RegExp(`\\b(?:per|for each|for every|every|while|if|when|whenever)\\b[^.]{0,40}\\b${noun}\\b|\\b(?:consum|spend|expend|remov|us)(?:e|es|ing|ed)?\\b[^.]{0,25}\\b${noun}\\b|${noun} (?:also )?(?:grants|costs?)\\b|costs?[^.]{0,20}\\b${noun}\\b${more?.want ? `|${more.want}` : ''}`, 'i'),
});
/** Façon de jouer : la compétence en est une (types du jeu), le reste l'améliore. Seul « want » est lu dans les textes. */
const NEVER = /$^/;
const style = (fr: string, want: string): Theme => ({ fr, give: NEVER, want: new RegExp(want, 'i') });

const DMG = (n: string) => `(?:increased|more|extra|added|gain|deal|penetrat\\w*)[^.]{0,40}\\b${n}\\b[^.]{0,12}\\b(?:Damage|Resistance)`;
export const THEMES: Record<string, Theme> = {
  freeze: state('Gel', 'Freeze', 'Frozen'),
  chill: state('Frigorification', 'Chill', 'Chilled', 'Chill'),
  ignite: state('Embrasement', 'Ignite', 'Ignited', 'Ignite', { give: '\\bFlammability', want: '\\bBurning Enem' }),
  shock: state('Électrocution', 'Shock', 'Shocked'),
  electrocute: state('Foudroiement', 'Electrocute', 'Electrocuted', '(?:Electrocute|Electrocution)'),
  bleed: state('Saignement', '(?:Bleed|Bleeding)', 'Bleeding', 'Bleeding', { want: '\\bBlood Loss' }),
  poison: state('Poison', 'Poison', 'Poisoned'),
  armourBreak: state("Bris d'armure", 'Break Armour', '(?:Broken Armour|Armour Broken|Fully Armour Broken)', 'Armour Break', { give: '\\bbreaks? \\S*%? ?(?:increased |of )?(?:\\S+ )?Armour', want: 'Fully Broken Armour|Fully Break' }),
  heavyStun: state('Étourdissement massif', 'Heavy Stun', 'Heavy Stunned', 'Stun', { want: 'Primed for Stun|Crushing Blow' }),
  daze: state('Hébétement', 'Daze', 'Dazed'),
  pin: state('Verrouillage', 'Pin', 'Pinned'),
  blind: state('Aveuglement', 'Blind', 'Blinded'),
  maim: state('Mutilation', 'Maim', 'Maimed'),
  wither: state('Flétrissure', 'Wither', 'Withered', 'Withered'),
  exposure: { fr: 'Exposition', give: /(?:inflict|apply|applies)[^.]{0,30}Exposure|Exposure (?:Effect|Magnitude)/i, want: /(?:affected by|with|have|against)[^.]{0,20}Exposure/i },
  curse: state('Malédiction', 'Curse', 'Cursed', 'Curses?', { give: '\\+\\d+ (?:to )?(?:Curse )?(?:maximum )?Curse' }),
  mark: { fr: 'Marque', give: /\bMark (?:an |the |a |one |enem|target)/i, want: /\bMarked (?:enem|target)|against[^.]{0,20}Marked|consum\w*[^.]{0,20}Mark|(?:when|if)[^.]{0,30}\bMark\b/i },
  corruptedBlood: state('Sang corrompu', 'Corrupted Blood', 'Corrupted Blood', 'Corrupted Blood'),
  impale: state('Empalement', 'Impale', 'Impaled', 'Impale'),
  cull: { fr: 'Coup de grâce', give: /\bCulling Strike\b(?! Threshold)|have Culling/i, want: /Culling Strike Threshold|(?:when|if)[^.]{0,20}\bCull/i },
  rage: pool('Rage', 'Rage'),
  power: pool('Charges de pouvoir', '(?:Power|random) Charges?', { want: 'Endurance, Frenzy (?:and|or) Power Charge' }),
  frenzy: pool('Charges de frénésie', '(?:Frenzy|random) Charges?'),
  endurance: pool("Charges d'endurance", '(?:Endurance|random) Charges?'),
  infusion: pool('Infusions élémentaires', '(?:\\w+ )?Infusions?'),
  glory: pool('Gloire', 'Glory'),
  combo: pool('Enchaînement', 'Combo'),
  volatility: pool('Instabilité', 'Volatility'),
  seals: pool('Sceaux', 'Seals?'),
  runicWard: pool('Sauvegarde runique', 'Runic Ward', { give: 'increased (?:maximum )?Runic Ward' }),
  energyShield: pool("Bouclier d'énergie", 'Energy Shield', { give: 'increased (?:maximum |Armour and |Evasion and )?Energy Shield(?! Recharge)', want: 'Energy Shield Recharge|equal to[^.]*Energy Shield|(?<!Lose \\S+ )of (?:maximum )?Energy Shield' }),
  remnant: { fr: 'Reliquats', give: /(?:create|spawn|leave|drop)\w*[^.]{0,40}Remnants?/i, want: /(?:pick|collect)\w*[^.]{0,20}Remnant|Remnants? (?:you|can be|have|Effect)|increased[^.]{0,20}Remnant/i },
  lowLife: { fr: 'Vie Basse', give: /Life (?:is )?Reserved|Reserves? \S+ (?:of )?(?:maximum )?Life|\bLife Cost|costs? Life|you to lose Life|^Lose [^.]{0,20}Life|Blood Magic/i, want: /(?:while|when|if)[^.]{0,12}\bon Low Life/i },
  crit: { fr: 'Touches critiques', give: /increased (?:\w+ )?Critical Hit Chance|to Critical Hit Chance|Critical Hit Chance (?:for|with)|always (?:deal )?Critical/i, want: /Critical Damage Bonus|(?:when|if|on|with) (?:you )?[^.]{0,25}Critical(?:ly)? Hit(?! Chance| by\b)/i },
  corpse: { fr: 'Cadavres', give: /(?:create|spawn|summon|raise|leave)\w*[^.]{0,20}Corpse/i, want: /(?:consum|explod|detonat|target|near|use)\w*[^.]{0,25}Corpse/i },
  block: { fr: 'Blocage', give: /increased Block chance|to (?:maximum )?Block chance|(?<!per \S+ )chance to Block/i, want: /per \S+ chance to Block|(?:when|if|each time|on|after)[^.]{0,20}\bBlock(?:ed|ing)?\b(?! chance)/i },
  parry: { fr: 'Parade', give: /\bParry (?:an |the |incoming|enem)/i, want: /(?:when|if|after|against)[^.]{0,20}\bParr(?:y|ied)|Parried (?:enem|Debuff)/i },
  leech: { fr: 'Drain de Vie', give: /Leech\w* \S+[^.]{0,40}\bas (?:Life|Mana)/i, want: /while Leeching|Leech Life|when you Leech|if you(?:'ve| have) Leeched/i },
  flask: { fr: 'Flacons', give: /Flask Charges? gained|gain \S+ (?:Life |Mana )?(?:Flask )?Charges? (?:every|per)/i, want: /(?:while|during|when|if)[^.]{0,25}(?:using|use|effect)[^.]{0,12}Flask/i },
  groundIce: { fr: 'Sol frigorifiant', give: /(?:create|leave|drop)\w*[^.]{0,30}(?:Chilled|Frozen) Ground/i, want: /(?:on|in|over)[^.]{0,12}(?:Chilled|Frozen) Ground/i },
  presence: { fr: 'Présence', give: /increased Presence Area/i, want: /in your Presence/i },
  // façons de jouer
  minion: style('Créatures', '\\bMinions? (?:deal|have|gain|take|are|also|can)|increased Minion|Minion (?:Damage|Life|Skill)|if[^.]{0,20}Minion'),
  companion: style('Compagnons', '\\bCompanions? (?:deal|have|gain|in|are)|while your Companion|increased[^.]{0,20}Companion'),
  totem: style('Totems', '\\bTotems? (?:deal|have|gain|are)|increased Totem|per (?:Summoned )?Totem|Summoned Totem'),
  trap: style('Pièges', '\\bTraps? (?:deal|have)|increased Trap|with Traps'),
  warcry: style('Cris de guerre', 'increased Warcry|Warcr(?:y|ies) (?:have|Empower|also)|(?:when|if)[^.]{0,25}Warcr'),
  herald: style('Hérauts', 'Herald Skills|per Herald|affected by[^.]{0,12}Herald'),
  slam: style('Fracas', '\\bSlam (?:Skill|Damage|Attack)|(?:when|if)[^.]{0,20}Slam|with Slam|Aftershock'),
  grenade: style('Grenades', 'Grenades? (?:have|deal|Skill|Damage|fire)|increased Grenade|Grenade Fuse'),
  channel: style('Canalisation', 'while Channelling|Channelling Skill'),
  shapeshift: style('Métamorphose', 'while Shapeshifted|when you Shapeshift|Shapeshift Skill|if you have Shapeshifted'),
  herbal: style('Plantes', 'Plant Skill|with Plant'),
  projectile: style('Projectiles', 'additional Projectile|increased Projectile|Projectiles? (?:Pierce|have|deal|Fork|Chain|Return|Speed)|with Projectile'),
  area: style('Zone', 'increased (?:Skill )?Area of Effect|(?:increased|more) Area Damage'),
  duration: style('Durée', '(?:increased|more) Skill Effect Duration'),
  attackSpeed: style('Attaques', 'increased Attack (?:Speed|Damage)|more Attack (?:Speed|Damage)'),
  spell: style('Sorts', 'increased (?:Cast Speed|Spell Damage)|more (?:Cast Speed|Spell Damage)|to Level of all[^.]*Spell Skills'),
  fire: style('Feu', DMG('Fire')), cold: style('Froid', DMG('Cold')), lightning: style('Foudre', DMG('Lightning')),
  chaos: style('Chaos', DMG('Chaos')), physical: style('Physique', DMG('Physical')),
};
/** Type de compétence du jeu → façon de jouer. */
const SKILL_TYPE: Record<string, string> = {
  CreatesMinion: 'minion', Minion: 'minion', CreatesCompanion: 'companion', SummonsTotem: 'totem', Trapped: 'trap', Trap: 'trap', Warcry: 'warcry', Herald: 'herald', Slam: 'slam',
  Grenade: 'grenade', Channel: 'channel', Shapeshift: 'shapeshift', Plant: 'herbal', Projectile: 'projectile', Area: 'area', Duration: 'duration', Attack: 'attackSpeed', Spell: 'spell',
  Fire: 'fire', Cold: 'cold', Lightning: 'lightning', Chaos: 'chaos', Physical: 'physical', AppliesCurse: 'curse', Mark: 'mark',
};
export const isStyle = (theme: string) => THEMES[theme]!.give === NEVER;
export const skillThemes = (types: string[]) => [...new Set(types.map((t) => SKILL_TYPE[t]).filter((t): t is string => !!t))];

// Une ligne sur ce que JE subis, ou sur ce qui est empêché, n'est ni un don ni un profit.
const SELF = /\b(?:on you|on yourself|you are|you're|against you|inflicted on you|you can(?:'|no)t|immune|cannot be|can't be|avoid|reduced (?:effect|duration|magnitude) of|have no|applied to you|cannot|do(?:es)? not contribute|unable to)\b|\bcan(?:'|no)t (?:inflict|gain|Freeze|Shock|Ignite|Chill|Poison|Bleed|Block|Leech)|\bno (?:chance|longer)\b|^(?:\d+% )?reduced\b|^Limit\b|\bradius (?:is|are)\b/i;
// Un inconvénient qui grandit avec la Rage ou les charges n'est pas « en profiter ».
const DRAWBACK = (t: string) => /\b(?:slower|reduced) (?:start of |rate of )?Energy Shield Recharge|\breduced Energy Shield Recharge/i.test(t) || /^(?:You )?Take \S+[^.]*\bDamage\b|\bincreased [^.]{0,30}Damage Taken/i.test(t) && !/\b(?:enem|target)/i.test(t);
const LIMITS: [string, RegExp][] = [
  ['Attack', /\bAttacks?\b/], ['Spell', /\bSpells?\b/], ['Melee', /\bMelee\b/], ['Projectile', /\bProjectiles?\b/], ['Slam', /\bSlams?\b/], ['Warcry', /\bWarcr(?:y|ies)\b/],
  ['Minion', /\bMinions?\b/], ['Totem', /\bTotems?\b/], ['Grenade', /\bGrenades?\b/], ['Channel', /\bChannelling\b/], ['Herald', /\bHeralds?\b/], ['Shapeshift', /\bShapeshift/], ['Trap', /\bTraps?\b/], ['Ally', /(?<!\bYou and )(?<!\byou and )\bAllies\b/], ['Companion', /\bCompanions?\b/],
];
const WEAPONS: [RegExp, string[]][] = [
  [/\bBows?\b/, ['Bow']], [/\bCrossbows?\b/, ['Crossbow']], [/\bSpears?\b/, ['Spear']], [/\bMaces?\b/, ['One Hand Mace', 'Two Hand Mace']], [/\bQuarterstaves|\bQuarterstaff\b/, ['Warstaff']],
  [/\bDaggers?\b/, ['Dagger']], [/\bSwords?\b/, ['One Hand Sword', 'Two Hand Sword']], [/\bAxes?\b/, ['One Hand Axe', 'Two Hand Axe']], [/\bFlails?\b/, ['Flail']], [/\bClaws?\b/, ['Claw']], [/\bTalismans?\b/, ['Talisman']], [/\bUnarmed\b/, ['Unarmed']],
];
/** Armes nommées par un texte anglais (classes du jeu). */
export const weaponsIn = (text: string) => [...new Set(WEAPONS.flatMap(([re, w]) => (re.test(text) ? w : [])))];

/** Rôles de chaque ligne (texte anglais du jeu, sans crochets). */
export function readRoles(lines: string[]): Role[] {
  const out: Role[] = [];
  lines.forEach((raw, line) => {
    const whole = raw.replace(/\bnon-(?:\w+)(?: Skills?)?/gi, '').replace(/\s+/g, ' ').trim(); // « non-Minion Skills » ne parle pas des créatures
    // phrase par phrase ; « Supports Mark Skills, … » dit seulement ce que le soutien accepte
    const text = whole.split(/(?<=[a-z%)]\.) /).filter((p) => !SELF.test(p) && !DRAWBACK(p)).join(' ').replace(/^Supports [^,.]*/, '');
    if (!text) return;
    const limits = LIMITS.filter(([, re]) => re.test(text)).map(([n]) => n);
    for (const [theme, t] of Object.entries(THEMES)) {
      const want = t.want.test(text);
      // la partie « contre un ennemi gelé » ne donne pas le Gel : on ne cherche le don que hors de ce qui profite
      if (want) out.push({ theme, dir: 'want', line, ...(limits.length ? { limits } : {}) });
      if (t.give.test(want ? text.replace(new RegExp(t.want, 'gi'), ' ') : text)) out.push({ theme, dir: 'give', line, ...(limits.length ? { limits } : {}) });
    }
  });
  return out;
}

/** Expression de types du jeu, en notation postfixée (« Attack Projectile AND »), comme Path of Building : vraie si un élément restant l'est. */
export function typesMatch(expr: string[], types: Set<string>): boolean {
  const stack: boolean[] = [];
  for (const t of expr) {
    if (t === 'NOT') stack.push(!stack.pop());
    else if (t === 'AND' || t === 'OR') { const b = stack.pop()!, a = stack.pop()!; stack.push(t === 'AND' ? a && b : a || b); }
    else stack.push(types.has(t));
  }
  return stack.some(Boolean);
}
export function supports(support: GameEntry, skill: GameEntry): boolean {
  // une gemme donne parfois plusieurs compétences (« Arctic Cyclone ») : une seule qui convient suffit
  return [skill.types ?? [], ...(skill.more ?? [])].some((l) => {
    const types = new Set(l);
    return !(support.exclude?.length && typesMatch(support.exclude, types)) && (!support.allow?.length || typesMatch(support.allow, types));
  });
}
export const isSkill = (e: GameEntry) => e.kind === 'gem' && !!e.types;

/** Emplacement d'une classe d'objet du jeu. */
export const slotOf = (cls: string) => /Bow|Mace|Warstaff|Dagger|Sword|Axe|Flail|Claw|Spear|Talisman|Wand|Staff|Sceptre/.test(cls) ? 'Arme' : /Shield|Targe|Buckler|Focus|Quiver/.test(cls) ? 'Main gauche' : cls;
/** Deux choses utilisables ensemble : arme, soutien accepté, une seule ascendance, un seul objet par emplacement. */
export function compatible(a: GameEntry, b: GameEntry): boolean {
  if (a === b || (a.kind === 'support' && b.kind === 'support' && a.family && a.family === b.family)) return false;
  if (a.ascendancy && b.ascendancy && a.ascendancy !== b.ascendancy) return false;
  if (a.slot && a.slot === b.slot && a.slot !== 'Ring' && a.slot !== 'Jewel') return false;
  const [skill, other] = isSkill(a) ? [a, b] : [b, a];
  if (!isSkill(skill)) return true;
  if (other.kind === 'support') return supports(other, skill);
  if (other.weapons?.length) {
    // une attaque sans arme imposée se fait avec n'importe quelle arme ; un sort ne profite pas de « avec les arcs »
    if (skill.weapons?.length) return other.weapons.some((w) => skill.weapons!.includes(w));
    return !!other.slot || skill.types!.includes('Attack');
  }
  return true;
}
const TYPE_OF: Record<string, string[]> = { Minion: ['Minion', 'CreatesMinion'], Totem: ['SummonsTotem'], Trap: ['Trap', 'Trapped'], Companion: ['CreatesCompanion', 'Companion'], Ally: ['Minion', 'CreatesMinion', 'CreatesCompanion', 'Companion'] };
// Qui agit, quel genre d'action, sous quelle forme : il faut une réponse dans chaque groupe que la ligne nomme (« Attaques de Projectiles » : les deux).
const GROUPS = [['Minion', 'Companion', 'Ally', 'Totem', 'Trap'], ['Attack', 'Spell', 'Warcry', 'Herald'], ['Melee', 'Projectile', 'Slam', 'Grenade', 'Channel', 'Shapeshift']];
/** La ligne s'applique-t-elle à cette compétence ? « Les Attaques… » ne sert à rien à un sort. */
export const fits = (r: Role, other: GameEntry) => (!isSkill(other) || !r.limits || GROUPS.every((g) => { const named = r.limits!.filter((l) => g.includes(l)); return !named.length || named.some((l) => (TYPE_OF[l] ?? [l]).some((t) => other.types!.includes(t))); }))
  && (!r.weapons || !other.weapons || r.weapons.some((w) => other.weapons!.includes(w)));

export interface Link { theme: string; from: number; fromLine: number; to: number; toLine: number }
export interface Partner { entry: number; score: number; links: Link[] }
export interface Index { data: GameData; weight: Record<string, number>; by: Record<string, { give: number[]; want: number[] }> }
/** Un thème rare rapproche plus que « Zone » ou « Attaques ». */
export function buildIndex(data: GameData): Index {
  const by: Index['by'] = Object.fromEntries(Object.keys(THEMES).map((t) => [t, { give: [], want: [] }]));
  data.entries.forEach((e, i) => { if (e.kind === 'small') return; /* trop faibles et trop nombreux pour être proposés */ for (const r of e.roles ?? []) { const l = by[r.theme]![r.dir]; if (l.at(-1) !== i) l.push(i); } });
  const total = data.entries.filter((e) => e.roles?.length && e.kind !== 'small').length;
  const weight = Object.fromEntries(Object.entries(by).map(([t, b]) => [t, Math.log(1 + total / (1 + b.give.length + b.want.length)) * (isStyle(t) ? 0.35 : 1)]));
  return { data, weight, by };
}
/** Liens entre deux choses : l'une donne un thème, l'autre en profite. Un lien par thème et par sens. skill : la compétence jouée, que chaque ligne doit servir. */
export function linksBetween(ix: Index, a: number, b: number, skill?: GameEntry): Link[] {
  return linksIf(ix, a, b, (r, _me, other) => fits(r, other) && (!skill || fits(r, skill)));
}
/** Les mêmes liens, avec la règle de l'appelant : cette ligne de « me » compte-t-elle face à « other » ? */
export function linksIf(ix: Index, a: number, b: number, ok: (r: Role, me: GameEntry, other: GameEntry) => boolean): Link[] {
  const out: Link[] = [];
  for (const [x, y] of [[a, b], [b, a]] as const) {
    const X = ix.data.entries[x]!, Y = ix.data.entries[y]!, done = new Set<string>();
    for (const g of X.roles ?? []) {
      if (g.dir !== 'give' || done.has(g.theme) || !ok(g, X, Y)) continue;
      const w = Y.roles?.find((r) => r.dir === 'want' && r.theme === g.theme && ok(r, Y, X));
      if (w) { done.add(g.theme); out.push({ theme: g.theme, from: x, fromLine: g.line, to: y, toLine: w.line }); }
    }
  }
  return out;
}
/** Tout ce qui se combine avec une chose du jeu, du lien le plus précis au plus général. */
export function partners(ix: Index, start: number, only?: string, skill?: GameEntry): Partner[] {
  const me = ix.data.entries[start]!, seen = new Set<number>(), out: Partner[] = [];
  for (const r of me.roles ?? []) {
    if (only && r.theme !== only) continue;
    for (const i of ix.by[r.theme]![r.dir === 'give' ? 'want' : 'give']) {
      if (i === start || seen.has(i)) continue;
      seen.add(i);
      if (!compatible(me, ix.data.entries[i]!)) continue;
      const links = linksBetween(ix, start, i, skill).filter((l) => !only || l.theme === only);
      if (!links.length) continue;
      // deux fois le même thème (dans un sens puis l'autre) ne compte qu'une fois
      out.push({ entry: i, links, score: [...new Set(links.map((l) => l.theme))].reduce((s, t) => s + ix.weight[t]!, 0) });
    }
  }
  return out.sort((a, b) => b.score - a.score || a.entry - b.entry);
}

/** Tirage reproductible (mulberry32) : le même numéro redonne la même idée. */
export function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export interface Idea { pieces: number[]; links: Link[]; themes: string[] }
const isSupport = (e: GameEntry) => e.kind === 'support';
const SLOTS = [(e: GameEntry) => e.kind === 'gem', isSupport, isSupport, (e: GameEntry) => e.kind === 'unique', (e: GameEntry) => e.kind === 'passive' && !e.ascendancy, (e: GameEntry) => !!e.ascendancy, (e: GameEntry) => e.kind === 'rune'];
/**
 * Une idée : une compétence, deux soutiens, un unique, un passif, un passif d'ascendance et une rune, chacun relié par un texte à une pièce déjà là.
 * start : pièce imposée ; theme : thème imposé. Une place sans candidat reste vide plutôt que remplie au hasard.
 */
export interface IdeaAsk { start?: number; theme?: string; seed: number; /** Pièce permise (classe choisie), et ce qui la rapproche ou l'éloigne (1 : neutre). */ ok?: (i: number) => boolean; weigh?: (i: number) => number }
export function idea(ix: Index, opt: IdeaAsk, tries = 30): Idea | null {
  const rnd = random(opt.seed), all = ix.data.entries;
  const pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)];
  let first = opt.start;
  if (first === undefined) {
    const themes = opt.theme ? [opt.theme] : Object.keys(THEMES).filter((t) => !isStyle(t));
    for (let k = 0; k < 20 && first === undefined; k++) {
      const b = ix.by[pick(themes)!]!;
      first = pick([...b.give, ...b.want].filter((i) => isSkill(all[i]!) && !all[i]!.granted && (!opt.ok || opt.ok(i))));
    }
    // aucune compétence ne porte ce thème : on part d'autre chose
    first ??= pick([...ix.by[opt.theme ?? 'freeze']!.give, ...ix.by[opt.theme ?? 'freeze']!.want]);
  }
  if (first === undefined) return null;
  const pieces = [first], links: Link[] = [];
  for (const [k, slot] of SLOTS.entries()) {
    if (slot(all[first]!) && slot !== SLOTS[k - 1]) continue; // la place de départ est prise ; le second soutien reste à trouver
    const skill = pieces.map((p) => all[p]!).find(isSkill);
    const found = new Map<number, Partner>();
    for (const p of pieces) for (const c of partners(ix, p, pieces.length === 1 ? opt.theme : undefined, skill)) {
      const e = all[c.entry]!;
      if (!slot(e) || e.granted || (opt.ok && !opt.ok(c.entry)) || pieces.includes(c.entry) || !pieces.every((q) => compatible(all[q]!, e))) continue;
      const old = found.get(c.entry);
      found.set(c.entry, old ? { entry: c.entry, score: old.score + c.score, links: [...old.links, ...c.links] } : c);
    }
    const best = [...found.values()].map((c) => (opt.weigh ? { ...c, score: c.score * opt.weigh(c.entry) } : c)).sort((a, b) => b.score - a.score || a.entry - b.entry).slice(0, 8);
    const c = pick(best);
    if (c) { pieces.push(c.entry); links.push(...c.links); }
  }
  // rien ne se relie à cette compétence : une autre, sauf si le joueur l'a choisie
  if (pieces.length === 1 && opt.start === undefined && tries > 0) return idea(ix, { ...opt, seed: opt.seed + 1 }, tries - 1);
  const themes = [...new Set(links.map((l) => l.theme))].sort((a, b) => ix.weight[b]! - ix.weight[a]!);
  return { pieces, links, themes };
}

/** Une idée tient mieux quand ses pièces servent la pièce de départ, et quand le lien marche dans les deux sens. */
export function strength(ix: Index, x: Idea): number {
  const first = x.pieces[0]!;
  return x.pieces.slice(1).reduce((n, p) => {
    const mine = x.links.filter((l) => l.from === p || l.to === p), near = mine.filter((l) => l.from === first || l.to === first), top = (l: Link[]) => Math.max(0, ...l.map((k) => ix.weight[k.theme]!));
    const both = near.some((l) => l.from === p) && near.some((l) => l.to === p);
    return n + top(near) + 0.4 * top(mine) + (both ? 1 : 0);
  }, 0);
}
/** La plus solide de plusieurs idées tirées au hasard. */
export function bestIdea(ix: Index, opt: IdeaAsk, draws = 8): Idea | null {
  let best: Idea | null = null, top = -1;
  for (let k = 0; k < draws; k++) {
    const x = idea(ix, { ...opt, seed: (opt.seed + k * 7919) | 0 }), s = x ? strength(ix, x) : -1;
    if (s > top) { best = x; top = s; }
  }
  return best;
}

export const flat = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, ' ').replace(/œ/g, 'oe').replace(/\s+/g, ' ').trim();
export const plain = (s: string) => s.replace(/\[([^\]|]+)(?:\|([^\]]+))?\]/g, (_m, k: string, t?: string) => t ?? k);
/** Recherche dans les noms (français, anglais) puis dans les textes : tous les mots, dans n'importe quel ordre. */
export function makeSearch(data: GameData): (query: string, kind?: string) => number[] {
  const names = data.entries.map((e) => flat(`${e.name} ${e.en}`));
  const texts = data.entries.map((e, i) => `${names[i]} ${flat(`${e.sub} ${plain(e.lines.join(' '))}`)}`);
  return (query, kind) => {
    const q = flat(query), words = q.split(' ').filter(Boolean);
    if (!q) return [];
    const hits: [number, number][] = [];
    data.entries.forEach((e, i) => {
      if ((kind && e.kind !== kind) || !words.every((w) => texts[i]!.includes(w))) return;
      const n = names[i]!, own = flat(e.name) === q || flat(e.en) === q;
      hits.push([i, own ? 0 : n.startsWith(q) || n.includes(` ${q}`) ? 1 : words.every((w) => n.includes(w)) ? 2 : 3]);
    });
    return hits.sort((a, b) => a[1] - b[1] || a[0] - b[0]).map((h) => h[0]);
  };
}
