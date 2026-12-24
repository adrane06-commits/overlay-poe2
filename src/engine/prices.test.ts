import { describe, expect, it } from 'vitest';
import { priceLabel, stepItems, stepsCost, type Prices } from './prices.ts';

const prices: Prices = {
  league: 'Test', at: 0, exPerDiv: 660, ids: {}, images: {},
  items: {
    'Exalted Orb': { div: 0.0015, volume: 300 },
    'Greater Exalted Orb': { div: 0.02, volume: 50 },
    'Omen of Greater Exaltation': { div: 0.03, volume: 13 },
    'Essence of the Body': { div: 0.1, volume: 0.02 },
  },
};

describe('prix poe.ninja', () => {
  it('noms anglais des orbes, forces et omens', () => {
    expect(stepItems({ kind: 'orb', orb: 'exalted', strength: 'greater', omen: 'greater' })).toEqual(['Greater Exalted Orb', 'Omen of Greater Exaltation']);
    expect(stepItems({ kind: 'orb', orb: 'transmutation', strength: 'perfect' })).toEqual(['Perfect Orb of Transmutation']);
    expect(stepItems({ kind: 'flux', flux: 'chaos' })).toEqual(['Void Flux']); // nom de poe.ninja (type Expedition)
    expect(stepItems({ kind: 'orb', orb: 'chaos', strength: 'base', omen: 'sinistral' })).toEqual(['Chaos Orb', 'Omen of Sinistral Erasure']);
    expect(stepItems({ kind: 'orb', orb: 'chaos', strength: 'greater', omen: 'whittling' })).toEqual(['Greater Chaos Orb', 'Omen of Whittling']);
    expect(stepItems({ kind: 'essence', name: 'Perfect Essence of the Body', omen: 'dextral' })).toEqual(['Perfect Essence of the Body', 'Omen of Dextral Crystallisation']);
  });

  it('prix écrit : jamais « 0 ex » pour un objet qui vaut quelque chose', () => {
    expect([2, 0.5, 0.0015, 0.001 / 660, 0].map((d) => priceLabel(d, 660))).toEqual(['2 div', '330 ex', '0,99 ex', '< 0,01 ex', '0 ex']);
  });

  it('coût : somme des prix, null si un prix manque, « peu fiable » si peu d’échanges', () => {
    const exalt = { kind: 'orb', orb: 'exalted', strength: 'base' } as const;
    expect(stepsCost(prices, [exalt, { ...exalt, strength: 'greater', omen: 'greater' }])!.div).toBeCloseTo(0.0515, 12);
    expect(stepsCost(prices, [exalt])!.unsure).toBe(false);
    expect(stepsCost(prices, [{ kind: 'essence', name: 'Essence of the Body' }])!.unsure).toBe(true);
    expect(stepsCost(prices, [{ ...exalt, omen: 'sinistral' }])).toBeNull();
  });
});
