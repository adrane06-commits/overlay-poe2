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
const mid = (l: ScreenLine) => l.x + l.w / 2, near = (a: ScreenLine, b: ScreenLine, u: number) => Math.abs(mid(a) - mid(b)) < 25 * u;
const NUM = /[+-]?\d+(?:[.,]\d+)?/g;

/** category : type d'objet du site ; features : mods et chiffres de l'objet, pour l'estimer. query : la recherche d'objets semblables ; mods : lignes de mods lues, known : celles reconnues ; key : le même objet relu a la même. */
export interface ReadItem { rarity: 'normal' | 'magic' | 'rare'; base: string; category?: string; features: Record<string, number>; query: object; mods: number; known: number; title: ScreenLine; key: string }

/** Couleur du nom : jaune (rare), bleu (magique), blanc (commun) ; null : autre chose (orange : unique, texte ordinaire). */
export function rarityOf(rgb: number): 'normal' | 'magic' | 'rare' | null {
  const r = rgb >> 16 & 255, g = rgb >> 8 & 255, b = rgb & 255;
  if (b > r + 25 && b > g + 25) return 'magic';
  if (r > b + 50 && g > b + 50 && Math.abs(r - g) < 40) return 'rare';
  if (Math.max(r, g, b) - Math.min(r, g, b) < 35 && r > 120) return 'normal';
  return null;
}

// nos classes d'objets → catégories du site
const CATEGORY: [string, string][] = [['Amulets', 'accessory.amulet'], ['Belts', 'accessory.belt'], ['Rings', 'accessory.ring'], ['Body_Armours', 'armour.chest'], ['Boots', 'armour.boots'], ['Gloves', 'armour.gloves'],
  ['Helmets', 'armour.helmet'], ['Bows', 'weapon.bow'], ['Bucklers', 'armour.buckler'], ['Crest_Shields', 'armour.crestshield'], ['Crossbows', 'weapon.crossbow'], ['Daggers', 'weapon.dagger'], ['Foci', 'armour.focus'],
  ['OneHand_Maces', 'weapon.onemace'], ['OneHand_Swords', 'weapon.onesword'], ['Quarterstaves', 'weapon.warstaff'], ['Quivers', 'armour.quiver'], ['Sceptres', 'weapon.sceptre'], ['Spears', 'weapon.spear'], ['Staves', 'weapon.staff'],
  ['Targes', 'armour.targe'], ['Tower_Shields', 'armour.towershield'], ['TwoHand_Maces', 'weapon.twomace'], ['TwoHand_Swords', 'weapon.twosword'], ['Wands', 'weapon.wand']];
const LOCAL_DEFENCE = /^local_.*(armour|evasion|energy_shield|physical_damage_reduction_rating)/, LOCAL_DAMAGE = /^local_.*(damage|attack_speed)/;
// mods qui ne changent presque jamais le prix d'un rare (choix de Claude, non mesuré)
const MINOR = /light_radius|attribute_requirements|requirement_|stun_threshold|life_regeneration_rate/;
/** Combien de résistances élémentaires une stat donne : 1, 2 (« feu et froid ») ou 3 (toutes). */
const resists = (s: string) => (s === 'base_resist_all_elements_%' ? 3 : /^(base|(fire|cold|lightning)_and)?_?(fire|cold|lightning|chaos)_damage_resistance_%$/.test(s) ? (s.match(/fire|cold|lightning/g) ?? []).length : 0);

/** Un objet du site d'échange (en français), écrit comme son info-bulle à l'écran (1440 de haut) : le même lecteur sert aux deux. */
export function listingLines(item: any): ScreenLine[] {
  const clean = (t: unknown) => String(t).replace(/\[([^\]|]*\|)?([^\]]*)\]/g, '$2'), out: ScreenLine[] = [];
  const color = ({ Rare: 0xfbf564, Magic: 0x8faffb, Normal: 0xd0d0d0 } as Record<string, number>)[item?.rarity] ?? 0;
  let y = 500;
  const add = (text: unknown, c: number, gap = 30) => { y += gap; for (const t of clean(text).split('\n')) { out.push({ t: t.toUpperCase(), x: 1200, y, w: 200, h: 20, c }); y += 30; } y -= 30; };
  if (item?.rarity === 'Rare') { add(item.name, color); add(item.baseType, color); } else add(item?.typeLine, color);
  add('OBJET', 0xc0c0c0, 50);
  for (const p of item?.properties ?? []) if (p?.values?.length) add(`${p.name}: ${p.values.map((v: unknown[]) => v[0]).join(', ')}`, 0xc0c0c0);
  for (const kinds of [['implicitMods'], ['fracturedMods', 'explicitMods', 'desecratedMods', 'craftedMods']]) kinds.flatMap((k) => item?.[k] ?? []).forEach((m: any, i) => add(m?.description ?? m, 0xbabaf8, i ? 30 : 45));
  if (item?.corrupted) add('CORROMPU', 0xf66f6f, 45);
  return out;
}

/** Chiffres propres à l'objet : armure, évasion, bouclier, esprit, dégâts par seconde physiques et élémentaires. */
function readProps(lines: string[]) {
  const out = { ar: 0, ev: 0, es: 0, spirit: 0, pdps: 0, edps: 0 };
  let phys = 0, elem = 0, speed = 0;
  for (const l of lines) {
    const k = flat(l), n = Number(k.match(/^(?:ARMURE|(?:SCORED)?E?VASION|SCOREDEVASION|BOUCLIERDENERGIE|ESPRIT)(\d+)$/)?.[1] ?? 0);
    if (n) { if (k.startsWith('ARMURE')) out.ar = n; else if (k.includes('VASION')) out.ev = n; else if (k.startsWith('BOUCLIER')) out.es = n; else out.spirit = n; }
    const hits = /^DEGATS?.*\d/.test(k) && l.includes(':') ? [...l.matchAll(/(\d+)\s*[-–à]\s*(\d+)/g)].reduce((a, m) => a + (Number(m[1]) + Number(m[2])) / 2, 0) : 0;
    if (k.startsWith('DEGATSPHYSIQUES')) phys += hits; else if (/^DEGATS?(DE|ELEM)/.test(k)) elem += hits;
    if (k.startsWith('ATTAQUESPARSECONDE')) speed = Number(l.match(/(\d+[.,]\d+|\d+)\s*$/)?.[1]?.replace(',', '.') ?? 0);
  }
  return { ...out, pdps: phys * speed, edps: elem * speed };
}

/** Lecteur des info-bulles ; les tables sont préparées une fois. `h` : hauteur de l'écran, en pixels. */
export function tooltipReader(data: PatchData, lang: Lang) {
  const bases = Object.entries(lang.bases).map(([fr, en]) => ({ k: flat(fr), en, cls: data.classes.find((c) => c.bases.includes(en)) }))
    .sort((a, b) => b.k.length - a.k.length);
  const exact = new Map(bases.map((b) => [b.k, b]));
  const stats = new Map<string, string[]>();
  for (const [t, ids] of [...Object.entries(lang.stats), ...Object.entries(data.leagueStats ?? {})]) stats.set(flat(t), [...(stats.get(flat(t)) ?? []), ...ids]);

  /** Le nom d'un équipement (sa couleur, sa base connue) parmi des lignes, et la dernière ligne du nom. */
  const names = (caps: ScreenLine[], u: number) => caps.flatMap((title) => {
    const rarity = rarityOf(title.c ?? 0), k = flat(title.t);
    if (!rarity) return [];
    const under = caps.find((l) => near(l, title, u) && l.y > title.y && l.y - title.y < 42 * u);
    const base = rarity === 'rare' ? under && rarityOf(under.c ?? 0) === 'rare' && exact.get(flat(under.t))
      : rarity === 'normal' ? exact.get(k) ?? exact.get(k.replace(/SUPERIEURE?$/, '')) : bases.find((b) => b.k.length > 4 && k.includes(b.k));
    return base ? [{ title, rarity, k, base, top: rarity === 'rare' ? under! : title }] : [];
  });
  const upper = (lines: ScreenLine[]) => lines.filter((l) => l.t === l.t.toUpperCase() && /[A-Z]{3}/.test(flat(l.t))).sort((a, b) => a.y - b.y);

  /** Info-bulle vue : où la relire en grand [x, y, largeur, hauteur], son nom ; id : un rare se retrouve à son nom seul. null si aucun équipement n'est affiché. */
  const spot = (lines: ScreenLine[], h: number): { zone: number[]; title: ScreenLine; id: string | null } | null => {
    const u = h / 1440, caps = upper(lines), hit = names(caps, u).find(({ top }) => caps.some((l) => near(l, top, u) && l.y > top.y && l.y - top.y < 200 * u));
    return hit ? { zone: [mid(hit.title) - 460 * u, hit.title.y - 10 * u, 920 * u, 900 * u].map(Math.round), title: hit.title, id: hit.rarity === 'rare' ? `${hit.k}|${hit.base.en}` : null } : null;
  };
  const read = (all: ScreenLine[], h: number): ReadItem | null => {
    const u = h / 1440;
    // « 10% » et « d'Augmentation… » lus en deux morceaux sur la même ligne : recollés
    const lines: ScreenLine[] = [];
    for (const l of [...all].sort((a, b) => a.x - b.x)) {
      const left = lines.find((o) => Math.abs(o.y + o.h / 2 - l.y - l.h / 2) < 10 * u && l.x - o.x - o.w > -5 * u && l.x - o.x - o.w < 40 * u);
      if (left) Object.assign(left, { t: `${left.t} ${l.t}`, w: l.x + l.w - left.x, y: Math.min(left.y, l.y), c: l.w > left.w ? l.c : left.c }); else lines.push({ ...l });
    }
    const caps = upper(lines);
    for (const { title, rarity, k, base, top } of names(caps, u)) {
      // lignes centrées sous le nom, sans grand vide ; un trait de séparation laisse un écart plus grand que deux lignes d'un même bloc
      const blocks: ScreenLine[][] = [[]];
      let last = top;
      for (const l of caps.filter((c) => near(c, title, u) && c.y > top.y)) {
        if (l.y - last.y > 110 * u) break;
        if (l.y - last.y > 36 * u) blocks.push([]);
        blocks.at(-1)!.push(l);
        last = l;
      }
      // la classe de l'objet suit toujours le nom : sans rien dessous, c'est un simple texte (liste, sol)
      if (!blocks.flat().length) continue;
      const corrupted = blocks.flat().some((l) => flat(l.t) === 'CORROMPU');
      const stat = (l: string) => {
        const text = percent(l), values = [...text.matchAll(NUM)].map((m) => Math.abs(Number(m[0].replace(',', '.'))));
        const ids = values.length ? stats.get(flat(text.replace(NUM, '#'))) ?? stats.get(flat(text.replace(NUM, (v) => (v.startsWith('+') ? '+#' : '#')))) : undefined;
        return ids && { ids, values, less: /REDUCTION|MOINS/.test(flat(l)) };
      };
      const rune = (l: ScreenLine) => { const c = l.c ?? 0; return (c >> 8 & 255) > (c >> 16 & 255) + 15; }; // bleu très pâle : rune sertie
      const parsed = blocks.map((b) => b.filter((l) => !rune(l)).flatMap((l, i, b) => {
        const one = stat(l.t), prev = b[i - 1], both = prev && !stat(prev.t) ? stat(`${prev.t} ${l.t}`) : undefined; // mod écrit sur deux lignes
        return one ?? both ?? [];
      }));
      const b = rarity === 'normal' ? -1 : parsed.findLastIndex((p) => p.length); // le dernier bloc : les mods ; avant : implicite, rune
      const rows = b < 0 ? [] : parsed[b]!;
      if (rarity !== 'normal' && !rows.length) return null;
      const id = base.cls?.id ?? '', category = /^(Time-Lost )?(Ruby|Emerald|Sapphire|Diamond)$/.test(base.en) ? 'jewel' : CATEGORY.find(([start]) => id.startsWith(start))?.[1];
      const gear = /^(armour|weapon)/.test(category ?? '') && !/quiver/.test(category!); // ses mods locaux changent ses propres chiffres
      const melee = /^weapon/.test(category ?? '') && !/wand|staff$|sceptre/.test(category!) || category === 'weapon.warstaff';
      const props = readProps(blocks.flat().map((l) => l.t));
      const equipment = Object.fromEntries(Object.entries(melee ? { pdps: props.pdps, edps: props.edps, dps: props.pdps + props.edps } : gear ? { ar: props.ar, ev: props.ev, es: props.es, spirit: props.spirit } : {})
        .filter(([k, v]) => v > 0 && (!melee || k === 'dps' || v > (props.pdps + props.edps) * 0.3)).map(([k, v]) => [k, { min: Math.floor(v * 0.88) }]));

      const pools = Object.values(base.cls?.pools ?? {}).flatMap((p) => [...(p?.prefixes ?? []), ...(p?.suffixes ?? [])]);
      const filters: { id: string; value?: { min: number } }[] = [];
      let known = 0, elemental = 0, attributes = 0, counted = false;
      const features: Record<string, number> = Object.fromEntries(Object.entries(melee ? { pdps: props.pdps, edps: props.edps } : gear ? { ar: props.ar, ev: props.ev, es: props.es, spirit: props.spirit } : {}).filter(([, v]) => v > 0));
      for (const [n, r] of parsed.slice(0, Math.max(b + 1, 0)).flatMap((p, n) => p.map((r) => [n, r] as const))) {
        const { ids, values, less } = r, value = values.reduce((a, v) => a + v, 0) / values.length;
        const times = Math.max(...ids.map(resists)), points = ids.some((s) => /^additional_(strength|dexterity|intelligence)$/.test(s)) ? 1 : ids.includes('additional_all_attributes') ? 3 : 0;
        if (n < b && !base.cls) continue; // charme : effet pendant l'utilisation
        if (n < b) { // implicite : compte dans les totaux ; un autre est cherché par sa base, plus bas
          elemental += times * value;
          attributes += points * value;
          counted ||= times > 0 || points > 0;
          continue;
        }
        const own = ids.filter((s) => s.startsWith('local_')).length ? [...ids].sort((a, c) => (Number(c.startsWith('local_')) - Number(a.startsWith('local_'))) * (gear ? 1 : -1)) : ids;
        const tradeId = own.flatMap((s) => lang.trade?.[s] ?? []).find((t) => t.startsWith('explicit'));
        // palier dont la plage contient ce qui est lu ; « 18 à 26 dégâts » : la phrase du jeu porte le minimum, la stat suivante est le maximum
        const fits = pools.flatMap((m) => data.mods.get(m)!.tiers).flatMap((t) => {
          const k = t.stats.findIndex((s) => ids.includes(s)), range = t.ranges.slice(k, k + values.length).map((r) => r.map(Math.abs));
          return k >= 0 && t.ranges.length === t.stats.length && range.length === values.length && range.every((r, i) => values[i]! >= Math.min(...r) && values[i]! <= Math.max(...r))
            ? [{ size: t.stats.length, low: range.reduce((a, r) => a + Math.min(...r), 0) / range.length }] : [];
        }).sort((a, c) => a.size - c.size); // un mod simple plutôt qu'une ligne d'un mod double
        if (!tradeId || (base.cls && !fits.length)) continue; // joyau, charme, flacon : pas de paliers dans nos données
        known++;
        elemental += times * value;
        attributes += points * value;
        if (times || points) continue; // comptés dans leur total
        if (rarity === 'rare' && ids.some((s) => MINOR.test(s))) continue;
        if (gear && Object.keys(equipment).length && ids.some((s) => (melee ? LOCAL_DAMAGE : LOCAL_DEFENCE).test(s))) continue; // déjà dans ses chiffres
        const min = Math.max(fits[0]?.low ?? 0, Math.floor(value * 9) / 10);
        features[tradeId] = (features[tradeId] ?? 0) + (less ? -value : value);
        filters.push(less ? { id: tradeId } : { id: tradeId, value: { min } });
      }
      if (elemental) features.elemental = elemental;
      if (attributes) features.attributes = attributes;
      if (elemental) filters.push({ id: 'pseudo.pseudo_total_elemental_resistance', value: { min: Math.floor(elemental * 0.9) } });
      if (attributes >= 20 || (attributes && rarity === 'magic')) filters.push({ id: 'pseudo.pseudo_total_attributes', value: { min: Math.floor(attributes * 0.85) } });
      const mods = b < 0 ? 0 : Math.max(rows.length, blocks[b]!.filter((l) => /\d/.test(l.t) && !rune(l)).length);
      const item = { classId: id, baseName: base.en, ilvl: 1, rarity, corrupted, modIds: [], levels: {} } as unknown as ParsedItem;
      const search = tradeQuery(item, data, lang) as { query: { type?: string; stats: object[]; filters: Record<string, object> } };
      if (filters.length) search.query.stats = [{ type: 'count', value: { min: filters.length }, filters }];
      // un rare vaut par ses mods et ses chiffres, pas par le nom de sa base : tout son type d'objet ; magique et commun : la même base
      const wide = rarity === 'rare' && !!category;
      // sauf quand la base porte un mod qui fait le prix (13 d'Esprit : sans lui, une Amulette solaire à 10 ex était donnée à 1 ex) ou une aptitude
      const sameBase = /^accessory/.test(category ?? '') ? !counted : /jewel|quiver|wand|weapon\.staff|sceptre/.test(category ?? '');
      if (wide && !sameBase) delete search.query.type;
      Object.assign(search.query.filters, {
        type_filters: { filters: { rarity: { option: rarity }, ...(wide ? { category: { option: category } } : {}) } },
        ...(Object.keys(equipment).length ? { equipment_filters: { filters: equipment } } : {}),
        trade_filters: { filters: { collapse: { option: 'true' } } }, // une annonce par vendeur
      });
      return { rarity, base: base.en, category, features, query: search, mods, known, title, key: JSON.stringify([k, search]) };
    }
    return null;
  };
  return { spot, read };
}
