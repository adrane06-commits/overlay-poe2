export interface Area { x: number; y: number; width: number; height: number }
export const WIDTH = 440;

/** L'écran où est le titre du panneau (c'est par lui qu'on le glisse) ; undefined : cet écran n'est plus branché. */
export const panelArea = (at: { x: number; y: number }, areas: Area[]): Area | undefined =>
  areas.find((a) => at.x + WIDTH / 2 >= a.x && at.x + WIDTH / 2 < a.x + a.width && at.y + 15 >= a.y && at.y + 15 < a.y + a.height);

/** Le panneau à l'endroit voulu, à la hauteur de son contenu (780 au plus) ; décalé juste ce qu'il faut pour rester sur l'écran. fit null : pas encore mesuré. */
export function panelBounds(at: { x: number; y: number }, a: Area, fit: number | null): Area {
  const height = Math.min(fit ?? 780, 780, a.height - 32);
  const inside = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));
  return { x: inside(at.x, a.x, a.x + a.width - WIDTH), y: inside(at.y, a.y, a.y + a.height - 16 - height), width: WIDTH, height };
}
