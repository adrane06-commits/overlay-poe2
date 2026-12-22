import { describe, expect, it } from 'vitest';
import { loadLang, loadPatch } from '../engine/loadPatch.ts';
import { readTooltip } from './screenread.ts';

const data = loadPatch('1.0.0');
const fr = loadLang('fr');
// lignes réellement lues par la reconnaissance de Windows sur les bottes du joueur (capture du 14/12/2026)
const bottes = ['LIEUES TOURMENTÉES', 'JAMBIÈRES EN PEAU', 'BOTTES', 'ARMURE: 109', "BOUCLIER D'ÉNERGIE: 33", 'PRÉREQUIS : NIVEAU 33, 26 FOR, 26 INT',
  '+100/6 À LA RÉSISTANCE À LA FOUDRE', "200/6 D'AUGMENTATION DE LA VITESSE DE DÉPLACEMENT", "49% D'AUGMENTATION DE L'ARMURE ET DU BOUCLIER D'ÉNERGIE",
  '+20 DEVIE MAXIMALE', '+ O DE FORCE', '+20% À LA RÉSISTANCE AU FEU', '+8% À LA RÉSISTANCE À LA FOUDRE', 'ÉQUIPÉ', 'Déséquiper'];

describe('lecture d’écran (essai)', () => {
  it('retrouve la base et reconnaît les lignes bien lues', () => {
    const t = readTooltip(bottes, data, fr)!;
    expect(t.classId).toBe('Boots_str_int');
    const label = (s: string) => t.rows.find((r) => r.text.includes(s));
    expect(label('VITESSE DE DÉPLACEMENT')?.label).toMatch(/^20%/); // « 200/6 » lu pour « 20% »
    expect(label('VITESSE DE DÉPLACEMENT')?.detail).toMatch(/préfixe palier/);
    expect(label('AU FEU')?.detail).toMatch(/suffixe palier/);
    expect(label('DEVIE MAXIMALE')?.detail).toMatch(/préfixe palier/); // mots collés par la lecture
    expect(label('O DE FORCE')?.detail).toBeUndefined(); // « +10 » lu « + O » : ligne non reconnue, pas une valeur fausse
  });
  it('rien sans base connue', () => expect(readTooltip(['INVENTAIRE', '+20% À LA RÉSISTANCE AU FEU'], data, fr)).toBeNull());
});
