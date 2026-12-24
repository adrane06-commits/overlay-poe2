// Vues des onglets Chercher et Théorie : ce que le panneau reçoit, à partir de game.json (src/engine/synergy.ts).
import { THEMES, buildIndex, idea, makeSearch, partners, plain, type Link } from '../engine/synergy.ts';
import type { GameData } from '../engine/types.ts';

export interface Hit { i: number; name: string; sub: string; kind: string; why?: Why }
export interface Hits { total: number; list: Hit[] }
export interface Card { i: number; name: string; en: string; sub: string; kind: string; lines: { text: string; english: boolean }[]; terms: { name: string; text: string }[]; advised: Hit[]; linked: boolean }
/** Pourquoi : « from » donne le thème, « to » en profite, avec la ligne du jeu de chaque côté (vide : c'est le type même de la compétence). */
export interface Why { theme: string; from: string; fromText: string; to: string; toText: string }
export interface IdeaView { themes: string[]; pieces: (Hit & { text: string[]; reasons: Why[] })[] }

export function makeGame(data: GameData) {
  const search = makeSearch(data), ix = buildIndex(data), all = data.entries;
  const hit = (i: number): Hit => { const e = all[i]!; return { i, name: plain(e.name), sub: e.sub, kind: e.kind }; };
  const say = (i: number, l: number) => (l < 0 ? '' : plain(all[i]!.lines[l]!).replace(/\s+/g, ' '));
  const why = (l: Link): Why => ({ theme: THEMES[l.theme]!.fr, from: plain(all[l.from]!.name), fromText: say(l.from, l.fromLine), to: plain(all[l.to]!.name), toText: say(l.to, l.toLine) });
  const strongest = (links: Link[]) => [...links].sort((a, b) => ix.weight[b.theme]! - ix.weight[a.theme]!);
  return {
    search(query: string, kind: string): Hits {
      const found = search(query, kind || undefined);
      return { total: found.length, list: found.slice(0, 40).map(hit) };
    },
    card(i: number): Card | null {
      const e = all[i];
      if (!e) return null;
      const keys = [...new Set(e.lines.flatMap((l) => [...l.matchAll(/\[([^\]|]+)/g)].map((m) => m[1]!)))];
      return {
        ...hit(i), en: e.en, lines: e.lines.map((l, k) => ({ text: plain(l), english: !!e.english?.includes(k) })),
        terms: keys.filter((k) => data.terms[k]).map((k) => ({ name: data.terms[k]![0], text: data.terms[k]![1] })),
        advised: (e.advised ?? []).map(hit), linked: !!e.roles?.length,
      };
    },
    /** Nom anglais ou français exact → rang ; un unique d'abord. */
    find(name: string): number | null {
      const same = search(name).filter((i) => all[i]!.name === name || all[i]!.en === name);
      return same.find((i) => all[i]!.kind === 'unique') ?? same[0] ?? null;
    },
    idea(opt: { start?: number; theme?: string; seed: number }): IdeaView | null {
      const x = idea(ix, opt);
      if (!x) return null;
      return {
        themes: x.themes.map((t) => THEMES[t]!.fr),
        pieces: x.pieces.map((p, k) => {
          const before = new Set(x.pieces.slice(0, k));
          const mine = strongest(x.links.filter((l) => (l.from === p && before.has(l.to)) || (l.to === p && before.has(l.from))));
          return { ...hit(p), text: all[p]!.lines.slice(0, 1).map(plain), reasons: mine.map(why) };
        }),
      };
    },
    /** Les 8 meilleures de chaque sorte, sans les compétences données par un objet. */
    partners(i: number): Hit[] {
      const count: Record<string, number> = {};
      return partners(ix, i).filter(({ entry }) => {
        const e = all[entry]!;
        if (e.granted || (count[e.kind] ?? 0) >= 8) return false;
        count[e.kind] = (count[e.kind] ?? 0) + 1;
        return true;
      }).map((p) => ({ ...hit(p.entry), why: why(strongest(p.links)[0]!) }));
    },
  };
}
