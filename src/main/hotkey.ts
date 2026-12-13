import { UiohookKey } from 'uiohook-napi';

/** Touche de copie : « key:<code uiohook> » ou « mouse:<bouton> » (3 = molette, 4 et 5 = boutons latéraux). */
export const DEFAULT_HOTKEY = `key:${UiohookKey.F2}`;

const KEY_NAMES = new Map(Object.entries(UiohookKey).map(([name, code]) => [code as number, name]));
const MOUSE_NAMES: Record<string, string> = { '3': 'clic molette', '4': 'bouton souris 4', '5': 'bouton souris 5' };

export function hotkeyLabel(hotkey: string): string {
  const [kind, code] = hotkey.split(':');
  if (kind === 'mouse') return MOUSE_NAMES[code!] ?? `bouton souris ${code}`;
  return KEY_NAMES.get(Number(code)) ?? `touche ${code}`;
}

/** Un appui = une action (règle de GGG) : une touche maintenue, qui se répète toute seule, ne compte qu'une fois. */
export function onePerPress() {
  const held = new Set<string>();
  return {
    press: (id: string) => !held.has(id) && held.add(id).has(id),
    release: (id: string) => void held.delete(id),
  };
}
