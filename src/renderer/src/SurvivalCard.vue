<script setup lang="ts">
// Onglet Théorie : un problème du build à la fois, avec ses solutions chiffrées (src/engine/survival.ts).
import { computed, ref, watch } from 'vue';
import type { SurvivalView } from '../../main/game.ts';

const props = defineProps<{ view: SurvivalView; keep: boolean; texts: boolean }>();
defineEmits<{ open: [i: number] }>();
const at = ref(0);
watch(() => props.view, () => { at.value = 0; });
watch(at, () => { more.value = false; });
const problem = computed(() => props.view.problems?.[at.value]);
const KIND: Record<string, string> = { play: 'En jeu', passive: 'Passif', rune: 'Rune', unique: 'Unique' };
const more = ref(false);
const list = computed(() => problem.value?.solutions.filter((s) => !props.keep || s.kind !== 'unique') ?? []);
defineExpose({ next: () => { at.value = (at.value + 1) % Math.max(1, props.view.problems?.length ?? 1); } });
</script>

<template>
  <p v-if="!view.problems" class="hint">Ce build n'a pas les totaux de Path of Building (Vie, Armure, résistances) : sa survie ne peut pas être calculée. Importe-le par code ou lien Path of Building, à son étape finale.</p>
  <p v-else-if="!problem" class="hint">Rien ne cloche parmi ce que je sais vérifier : coûts en Vie, résistances, coup maximal, récupération.</p>
  <template v-else>
    <p class="big idea">{{ problem.title }}</p>
    <p class="small">{{ problem.detail }} <strong v-if="!problem.sure">Non vérifié.</strong></p>
    <p v-if="problem.none" class="meta small">{{ problem.none }}</p>
    <div v-for="(s, k) in more ? list : list.slice(0, 4)" :key="k" class="card piece">
      <p><span class="tier kind">{{ KIND[s.kind] }}</span> <button v-if="s.i !== undefined" class="link" @click="$emit('open', s.i)">{{ s.text }}</button><span v-else>{{ s.text }}</span></p>
      <p class="small"><strong v-if="s.change" class="gain">{{ s.change }}</strong><span v-else class="meta">Effet non calculé</span> <span class="meta">· {{ s.cost }}</span></p>
      <p v-if="s.loses.length" class="small bad">Tu perds : {{ s.loses.join(' ; ') }}</p>
      <div v-for="x in s.instead" :key="x.name" class="small">
        <p class="bad">À la place de {{ x.name }}</p>
        <p v-if="x.diff.length" class="diff"><span v-for="d in x.diff" :key="d.text" :class="{ gain: d.sign > 0, bad: d.sign < 0 }">{{ d.text }}</span></p>
        <p v-if="x.note" class="meta">{{ x.note }}</p>
      </div>
      <p v-if="s.test" class="small"><strong>À tester.</strong> {{ s.test }}</p>
      <template v-if="texts"><p v-for="l in s.lines" :key="l" class="small meta">Texte du jeu : {{ l }}</p></template>
    </div>
    <button v-if="list.length > 4 && !more" class="small" @click="more = true">{{ list.length - 4 }} autre{{ list.length > 5 ? 's' : '' }} solution{{ list.length > 5 ? 's' : '' }}</button>
    <p v-if="view.problems!.length > 1" class="small meta">Aussi dans ton build :</p>
    <template v-for="(p, k) in view.problems" :key="p.id"><button v-if="k !== at" class="link small also" @click="at = k">{{ p.title }}</button></template>
    <details class="small"><summary>D'où viennent ces chiffres</summary><p class="meta">Totaux écrits par Path of Building dans ton build, et ses formules. Chaque changement est calculé seul, le reste du build ne bouge pas. Les points viennent de l'arbre : s'il ne t'en reste pas, il faut en reprendre ailleurs.</p></details>
  </template>
</template>

<style>
.also { display: block; text-align: left; }
</style>
