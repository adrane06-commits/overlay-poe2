// Info-bulle d'un équipement magique, rare ou commun, lue à l'écran (demande du joueur, 23/12/2026) : sert seulement à chercher des objets
// semblables sur le site d'échange, jamais au calcul des chances. Une valeur mal lue ne donne pas de prix faux sans signe : chaque ligne doit
// tomber dans un palier réel du mod, la recherche part du bas de ce palier, et le prix porte toujours « ? ».
import type { Lang, ParsedItem } from './parseItem.ts';
import type { ScreenLine } from './pricetags.ts';
import { tradeQuery } from './trade.ts';
import type { PatchData } from './types.ts';

// sans espaces ni accents : la lecture colle parfois deux mots et perd des accents
const flat = (s: string) => s.normalize('NFD').toUpperCase().replace(/Œ/g, 'OE').replace(/[^A-Z0-9%#+]/g, '');
// « % » lu « 0/6 », « 0/0 » ou « 0/Ç » par la reconnaissance de Windows
const percent = (s: string) => s.replace(/(\d)\s?0?\s*\/\s*[60OÇ]/g, '$1%').replace(/\s+%/g, '%');
const NUM = /[+-]?\d+(?:[.,]\d+)?/g;

/** query : la recherche d'objets semblables ; mods : lignes de mods lues, known : celles reconnues ; key : le même objet relu a la même. */
export interface ReadItem { rarity: 'normal' | 'magic' | 'rare'; base: string; query: object; mods: number; known: number; title: ScreenLine; key: string }

/** Couleur du nom : jaune (rare), bleu (magique), blanc (commun) ; null : autre chose (orange : unique, texte ordinaire). */
export function rarityOf(rgb: number): 'normal' | 'magic' | 'rare' | null {
  const r = rgb >> 16 & 255, g = rgb >> 8 & 255, b = rgb & 255;
  if (b > r + 25 && b > g + 25) return 'magic';
  if (r > b + 50 && g > b + 50 && Math.abs(r - g) < 40) return 'rare';
  if (Math.max(r, g, b) - Math.min(r, g, b) < 35 && r > 120) return 'normal';
  return null;
}

/** Lecteur des info-bulles ; les tables sont préparées une fois. `h` : hauteur de l'écran, en pixels. */
export function tooltipReader(data: PatchData, lang: Lang) {
  const bases = Object.entries(lang.bases).map(([fr, en]) => ({ k: flat(fr), en, cls: data.classes.find((c) => c.bases.includes(en)) }))
    .sort((a, b) => b.k.length - a.k.length);
  const exact = new Map(bases.map((b) => [b.k, b]));
  const stats = new Map<string, string[]>();
  for (const [t, ids] of [...Object.entries(lang.stats), ...Object.entries(data.leagueStats ?? {})]) stats.set(flat(t), [...(stats.get(flat(t)) ?? []), ...ids]);

  return (lines: ScreenLine[], h: number): ReadItem | null => {
    const u = h / 1440, mid = (l: ScreenLine) => l.x + l.w / 2;
    const near = (a: ScreenLine, b: ScreenLine) => Math.abs(mid(a) - mid(b)) < 25 * u;
    const caps = lines.filter((l) => l.t === l.t.toUpperCase() && /[A-Z]{3}/.test(flat(l.t))).sort((a, b) => a.y - b.y);
    for (const title of caps) {
      const rarity = rarityOf(title.c ?? 0), k = flat(title.t);
      if (!rarity) continue;
      const under = caps.find((l) => near(l, title) && l.y > title.y && l.y - title.y < 42 * u);
      const base = rarity === 'rare' ? under && rarityOf(under.c ?? 0) === 'rare' && exact.get(flat(under.t))
        : rarity === 'normal' ? exact.get(k) ?? exact.get(k.replace(/SUPERIEURE?$/, '')) : bases.find((b) => b.k.length > 4 && k.includes(b.k));
      if (!base) continue;
      const top = rarity === 'rare' ? under! : title;
      // lignes centrées sous le nom, sans grand vide ; un trait de séparation laisse un écart plus grand que deux lignes d'un même bloc
      const blocks: ScreenLine[][] = [[]];
      let last = top;
      for (const l of caps.filter((c) => near(c, title) && c.y > top.y)) {
        if (l.y - last.y > 110 * u) break;
        if (l.y - last.y > 36 * u) blocks.push([]);
        blocks.at(-1)!.push(l);
        last = l;
      }
      // la classe de l'objet suit toujours le nom : sans rien dessous, c'est un simple texte (liste, sol)
      if (!blocks.flat().length) continue;
      const corrupted = blocks.flat().some((l) => flat(l.t) === 'CORROMPU');
      const read = (l: string) => {
        const text = percent(l), values = [...text.matchAll(NUM)].map((m) => Math.abs(Number(m[0].replace(',', '.'))));
        const ids = values.length ? stats.get(flat(text.replace(NUM, '#'))) ?? stats.get(flat(text.replace(NUM, (v) => (v.startsWith('+') ? '+#' : '#')))) : undefined;
        return ids && { ids, values, less: /REDUCTION|MOINS/.test(flat(l)) };
      };
      const rune = (l: ScreenLine) => { const c = l.c ?? 0; return (c >> 8 & 255) > (c >> 16 & 255) + 15; }; // bleu très pâle : rune sertie
      const parsed = blocks.map((b) => b.filter((l) => !rune(l)).flatMap((l, i, b) => {
        const one = read(l.t), prev = b[i - 1], both = prev && !read(prev.t) ? read(`${prev.t} ${l.t}`) : undefined; // mod écrit sur deux lignes
        return one ?? both ?? [];
      }));
      const b = rarity === 'normal' ? -1 : parsed.findLastIndex((p) => p.length); // le dernier bloc : les mods ; avant : implicite, rune
      const rows = b < 0 ? [] : parsed[b]!;
      if (rarity !== 'normal' && !rows.length) return null;
      const pools = Object.values(base.cls?.pools ?? {}).flatMap((p) => [...(p?.prefixes ?? []), ...(p?.suffixes ?? [])]);
      const filters: { id: string; value?: { min: number } }[] = [];
      for (const { ids, values, less } of rows) {
        const id = ids.flatMap((s) => lang.trade?.[s] ?? []).find((t) => t.startsWith('explicit'));
        // palier dont la plage contient ce qui est lu ; « 18 à 26 dégâts » : la phrase du jeu porte le minimum, la stat suivante est le maximum
        const fits = pools.flatMap((m) => data.mods.get(m)!.tiers).flatMap((t) => {
          const k = t.stats.findIndex((s) => ids.includes(s)), own = t.ranges.slice(k, k + values.length).map((r) => r.map(Math.abs));
          return k >= 0 && t.ranges.length === t.stats.length && own.length === values.length && own.every((r, i) => values[i]! >= Math.min(...r) && values[i]! <= Math.max(...r))
            ? [{ size: t.stats.length, low: own.reduce((a, r) => a + Math.min(...r), 0) / own.length }] : [];
        }).sort((a, c) => a.size - c.size); // un mod simple plutôt qu'une ligne d'un mod double
        // joyau, charme, flacon : pas de paliers dans nos données, la valeur lue moins 10 %
        const low = base.cls ? fits[0]?.low : Math.floor(values.reduce((a, v) => a + v, 0) / values.length * 9) / 10;
        if (!id || low === undefined) continue;
        filters.push(low && !less ? { id, value: { min: low } } : { id });
      }
      const mods = b < 0 ? 0 : Math.max(rows.length, blocks[b]!.filter((l) => /\d/.test(l.t) && !rune(l)).length);
      const item = { classId: base.cls?.id ?? '', baseName: base.en, ilvl: 1, rarity, corrupted, modIds: [], levels: {} } as unknown as ParsedItem;
      const query = tradeQuery(item, data, lang) as { query: { stats: object[]; filters: { type_filters: { filters: { ilvl?: object } } } } };
      if (filters.length) query.query.stats = [{ type: 'count', value: { min: filters.length }, filters }];
      delete query.query.filters.type_filters.filters.ilvl; // absent de l'info-bulle
      return { rarity, base: base.en, query, mods, known: filters.length, title, key: JSON.stringify([k, query]) };
    }
    return null;
  };
}
