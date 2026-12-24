<script setup lang="ts">
// Onglet Chercher : tout le jeu (gemmes, uniques, passifs, runes, monnaies, bases, mods), textes du jeu, hors ligne.
import { ref, shallowRef, watch } from 'vue';
import type { Card, Hits } from '../../main/game.ts';

const props = defineProps<{ open: number | null }>();
const emit = defineEmits<{ ideas: [i: number, name: string]; opened: [] }>();
const KINDS = [['', 'Tout'], ['gem', 'Compétences'], ['support', 'Soutiens'], ['unique', 'Uniques'], ['passive', 'Passifs importants'], ['small', 'Petits passifs'], ['rune', 'Runes'], ['currency', 'Monnaies'], ['mod', 'Mods'], ['base', 'Bases']] as const;
const query = ref(''), kind = ref('');
const hits = shallowRef<Hits | null>(null), card = shallowRef<Card | null>(null);
let ask = 0;
async function search() {
  const mine = ++ask;
  const r = query.value.trim().length > 1 ? await window.overlay.gameSearch(query.value, kind.value) : null;
  if (mine === ask) hits.value = r; // une frappe plus récente a déjà répondu
}
watch([query, kind], () => { card.value = null; void search(); });
async function show(i: number) { card.value = await window.overlay.gameEntry(i); }
// fiche demandée par l'onglet Théorie
watch(() => props.open, async (i) => { if (i !== null) { await show(i); emit('opened'); } }, { immediate: true });
</script>

<template>
  <div class="ask">
    <input v-model="query" type="search" placeholder="Nom, effet ou mot-clé (gel, rage…)" aria-label="Chercher dans tout le jeu" />
    <select v-model="kind" aria-label="Sorte"><option v-for="[k, l] in KINDS" :key="k" :value="k">{{ l }}</option></select>
  </div>

  <template v-if="card">
    <button v-if="hits" class="link back" @click="card = null">← Résultats</button>
    <div class="card fiche">
      <p class="name">{{ card.name }}</p>
      <p class="meta small">{{ card.sub }}<template v-if="card.en !== card.name"> · en anglais : {{ card.en }}</template></p>
      <p v-for="(l, k) in card.lines" :key="k" class="line">{{ l.text }}<span v-if="l.english" class="tier">non traduit</span></p>
      <button v-if="card.linked" @click="emit('ideas', card.i, card.name)">Idées avec ça</button>
    </div>
    <details v-if="card.advised.length">
      <summary>Soutiens conseillés par le jeu ({{ card.advised.length }})</summary>
      <ul class="hits"><li v-for="a in card.advised" :key="a.i"><button class="hit" @click="show(a.i)">{{ a.name }}</button></li></ul>
    </details>
    <details v-if="card.terms.length">
      <summary>Mots-clés expliqués par le jeu ({{ card.terms.length }})</summary>
      <p v-for="t in card.terms" :key="t.name" class="small term"><strong>{{ t.name }}</strong> : {{ t.text }}</p>
    </details>
  </template>

  <template v-else-if="hits">
    <p class="meta small">{{ hits.total ? `${hits.total} résultat${hits.total > 1 ? 's' : ''}${hits.total > hits.list.length ? `, les ${hits.list.length} premiers` : ''}` : 'Rien trouvé. Essaie un seul mot, en français ou en anglais.' }}</p>
    <ul class="hits">
      <li v-for="h in hits.list" :key="h.i"><button class="hit" @click="show(h.i)">{{ h.name }}<span class="meta small">{{ h.sub }}</span></button></li>
    </ul>
  </template>
  <p v-else class="hint">Gemmes, uniques, passifs, runes, monnaies, mods et bases : écris au moins deux lettres.</p>
</template>

<style>
.ask { display: flex; gap: 6px; }
.ask input { flex: 2; min-width: 0; background: #2a2e37; color: inherit; border: 1px solid #444a56; border-radius: 4px; padding: 5px 8px; font: inherit; }
.hits { margin: 0; padding: 0; list-style: none; }
.hit { display: flex; flex-direction: column; width: 100%; text-align: left; background: none; border: 0; border-bottom: 1px solid #23262d; border-radius: 0; padding: 5px 4px; font: inherit; }
.hit:hover { background: #20242c; }
.fiche { display: flex; flex-direction: column; gap: 5px; align-items: flex-start; }
.line { white-space: pre-line; }
.term { white-space: pre-line; margin: 4px 0; color: #c9c4b8; }
.back { align-self: flex-start; }
</style>
