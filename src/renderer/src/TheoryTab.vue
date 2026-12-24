<script setup lang="ts">
// Onglet Théorie : idées de synergie, chaque lien prouvé par deux textes du jeu (src/engine/synergy.ts). La force n'est pas calculée.
import { onMounted, ref, shallowRef, watch } from 'vue';
import type { Hit, IdeaView, Why } from '../../main/game.ts';
import { THEMES, isStyle } from '../../engine/synergy.ts';

const props = defineProps<{ start: { i: number; name: string } | null; unique: string | null }>();
const emit = defineEmits<{ open: [i: number]; start: [s: { i: number; name: string } | null] }>();
const KIND: Record<string, string> = { gem: 'Compétence', support: 'Soutien', unique: 'Unique', passive: 'Passif', rune: 'Rune' };
const LIST = Object.entries(THEMES).filter(([t]) => !isStyle(t)).map(([id, t]) => ({ id, fr: t.fr })).sort((a, b) => a.fr.localeCompare(b.fr, 'fr'));
const theme = ref(''), view = shallowRef<IdeaView | null>(null), asked = ref(false), around = shallowRef<Hit[]>([]);
let ask = 0;
async function next() {
  const mine = ++ask, start = props.start?.i;
  const opt = { seed: Math.floor(Math.random() * 2 ** 31), ...(start !== undefined ? { start } : {}), ...(theme.value ? { theme: theme.value } : {}) };
  const [idea, list] = await Promise.all([window.overlay.gameIdea(opt), start !== undefined ? window.overlay.gamePartners(start) : []]);
  if (mine !== ask) return;
  view.value = idea; around.value = list; asked.value = true;
}
watch([theme, () => props.start], next);
onMounted(next);
const gives = (w: Why) => (w.fromText ? `donne : ${w.fromText}` : `est une compétence de type ${w.theme}`);
async function fromUnique() {
  const i = props.unique ? await window.overlay.gameFind(props.unique) : null;
  if (i !== null) emit('start', { i, name: props.unique! });
}
</script>

<template>
  <div class="ask">
    <select v-model="theme" aria-label="Thème"><option value="">Tous les thèmes</option><option v-for="t in LIST" :key="t.id" :value="t.id">{{ t.fr }}</option></select>
    <button @click="next">Autre idée</button>
  </div>
  <p v-if="start" class="small">À partir de <strong>{{ start.name }}</strong> <button class="small" @click="emit('start', null)">Enlever</button></p>
  <button v-else-if="unique" class="link small" @click="fromUnique">Partir de {{ unique }}</button>

  <template v-if="view && view.pieces.length > 1">
    <p class="big idea">{{ view.themes.slice(0, 2).join(' + ') }}</p>
    <p class="meta small">Idée <strong>non testée</strong> : les liens viennent des textes du jeu, la force n'est pas calculée.</p>
    <div v-for="p in view.pieces" :key="p.i" class="card piece">
      <p><span class="tier kind">{{ KIND[p.kind] ?? p.kind }}</span> <button class="link" @click="emit('open', p.i)">{{ p.name }}</button> <span class="meta small">{{ p.sub }}</span></p>
      <p v-if="!p.reasons.length" class="small start">{{ p.text[0] }}</p>
      <template v-for="(r, k) in p.reasons.slice(0, 1)" :key="k">
        <p class="small"><span class="gain">{{ r.from }}</span> {{ gives(r) }}</p>
        <p class="small"><span class="gain">{{ r.to }}</span> en profite : {{ r.toText }}</p>
      </template>
      <details v-if="p.reasons.length > 1" class="small">
        <summary>{{ p.reasons.length - 1 }} autre{{ p.reasons.length > 2 ? 's' : '' }} lien{{ p.reasons.length > 2 ? 's' : '' }}</summary>
        <p v-for="(r, k) in p.reasons.slice(1)" :key="k">{{ r.theme }} : <span class="gain">{{ r.from }}</span> {{ gives(r) }} → <span class="gain">{{ r.to }}</span> ({{ r.toText }})</p>
      </details>
    </div>
  </template>
  <p v-else-if="asked" class="hint">Aucun texte du jeu ne relie {{ start ? start.name : 'ce choix' }} à autre chose{{ theme ? ' sur ce thème' : '' }}. Essaie un autre départ.</p>

  <details v-if="start && around.length">
    <summary>Tout ce qui va avec {{ start.name }} ({{ around.length }})</summary>
    <ul class="hits">
      <li v-for="h in around" :key="h.i"><button class="hit" @click="emit('open', h.i)"><span><span class="tier kind">{{ KIND[h.kind] ?? h.kind }}</span> {{ h.name }}</span>
        <span class="meta small">{{ h.why!.theme }} : {{ h.why!.from }} {{ gives(h.why!) }} → {{ h.why!.to }} en profite : {{ h.why!.toText }}</span></button></li>
    </ul>
  </details>
  <p v-if="!start" class="hint small">Pour partir d'une gemme, d'un unique ou d'un passif précis : cherche-le dans Chercher, puis « Idées avec ça ».</p>
</template>

<style>
.idea { white-space: normal; font-size: 22px; }
.piece { display: flex; flex-direction: column; gap: 3px; }
.kind { margin-left: 0; text-transform: uppercase; letter-spacing: .04em; }
.start { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
</style>
