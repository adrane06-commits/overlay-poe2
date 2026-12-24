<script setup lang="ts">
// L'objet copié face à celui du build suivi : gains en vert, pertes en orange.
import type { Versus } from '../../main/game.ts';
defineProps<{ v: Versus }>();
</script>

<template>
  <div class="card versus">
    <p>Face à l'objet de ton build <span class="meta">({{ v.build }}, {{ v.stage }})</span></p>
    <div v-for="(x, k) in v.against" :key="k" class="small">
      <p>Contre {{ x.name }} :</p>
      <p v-if="x.diff.length" class="diff"><span v-for="d in x.diff" :key="d.text" :class="{ gain: d.sign > 0, bad: d.sign < 0 }">{{ d.text }}</span></p>
      <p v-else-if="!x.note" class="meta">Aucune différence sur les chiffres comparés.</p>
      <p v-if="x.note" class="meta">{{ x.note }}</p>
    </div>
    <details v-if="v.rest.length || v.against.some((x) => x.rest.length)" class="small">
      <summary>Pas compté dans ces chiffres</summary>
      <template v-if="v.rest.length"><p>Sur l'objet copié :</p><p v-for="l in v.rest" :key="l" class="meta">{{ l }}</p></template>
      <template v-for="(x, k) in v.against" :key="k"><template v-if="x.rest.length"><p>Sur {{ x.name }} :</p><p v-for="l in x.rest" :key="l" class="meta">{{ l }}</p></template></template>
    </details>
    <p class="small meta">Vert : l'objet copié a plus. À qualité égale. Sans les runes.</p>
  </div>
</template>

<style scoped>
.versus p { margin: 2px 0; }
.diff { display: flex; flex-wrap: wrap; gap: 2px 10px; }
.bad { color: #e2a07a; }
</style>
