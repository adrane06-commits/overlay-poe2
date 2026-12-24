import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadLang, loadPatch } from './loadPatch.ts';
import { allDesecrations, allEssences, allOrbs, fractureChances } from './orbs.ts';
import { fillRanges, labeler, modText, parseItem, parseStack, rangesOf } from './parseItem.ts';

const data = loadPatch('0.5.0');
const fr = loadLang('fr');
const fixture = (f: string) => readFileSync(new URL(`fixtures/${f}`, import.meta.url), 'utf8');

// Objets réels copiés en jeu (client français, Ctrl+Alt+C), fournis par le joueur le 10/11/2026.
describe('parseItem (client français)', () => {
  it('objet normal de qualité supérieure ou exceptionnel : même base', () => {
    const base = Object.keys(fr.bases).find((k) => fr.bases[k] === 'Vaal Tower Shield')!;
    const read = (name: string) => parseItem(`Rareté: Normal\n${name}\n--------\nNiveau de l'objet: 80`, data, fr).baseName;
    for (const name of [base, `${base} supérieur`, `${base} supérieures`, `Exceptionnel ${base}`]) expect(read(name)).toBe('Vaal Tower Shield');
    expect(() => read(`${base} inconnu`)).toThrow('base inconnue');
  });
  it('bouclier rare : base, niveau et 4 mods', () => {
    expect(parseItem(fixture('bouclier-rare.txt'), data, fr)).toMatchObject({ // niveaux des mods : testés dans orbs.test.ts
      classId: 'Shields_str',
      baseName: 'Vaal Tower Shield',
      rarity: 'rare',
      corrupted: false,
      ilvl: 78,
      modIds: [
        'Shields_str/LocalPhysicalDamageReductionRating',
        'Shields_str/ThornsPhysicalDamage',
        'Shields_str/ArmourAppliesToElementalDamage',
        'Shields_str/FireResistance', // et pas froid/foudre, qui ont les mêmes valeurs au palier 2
      ],
      // paliers affichés par le jeu (« Palier : 5 »…), montrés dans la liste des mods actuels
      paliers: {
        'Shields_str/LocalPhysicalDamageReductionRating': 5, 'Shields_str/ThornsPhysicalDamage': 7,
        'Shields_str/ArmourAppliesToElementalDamage': 2, 'Shields_str/FireResistance': 2,
      },
      warnings: [],
    });
  });

  it('arc magique : base extraite du nom, mod hybride sur deux lignes', () => {
    expect(parseItem(fixture('arc-magique.txt'), data, fr)).toMatchObject({
      classId: 'Bows',
      baseName: 'Militant Bow',
      rarity: 'magic',
      corrupted: false,
      ilvl: 65,
      modIds: ['Bows/LocalIncreasedPhysicalDamagePercentAndAccuracyRating', 'Bows/LifeGainPerTargetLocal'],
      warnings: [],
    });
  });

  it('ceinture normale : implicites ignorés, aucun mod', () => {
    const belt = parseItem(fixture('ceinture-normale.txt'), data, fr);
    expect(belt).toMatchObject({ classId: 'Belts', baseName: 'Heavy Belt', rarity: 'normal', ilvl: 75, modIds: [] });
  });

  it('copie simple (Ctrl+C) sur un rare : erreur claire plutôt que des chiffres faux', () => {
    const simple = fixture('bouclier-rare.txt').replace(/^\{.*\}$/gm, '');
    expect(() => parseItem(simple, data, fr)).toThrow(/Ctrl\+Alt\+C/);
  });

  it('la ligne « Corrompu » marque l\'objet corrompu', () => {
    expect(parseItem(fixture('bouclier-rare.txt') + '--------\nCorrompu\n', data, fr).corrupted).toBe(true);
  });

  it('« Reflété », « Sanctifié », « Non modifiable » : objet bloqué, aucune orbe ni essence ni os', () => {
    expect(parseItem(fixture('bouclier-rare.txt'), data, fr).locked).toBeUndefined();
    for (const word of ['Reflété', 'Sanctifié', 'Non modifiable']) {
      const item = parseItem(`${fixture('bouclier-rare.txt')}--------\n${word}\n`, data, fr);
      expect(item.locked).toBe(word);
      expect([allOrbs(data, item), allEssences(data, item), allDesecrations(data, item), fractureChances(item)]).toEqual([[], [], [], []]);
    }
  });

  it('un mod profané, caché ou révélé, est refusé, pas ignoré', () => {
    expect(() => parseItem(fixture('bouclier-rare.txt') + '{ Suffixe profané }\n', data, fr)).toThrow(/pas encore révélé/);
    expect(() => parseItem(fixture('bouclier-rare.txt') + '--------\nPréfixe profané\n', data, fr)).toThrow(/pas encore révélé/);
    const revealed = fixture('bouclier-rare.txt').replace("à l'Armure", "à l'Armure (desecrated)");
    expect(() => parseItem(revealed, data, fr)).toThrow(/profané pas encore pris en charge/);
  });

  it('bottes réelles (11/11/2026) : mod profané de rune, Bouclier d’énergie local lu malgré le texte d’EE2', () => {
    const boots = parseItem(fixture('bottes-profanees.txt'), data, fr);
    const rune = 'Boots_dex_int/Rune_chronomancy_ChargeChanceToNotConsume';
    expect(boots).toMatchObject({ classId: 'Boots_dex_int', ilvl: 81, rarity: 'rare', desecrated: [rune], warnings: [] });
    expect(boots.modIds).toEqual(['Boots_dex_int/LocalBaseEvasionRatingAndEnergyShield', 'Boots_dex_int/MovementVelocity', 'Boots_dex_int/IncreasedLife', rune, 'Boots_dex_int/FireResistance', 'Boots_dex_int/ColdResistance']);
    expect(boots.levels![rune]).toBe(78);
    // libellé : le Bouclier d'énergie local n'a pas de texte français par sa stat (vu sans dans le panneau, 11/11/2026) ; il l'a
    // par la traduction du texte anglais, ou par celui de la stat globale au même texte (sans traduction)
    const hybrid = data.mods.get('Boots_dex_int/LocalBaseEvasionRatingAndEnergyShield')!;
    expect(labeler(fr)(hybrid)).toBe("# au Score d'Évasion / # de Bouclier d'énergie maximal");
    // EE2 1.0 donne enfin un texte français à la stat locale du Bouclier d'énergie
    expect(labeler({ ...fr, en: {} })(hybrid)).toBe("# au Score d'Évasion / # de Bouclier d'énergie maximal");
    expect(labeler({ ...fr, en: {} }, data)(hybrid)).toBe("# au Score d'Évasion / # de Bouclier d'énergie maximal");
    expect(boots.english).toContain('{ Desecrated Suffix Modifier "of Chronomancy" (Tier: 1) }\nSkills have 13(11-15)% chance to not remove Charges but still count as consuming them\n');
  });

  it('bottes du marchand (11/11/2026) : mod ordinaire profané à palier, « 20% de Réduction » = -20 dans nos données', () => {
    const boots = parseItem(fixture('bottes-marchand.txt'), data, fr);
    expect(boots).toMatchObject({ ilvl: 76, desecrated: ['Boots_dex_int/LocalEvasionAndEnergyShield'], warnings: [] });
    expect(boots.levels!['Boots_dex_int/LocalEvasionAndEnergyShield']).toBe(data.mods.get('Boots_dex_int/LocalEvasionAndEnergyShield')!.tiers.at(-7)!.ilvl);
    expect(boots.english).toContain('{ Desecrated Prefix Modifier');
    expect(boots.english).toContain('\n20% reduced Attribute Requirements\n');
  });

  it('bottes corrompues du joueur (11/11/2026) : mod « Artisanat » lu comme un mod ordinaire, plus aucune orbe', () => {
    const boots = parseItem(fixture('bottes-corrompues.txt'), data, fr);
    expect(boots).toMatchObject({ classId: 'Boots_int', ilvl: 82, corrupted: true, warnings: [] });
    expect(boots.modIds).toHaveLength(6);
    expect(boots.paliers['Boots_int/ColdResistance']).toBe(3);
    expect(allOrbs(data, boots)).toEqual([]);
  });

  it('valeurs à la place des « # » : plages, « Réduction » pour une valeur négative, texte gardé si les nombres ne collent pas', () => {
    const life = data.mods.get('Shields_str/IncreasedLife')!;
    expect(fillRanges(labeler(fr, data)(life), rangesOf(life.tiers))).toBe('10–189 de Vie maximale');
    expect(fillRanges('Ajoute # à # Dégâts de Foudre', [[1, 6], [85, 107]])).toBe('Ajoute 1–6 à 85–107 Dégâts de Foudre');
    expect(fillRanges('# de Vie maximale', [[1, 2], [3, 4]])).toBe('# de Vie maximale');
    expect(fillRanges('Draine la Vie #% plus rapidement', [[15, 25]], [[-25, 25]])).toBe('Draine la Vie #% plus rapidement'); // signe qui change
    const req = data.mods.get('Body_Armours_int/LocalAttributeRequirements')!; // « #% reduced Attribute Requirements », -35 dans nos données
    expect(fillRanges(labeler(fr, data)(req), rangesOf(req.tiers))).toBe("15–35% de Réduction du prérequis d'Attributs");
    expect(parseItem(fixture('bouclier-rare.txt'), data, fr).shown['Shields_str/LocalPhysicalDamageReductionRating']).toBe("+156(128-159) à l'Armure");
  });

  it('mods profanés ou d’essence gardés en positif par nos données : le texte français suit le texte anglais (« reduced », « faster »)', () => {
    const show = (id: string) => { const m = data.mods.get(id)!; return fillRanges(labeler(fr, data)(m), rangesOf(m.tiers)); };
    expect(show('Boots_dex/Desecrated_SlowPotency')).toBe('Le Ralentissement découlant des Effets néfastes vous affectant a 12–20% de Réduction d\'Efficacité');
    expect(show('Belts/Desecrated_ReducedAilmentDuration')).toBe('Réduit la durée des saignements vous affectant de 20–30 %.');
    expect(show('Foci/Desecrated_CurseDelay')).toBe("L'Activation des Malédictions est 10–20% plus rapide");
  });

  it('toute valeur négative de nos données a un texte français de valeur négative (sinon la plage serait écrite à l’envers)', () => {
    const negated = new Set(fr.negated);
    const label = labeler(fr, data);
    const wrong = [...data.mods.values()].filter((m) => {
      if (!m.tiers[0]!.ranges.length) return false;
      const ranges = rangesOf(m.tiers);
      if (!ranges.some(([a, b]) => a! < 0 && b! < 0)) return false;
      const l = label({ text: m.text, tiers: [{ stats: m.tiers[0]!.stats, ranges }] });
      return m.tiers[0]!.stats.length !== ranges.length || !l.split(' / ').some((p) => negated.has(p));
    });
    expect(wrong.map((m) => m.id)).toEqual([]);
  });

  it('mod propre à une essence parfaite : en-tête sans palier (arc anglais des exemples d’EE2, traduit)', () => {
    const rare = fixture('arc-magique.txt').replace(/Rareté: Magique\r?\nArc de milicien du Conquérant de la Repousse/, 'Rareté: Rare\nNom Test\nArc de milicien')
      + "\n{ Suffixe : « de l'Essence » — Vitesse }\n20(20-25)% de chances de gagner Assaut en Tuant au Toucher avec cette arme\n";
    const bow = parseItem(rare, data, fr);
    expect(bow.rarity).toBe('rare');
    expect(bow.modIds.at(-1)).toBe('Bows/PerfectEssence_Onslaught');
    expect(bow.warnings).toEqual([]);
    expect(bow.levels!['Bows/PerfectEssence_Onslaught']).toBe(72);
    expect(bow.english).toContain('{ Suffix Modifier "of the Essence" }\n20(20-25)% chance to gain Onslaught on Killing Hits with this Weapon');
    // sans palier, seuls les mods d'essence de la classe sont cherchés : un mod ordinaire sans palier reste refusé
    expect(() => parseItem(fixture('bouclier-rare.txt').replace(' (Palier : 5)', ''), data, fr)).toThrow(/introuvable/);
  });

  it('« Profané » devant un mod normal, ou un vrai mod profané (ids de stats reliés par son texte anglais)', () => {
    const shield = parseItem(fixture('bouclier-rare.txt').replace('{ Préfixe : « Blindé »', '{ Profané Préfixe : « Blindé »'), data, fr);
    expect(shield.modIds).toEqual(parseItem(fixture('bouclier-rare.txt'), data, fr).modIds);
    expect(shield.desecrated).toEqual(['Shields_str/LocalPhysicalDamageReductionRating']);
    const des = data.mods.get('Boots_dex_int/Desecrated_FireAndChaosDamageResistance')!;
    const [a, b] = des.tiers[0]!.ranges[0]!;
    const line = labeler(fr)(des).replace('#', `+${a}(${a}-${b})`);
    const text = fixture('bottes-profanees.txt').replace(/\{ Profané Suffixe[^\n]*\n[^\n]*\n/, `{ Profané Suffixe : « d'Amanamu » (Palier : 1) }\n${line}\n`);
    expect(parseItem(text, data, fr).modIds).toContain(des.id);
  });

  it('mod fissuré : en-tête « Fissuré » ou marque « (fractured) », repris dans le texte anglais', () => {
    const thorns = 'Shields_str/ThornsPhysicalDamage';
    const header = parseItem(fixture('bouclier-rare.txt').replace('{ Préfixe : « Épineux »', '{ Fissuré Préfixe : « Épineux »') + '--------\nObjet fissuré\n', data, fr);
    expect(header.fractured).toEqual([thorns]);
    expect(header.modIds).toEqual(parseItem(fixture('bouclier-rare.txt'), data, fr).modIds);
    expect(header.english).toContain('{ Prefix Modifier "Thorny" (Tier: 7) }\n2(1-2) to 3(3-4) Physical Thorns damage (fractured)\n');
    expect(header.english.endsWith('--------\nFractured Item')).toBe(true);
    const marked = parseItem(fixture('bouclier-rare.txt').replace('Dégâts Physiques', 'Dégâts Physiques (fractured)') + '--------\nObjet fissuré\n', data, fr);
    expect(marked.fractured).toEqual([thorns]);
    expect(parseItem(fixture('bouclier-rare.txt'), data, fr).fractured).toEqual([]);
  });

  it('« Objet fissuré » sans mod marqué : refusé (on ne saurait pas lequel est bloqué)', () => {
    expect(() => parseItem(fixture('bouclier-rare.txt') + '--------\nObjet fissuré\n', data, fr)).toThrow(/quel mod/);
  });

  it('un rare non identifié (pas de nom, seulement la base) donne un message clair', () => {
    const unid = 'Classe d\'objet: Boucliers\nRareté: Rare\nPavois vaal\n--------\nNiveau de l\'objet: 78\n--------\nNon identifié\n';
    expect(() => parseItem(unid, data, fr)).toThrow(/non identifié/);
  });

  it('labeler : texte français des mods, hybrides joints, doublons retirés', () => {
    const label = labeler(fr);
    const mod = (id: string) => data.mods.get(id)!;
    expect(label(mod('Shields_str/IncreasedLife'))).toBe('# de Vie maximale');
    expect(label(mod('Shields_str/FireResistance'))).toBe('#% à la Résistance au feu');
    expect(label(mod('Shields_str/ThornsPhysicalDamage'))).toBe('Les Épines ont # à # Dégâts Physiques');
    expect(label(mod('Bows/LocalIncreasedPhysicalDamagePercentAndAccuracyRating'))).toBe("#% d'Augmentation des Dégâts Physiques / # au Score de Précision");
  });

  // Ces trois textes ont été ouverts dans Craft of Exile le 11/11/2026 : base, niveau, rareté et paliers repris tels quels.
  it('texte anglais pour Craft of Exile : rare (ligne de nom), magique, normal', () => {
    expect(parseItem(fixture('bouclier-rare.txt'), data, fr).english).toBe([
      'Item Class: Shields', 'Rarity: Rare', 'Imported Item', 'Vaal Tower Shield', '--------', 'Item Level: 78', '--------',
      '{ Prefix Modifier "Carapaced" (Tier: 5) }', '+156(128-159) to Armour',
      '{ Prefix Modifier "Thorny" (Tier: 7) }', '2(1-2) to 3(3-4) Physical Thorns damage',
      '{ Suffix Modifier "of Furring" (Tier: 2) }', '+38(38-43)% of Armour also applies to Elemental Damage',
      '{ Suffix Modifier "of Magma" (Tier: 2) }', '+37(36-40)% to Fire Resistance',
    ].join('\n'));
    expect(parseItem(fixture('arc-magique.txt'), data, fr).english).toBe([
      'Item Class: Bows', 'Rarity: Magic', 'Militant Bow', '--------', 'Item Level: 65', '--------',
      '{ Prefix Modifier "Conqueror\'s" (Tier: 3) }', '63(55-64)% increased Physical Damage', '+125(124-149) to Accuracy Rating',
      '{ Suffix Modifier "of Regrowth" (Tier: 2) }', 'Grants 4 Life per Enemy Hit',
    ].join('\n'));
    expect(parseItem(fixture('ceinture-normale.txt'), data, fr).english).toBe('Item Class: Belts\nRarity: Normal\nHeavy Belt\n--------\nItem Level: 75');
  });

  it('palier différent : le texte anglais garde le bas du palier de nos données', () => {
    const changed = parseItem(fixture('bouclier-rare.txt').replace('+37(36-40)%', '+37(35-40)%') + '--------\nCorrompu\n', data, fr);
    expect(changed.english).toMatch(/\n\+36\(36-40\)% to Fire Resistance\n--------\nCorrupted$/);
  });

  // Signalé par le joueur le 11/11/2026 : le jeu affiche la ligne de Mana avant celle du Rayonnement lumineux, nos données l'inverse.
  it('lignes dans un autre ordre que nos données : pas d\'avertissement, valeurs remises dans le bon ordre', () => {
    const ring = [
      "Classe d'objet: Bagues", 'Rareté: Magique', 'Bague en or du Foyer', '--------', "Niveau de l'objet: 80", '--------',
      '{ Suffixe : « du Foyer » (Palier : 1) — Mana }',
      "20(18-22)% d'Augmentation de Taux de Régénération de Mana", "15% d'Augmentation du Rayonnement lumineux", // « de Taux » depuis la 0.5.5.9
    ].join('\n');
    const item = parseItem(ring, data, fr);
    expect(item).toMatchObject({ modIds: ['Rings/LightRadiusAndManaRegeneration'], warnings: [] });
    expect(item.english).toMatch(/\n15% increased Light Radius\n20\(18-22\)% increased Mana Regeneration Rate$/);
  });

  it('texte anglais : chaque mod a autant de places de valeur que de valeurs (sauf « an additional »)', () => {
    for (const mod of data.mods.values()) {
      if (mod.source !== 'normal') continue;
      for (const t of mod.tiers) {
        const shown = modText(mod, t.ranges.map((_, i) => `<${i}>`));
        expect(shown.match(/<\d+>/g)?.length ?? (/an additional/.test(mod.text) ? t.ranges.length : 0), `${mod.id} : ${shown}`).toBe(t.ranges.length);
      }
    }
    expect(modText(data.mods.get('Bows/LocalLightningDamage')!, ['1', '9(4-6)'])).toBe('Adds 1 to 9(4-6) Lightning Damage');
  });

  // Signalé par le joueur le 16/11/2026 (jeu 0.5.5.9) : le jeu écrit « de Taux », EE2 encore « du Taux » (texte repris du site de trade).
  it('texte français changé par le jeu : reconnu grâce au site de trade officiel', () => {
    const staff = [
      "Classe d'objet: Bâtons", 'Rareté: Magique', 'Bâton cendreux de Béatitude', '--------', "Niveau de l'objet: 80", '--------',
      '{ Suffixe : « de Béatitude » (Palier : 3) — Mana }',
      "72(60-74)% d'Augmentation de Taux de Régénération de Mana",
    ].join('\n');
    expect(parseItem(staff, data, fr)).toMatchObject({ classId: 'Staves_fire', modIds: ['Staves/ManaRegeneration'], warnings: [] });
    expect(fr.stats["#% d'Augmentation de Vitesse de déplacement"]).toEqual(['base_movement_velocity_+%']); // bottes, même changement
    // affiché comme en jeu ; la forme « de Réduction » reste celle d'EE2 (le site ne la donne pas)
    expect(labeler(fr, data)(data.mods.get('Staves/ManaRegeneration')!)).toBe("#% d'Augmentation de Taux de Régénération de Mana");
    expect(fr.en!["#% reduced Mana Regeneration Rate"]).toBe("#% de Réduction de Taux de Régénération de Mana"); // EE2 1.0 à jour
    expect(labeler(fr, data)(data.mods.get('Boots_dex/MovementVelocity')!)).toBe("#% d'Augmentation de Vitesse de déplacement");
  });

  it('un palier différent de nos données donne un avertissement', () => {
    const changed = fixture('bouclier-rare.txt').replace('+37(36-40)%', '+37(35-40)%');
    expect(parseItem(changed, data, fr).warnings).toHaveLength(1);
  });
});

describe('mods « de Sang » de la ligue de la 1.0 (Fioles de sang)', () => {
  const d10 = loadPatch('1.0.0');
  // le Yéti (résistance au froid) remplacé par un mod de Sang fissuré ; en-tête et forme supposés (pas encore vus en jeu, D7)
  const blood = (line: string, header = '{ Fissuré Suffixe : « du Sang » }') =>
    fixture('bottes-profanees.txt').replace(/\{ Suffixe : « du Yéti »[^\n]*\n[^\n]*\n/, `${header}\n${line}\n`);
  it('lus par leur texte français du site d’échange officiel, fissurés, hors des tirages', () => {
    const item = parseItem(blood('Vous ne pouvez pas être Gelé'), d10, fr);
    expect(item.modIds).toContain('Boots_dex_int/ConquerorsBootsImmuneToFreeze1');
    expect(item.fractured).toEqual(['Boots_dex_int/ConquerorsBootsImmuneToFreeze1']);
    expect(parseItem(blood('Immunité à la Frigorification', '{ Suffixe : « du Sang » (Palier : 1) }'), d10, fr).modIds).toContain('Boots_dex_int/ConquerorsBootsImmuneToChill1');
    expect(d10.classes.find((c) => c.id === 'Boots_dex_int')!.pools.normal.suffixes.some((id) => id.includes('Conquerors'))).toBe(false);
  });
  it('textes français d’Exiled Exchange 2 quand le site d’échange n’en a pas (ceinture : emplacement de charme)', () => {
    const belt = fixture('ceinture-normale.txt').replace('Rareté: Normal\nCeinture lourde', 'Rareté: Rare\nÉtreinte Sanglante\nCeinture lourde')
      + '--------\n{ Fissuré Suffixe : « du Sang » }\n+1 Emplacement de Charme\n';
    expect(parseItem(belt, d10, fr).modIds).toEqual(['Belts/ConquerorsBeltAdditionalCharmSlot1']);
  });
  it('un mod de Sang d’une autre classe n’est pas pris', () => {
    expect(() => parseItem(blood("# au Niveau de toutes les Gemmes d'Aptitude de Vent".replace('#', '+1')), d10, fr)).toThrow(/introuvable/);
  });
});

// Relecture du 24/12/2026 : textes français des fichiers du jeu 1.0.0.5.3 (RePoE), pas encore vus sur ces objets réels.
describe('lecture, données 1.0', () => {
  const d10 = loadPatch('1.0.0');
  const rare = (base: string, ...mods: string[]) => ['Rareté: Rare', 'Nom Test', base, '--------', "Niveau de l'objet: 80", '--------', ...mods].join('\n');
  const frName = (en: string) => Object.keys(fr.bases).find((k) => fr.bases[k] === en)!;

  it('bâtons et baguettes d’un élément : mod ordinaire « Profané » retrouvé (leurs mods ordinaires portent l’id « Staves/ », « Wands/ »)', () => {
    for (const c of d10.classes.filter((x) => /^(Staves|Wands)_/.test(x.id))) {
      const [id, line] = c.id.startsWith('Staves') ? ['Staves/Intelligence', "+31(31-33) d'Intelligence"] : ['Wands/WandMoreSpellDamage', '24(24-26)% more Spell Damage'];
      const mod = d10.mods.get(id)!, tier = mod.tiers.findIndex((t) => t.ranges[0]![0] === (id.startsWith('Staves') ? 31 : 24));
      const base = frName(c.bases.find(frName)!);
      const item = parseItem(rare(base, `{ Profané ${mod.type === 'prefix' ? 'Préfixe' : 'Suffixe'} : « Test » (Palier : ${mod.tiers.length - tier}) }`, line), d10, fr);
      expect(item, c.id).toMatchObject({ classId: c.id, modIds: [id], desecrated: [id], warnings: [] });
    }
  });

  it('mod de rune posé par une orbe (sans « Profané ») : lu, car la rune l’ajoute aussi aux tirages', () => {
    const plain = fixture('bottes-profanees.txt').replace('{ Profané Suffixe', '{ Suffixe');
    const item = parseItem(plain, d10, fr);
    expect(item.modIds).toContain('Boots_dex_int/Rune_chronomancy_ChargeChanceToNotConsume');
    expect(item.desecrated).toEqual([]);
  });

  it('toute base de craft qui a un nom français dans le jeu est reconnue', () => {
    const missing = [...new Set(d10.classes.flatMap((c) => c.bases))].filter((b) => !frName(b));
    // sans nom français, ou même nom qu'une autre base de la même classe (« Arc de protecteur »), ou dans deux classes (Energy Blade)
    expect(missing.sort()).toEqual(['Chain Vestments', 'Energy Blade', 'Fine Bracers', 'Flanged Mace', 'Protector Bow', 'Runeforged Fine Bracers', 'Runemastered Reefsteel Greaves', 'Taut Crossbow']);
    expect(parseItem(rare('Gantelets antiques', '{ Préfixe : « Test » (Palier : 1) }', `+${d10.mods.get('Gloves_str_dex/IncreasedLife')!.tiers.at(-1)!.ranges[0]!.join('(').replace('(', `(${d10.mods.get('Gloves_str_dex/IncreasedLife')!.tiers.at(-1)!.ranges[0]![0]}-`)}) de Vie maximale`), d10, fr).classId).toBe('Gloves_str_dex');
  });

  it('1.0.1 : nouveaux paliers (dégâts élémentaires des bagues) et essences Sanguar lus sans écart', () => {
    const base = (cls: string) => frName(d10.classes.find((c) => c.id === cls)!.bases.find(frName)!);
    const read = (cls: string, head: string, line: string) => parseItem(rare(base(cls), head, line), d10, fr);
    expect(read('Rings', '{ Préfixe : « Test » (Palier : 6) }', "13(12-14)% d'Augmentation des Dégâts de Feu")).toMatchObject({ modIds: ['Rings/FireDamagePercentage'], warnings: [] });
    // bague tombée avant la 1.0.1 : elle garde ses anciennes valeurs ; lue au bon palier, avec l'écart signalé
    const old = read('Rings', '{ Préfixe : « Test » (Palier : 6) }', "10(8-12)% d'Augmentation des Dégâts de Feu");
    expect([old.modIds, old.warnings.length, old.levels]).toEqual([['Rings/FireDamagePercentage'], 1, { 'Rings/FireDamagePercentage': d10.mods.get('Rings/FireDamagePercentage')!.tiers[0]!.ilvl }]);
    const head = "{ Suffixe : « de l'Essence » }";
    expect(read('Bows', head, 'Les Touches critiques avec cette Arme infligent un montant de Sang corrompu\néquivalent à 25(21-27)% des Dégâts infligés au Toucher')).toMatchObject({ modIds: ['Bows/PerfectEssence_CorruptedBloodFromAmbush'], warnings: [] });
    expect(read('Wands', head, 'Empowered Spells inflict Corrupted Blood on\nHit equal to 25(20-30)% of Damage Dealt').modIds[0]).toMatch(/PerfectEssence_CorruptedBloodFromAmbush$/);
    expect(read('Boots_dex_int', head, 'Les Aptitudes de Créatures temporaires ont +1 à leur Limite de Créatures invoquées').modIds).toEqual(['Boots_dex_int/PerfectEssence_TemporaryMinionLimit']);
  });

  it('noms d’Exiled Exchange 2 avec une espace en trop : reconnus (arc runeforgé, noyaux d’âme)', () => {
    expect(Object.keys(fr.bases).filter((k) => k !== k.replace(/\s+/g, ' ').trim())).toEqual([]);
    expect(fr.bases['Arc de protecteur runeforgé']).toBe('Runeforged Warden Bow');
    expect(parseStack("Classe d'objet: Augmentation\nRareté: Objet monétaire\nNoyau d'âme de Tacati de l'Affliction\n--------\nTaille de l'ensemble: 3/10", fr)).toMatchObject({ en: "Tacati's Soul Core of Affliction", count: 3 });
  });

  it('« un Carreau supplémentaire » : la valeur 1 est dans la phrase, pas un écart avec nos données', () => {
    expect(parseItem(rare(frName('Bombard Crossbow'), '{ Suffixe : « Test » (Palier : 2) }', 'Charge un Carreau supplémentaire'), d10, fr)).toMatchObject({ modIds: ['Crossbows/AdditionalAmmo'], warnings: [] });
  });

  it('un mod dont la phrase tient sur deux lignes', () => {
    const foci = d10.classes.find((c) => c.id === 'Foci')!, id = 'Foci/Desecrated_ChanceToGainAnAdditionalInfusion', side = d10.mods.get(id)!.type === 'prefix' ? 'Préfixe' : 'Suffixe';
    expect(parseItem(rare(frName(foci.bases.find(frName)!), `{ Profané ${side} : « Test » (Palier : 1) }`,
      'Lorsque vous collectez une Infusion élémentaire, vous avez 15(15-25)% de chances de gagner une', 'Infusion élémentaire supplémentaire du même type'), d10, fr)).toMatchObject({ modIds: [id], warnings: [] });
  });

  it('Rareté des Objets : affichée comme le jeu l’écrit (« cédés »), pareil pour l’orbe et l’essence', () => {
    const label = labeler(fr, d10);
    for (const id of ['Boots_dex/ItemFoundRarityIncrease', 'Boots_dex/Essence_ItemFoundRarityIncrease']) expect(label(d10.mods.get(id)!)).toBe("#% d'Augmentation de la Rareté des Objets cédés");
  });

  it('objet magique non identifié : message clair', () => {
    expect(() => parseItem("Rareté: Magique\nCeinture lourde\n--------\nNiveau de l'objet: 75\n--------\nNon identifié", d10, fr)).toThrow(/non identifié/);
  });
});

describe('pile d’objets monétaires', () => {
  it('orbe réelle copiée en jeu (22/12/2026)', () => {
    expect(parseStack(fixture('orbe-exalte.txt'), fr)).toEqual({ name: 'Orbe exalté', en: 'Exalted Orb', count: 436 });
  });
  // mêmes lignes que la copie réelle, avec d'autres noms
  const copy = (name: string, size: string) => `Classe d'objet: Objet monétaire\r\nRareté: Objet monétaire\r\n${name}\r\n--------\r\nTaille de l'ensemble: ${size}\r\n--------\r\n`;
  it('orbe, essence et omen : nom anglais et quantité', () => {
    expect(parseStack(copy('Orbe exalté', '11/20'), fr)).toEqual({ name: 'Orbe exalté', en: 'Exalted Orb', count: 11 });
    expect(parseStack(copy('Essence du Corps mineure', '1/10'), fr)?.en).toBe('Lesser Essence of the Body');
    expect(parseStack(copy("Présage d'Amenuisement", '2\u202f448/10'), fr)).toMatchObject({ en: 'Omen of Whittling', count: 2448 });
  });
  it('équipement ou nom inconnu : null', () => {
    expect(parseStack(fixture('bouclier-rare.txt'), fr)).toBeNull();
    expect(parseStack(copy('Objet inventé', '1/1'), fr)).toBeNull();
  });
});
