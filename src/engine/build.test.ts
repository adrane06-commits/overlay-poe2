import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { attributeCounts, buildModIds, buildName, classOfItem, decodePob, frLine, iconOf, INVENTORY_SLOTS, itemLines, parseBuild, parseBuildFile, parsePobItem, parseXml, toBuildFile } from './build.ts';
import { loadBuildData, loadIcons, loadLang, loadPatch } from './loadPatch.ts';

const bd = loadBuildData('0.5.0');
const lang = loadLang('fr');
const fixture = (f: string) => readFileSync(new URL(`fixtures/${f}`, import.meta.url), 'utf8');
// Builds publics téléchargés sur pobb.in le 24/11/2026 : https://pobb.in/6DPWD6-3huZ5 (Titan Séisme, 5 étapes de leveling)
// et https://pobb.in/xdW0PHMywVTm (Titan, une seule étape).
const L = parseBuild(decodePob(fixture('pob-titan-seisme-leveling.txt')), bd, lang);
const M = parseBuild(decodePob(fixture('pob-titan-midnight.txt')), bd, lang);
const pobCode = (xml: string) => deflateSync(xml).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');

// Données reprises de RePoE (passifs, gemmes, ascendances) et d'EE2 (noms français), commits figés dans scripts/fetch-data.ts.
describe('données de build', () => {
  it('passif : numéro de l\'arbre vers id du jeu', () => {
    expect(bd.passives['4']).toBe('lightning14');
  });
  it('gemme : nom anglais et type', () => {
    expect(bd.gems['Metadata/Items/Gems/SkillGemEarthquake']).toEqual({ en: 'Earthquake', type: 'active' });
  });
  it('ascendance : nom anglais vers id du jeu, sans celles inutilisées', () => {
    expect(bd.ascendancies['Titan']).toBe('Warrior1');
    expect(Object.keys(bd.ascendancies).some((k) => k.startsWith('[DNT'))).toBe(false);
  });
  it('noms français des gemmes', () => {
    expect(lang.gems!['Earthquake']).toBe('Séisme');
    expect(lang.gems!['Fire Attunement']).toBe('Harmonie avec le feu');
  });
});

describe('code PoB', () => {
  it('étapes du build, sous le nom donné par l\'auteur', () => {
    expect(L.stages.map((s) => s.title)).toEqual(['Act 2', 'Act 3', 'Act 4', 'Interludes', 'Early Maps']);
    expect(L.stages.map((s) => s.passives.length)).toEqual([42, 60, 74, 103, 132]);
    expect(L.stages.every((s) => s.unknownPassives === 0)).toBe(true);
  });
  it('passifs des deux jeux d\'armes', () => {
    const inter = L.stages[3]!.passives;
    expect(inter.filter((p) => p.weaponSet === 1)).toHaveLength(12);
    expect(inter.filter((p) => p.weaponSet === 2)).toHaveLength(12);
  });
  it('ascendance, niveau et compétence principale', () => {
    expect(L).toMatchObject({ className: 'Warrior', ascendancy: 'Titan', ascendancyId: 'Warrior1', level: 80, mainSkill: 'Séisme' });
  });
  it('gemmes et supports en français, nom anglais à défaut', () => {
    const skills = L.stages[0]!.skills;
    expect(skills).toHaveLength(7); // « Thorns » (source="Thorns") est ajouté par PoB, ce n'est pas une gemme
    expect(skills.find((s) => s.gem.name === 'Séisme')!.supports.map((g) => g.name)).toEqual(['Durée écourtée I', 'Brutalité I', 'Surabondance I']);
    expect(skills[0]!.gem).toMatchObject({ name: 'Frappe à la masse', translated: true });
    const noGems = parseBuild(decodePob(fixture('pob-titan-seisme-leveling.txt')), bd, { ...lang, gems: {} });
    expect(noGems.stages[0]!.skills[0]!.gem).toMatchObject({ name: 'Mace Strike', translated: false });
    expect(skills.find((s) => s.gem.name === 'Séisme')!.gem.translated).toBe(true);
    expect(skills[0]!.supports[0]!.name).toBe('Harmonie avec le feu');
    expect(skills.map((s) => s.gem.name)).not.toContain('Thorns');
  });
  it('objets de l\'étape : implicites, mods et runes à part', () => {
    const items = L.stages[0]!.items;
    expect(items).toHaveLength(13); // dont le joyau posé dans l'arbre
    expect(items.find((i) => i.slot === 'Amulet')).toEqual({
      slot: 'Amulet', rarity: 'rare', name: 'Rage Heart', base: 'Stellar Amulet',
      implicits: ['+5 to all Attributes'], mods: ['+13 to maximum Life', '+34 to maximum Mana', '+18 to Strength'], optional: [], runes: [],
      exact: ['+5 to all Attributes', '+13 to maximum Life', '+34 to maximum Mana', '+18 to Strength'],
    });
    const gloves = items.find((i) => i.slot === 'Gloves')!;
    expect(gloves.runes.some((l) => l.startsWith('Bonded:'))).toBe(true);
    expect([...gloves.implicits, ...gloves.mods].some((l) => l.startsWith('Bonded:'))).toBe(false);
  });
  it('objet magique : le nom seul, sans base ; entités XML décodées', () => {
    expect(L.stages[0]!.items.find((i) => i.slot === 'Boots')).toMatchObject({ rarity: 'magic', name: "Runner's Padded Leggings of the Seal", base: undefined });
  });
  it('build sans étapes nommées : une seule étape « Build complet »', () => {
    expect(M.stages.map((s) => s.title)).toEqual(['Build complet']);
    expect(M.stages[0]!.passives).toHaveLength(125);
    expect(M).toMatchObject({ level: 91, mainSkill: 'Envol de minuit' });
  });
  it('ligne de mod traduite avec ses valeurs, null si inconnue', () => {
    expect(frLine('+13 to maximum Life', lang)).toBe('13 de Vie maximale');
    expect(frLine('+5 to all Attributes', lang)).toBe('5 à tous les Attributs');
    expect(frLine('Ligne inconnue 12', lang)).toBeNull();
  });
  it('nom du build, numéroté s\'il est déjà pris', () => {
    expect(buildName(L, 'pobb.in', [])).toBe('Titan Séisme (pobb.in)');
    expect(buildName(L, 'pobb.in', ['Titan Séisme (pobb.in)'])).toBe('Titan Séisme (pobb.in) (2)');
  });
  it('code illisible ou build de PoE1 : refusés', () => {
    expect(() => decodePob('bonjour')).toThrow('Code Path of Building illisible');
    expect(() => decodePob(pobCode('<?xml version="1.0"?><PathOfBuilding><Build/></PathOfBuilding>'))).toThrow('Build de Path of Exile 1 : seul PoE2 est lu');
  });
  it('lecteur XML : attributs, texte, entités, éléments vides', () => {
    const x = parseXml('<?xml version="1.0"?><A k="l&apos;arc &amp; co"><B/>t&lt;1<!-- c --><C x="1">z</C></A>');
    expect(x).toEqual({ name: 'A', attrs: { k: "l'arc & co" }, text: 't<1', children: [
      { name: 'B', attrs: {}, text: '', children: [] }, { name: 'C', attrs: { x: '1' }, text: 'z', children: [] },
    ] });
    expect(() => parseXml('<A><B></A>')).toThrow();
  });
});

describe('craft et fichier .build', () => {
  const data = loadPatch('0.5.0');
  const amulet = L.stages[0]!.items.find((i) => i.slot === 'Amulet')!;
  it('classe d\'objet par la base', () => {
    expect(classOfItem(amulet, data)!.class).toBe('Amulets');
    expect(classOfItem({ ...amulet, base: undefined }, data)).toBeUndefined();
  });
  it('mods visés : ceux de nos données de craft, sans l\'implicite (relevé le 24/11/2026)', () => {
    expect(buildModIds(amulet, data).sort()).toEqual(['Amulets/IncreasedLife', 'Amulets/IncreasedMana', 'Amulets/Strength']);
  });
  it('lignes affichées : en français, l\'implicite d\'abord', () => {
    expect(itemLines(amulet, lang)[0]).toEqual({ text: '5 à tous les Attributs', kind: 'implicit', translated: true });
    expect(itemLines(amulet, lang)).toHaveLength(4);
  });
  it('fichier de l\'étape « Act 2 » : ascendance, passifs, gemmes et objets (format de PoB2)', () => {
    const f = toBuildFile(L, L.stages[0]!, 'Titan Séisme (pobb.in) - Act 2', lang);
    expect(f.name).toBe('Titan Séisme (pobb.in) - Act 2');
    expect(f.ascendancy).toBe('Warrior1');
    expect(f.passives).toHaveLength(42);
    expect(f.passives.every((p) => p.id)).toBe(true);
    expect(f.skills).toHaveLength(7);
    expect(f.skills[0]!.id).toBe('Metadata/Items/Gem/SkillGemPlayerDefault2HMace');
    expect(f.skills[0]!.support_skills![0]).toBe('Metadata/Items/Gems/SupportGemFireInfusion');
    const amuletSlot = f.inventory_slots.find((s) => s.inventory_id === 'Amulet1')!;
    expect(amuletSlot.slot_x).toBe(0);
    expect(amuletSlot.additional_text).toContain('Rage Heart');
    expect(amuletSlot.additional_text).toContain('13 de Vie maximale');
    expect(f.inventory_slots).toContainEqual(expect.objectContaining({ inventory_id: 'Flask1', slot_x: 2 })); // Charm 1
    expect(JSON.parse(JSON.stringify(f))).toEqual(f);
  });
  it('fichier de l\'étape « Interludes » : passifs du jeu d\'armes I', () => {
    const f = toBuildFile(L, L.stages[3]!, 'x', lang);
    expect(f.passives.filter((p) => p.weapon_set === 1)).toHaveLength(12);
  });
});

// Relecture finale du 24/11/2026 : cas trouvés par le relecteur, sur les vrais builds ou des builds construits ici.
describe('relecture finale', () => {
  const data = loadPatch('0.5.0');
  it('compétences données par un objet ou par PoB (attribut source) : ni affichées, ni dans le .build', () => {
    const skills = M.stages[0]!.skills;
    expect(skills.map((s) => s.gem.name)).not.toContain('?');
    expect(skills).toHaveLength(9); // 8 groupes de gemmes, dont Blasphème + Répulsion
    const ids = toBuildFile(M, M.stages[0]!, 'x', lang).skills.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('arbres dont le titre n\'a pas de jeu de gemmes ou d\'objets du même nom : gardés, avec le jeu actif', () => {
    const xml = `<PathOfBuilding2><Build level="1" className="Warrior" ascendClassName="Titan" mainSocketGroup="1"/>
      <Tree><Spec title="Act 1" nodes="4"/><Spec title="Act 3" nodes="4"/><Spec title="Endgame" nodes="4"/></Tree>
      <Skills activeSkillSet="1"><SkillSet id="1"/></Skills>
      <Items activeItemSet="1"><ItemSet id="1" title="Leveling"/><ItemSet id="2" title="Endgame"/></Items></PathOfBuilding2>`;
    expect(parseBuild(xml, bd, lang).stages.map((s) => s.title)).toEqual(['Act 1', 'Act 3', 'Endgame']);
  });
  it('mods visés : pas de mod hybride quand des mods simples couvrent ses lignes', () => {
    const armour = { slot: 'Body Armour', rarity: 'rare' as const, name: 'x', base: 'Abyssal Cuirass', implicits: [], optional: [], runes: [],
      mods: ['+50 to maximum Life', '40% increased Armour', '+30% to Fire Resistance'] };
    expect(buildModIds(armour, data).sort()).toEqual(['Body_Armours_str/FireResistance', 'Body_Armours_str/IncreasedLife', 'Body_Armours_str/LocalPhysicalDamageReductionRatingPercent']);
  });
  it('gemme inconnue de nos données : nom anglais, absente du .build', () => {
    const xml = '<PathOfBuilding2><Build mainSocketGroup="1"/><Tree><Spec nodes="4"/></Tree><Skills activeSkillSet="1"><SkillSet id="1">'
      + '<Skill enabled="true"><Gem gemId="Metadata/Items/Gems/SkillGemFuture" nameSpec="Future Gem" enabled="true"/></Skill></SkillSet></Skills><Items/></PathOfBuilding2>';
    const b = parseBuild(xml, bd, lang);
    expect(b.stages[0]!.skills[0]!.gem).toEqual({ id: undefined, name: 'Future Gem', translated: false, support: false });
    expect(toBuildFile(b, b.stages[0]!, 'x', lang).skills).toEqual([]);
  });
  it('code qui se décompresse en un énorme texte : refusé', () => {
    const big = deflateSync(Buffer.concat([Buffer.from('<PathOfBuilding2>'), Buffer.alloc(25_000_000, 32), Buffer.from('</PathOfBuilding2>')]));
    expect(() => decodePob(big.toString('base64'))).toThrow('Code Path of Building illisible');
  });
});

// Fichier .build exporté par Maxroll (« Export Build File (GGG) », guide Lich, variante Late), téléchargé par le joueur le
// 24/11/2026 et réduit pour les tests : mêmes formes, texte du guide retiré (docs/superpowers/specs/2026-11-24-fichiers-build-design.md).
describe("fichier .build d'un site (Maxroll)", () => {
  const data = loadPatch('0.5.0');
  const F = parseBuildFile(fixture('maxroll-lich-late.build'), bd, lang);
  it('auteur, ascendance, lien', () => {
    expect(F).toMatchObject({ source: 'file', ascendancy: 'Lich', ascendancyId: 'Witch3', author: 'Helm Breaker', link: 'https://maxroll.gg/poe2/planner/6ke1l0gb', level: 0 });
    expect(F.notes).toBe('- Extrait réduit pour les tests : texte du guide retiré.\nFin');
  });
  it('étapes par niveau : une par niveau de départ', () => {
    expect(F.stages.map((s) => s.title)).toEqual(['Niveaux 92 à 95', 'Niveau 96', 'Niveaux 97 à 100']);
    expect(F.stages.map((s) => s.passives.length)).toEqual([3, 3, 3]);
    expect(F.stages[1]!.skills.map((s) => s.gem.name)).toEqual(['Réfutation']);
    expect(F.stages[2]!.skills.map((s) => s.gem.name)).toEqual(["Tireurs d'élite squelettiques"]);
    expect(F.stages.map((s) => s.items.length)).toEqual([5, 1, 1]);
  });
  it('objet : base, lignes « Required » visées, « Optional » à part, sans numéro ni « (local) »', () => {
    expect(F.stages[0]!.items.find((i) => i.slot === 'Helmet')).toEqual({
      slot: 'Helmet', rarity: 'rare', name: 'Kamasan Tiara', base: 'Kamasan Tiara', implicits: [], runes: [],
      mods: ['2 to Level of all Minion Skills', '# to maximum Energy Shield', '#% increased Energy Shield'],
      optional: ['Pseudo +#% total Resistance', '# to Intelligence', '# to maximum Life', '#% increased Spirit Reservation Efficiency of Skills'],
    });
    expect(F.stages[1]!.items[0]).toMatchObject({ slot: 'Helmet', base: 'Ancestral Tiara' });
  });
  it('uniques, charmes et plages de valeurs', () => {
    const items = F.stages[0]!.items;
    expect(items.find((i) => i.slot === 'Boots')).toMatchObject({ rarity: 'unique', name: 'Bones of Ullr', base: 'Runemastered Lattice Sandals' });
    expect(items.find((i) => i.slot === 'Charm 1')).toMatchObject({ rarity: 'unique', name: 'Nascent Hope' });
    expect(items.find((i) => i.slot === 'Weapon 2')!.mods[0]).toBe('+(39-61) to Spirit');
    expect(frLine('+(39-61) to Spirit', lang)).toBe("39–61 d'Esprit");
  });
  it('mods visés et lignes affichées', () => {
    const helm = F.stages[0]!.items.find((i) => i.slot === 'Helmet')!;
    expect(buildModIds(helm, data).sort()).toEqual(['Helmets_int/GlobalIncreaseMinionSpellSkillGemLevel', 'Helmets_int/LocalEnergyShield', 'Helmets_int/LocalEnergyShieldPercent']);
    const lines = itemLines(helm, lang);
    expect(lines[0]).toEqual({ text: '2 au Niveau de toutes les Aptitudes de Créatures', kind: 'mod', translated: true });
    expect(lines.find((l) => l.kind === 'optional')).toEqual({ text: 'Pseudo +#% total Resistance', kind: 'optional', translated: false });
  });
  it('fichier illisible : refusé', () => {
    expect(() => parseBuildFile('pas du json', bd, lang)).toThrow('Fichier .build illisible');
  });
});

// Images et tailles des objets (EE2, serveur d'images de GGG) : onglet Build, équipement comme en jeu.
describe('icônes des objets', () => {
  const icons = loadIcons('0.5.0');
  it("base et unique : adresse de l'image et taille dans l'inventaire", () => {
    expect(icons.bases['Stellar Amulet']).toMatchObject({ w: 1, h: 1 });
    expect(icons.bases['Stellar Amulet']!.icon).toMatch(/^https:\/\/web\.poecdn\.com\//);
    expect(icons.uniques['Bones of Ullr']).toMatchObject({ w: 2, h: 2 });
  });
  it("image d'un objet du build : l'unique, sinon la base, sinon rien", () => {
    const amulet = L.stages[0]!.items.find((i) => i.slot === 'Amulet')!;
    expect(iconOf(amulet, icons)).toEqual(icons.bases['Stellar Amulet']);
    const F = parseBuildFile(fixture('maxroll-lich-late.build'), bd, lang);
    expect(iconOf(F.stages[0]!.items.find((i) => i.slot === 'Boots')!, icons)).toEqual(icons.uniques['Bones of Ullr']);
    // magique : la base est retrouvée dans le nom (« Runner's Padded Leggings of the Seal »), la plus longue qui y figure
    expect(iconOf(L.stages[0]!.items.find((i) => i.slot === 'Boots')!, icons)).toEqual(icons.bases['Padded Leggings']);
    expect(iconOf(L.stages[0]!.items.find((i) => i.slot === 'Flask 1')!, icons)).toEqual(icons.bases['Giant Life Flask']);
    expect(iconOf({ slot: 'Boots', rarity: 'magic', name: 'Objet inconnu', implicits: [], mods: [], optional: [], runes: [] }, icons)).toBeUndefined();
  });
});

// EE2 mélange les variantes d'une même stat entre l'anglais et le français : scripts/fetch-data.ts les remet d'après les fichiers du jeu.
describe('noms propres des lignes de mod', () => {
  it.each([
    ['+3 to Level of all Arc Skills', '3 au Niveau de toutes les Aptitudes de Arc électrique'],
    ['+2 to Level of all Snipe Skills', "2 au Niveau de toutes les Aptitudes de Tir d'élite"],
    ['Allocates Bounty Hunter', 'Attribue Chasseur de primes'],
    ['Legacy of Topaz', 'Héritage de Topaze'],
  ])('%s', (en, fr) => expect(frLine(en, lang)).toBe(fr));
  it('chaque « Level of all X Skills » porte le nom français de la gemme X', () => {
    const wrong = Object.entries(lang.en!).filter(([k, v]) => {
      const gem = k.match(/^# to Level of all (.+) Skills$/)?.[1];
      return gem && lang.gems?.[gem] && !v.endsWith(lang.gems[gem]!);
    });
    expect(wrong).toEqual([]);
  });
});

// Relecture du 24/12/2026, d'après la source de PoB2 (commit cce19dde : Item.lua BuildRaw, PassiveSpec.lua, Build.lua SyncLoadouts).
describe('relecture du 24/12/2026', () => {
  const bd10 = loadBuildData('1.0.0');
  const xml = (inside: string) => `<PathOfBuilding2><Build level="90" className="Warrior" ascendClassName="Titan" mainSocketGroup="1"/>${inside}</PathOfBuilding2>`;
  const mods = (text: string) => parsePobItem(text, 'x').mods;

  it('joyaux posés dans l\'arbre : montrés avec les objets, absents du .build (pas d\'emplacement)', () => {
    const b = parseBuild(decodePob(fixture('pob-titan-midnight.txt')), bd10, lang), st = b.stages[0]!;
    expect(st.items.filter((i) => i.slot.startsWith('Jewel')).map((i) => i.name).sort()).toEqual(['Flesh Crucible', 'From Nothing', 'Heart of the Well', 'Heroic Tragedy', 'Split Personality']);
    expect(toBuildFile(b, st, 'x', lang).inventory_slots.some((s) => /Heart of the Well/.test(s.additional_text))).toBe(false);
  });

  it('phrase sur deux lignes : traduite entière', () => {
    const jewel = parsePobItem('Rarity: UNIQUE\nFrom Nothing\nDiamond\nImplicits: 0\nPassives in Radius of Oasis can be Allocated\nwithout being connected to your tree\nCorrupted', 'Jewel 1');
    expect(itemLines(jewel, lang)).toEqual([{ kind: 'mod', translated: true, text: 'Les Talents situés dans le Rayon de Oasis peuvent être Attribués sans être connectés à votre Arbre des Talents' }]);
  });

  it('unique à variantes : seulement la variante, la version et le groupe choisis', () => {
    const head = 'Rarity: UNIQUE\nTest\nDiamond\n';
    expect(mods(`${head}Variant: A\nVariant: B\nSelected Variant: 2\nImplicits: 0\n{variant:1}Mod A\n{variant:2}{tags:life}Mod B\n{variant:1,2}Mod AB\nMod C`)).toEqual(['Mod B', 'Mod AB', 'Mod C']);
    expect(mods(`${head}Variant: A\nVariant: B\nVariant: C\nSelected Variant: 1\nHas Alt Variant: true\nSelected Alt Variant: 3\nImplicits: 0\n{variant:1}A\n{variant:2}B\n{variant:3}C`)).toEqual(['A', 'C']);
    expect(mods(`${head}Version: Old\nVersion: Current\nSelected Version: 2\nVariant: A\nVariant: B\nSelected Variant Group: 1=2\nImplicits: 0\n{version:1}vieux\n{version:2}{variant:1}{group:1}A\n{version:2}{variant:2}{group:1}B`)).toEqual(['B']);
    // Mageblood : la même variante choisie deux fois
    expect(mods(`${head}Variant: A\nVariant: B\nSelected Variant: 2\nHas Alt Variant: true\nSelected Alt Variant: 2\nAllow Duplicate Variants: true\nImplicits: 0\n{variant:1}A\n{variant:2}B`)).toEqual(['B', 'B']);
  });

  it('états de l\'objet et lignes désactivées : pas des mods', () => {
    expect(mods('Rarity: RARE\nA\nRuby\nImplicits: 0\n+10 to Strength\n{disabled}+5 to Dexterity\nSanctified\nTwice Corrupted')).toEqual(['+10 to Strength']);
  });

  it('étapes reliées par {id} : leurs propres objets, pas ceux du jeu actif', () => {
    const item = (id: number, name: string) => `<Item id="${id}">Rarity: RARE\n${name}\nRuby\nImplicits: 0</Item>`;
    const b = parseBuild(xml(`<Tree><Spec title="Campagne {1}" nodes=""/><Spec title="Cartes {2,3}" nodes=""/></Tree><Skills activeSkillSet="1"><SkillSet id="1"/></Skills>
      <Items activeItemSet="3">${item(1, 'Un')}${item(2, 'Deux')}${item(3, 'Trois')}
      <ItemSet id="1" title="Début {1}"><Slot name="Belt" itemId="1"/></ItemSet><ItemSet id="2" title="{2}"><Slot name="Belt" itemId="2"/></ItemSet><ItemSet id="3" title="Fin {3}"><Slot name="Belt" itemId="3"/></ItemSet></Items>`), bd10, lang);
    expect(b.stages.map((s) => [s.title, s.items[0]!.name])).toEqual([['Campagne', 'Un'], ['Cartes {2}', 'Deux'], ['Cartes {3}', 'Trois']]);
  });

  it('étapes au même titre : numérotées, pareil dans le panneau et dans les fichiers', () => {
    expect(parseBuild(xml('<Tree><Spec title="Act 1" nodes=""/><Spec title="act 1" nodes=""/></Tree>'), bd10, lang).stages.map((s) => s.title)).toEqual(['Act 1', 'act 1 (2)']);
  });

  it('codes couleur de PoB (« ^7 », « ^xFF0000 ») : retirés des titres et des notes', () => {
    const b = parseBuild(xml('<Tree><Spec title="^x00FF00Fin" nodes=""/><Spec title="B" nodes=""/></Tree><Notes>^7Prends ^xE05030la vie</Notes>'), bd10, lang);
    expect([b.stages[0]!.title, b.notes]).toEqual(['Fin', 'Prends la vie']);
  });

  it('gemme retirée par l\'auteur (removed) : pas montrée', () => {
    const b = parseBuild(xml('<Tree><Spec nodes=""/></Tree><Skills><SkillSet id="1"><Skill enabled="true" removed="true"><Gem nameSpec="X" enabled="true"/></Skill></SkillSet></Skills>'), bd10, lang);
    expect(b.stages[0]!.skills).toEqual([]);
  });

  it('lignes : majuscules différentes, « Bonded », valeur négative ; jamais de « # » à la place d\'une valeur connue', () => {
    expect(frLine('20% Chance to gain a Charge when you kill an enemy', lang)).toMatch(/^20\s?% de chances/);
    expect(frLine('Bonded: +20 to maximum Life', lang)).toBe('Bonded : 20 de Vie maximale');
    expect(frLine('-(20-5)% to all Elemental Resistances', lang)).toMatch(/^-20–5\s?%|^-5–20\s?%/);
    expect(frLine('Loads an additional bolt', lang) ?? '').not.toContain('#');
    expect(frLine('# to maximum Life', lang)).toBe('# de Vie maximale'); // fichier de site : l'auteur n'a pas donné la valeur
  });

  it('fichier .build exporté par PoB2 : nom, base et mods (sans numéros) ; rien n\'est proposé dans « Je veux »', () => {
    const slot = (text: string) => parseBuildFile(JSON.stringify({ name: 'x', inventory_slots: [{ inventory_id: 'Belt1', slot_x: 0, additional_text: text }] }), bd10, lang).stages[0]!.items[0]!;
    const rare = slot('<rgb(255,255,119)>{<b>{Doom Lash\nHeavy Belt}}\n\n<rgb(136,136,255)>{+20 to Strength}\n<rgb(136,136,255)>{+50 to maximum Life}');
    expect(rare).toMatchObject({ rarity: 'rare', name: 'Doom Lash', base: 'Heavy Belt', mods: ['+20 to Strength', '+50 to maximum Life'] });
    expect(buildModIds(rare, loadPatch('1.0.0'))).toEqual([]); // implicites et runes y sont mêlés aux mods
    expect(slot('<rgb(175,96,37)>{<b>{Headhunter\nHeavy Belt}}\n\n<rgb(136,136,255)>{+20 to Strength}')).toMatchObject({ rarity: 'unique', name: 'Headhunter', base: 'Heavy Belt' });
  });

  it('emplacements récents de PoB2 : charmes 4 à 6 et 3e jeu d\'armes', () => {
    expect(INVENTORY_SLOTS['Charm 6']).toEqual({ id: 'Flask1', slot_x: 7 });
    expect(INVENTORY_SLOTS['Weapon 1 Set 3']).toEqual({ id: 'Weapon3', slot_x: 0 });
  });
});

describe("attribut à prendre sur l'arbre", () => {
  // <AttributeOverride> du vrai build « Act 2 » : dexNodes 48631 et 22616, strNodes 58295, 38323… (PoB2 PassiveSpec.lua)
  it('fichier .build : écrit sur chaque passif concerné, et sur eux seuls', () => {
    const b10 = loadBuildData('1.0.0'), b = parseBuild(decodePob(fixture('pob-titan-seisme-leveling.txt')), b10, lang);
    const passives = toBuildFile(b, b.stages[0]!, 'x', lang).passives;
    const of = (node: string) => passives.find((p) => p.id === b10.passives[node]);
    expect(of('58295')).toMatchObject({ additional_text: 'Prendre : Force' });
    expect(of('48631')).toMatchObject({ additional_text: 'Prendre : Dextérité' });
    // les 305 passifs « Attribute » du jeu ont un id interne en attributes…, strength…, dexterity… ou intelligence…, sans rapport avec le choix
    const isAttribute = (p: { id: string }) => /^(attributes|strength|dexterity|intelligence)\d/.test(p.id);
    expect(passives.filter((p) => p.additional_text)).toHaveLength(13);
    expect(passives.filter((p) => p.additional_text).every(isAttribute)).toBe(true);
    expect(passives.filter((p) => !p.additional_text).some(isAttribute)).toBe(false);
  });
  it('chaque étape a son propre choix : le même passif peut changer', () => {
    const at = (k: number) => L.stages[k]!.passives.find((p) => p.id === bd.passives['48631'])?.attribute;
    expect([at(0), at(1)]).toEqual(['Dextérité', 'Force']);
  });
  it('compte par attribut, pour le panneau', () => {
    expect(attributeCounts(L.stages[0]!)).toBe('11 Force, 2 Dextérité');
    expect(attributeCounts({ ...L.stages[0]!, passives: [] })).toBe('');
  });
});

// PoB2 (BuildExportPoE2.lua, commit cce19dd) : « Level N, Q% Quality » au survol d'une gemme, ou la note de l'auteur à la place.
describe('niveau et qualité des gemmes, notes de l\'auteur', () => {
  const q = M.stages[0]!.skills.find((s) => s.gem.quality === 20)!;
  it('builds réels : niveau et qualité lus ; rien pour un support laissé au niveau 1', () => {
    expect(q.gem).toMatchObject({ level: 18, quality: 20 });
    expect(q.supports[0]).not.toHaveProperty('level');
    // le même build, étape après étape : la gemme monte de niveau
    const levels = L.stages.map((s) => s.skills.find((x) => x.gem.name === 'Séisme')?.gem.level);
    expect(levels.every((l, k) => !k || !l || !levels[k - 1] || l >= levels[k - 1]!)).toBe(true);
    expect(levels.filter(Boolean).length).toBeGreaterThan(1);
  });
  it('écrits au survol dans le fichier du planificateur', () => {
    const f = toBuildFile(M, M.stages[0]!, 'x', lang);
    expect(f.skills.find((s) => s.id === q.gem.id)!.additional_text).toBe('Niveau 18, qualité 20 %');
    expect(f.skills.flatMap((s) => s.support_skills ?? []).every((u) => typeof u === 'string')).toBe(true);
  });
  const xml = `<PathOfBuilding2><Build level="9" className="Warrior"/><Tree><Spec title="A" nodes="4"><Notes><Note nodeId="4">À prendre
en premier</Note></Notes></Spec></Tree><Skills><SkillSet id="1"><Skill enabled="true" mainActiveSkill="1">
    <Gem gemId="Metadata/Items/Gems/SkillGemEarthquake" nameSpec="Earthquake" level="7" quality="0" enabled="true" note="^7Pour les boss"/>
    <Gem gemId="Metadata/Items/Gems/SupportGemFireInfusion" nameSpec="Fire Attunement" level="1" quality="10" enabled="true"/>
    <Gem gemId="Metadata/Items/Gems/SupportGemMartialTempo" nameSpec="Rapid Attacks I" level="nil" quality="nil" enabled="true"/></Skill></SkillSet></Skills>
    <Items><Item id="1">Rarity: RARE\nMon Casque\nIron Crown\nImplicits: 0\n+30 to maximum Life</Item><ItemSet id="1"><Slot name="Helmet" itemId="1" note="Vie et résistances"/></ItemSet></Items></PathOfBuilding2>`.replace(/\\n/g, '\n');
  it('notes de l\'auteur : affichées, et écrites au survol', () => {
    const b = parseBuild(xml, bd, lang), st = b.stages[0]!, f = toBuildFile(b, st, 'x', lang);
    expect(st.skills[0]!.gem).toMatchObject({ level: 7, note: 'Pour les boss' });
    expect(st.items[0]!.note).toBe('Vie et résistances');
    expect(f.passives[0]).toEqual({ id: 'lightning14', weapon_set: 0, additional_text: 'À prendre\nen premier' });
    expect(f.skills[0]).toEqual({
      id: 'Metadata/Items/Gems/SkillGemEarthquake', additional_text: 'Niveau 7\nPour les boss',
      support_skills: [{ id: 'Metadata/Items/Gems/SupportGemFireInfusion', additional_text: 'Niveau 1, qualité 10 %' }, 'Metadata/Items/Gems/SupportGemMartialTempo'],
    });
    expect(f.inventory_slots[0]!.additional_text).toMatch(/^Mon Casque\n[\s\S]*\nVie et résistances$/);
  });
  it('fichier exporté par PoB2 : son texte est relu', () => {
    const id = 'Metadata/Items/Gems/SkillGemEarthquake';
    const gems = (text: string) => parseBuildFile(JSON.stringify({ name: 'x', skills: [{ id, additional_text: text, support_skills: [{ id, additional_text: '<b>{Avant le reste}' }] }] }), bd, lang).stages[0]!.skills[0]!;
    expect(gems('Level 18, 20% Quality').gem).toMatchObject({ level: 18, quality: 20 });
    expect(gems('Level 9').gem).not.toHaveProperty('note');
    expect(gems('Level 9').supports[0]!.note).toBe('Avant le reste');
  });
});

it('version de l\'arbre du build : 0.5 pour les deux vrais builds, dont un a 5 passifs disparus en 1.0', () => {
  expect([...L.stages, ...M.stages].every((s) => s.tree === '0.5')).toBe(true);
  expect([M.stages[0]!.unknownPassives, parseBuild(decodePob(fixture('pob-titan-midnight.txt')), loadBuildData('1.0.0'), lang).stages[0]!.unknownPassives]).toEqual([0, 5]);
});

describe('nombre écrit en clair dans le texte français', () => {
  it('jamais une autre valeur que celle de la ligne : l’anglais, plutôt', () => {
    expect(frLine('Maximum Physical Damage Reduction is 75%', lang)).toBeNull(); // le texte français dit 50 %
    expect(frLine('Maximum Physical Damage Reduction is 50%', lang)).toMatch(/50%$/);
    expect(frLine('+2 to Armour per Strength', lang)).toBeNull();
  });
  it('même nombre au même rang : la ligne est traduite', () => {
    expect(frLine('7% increased Attack Speed per 10 Dexterity', lang)).toBe("7% d'Augmentation de Vitesse d'Attaque tous les 10 de Dextérité");
    expect(frLine('7% increased Attack Speed per 15 Dexterity', lang)).toBeNull();
    expect(frLine('Has 1 Socket', lang)).toBe('Possède une Châsse');
  });
  it('aucun antislash dans les textes affichés', () => {
    expect(Object.values(lang.en!).filter((t) => t.includes('\\'))).toEqual([]);
  });
});
