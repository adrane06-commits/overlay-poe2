import type { Flux, Orb, Step } from './orbs.ts';

/** Prix poe.ninja (marché d'échange de PoE2), en divines, par nom anglais. volume : échanges récents, en divines ; uniques : clé « nom|base » ; ids : id du site d'échange (« exalted ») → nom. */
export interface Prices { league: string; at: number; exPerDiv: number; ids: Record<string, string>; /** adresse de l'image, par nom */ images: Record<string, string>; items: Record<string, { div: number; volume: number }> }

/** En dessous de ce volume d'échanges (en divines), le prix est jugé peu fiable. */
const MIN_VOLUME = 1;

const ORB_EN: Record<Orb, string> = {
  transmutation: 'Orb of Transmutation', augmentation: 'Orb of Augmentation', regal: 'Regal Orb', alchemy: 'Orb of Alchemy',
  exalted: 'Exalted Orb', chaos: 'Chaos Orb', annulment: 'Orb of Annulment',
};
// Omen de chaque orbe (Omen of Sinistral Exaltation, Omen of Greater Exaltation…), voir orbs.ts.
const OMEN_EN: Partial<Record<Orb, string>> = { exalted: 'Exaltation', chaos: 'Erasure', annulment: 'Annulment' };
const FLUX_EN: Record<Flux, string> = { fire: 'Blazing Flux', cold: 'Chilling Flux', lightning: 'Crackling Flux', chaos: 'Void Flux' };
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** Noms anglais (ceux de poe.ninja) de ce qu'une étape consomme : l'orbe ou l'essence, puis l'omen. */
export function stepItems(step: Step): string[] {
  if (step.kind === 'flux') return [FLUX_EN[step.flux]];
  if (step.kind === 'essence') return step.omen ? [step.name, `Omen of ${cap(step.omen)} Crystallisation`] : [step.name];
  const orb = (step.strength === 'base' ? '' : `${cap(step.strength)} `) + ORB_EN[step.orb];
  if (step.omen === 'whittling') return [orb, 'Omen of Whittling'];
  if (step.omen === 'light') return [orb, 'Omen of Light'];
  return step.omen ? [orb, `Omen of ${cap(step.omen)} ${OMEN_EN[step.orb]}`] : [orb];
}

/** Prix en divines, écrit en exaltées en dessous d'une divine. */
export function priceLabel(div: number, exPerDiv: number): string {
  const [v, unit] = div >= 1 ? [div, 'div'] : [div * exPerDiv, 'ex'];
  if (v > 0 && v < 0.01) return `< 0,01 ${unit}`; // « 0 ex » ferait croire qu'il ne vaut rien
  return `${v.toLocaleString('fr-FR', { maximumFractionDigits: v < 1 ? 2 : v < 10 ? 1 : 0 })} ${unit}`;
}

/** Prix d'un objet en divines ; null si poe.ninja ne l'a pas. */
export function itemCost(prices: Prices, name: string): { div: number; unsure: boolean } | null {
  const p = prices.items[name];
  return p ? { div: p.div, unsure: p.volume < MIN_VOLUME } : null;
}

/** Prix d'une suite d'étapes en divines ; null si poe.ninja n'a pas le prix d'un des objets. */
export function stepsCost(prices: Prices, steps: Step[]): { div: number; unsure: boolean } | null {
  let div = 0, unsure = false;
  for (const name of steps.flatMap(stepItems)) {
    const p = itemCost(prices, name);
    if (!p) return null;
    div += p.div;
    unsure ||= p.unsure;
  }
  return { div, unsure };
}
