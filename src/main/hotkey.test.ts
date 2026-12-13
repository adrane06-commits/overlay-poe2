import { describe, expect, it } from 'vitest';
import { DEFAULT_HOTKEY, hotkeyLabel, onePerPress } from './hotkey.ts';

describe('touche de copie', () => {
  it('libellés lisibles', () => {
    expect(hotkeyLabel(DEFAULT_HOTKEY)).toBe('F2');
    expect(hotkeyLabel('mouse:4')).toBe('bouton souris 4');
    expect(hotkeyLabel('mouse:3')).toBe('clic molette');
  });

  it('un appui = une action : la répétition d’une touche maintenue est ignorée', () => {
    const presses = onePerPress();
    expect(presses.press('key:60')).toBe(true);
    expect(presses.press('key:60')).toBe(false); // répétition automatique, touche toujours enfoncée
    presses.release('key:60');
    expect(presses.press('key:60')).toBe(true);
  });
});
