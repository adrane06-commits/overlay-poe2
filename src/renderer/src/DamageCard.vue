<script setup lang="ts">
// Onglet Théorie : les dégâts du build, calculés par le moteur de Path of Building, puis ce qui les augmenterait, ce qui ferait encaisser plus,
// ou un plan complet dans l'ordre (src/main/damage.ts).
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue';
import type { Goal } from '../../engine/damage.ts';
import type { BoostView, DamageView } from '../../main/game.ts';

const props = defineProps<{ keep: boolean; texts: boolean; /** Fiche de la compétence demandée. */ skill: number | undefined }>();
defineEmits<{ open: [i: number] }>();
const KIND: Record<string, string> = { gem: 'Gemme', rare: 'Rare', passive: 'Passif', rune: 'Rune', unique: 'Unique', support: 'Soutien' };
const GOALS: [Goal, string][] = [['damage', 'Frapper plus fort'], ['survive', 'Encaisser plus'], ['plan', 'Plan complet']], goal = ref<Goal>('damage');
const view = shallowRef<DamageView | null>(null), boost = shallowRef<BoostView | null>(null), group = ref(0), error = ref(''), more = ref(false);
const now = computed(() => view.value?.skills.find((s) => s.group === group.value));
const list = computed(() => boost.value?.list.filter((s) => !props.keep || (s.kind !== 'unique' && s.kind !== 'rare')) ?? []);
const shown = computed(() => (more.value || goal.value === 'plan' ? list.value : list.value.slice(0, 5)));
let gone = false;
const off = window.overlay.onBoost((b) => { if (b.key === view.value?.key && b.group === group.value && b.goal === goal.value) boost.value = b; });
onUnmounted(() => { gone = true; off(); });
async function solve(g: number, to = goal.value) {
  group.value = g; goal.value = to; boost.value = null; error.value = ''; more.value = false;
  const b = await window.overlay.gameBoost(g, to);
  if (gone || group.value !== g || goal.value !== to || !b) return;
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
    <div class="ask"><button v-for="[id, fr] in GOALS" :key="id" :class="{ on: goal === id }" @click="solve(group, id)">{{ fr }}</button></div>
    <p v-if="goal === 'survive' && boost?.head" class="small">Plus gros coup qui ne te tue pas, Vie pleine : {{ boost.head }}.</p>
    <p v-if="goal === 'plan'" class="small">Dans cet ordre, chaque changement est mesuré avec les précédents déjà en place.<template v-if="boost?.head"><br><strong class="gain">{{ boost.head }}</strong></template></p>
    <div v-for="(s, k) in shown" :key="k + s.text + s.cost" class="card piece">
      <p><strong v-if="goal === 'plan'">{{ k + 1 }}. </strong><span class="tier kind">{{ KIND[s.kind] }}</span> <button v-if="s.i !== undefined" class="link" @click="$emit('open', s.i)">{{ s.text }}</button><span v-else>{{ s.text }}</span></p>
      <p class="small"><strong class="gain">{{ s.change }}</strong> <span class="meta">· {{ s.cost }}</span></p>
      <p v-if="s.loses.length" class="small bad">Tu perds : {{ s.loses.join(' ; ') }}</p>
      <p v-if="s.wins.length" class="small gain">Tu gagnes aussi : {{ s.wins.join(' ; ') }}</p>
      <p v-if="s.test" class="small"><strong>Attention.</strong> {{ s.test }}</p>
      <template v-if="texts"><p v-for="l in s.lines" :key="l" class="small meta">Texte du jeu : {{ l }}</p></template>
    </div>
    <button v-if="list.length > shown.length" class="small" @click="more = true">{{ list.length - 4 }} autre{{ list.length > 5 ? 's' : '' }} solution{{ list.length > 5 ? 's' : '' }}</button>
    <p v-if="!error && (!boost || boost.left)" class="small meta">{{ goal === 'plan' ? 'Je cherche le meilleur changement suivant, une trentaine de secondes en tout…' : goal === 'survive' ? 'J\'essaie les passifs, les gemmes, les uniques, les rares et les runes un par un…' : 'J\'essaie les passifs, les gemmes, les soutiens, les uniques, les rares et les runes un par un…' }}</p>
    <p v-else-if="!error && !list.length" class="hint">Aucun changement simple n'améliore ce chiffre.</p>
    <details class="small"><summary>D'où viennent ces chiffres</summary><p class="meta">Du vrai moteur de Path of Building PoE2 (gratuit, licence MIT), sur ton PC, avec les réglages écrits dans ton build. « Coup encaissé » est la moyenne du plus gros coup de chaque type (physique, feu, froid, foudre, chaos) que tu peux prendre sans mourir, Vie, Mana et barrières pleins ; il ne dit rien des petits coups répétés ni des dégâts sur la durée. Le plan ne propose ni unique, ni rare, ni clé de voûte, ni soutien à condition, au plus 8 points de passif, et ne regarde pas les prix. « Rare » : une seule ligne changée sur ton objet, un préfixe contre un préfixe ou un suffixe contre un suffixe, avec la valeur moyenne de l'avant-dernier palier que ton niveau permet ; ni la rareté de cette ligne ni son prix ne sont comptés. Hors du plan, chaque changement est essayé seul : deux gains ne s'additionnent pas. Un soutien enlevé peut te servir à autre chose que ces dégâts. Un changement d'objet ne remplace pas ses autres lignes utiles : lis ce que tu perds.</p></details>
  </template>
</template>
