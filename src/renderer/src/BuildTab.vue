<script setup lang="ts">
// Onglet « Build » : le build suivi, étape par étape (docs/superpowers/specs/2026-11-24-suivi-de-build-design.md, §4).
// Les textes arrivent déjà en français du processus principal ; l'arbre est dessiné par le planificateur du jeu.
import { computed, ref, watch } from 'vue';

const props = defineProps<{ builds: BuildsView; compact: boolean }>();

const entry = computed(() => props.builds.builds.find((b) => b.key === props.builds.current) ?? props.builds.builds.at(-1));
const stage = computed(() => entry.value && (entry.value.view.stages[entry.value.stage] ?? entry.value.view.stages[0]));
const confirming = ref(false);
watch(() => entry.value?.key, () => (confirming.value = false));

const pickBuild = (e: Event) => {
  const b = props.builds.builds.find((x) => x.key === (e.target as HTMLSelectElement).value);
  if (b) window.overlay.setStage(b.key, b.stage); // devient le build suivi, à son étape
};
const pickStage = (e: Event) => window.overlay.setStage(entry.value!.key, Number((e.target as HTMLSelectElement).value));
const remove = () => {
  window.overlay.deleteBuild(entry.value!.key);
  confirming.value = false;
};

// Emplacements de Path of Building, dans les mots du jeu en français.
const SLOT: Record<string, string> = {
  'Weapon 1': 'Arme 1', 'Weapon 2': 'Arme 2', 'Weapon 1 Swap': 'Arme 1 (2e jeu)', 'Weapon 2 Swap': 'Arme 2 (2e jeu)',
  Helmet: 'Casque', 'Body Armour': 'Armure', Gloves: 'Gants', Boots: 'Bottes', Amulet: 'Amulette',
  'Ring 1': 'Anneau 1', 'Ring 2': 'Anneau 2', 'Ring 3': 'Anneau 3', Belt: 'Ceinture',
  'Flask 1': 'Flacon 1', 'Flask 2': 'Flacon 2', 'Charm 1': 'Charme 1', 'Charm 2': 'Charme 2', 'Charm 3': 'Charme 3', 'Charm 4': 'Charme 4', 'Charm 5': 'Charme 5', 'Charm 6': 'Charme 6',
  'Weapon 1 Set 3': 'Arme 1 (3e jeu)', 'Weapon 2 Set 3': 'Arme 2 (3e jeu)',
};
const slotLabel = (s: string) => SLOT[s] ?? s.replace(/^Jewel /, 'Joyau ');
const RARITY = { normal: 'normal', magic: 'magique', rare: 'rare', unique: 'unique' };
const PREFIX = { implicit: 'implicite : ', mod: '', optional: 'optionnel : ', rune: 'rune : ' };

// Équipement placé comme dans le jeu (docs/superpowers/specs/2026-11-24-objets-build-design.md) :
// [colonne, ligne, largeur, hauteur] en cases d'inventaire, sur une grille de 10 × 9.
const LAYOUT: Record<string, [number, number, number, number]> = {
  'Weapon 1': [1, 1, 2, 4], Helmet: [5, 1, 2, 2], Amulet: [7, 2, 1, 1], 'Weapon 2': [9, 1, 2, 4],
  'Ring 1': [4, 4, 1, 1], 'Body Armour': [5, 3, 2, 3], 'Ring 2': [7, 4, 1, 1],
  Gloves: [1, 6, 2, 2], Belt: [5, 6, 2, 1], Boots: [9, 6, 2, 2],
  'Flask 1': [4, 8, 1, 2], 'Charm 1': [5, 8, 1, 1], 'Charm 2': [6, 8, 1, 1], 'Charm 3': [7, 8, 1, 1], 'Flask 2': [8, 8, 1, 2],
};
const area = ([c, r, w, h]: [number, number, number, number]) => ({ gridColumn: `${c} / span ${w}`, gridRow: `${r} / span ${h}` });
const itemAt = (slot: string) => stage.value?.items.find((i) => i.slot === slot);
const others = computed(() => stage.value?.items.filter((i) => !(i.slot in LAYOUT)) ?? []); // joyaux, 2e jeu d'armes, emplacements rares
// Couleur de rareté du jeu ; un objet d'un fichier de site n'a pas de rareté écrite, sauf un unique.
const rarityClass = (i?: BuildItemView) => (i ? `r-${entry.value?.file && i.rarity !== 'unique' ? 'unknown' : i.rarity}` : '');
// Objet montré dans la bulle : l'emplacement cliqué (gardé d'une étape à l'autre pour comparer), sinon le premier objet.
const picked = ref<string | null>(null);
const shown = computed(() => (picked.value && itemAt(picked.value)) || stage.value?.items[0]);
const KINDS = ['implicit', 'mod', 'optional', 'rune'] as const;
const levelOf = (g: { level?: number; quality?: number }) => `\u00a0(niv. ${g.level}${g.quality ? `, qualité ${g.quality} %` : ''})`;
const linesOf = (i: BuildItemView, kind: (typeof KINDS)[number]) => i.lines.filter((l) => l.kind === kind);
</script>

<template>
  <p v-if="builds.message" class="warn">{{ builds.message }}</p>
  <p v-for="e in builds.fileErrors ?? []" :key="e" class="warn">Fichier du planificateur illisible : {{ e }}</p>
  <p v-if="!entry" class="hint">
    Copie le code ou le lien Path of Building d'un build (poe.ninja, pobb.in, poe2db ; sur Mobalytics, le bouton du code PoB) : il s'affiche ici,
    et ses étapes apparaissent dans le planificateur du jeu (touche P). Guide Maxroll : télécharge son fichier (« Export Build File (GGG) »)
    dans Documents\My Games\Path of Exile 2\BuildPlanner, il s'affiche ici aussi.
  </p>
  <template v-else>
    <label class="pick">
      Build
      <select :value="entry.key" @change="pickBuild">
        <option v-for="b in builds.builds" :key="b.key" :value="b.key">{{ b.name }}</option>
      </select>
      <button v-if="!confirming && !entry.file" class="small" @click="confirming = true">Supprimer</button>
    </label>
    <p v-if="confirming" class="warn">
      Supprimer « {{ entry.name }} » et ses fichiers du planificateur du jeu ?
      <button class="small" @click="remove">Oui</button>
      <button class="small" @click="confirming = false">Non</button>
    </p>
    <label v-if="entry.view.stages.length > 1" class="pick">
      Étape
      <select :value="entry.view.stages.indexOf(stage!)" @change="pickStage">
        <option v-for="(s, k) in entry.view.stages" :key="k" :value="k">{{ s.title }}</option>
      </select>
      <span class="meta small">({{ entry.view.stages.length }} étapes)</span>
    </label>
    <p v-if="entry.file" class="meta">
      {{ entry.view.ascendancy }} · fichier du planificateur<template v-if="entry.view.author"> · {{ entry.view.author }}</template>.
      Pour le retirer, supprime-le du dossier BuildPlanner : l'overlay ne touche jamais à ce fichier.
    </p>
    <p v-else class="meta">{{ entry.view.ascendancy || entry.view.className }} · niveau {{ entry.view.level }} dans PoB</p>

    <template v-if="stage && !compact">
      <p>
        Arbre : {{ stage.passives }} points → dans le jeu : touche <kbd>P</kbd>, build « {{ entry.file ? entry.name : `${entry.name} - ${stage.title}` }} »
        <span class="nv">non vérifié</span>
      </p>
      <p v-if="stage.attributes">Attributs à prendre : {{ stage.attributes }} <span class="meta small">(lequel : au survol du passif dans le jeu, non vérifié)</span></p>
      <p v-if="stage.otherTree" class="warn">
        Build fait pour la version {{ stage.otherTree }} du jeu<template v-if="stage.unknownPassives"> : {{ stage.unknownPassives }} de ses passifs ne sont pas dans l'arbre actuel, donc pas dans le planificateur</template>.
        Gemmes, mods et passifs ont pu changer depuis.
      </p>
      <p v-else-if="stage.unknownPassives" class="warn">{{ stage.unknownPassives }} passif(s) inconnu(s) de nos données : absents du planificateur.</p>

      <h2>Gemmes</h2>
      <ul class="list">
        <li v-for="(s, k) in stage.skills" :key="k">
          {{ s.gem.name }}<span v-if="!s.gem.translated" class="nv">nom anglais</span><span v-if="s.gem.level" class="meta small">{{ levelOf(s.gem) }}</span>
          <template v-if="s.supports.length"> — <template v-for="(g, j) in s.supports" :key="j">{{ j ? ', ' : '' }}{{ g.name }}<span v-if="!g.translated" class="nv">nom anglais</span><span v-if="g.level" class="meta small">{{ levelOf(g) }}</span></template></template>
          <div v-for="g in [s.gem, ...s.supports].filter((x) => x.note)" :key="g.name" class="notes meta small">{{ g.name }} : {{ g.note }}</div>
        </li>
      </ul>

      <p v-if="stage.skills.some((s) => s.gem.level)" class="meta small">Niveau et qualité des gemmes : ceux que l'auteur a mis dans Path of Building.</p>

      <h2>Objets</h2>
      <div class="doll">
        <button
          v-for="(pos, slot) in LAYOUT" :key="slot" class="slot" :class="rarityClass(itemAt(slot))" :style="area(pos)"
          :aria-pressed="shown?.slot === slot" :aria-label="`${slotLabel(slot)} : ${itemAt(slot)?.name ?? 'vide'}`" :title="itemAt(slot)?.name ?? SLOT[slot]"
          @click="picked = slot"
        >
          <img v-if="itemAt(slot)?.icon" :src="itemAt(slot)!.icon" alt="" />
          <span v-else class="empty">{{ itemAt(slot) ? itemAt(slot)!.name : '' }}</span>
        </button>
      </div>
      <div v-if="others.length" class="others">
        <button v-for="i in others" :key="i.slot" class="slot small-slot" :class="rarityClass(i)" :aria-pressed="shown?.slot === i.slot" :title="`${slotLabel(i.slot)} : ${i.name}`" @click="picked = i.slot">
          <img v-if="i.icon" :src="i.icon" alt="" />
          <span v-else class="empty">{{ slotLabel(i.slot) }}</span>
        </button>
      </div>

      <!-- Bulle comme en jeu : nom et base dans la couleur de la rareté, puis les mods par groupe -->
      <div v-if="shown" class="tip" :class="rarityClass(shown)">
        <div class="tip-head">
          <div class="tip-name">{{ shown.name }}</div>
          <div v-if="shown.base && shown.base !== shown.name" class="tip-name">{{ shown.base }}</div>
          <div class="meta small">{{ slotLabel(shown.slot) }}<template v-if="!entry.file || shown.rarity === 'unique'"> · {{ RARITY[shown.rarity] }}</template></div>
        </div>
        <template v-for="kind in KINDS" :key="kind">
          <div v-if="linesOf(shown, kind).length" class="tip-part" :class="`k-${kind}`">
            <div v-for="(l, j) in linesOf(shown, kind)" :key="j">{{ PREFIX[kind] }}{{ l.text }}<span v-if="!l.translated" class="nv">non traduit</span></div>
          </div>
        </template>
        <div v-if="shown.note" class="tip-part notes meta">{{ shown.note }}</div>
      </div>

      <details v-if="entry.view.notes">
        <summary>Notes de l'auteur</summary>
        <p class="notes small">{{ entry.view.notes }}</p>
      </details>
    </template>
  </template>
</template>

<style scoped>
h2 { margin: 4px 0 0; font-size: 13px; font-weight: 600; color: #c8a96b; }
.list { margin: 0; padding-left: 18px; }
.doll { display: grid; grid-template-columns: repeat(10, 30px); grid-template-rows: repeat(9, 30px); gap: 2px; justify-content: center; }
.slot { padding: 0; background: #1d2027; border: 1px solid var(--rc, #2f333c); border-radius: 3px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.slot img { max-width: 100%; max-height: 100%; }
.slot[aria-pressed="true"] { outline: 2px solid #c8a96b; }
.small-slot { width: 44px; height: 44px; }
.others { display: flex; gap: 4px; flex-wrap: wrap; justify-content: center; }
.empty { font-size: 11px; line-height: 1.1; color: #7d796f; text-align: center; }
/* couleurs de rareté du jeu */
.r-normal { --rc: #c8c8c8; } .r-magic { --rc: #8888ff; } .r-rare { --rc: #ffff77; } .r-unique { --rc: #af6025; } .r-unknown { --rc: #7d796f; }
.tip { border: 1px solid var(--rc, #444a56); border-radius: 4px; background: #0f1014; text-align: center; font-size: 13px; }
.tip-head { padding: 6px 8px; border-bottom: 1px solid var(--rc, #444a56); }
.tip-name { color: var(--rc); font-weight: 600; }
.tip-part { padding: 5px 8px; border-top: 1px solid #2f333c; }
.tip-head + .tip-part { border-top: none; }
.k-implicit, .k-mod { color: #8888ff; }
.k-optional { color: #a9a49a; }
.k-rune { color: #c8a96b; }
.notes { white-space: pre-wrap; }
</style>
