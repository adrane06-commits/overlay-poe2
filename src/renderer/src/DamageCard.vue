<script setup lang="ts">
// Onglet Théorie : les dégâts du build, calculés par le moteur de Path of Building, et ce qui les augmenterait (src/main/damage.ts).
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue';
import type { BoostView, DamageView } from '../../main/game.ts';

const props = defineProps<{ keep: boolean; texts: boolean; /** Fiche de la compétence demandée. */ skill: number | undefined }>();
defineEmits<{ open: [i: number] }>();
const KIND: Record<string, string> = { passive: 'Passif', rune: 'Rune', unique: 'Unique', support: 'Soutien' };
const view = shallowRef<DamageView | null>(null), boost = shallowRef<BoostView | null>(null), group = ref(0), error = ref(''), more = ref(false);
const now = computed(() => view.value?.skills.find((s) => s.group === group.value));
const list = computed(() => boost.value?.list.filter((s) => !props.keep || s.kind !== 'unique') ?? []);
let gone = false;
const off = window.overlay.onBoost((b) => { if (b.key === view.value?.key && b.group === group.value) boost.value = b; });
onUnmounted(() => { gone = true; off(); });
async function solve(g: number) {
  group.value = g; boost.value = null; error.value = ''; more.value = false;
  const b = await window.overlay.gameBoost(g);
  if (gone || group.value !== g || !b) return;
  if ('error' in b) error.value = b.error; else boost.value = b;
}
const wanted = () => (props.skill === undefined ? undefined : view.value?.skills.find((s) => s.i === props.skill)?.group);
watch(() => props.skill, () => { const g = wanted(); if (g !== undefined && g !== group.value) solve(g); });
async function start() {
  const v = await window.overlay.gameDamage();
  if (gone || !v) return;
  if ('error' in v) { error.value = v.error; return; }
  view.value = v;
  solve(wanted() ?? v.main);
}
start();
</script>

<template>
  <p v-if="error" class="hint">{{ error }}</p>
  <p v-if="!view && !error" class="hint">Calcul de tes dégâts en cours, une dizaine de secondes…</p>
  <template v-if="view && now">
    <p class="small">Pour ton build <strong>{{ view.name }}</strong> ({{ view.stage }})</p>
    <label class="small">Compétence <select :value="group" @change="solve(Number(($event.target as HTMLSelectElement).value))"><option v-for="s in view.skills" :key="s.group" :value="s.group">{{ s.name }} : {{ s.dps }}</option></select></label>
    <p class="big idea">{{ now.dps }} dégâts par seconde</p>
    <p class="small">{{ now.detail }}<template v-if="now.detail">. </template>Au niveau {{ view.level }}, sur une seule cible : {{ view.boss }}. Tuer un groupe n'est pas mesuré.</p>
    <p v-for="w in view.warn" :key="w" class="small bad">{{ w }}</p>
    <p v-if="skill !== undefined && wanted() === undefined" class="small bad">Cette compétence n'est pas dans ton build, ou n'y fait pas de dégâts.</p>
    <div v-for="s in more ? list : list.slice(0, 4)" :key="s.text + s.cost" class="card piece">
      <p><span class="tier kind">{{ KIND[s.kind] }}</span> <button v-if="s.i !== undefined" class="link" @click="$emit('open', s.i)">{{ s.text }}</button><span v-else>{{ s.text }}</span></p>
      <p class="small"><strong class="gain">{{ s.change }}</strong> <span class="meta">· {{ s.cost }}</span></p>
      <p v-if="s.loses.length" class="small bad">Tu perds : {{ s.loses.join(' ; ') }}</p>
      <p v-if="s.wins.length" class="small gain">Tu gagnes aussi : {{ s.wins.join(' ; ') }}</p>
      <p v-if="s.test" class="small"><strong>Attention.</strong> {{ s.test }}</p>
      <template v-if="texts"><p v-for="l in s.lines" :key="l" class="small meta">Texte du jeu : {{ l }}</p></template>
    </div>
    <button v-if="list.length > 4 && !more" class="small" @click="more = true">{{ list.length - 4 }} autre{{ list.length > 5 ? 's' : '' }} solution{{ list.length > 5 ? 's' : '' }}</button>
    <p v-if="!error && (!boost || boost.left)" class="small meta">J'essaie les passifs, les soutiens, les uniques et les runes un par un…</p>
    <p v-else-if="!error && !list.length" class="hint">Aucun changement simple n'augmente ces dégâts.</p>
    <details class="small"><summary>D'où viennent ces chiffres</summary><p class="meta">Du vrai moteur de Path of Building PoE2 (gratuit, licence MIT), sur ton PC, avec les réglages écrits dans ton build. Chaque changement est essayé seul : deux gains ne s'additionnent pas. Un soutien enlevé peut te servir à autre chose que ces dégâts. Un changement d'objet ne remplace pas ses autres lignes utiles : lis ce que tu perds.</p></details>
  </template>
</template>
