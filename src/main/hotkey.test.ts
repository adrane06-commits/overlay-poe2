import { UiohookKey } from 'uiohook-napi';
import { describe, expect, it } from 'vitest';
import { DEFAULT_HOTKEY, hotkeyLabel, onePerPress, usableHotkey } from './hotkey.ts';

describe('touche de copie', () => {
  it('libellés lisibles', () => {
    expect(hotkeyLabel(DEFAULT_HOTKEY)).toBe('F2');
    expect(hotkeyLabel('mouse:4')).toBe('bouton souris 4');
    expect(hotkeyLabel('mouse:3')).toBe('clic molette');
  });

  it('Ctrl, Alt et C refusées : la copie envoyée par l’overlay se redéclencherait elle-même', () => {
    for (const k of [UiohookKey.Ctrl, UiohookKey.CtrlRight, UiohookKey.Alt, UiohookKey.AltRight, UiohookKey.C]) expect(usableHotkey(`key:${k}`)).toBe(false);
    expect(['mouse:1', 'mouse:2', 'mouse:4', DEFAULT_HOTKEY].map(usableHotkey)).toEqual([false, false, true, true]);
  });

  it('un appui = une action : la répétition d’une touche maintenue est ignorée', () => {
    const presses = onePerPress();
    expect(presses.press('key:60')).toBe(true);
    expect(presses.press('key:60')).toBe(false); // répétition automatique, touche toujours enfoncée
    presses.release('key:60');
    expect(presses.press('key:60')).toBe(true);
  });
});
