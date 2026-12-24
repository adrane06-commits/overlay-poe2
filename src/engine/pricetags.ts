// Prix au survol (décision du joueur, 22/12/2026) : les lignes lues à l'écran qui sont exactement le nom d'un objet coté sur poe.ninja.
// Seulement des noms entiers comparés à une liste connue : jamais de valeur de mod (lecture pas assez fiable, voir CLAUDE.md).
import type { Lang } from './parseItem.ts';
import { itemCost, type Prices } from './prices.ts';

/** Ligne lue à l'écran et son cadre, en pixels physiques ; c : couleur du texte (0xRRGGBB). */
export interface ScreenLine { t: string; x: number; y: number; w: number; h: number; c?: number }
/** onItem : posée sur l'image de l'objet (line : sa case), sinon à côté du nom ; text : remplace le prix calculé ; note : précision en petit. */
export interface PriceTag { name: string; count: number; div: number; unsure: boolean; best: boolean; line: ScreenLine; onItem?: boolean; text?: string; note?: string; high?: number }
/** Objet reconnu à son image : nom anglais et coin de sa case ; alt : autres objets aussi ressemblants. */
export interface ScreenIcon { name: string; x: number; y: number; w?: number; h?: number; unsure?: boolean; alt?: string[] }

// sans accents, espaces ni ponctuation : ce que la reconnaissance de Windows confond le plus souvent
const key = (s: string) => s.normalize('NFD').toUpperCase().replace(/Œ/g, 'OE').replace(/[^A-Z0-9]/g, '');

/** Nom lu → nom anglais (celui de poe.ninja), pour tout ce qui a un prix. */
export function pricedNames(prices: Prices, lang: Lang): Map<string, string> {
  const out = new Map<string, string>();
  const add = (fr: string, en: string) => { if ((prices.items[en] || prices.images[en]) && key(fr).length >= 5) out.set(key(fr), en); };
  for (const [fr, en] of Object.entries(lang.bases)) add(fr, en);
  for (const [en, fr] of Object.entries(lang.gems ?? {})) add(fr, en); // gemmes de lignée
  const fr = new Map(Object.entries(lang.bases).map(([f, en]) => [en, f]));
  for (const id of Object.keys(prices.items)) { // uniques : le nom, puis la base sur la ligne d'en dessous
    const [name, base] = id.split('|');
    if (base) add(`${lang.uniques?.[name!] ?? name} ${fr.get(base) ?? base}`, id);
  }
  return out;
}

/** Nom d'un équipement copié, tel que son info-bulle l'écrit (nom, puis base) : clé de la même table que pricedNames. */
export const titleKey = (name: string, base: string) => key(`${name} ${base}`);

/** Nom exact, ou le seul nom auquel il manque une lettre, perdue à la lecture (« Rune de l' té de Thane Myrk »). */
function lookup(text: string, names: Map<string, string>): string | undefined {
  const k = key(text), exact = names.get(k);
  if (exact || k.length < 15) return exact;
  const near = [...names.keys()].filter((n) => {
    if (n.length !== k.length + 1) return false;
    let i = 0;
    while (i < k.length && n[i] === k[i]) i++;
    return /[A-Z]/.test(n[i]!) && n.slice(i + 1) === k.slice(i); // un chiffre perdu changerait le niveau : refusé
  });
  return near.length === 1 ? names.get(near[0]!) : undefined;
}

const join = (a: ScreenLine, b: ScreenLine): ScreenLine => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { t: `${a.t} ${b.t}`, x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/** Morceaux d'une même ligne que la reconnaissance a séparés (« Run » + « e du Fer parfaite ») : recollés. */
function mergeRows(lines: ScreenLine[]): ScreenLine[] {
  const out: ScreenLine[] = [];
  for (const l of [...lines].sort((a, b) => a.x - b.x)) {
    const k = out.findIndex((o) => Math.abs(o.y + o.h / 2 - l.y - l.h / 2) < 8 && l.x - o.x - o.w > -5 && l.x - o.x - o.w < 25);
    if (k < 0) out.push(l); else out[k] = join(out[k]!, l);
  }
  return out;
}

/**
 * Étiquettes de prix : « 6x Ferraille d'armurier » compte pour 6 ; la plus chère est marquée s'il y en a plusieurs.
 * Un nom peut tenir sur deux lignes (échange de monnaies : « Rune de la Résolution » / « majeure ») ; cell : côté d'une case, pour l'échelle.
 */
export function priceTags(lines: ScreenLine[], names: Map<string, string>, prices: Prices, cell = 70, onMissing: (name: string) => void = () => {}): PriceTag[] {
  // « Prix de vente : 3x Orbe exalté » dans l'info-bulle d'un équipement : ce que paie le marchand, pas un prix du marché
  const sales = lines.filter((l) => key(l.t).endsWith('DEVENTE'));
  const mid = (l: ScreenLine) => l.x + l.w / 2;
  const rows = mergeRows(lines), corrupted = rows.filter((l) => key(l.t) === 'CORROMPU'); // les prix des uniques sont ceux d'objets non corrompus
  const read = (line: ScreenLine) => {
    // « 1x » souvent lu « lx » ou « Ix »
    const m = line.t.trim().match(/^([\dlI|]{1,4})\s?[xX×]\s+(.+)$/) ?? line.t.trim().match(/^()(.+)$/);
    const name = m && lookup(m[2]!, names);
    return name ? { name, amount: m[1]!, line } : null;
  };
  const under = (row: ScreenLine) => rows.find((l) => l.x - row.x <= cell * 0.1 && row.x - l.x < cell * 0.9 && /* début de ligne parfois perdu */ l.y > row.y && l.y - row.y < cell * 0.6);
  // milieu des noms lus sur deux lignes : dans l'échange, un nom d'une seule ligne est à la même hauteur que ses voisins
  const middles = rows.flatMap((row) => { const b = under(row), j = b && join(row, b); return j ? [j.y + j.h / 2] : []; });
  const tags = rows.flatMap((row) => {
    if (sales.some((v) => row.y > v.y && row.y - v.y < 3 * v.h && Math.abs(mid(row) - mid(v)) < 150)) return [];
    // info-bulle (tout en capitales, centrée) : dessous vient la base d'un unique ; liste : la suite du nom
    const caps = row.t === row.t.toUpperCase();
    const below = caps ? rows.find((l) => l.y > row.y && l.y - row.y < cell * 0.6 && Math.abs(mid(l) - mid(row)) < cell * 0.2) : under(row);
    // une suite alignée juste dessous, qui n'est pas elle-même un nom : le nom entier ou rien (« majeure » change le prix)
    const hit = (below && read(join(row, below))) ?? (below && !caps && !read(below) ? null : read(row));
    if (!hit) return [];
    const cost = itemCost(prices, hit.name), line = hit.line;
    if (!cost) { onMissing(hit.name); return []; } // connu, mais pas encore de prix
    const count = Number((hit.amount || '1').replace(/[lI|]/g, '1')) || 1;
    const tag: PriceTag = { name: hit.name, count, div: cost.div * count, unsure: cost.unsure || (hit.name.includes('|') && corrupted.some((l) => Math.abs(mid(l) - mid(line)) < cell * 2)), best: false, line };
    // « Rune de la Résolution » seule alors que « … majeure » existe : la 2e ligne a pu ne pas être lue ; sûr seulement si la hauteur le confirme
    const list = !hit.amount && line.t !== line.t.toUpperCase(), full = key(line.t);
    if (list && line === row && [...names.keys()].some((n) => n.length > full.length && n.startsWith(full))) {
      const gaps = middles.map((y) => Math.abs(y - row.y - row.h / 2)).filter((d) => d < cell * 0.4);
      if (!gaps.length || gaps.some((d) => d > cell * 0.07)) return [];
    }
    // échange de monnaies : nom en minuscules, sans quantité, l'image de l'objet juste à gauche (mesuré sur la capture du joueur, 1440 de haut)
    if (list) {
      const side = cell * 0.74;
      Object.assign(tag, { onItem: true, line: { t: line.t, x: Math.round(line.x - cell * 0.8), y: Math.round(line.y + line.h / 2 - side / 2), w: Math.round(side), h: Math.round(side) } });
    }
    return [tag];
  });
  return markBest(tags);
}

/**
 * Un menu est ouvert (demande du joueur, 23/12/2026 : aucun prix pendant qu'il joue). Manette : barre de boutons tout en bas, absente sur la
 * carte ; souris : titre du menu, ou au moins 3 objets reconnus dans des cases. « RÉSERVE » n'en est pas un : c'est aussi le nom du coffre au sol.
 * h : hauteur de l'écran du jeu ; top : son haut (pas 0 s'il est placé au-dessus ou au-dessous de l'écran principal).
 */
export function menuOpen(lines: ScreenLine[], objects: number, h: number, top = 0): boolean {
  return objects >= 3 || lines.some((l) => (l.y - top < h * 0.25 && /^(INVENTAIRE|MARCHEDECHANGE)$/.test(key(l.t))) // plus bas : une réponse proposée par un personnage
    || (l.y - top > h * 0.955 && /RAMASSER|SELECTIONNER|EDITERLARECHERCHE|EFFACERLARECHERCHE|CRAFTINGMENU|VERIFICATIONDEPRIX|BFERMER|COLLECTER/.test(key(l.t))));
}

/** Niveau d'une gemme brute dans l'onglet Gemmes : « NIVEAU : 16 » au-dessus de sa rangée ; null si l'onglet est trié autrement. */
export function gemLevel(x: number, y: number, lines: ScreenLine[], cell: number): number | null {
  const heads = lines.filter((l) => /^(NIVEAU|RANG|LIGNAGE|PASDERANG)/.test(key(l.t)) && l.y < y && l.x < x + cell && x - l.x < cell * 13).sort((a, b) => b.y - a.y);
  const n = Number(heads[0]?.t.match(/^NIVEAU\s*:?\s*(\d{1,2})$/i)?.[1]);
  return n >= 1 && n <= 20 ? n : null;
}

/** Objets à égalité à l'image : dans l'onglet Essence, une rangée est la même essence en plusieurs forces ; une voisine sûre départage. */
export function settle(icons: ScreenIcon[]): ScreenIcon[] {
  const kind = (n: string) => n.match(/Essence of .+$/)?.[0];
  return icons.map((i) => {
    if (!i.alt?.length) return i;
    const near = icons.filter((o) => !o.alt?.length && Math.abs(o.y - i.y) < 10 && Math.abs(o.x - i.x) < 3 * (i.w ?? 70)).map((o) => kind(o.name)).filter(Boolean);
    const fit = [i.name, ...i.alt].filter((n) => near.includes(kind(n)));
    return fit.length === 1 ? { ...i, name: fit[0]!, alt: [] } : i;
  });
}

/** Prix à l'unité posé sur chaque objet reconnu à son image ; à égalité entre plusieurs objets de prix différents : une fourchette. */
export function iconTags(icons: ScreenIcon[], cell: number, prices: Prices, onMissing: (name: string) => void = () => {}): PriceTag[] {
  return markBest(settle(icons).flatMap(({ name, x, y, w, h, unsure, alt }) => {
    const cost = itemCost(prices, name);
    if (!cost) onMissing(name);
    if (alt?.length) {
      const all = [name, ...alt].map((n) => itemCost(prices, n)?.div);
      if (all.some((d) => d === undefined)) return [];
      const low = Math.min(...all as number[]), high = Math.max(...all as number[]);
      const tag: PriceTag = { name, count: 1, div: low, unsure: true, best: false, onItem: true, line: { t: name, x, y, w: w ?? cell, h: h ?? cell } };
      return [high > low * 1.5 ? { ...tag, high } : tag];
    }
    return cost ? [{ name, count: 1, div: cost.div, unsure: cost.unsure || !!unsure, best: false, onItem: true, line: { t: name, x, y, w: w ?? cell, h: h ?? cell } }] : [];
  }));
}

/**
 * Une lecture ratée ne fait pas disparaître un prix : il reste jusqu'à la lecture suivante. `again` : des prix sont dans ce cas, relire vite.
 * prev : étiquettes de la lecture d'avant, sans celles déjà gardées une fois. lines : textes lus ; une case sous une info-bulle perd son prix tout de suite.
 */
export function steady(prev: PriceTag[], next: PriceTag[], lines: ScreenLine[] = []): { tags: PriceTag[]; again: boolean } {
  const near = (a: PriceTag, b: PriceTag) => Math.abs(a.line.x - b.line.x) < 15 && Math.abs(a.line.y - b.line.y) < 15;
  // même endroit : remplacé ; même nom ailleurs, à côté d'un texte : l'info-bulle a bougé
  const hidden = (p: PriceTag) => p.onItem && lines.some((l) => l.t.length > 8 && l.x < p.line.x + p.line.w && l.x + l.w > p.line.x && l.y < p.line.y + p.line.h && l.y + l.h > p.line.y);
  const lost = prev.filter((p) => !hidden(p) && !next.some((n) => near(p, n) || (!p.onItem && !n.onItem && (p.name === n.name || (p.name.startsWith('lu:') && n.name.startsWith('lu:'))))));
  const best = next.some((n) => n.best);
  return { tags: [...next, ...lost.map((p) => (best ? { ...p, best: false } : p))], again: lost.length > 0 };
}

/** Prix d'objets sans ceux que recouvre une info-bulle : elle est à demi transparente, l'objet dessous est encore reconnu. titles : les noms en haut des info-bulles. */
export function uncovered(tags: PriceTag[], titles: ScreenLine[], lines: ScreenLine[], h: number): PriceTag[] {
  const u = h / 1440, mid = (l: ScreenLine) => l.x + l.w / 2;
  const boxes = titles.map((title) => {
    let half = Math.max(200 * u, title.w / 2), bottom = title.y + title.h;
    for (const l of lines.filter((l) => l.y > title.y && Math.abs(mid(l) - mid(title)) < 25 * u).sort((a, b) => a.y - b.y)) {
      if (l.y - bottom > 90 * u) break; // plus rien à lire : fin de l'info-bulle
      bottom = l.y + l.h;
      half = Math.max(half, l.w / 2);
    }
    return { x: mid(title) - half - 20 * u, r: mid(title) + half + 20 * u, y: title.y - 15 * u, b: bottom + 15 * u };
  });
  return tags.filter((t) => !t.onItem || !boxes.some((o) => t.line.x < o.r && t.line.x + t.line.w > o.x && t.line.y < o.b && t.line.y + t.line.h > o.y));
}

/** Une seule étiquette en évidence sur tout l'écran : objets reconnus à l'image et noms lus sont comparés chacun de leur côté avant. div 0 : prix écrit en toutes lettres. */
export function onlyBest(tags: PriceTag[]): PriceTag[] {
  const priced = tags.filter((t) => t.div > 0), top = priced.length > 1 ? priced.reduce((a, b) => (b.div > a.div ? b : a)) : null;
  return tags.map((t) => ({ ...t, best: t === top }));
}

function markBest(tags: PriceTag[]): PriceTag[] {
  if (tags.length > 1) tags.reduce((a, b) => (b.div > a.div ? b : a)).best = true;
  return tags;
}
