import { describe, expect, it } from 'vitest';
import { panelArea, panelBounds } from './panel.ts';

const screen = { x: 0, y: 0, width: 1920, height: 1040 }, left = { x: -2560, y: 0, width: 2560, height: 1400 };

describe('place du panneau', () => {
  it('glissé en bas : reste là, et remonte juste ce qu’il faut quand son contenu grandit', () => {
    expect(panelArea({ x: 300, y: 860 }, [left, screen])).toBe(screen); // avant : position oubliée à moins de 300 du bas
    expect(panelBounds({ x: 300, y: 780 }, screen, 200)).toEqual({ x: 300, y: 780, width: 440, height: 200 });
    expect(panelBounds({ x: 300, y: 860 }, screen, 700)).toEqual({ x: 300, y: 324, width: 440, height: 700 });
  });
  it('jamais plus haut que 780 ni que l’écran, jamais hors de l’écran', () => {
    expect(panelBounds({ x: 1464, y: 16 }, screen, 5000).height).toBe(780);
    expect(panelBounds({ x: 1464, y: 16 }, screen, null).height).toBe(780);
    expect(panelBounds({ x: 10, y: 16 }, { ...screen, height: 600 }, 5000)).toMatchObject({ y: 16, height: 568 });
    expect(panelBounds({ x: 1700, y: -5 }, screen, 200)).toMatchObject({ x: 1480, y: 0 });
    expect(panelBounds({ x: -2600, y: 16 }, left, 200)).toMatchObject({ x: -2560, y: 16 });
  });
  it('écran débranché : position ignorée', () => {
    expect(panelArea({ x: -2000, y: 100 }, [screen])).toBeUndefined();
  });
});
