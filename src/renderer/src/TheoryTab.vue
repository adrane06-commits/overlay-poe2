<script setup lang="ts">
// Onglet Théorie : idées de synergie, chaque lien prouvé par deux textes du jeu (src/engine/synergy.ts). La force n'est pas calculée.
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue';
import DamageCard from './DamageCard.vue';
import SurvivalCard from './SurvivalCard.vue';
import { CLASSES, type Asked } from '../../engine/question.ts';
import type { BuildIdea, Hit, IdeaView, SurvivalView, Why } from '../../main/game.ts';
import { THEMES, isStyle } from '../../engine/synergy.ts';

const props = defineProps<{ build: { key: string; name: string } | null; start: { i: number; name: string } | null; unique: string | null }>();
const emit = defineEmits<{ open: [i: number]; start: [s: { i: number; name: string } | null] }>();
const KIND: Record<string, string> = { gem: 'Compétence', support: 'Soutien', unique: 'Unique', passive: 'Passif', rune: 'Rune', small: 'Petit passif' };
const LIST = Object.entries(THEMES).filter(([t]) => !isStyle(t)).map(([id, t]) => ({ id, fr: t.fr })).sort((a, b) => a.fr.localeCompare(b.fr, 'fr'));
const theme = ref(''), view = shallowRef<IdeaView | null>(null), asked = ref(false), around = shallowRef<Hit[]>([]);
// à partir du build suivi, sauf si le joueur a choisi une fiche précise ou « au hasard »
const free = ref(false), own = shallowRef<BuildIdea | null>(null), skill = ref<number | undefined>();
// deux réponses possibles sur un build : ce qui cloche (la survie), ou des synergies
const about = ref<'survival' | 'damage' | 'idea'>('survival'), danger = shallowRef<SurvivalView | null>(null), card = ref<{ next: () => void } | null>(null);
const cls = ref(''), question = ref(''), heard = shallowRef<Asked | null>(null), lostMe = ref(false), apart = ref(false), keep = ref(false), texts = ref(false);
const CLASS = Object.entries(CLASSES).map(([id, c]) => ({ id, fr: c.fr })).sort((a, b) => a.fr.localeCompare(b.fr, 'fr'));
const EXAMPLES = ['Pourquoi je meurs ?', 'Comment faire plus de dégâts ?', 'Comment perdre moins de Vie avec Foulée infernale ?', 'Je veux du drain de Vie', 'Une synergie avec le gel pour le moine'];
const onBuild = computed(() => !!props.build && !props.start && !free.value);
const lost = computed(() => own.value?.flows.filter((f) => !f.want.length) ?? []), missing = computed(() => own.value?.flows.filter((f) => !f.give.length) ?? []), used = computed(() => own.value?.flows.filter((f) => f.give.length && f.want.length) ?? []);
const few = (l: string[]) => l.slice(0, 3).join(', ') + (l.length > 3 ? ` et ${l.length - 3} autre${l.length > 4 ? 's' : ''}` : '');
let ask = 0;
async function next(best = false) {
  const mine = ++ask, start = props.start?.i;
  if (onBuild.value && about.value === 'survival') {
    const s = await window.overlay.gameSurvival({ ...(heard.value?.topic ? { topic: heard.value.topic } : {}), ...(heard.value?.start !== undefined ? { start: heard.value.start } : {}) });
    if (mine === ask) danger.value = s;
    return;
  }
  if (onBuild.value && about.value === 'damage') return; // la carte s'en charge
  if (onBuild.value) {
    const b = await window.overlay.gameBuild({ seed: best ? 0 : 1 + Math.floor(Math.random() * 2 ** 31), ...(skill.value !== undefined ? { skill: skill.value } : {}), ...(theme.value ? { theme: theme.value } : {}) });
    if (mine !== ask) return;
    // question précise dont aucun texte ne se relie au build : la même, sans le build
    if (heard.value?.about === 'idea' && (b?.idea.pieces.length ?? 0) < 2) { apart.value = true; free.value = true; return; }
    own.value = b; view.value = b?.idea ?? null; around.value = b?.around ?? []; asked.value = true;
    return;
  }
  const opt = { seed: Math.floor(Math.random() * 2 ** 31), ...(start !== undefined ? { start } : {}), ...(theme.value ? { theme: theme.value } : {}), ...(cls.value ? { cls: cls.value } : {}), ...(heard.value?.ascendancy ? { ascendancy: heard.value.ascendancy } : {}) };
  const [idea, list] = await Promise.all([window.overlay.gameIdea(opt), start !== undefined ? window.overlay.gamePartners(start) : []]);
  if (mine !== ask) return;
  own.value = null; view.value = idea; around.value = list; asked.value = true;
}
/** La question tapée règle l'onglet : thème, classe, pièce de départ, ou survie du build. */
async function send(q = question.value) {
  question.value = q;
  if (!q.trim()) return;
  const a = await window.overlay.gameAsk(q);
  heard.value = a; lostMe.value = !a; apart.value = false;
  if (!a) return;
  keep.value = !!a.keep;
  if (a.about !== 'idea') { free.value = false; about.value = a.about; emit('start', null); }
  else {
    // une synergie demandée sans nommer de classe ni de pièce part du build, s'il y en a un
    about.value = 'idea'; theme.value = a.theme ?? ''; cls.value = a.cls ?? ''; free.value = !!a.cls;
    emit('start', a.start === undefined ? null : { i: a.start, name: await nameOf(a.start) });
  }
  await nextTick();
  next(true);
}
const nameOf = async (i: number) => (await window.overlay.gameEntry(i))?.name ?? '';
// la question gardée ramènerait aussitôt à une idée sans le build
function back() { forget(); theme.value = ''; cls.value = ''; free.value = false; emit('start', null); }
function forget() { heard.value = null; question.value = ''; lostMe.value = false; apart.value = false; }
watch(() => props.build?.key, () => { skill.value = undefined; free.value = false; forget(); });
watch([theme, cls, about, skill, free, () => props.start, () => props.build?.key], () => next(true));
onMounted(() => next(true));
const gives = (w: Why) => (w.fromText ? `donne : ${w.fromText}` : `est une compétence de type ${w.theme}`);
async function fromUnique() {
  const i = props.unique ? await window.overlay.gameFind(props.unique) : null;
  if (i !== null) emit('start', { i, name: props.unique! });
}
</script>

<template>
  <form class="ask" @submit.prevent="send()">
    <input v-model="question" type="text" maxlength="300" placeholder="Pose ta question : survie, synergie, compétence…" aria-label="Question" />
    <button type="submit">Demander</button>
  </form>
  <p v-if="lostMe" class="hint">Je n'ai pas compris. Je reconnais la survie, les dégâts, les résistances, le drain, les synergies, le nom d'une compétence, d'un objet ou d'une classe. Par exemple :</p>
  <p v-if="lostMe" class="examples"><button v-for="e in EXAMPLES" :key="e" class="link small" @click="send(e)">{{ e }}</button></p>
  <p v-else-if="heard" class="small">J'ai compris : <strong>{{ heard.said }}</strong> <button class="small" @click="forget(); next(true)">Effacer</button></p>
  <div v-if="onBuild" class="ask">
    <button :class="{ on: about === 'survival' }" @click="about = 'survival'">Ce qui cloche</button>
    <button :class="{ on: about === 'damage' }" @click="about = 'damage'">Dégâts et survie</button>
    <button :class="{ on: about === 'idea' }" @click="about = 'idea'">Synergies</button>
    <button v-if="about === 'survival'" @click="card?.next()">Autre problème</button>
  </div>
  <template v-if="onBuild && about === 'damage'">
    <p class="ask"><label class="small"><input v-model="keep" type="checkbox" /> Sans changer d'objet</label> <label class="small"><input v-model="texts" type="checkbox" /> Montre les textes du jeu</label></p>
    <DamageCard :key="build!.key" :keep="keep" :texts="texts" :skill="heard?.about === 'damage' ? heard.start : undefined" @open="emit('open', $event)" />
  </template>
  <template v-else-if="onBuild && about === 'survival'">
    <p v-if="danger" class="small">Pour ton build <strong>{{ danger.name }}</strong> ({{ danger.stage }}) <button class="small" @click="free = true">Sans mon build</button></p>
    <p class="ask"><label class="small"><input v-model="keep" type="checkbox" /> Sans changer d'objet</label> <label class="small"><input v-model="texts" type="checkbox" /> Montre les textes du jeu</label></p>
    <SurvivalCard v-if="danger" ref="card" :view="danger" :keep="keep" :texts="texts" @open="emit('open', $event)" />
  </template>
  <template v-else>
  <p v-if="heard && heard.about !== 'idea' && !build" class="hint">Pour voir ce qui cloche ou tes dégâts, importe d'abord ton build (onglet Build).</p>
  <p v-if="apart" class="hint">Rien ne se relie à ton build pour cette question. Voici une idée sans lui.</p>
  <div class="ask">
    <select v-if="!onBuild" v-model="cls" aria-label="Classe"><option value="">Toutes les classes</option><option v-for="c in CLASS" :key="c.id" :value="c.id">{{ c.fr }}</option></select>
    <select v-model="theme" aria-label="Thème"><option value="">Tous les thèmes</option><option v-for="t in LIST" :key="t.id" :value="t.id">{{ t.fr }}</option></select>
    <button @click="next()">Autre idée</button>
  </div>
  <div v-if="onBuild && own" class="mine">
    <p class="small">Pour ton build <strong>{{ own.name }}</strong> ({{ own.stage }}) <button class="small" @click="free = true">Au hasard</button></p>
    <label class="small">Compétence <select :value="own.skill" @change="skill = Number(($event.target as HTMLSelectElement).value)"><option v-for="(s, k) in own.skills" :key="k" :value="k">{{ s }}</option></select></label>
  </div>
  <button v-else-if="build && !onBuild" class="link small" @click="back()">Partir de mon build {{ build.name }}</button>
  <p v-if="start" class="small">À partir de <strong>{{ start.name }}</strong> <button class="small" @click="emit('start', null)">Enlever</button></p>
  <button v-else-if="unique && !onBuild" class="link small" @click="fromUnique">Partir de {{ unique }}</button>

  <template v-if="view && view.pieces.length > 1">
    <p class="big idea">{{ view.themes.slice(0, 2).join(' + ') }}</p>
    <p class="meta small">Idée <strong>non testée</strong> : les liens viennent des textes du jeu, la force n'est pas calculée.<template v-if="onBuild"> Un unique prend la place d'un de tes objets : regarde ce que tu perdrais.</template></p>
    <div v-for="p in view.pieces" :key="p.i" class="card piece">
      <p><span class="tier kind">{{ KIND[p.kind] ?? p.kind }}</span> <button class="link" @click="emit('open', p.i)">{{ p.name }}</button> <span class="meta small">{{ p.sub }}</span></p>
      <p v-if="p.need" class="small meta">Demande {{ p.need }}</p>
      <template v-if="p.instead">
        <p class="small bad">À la place de : {{ p.instead.map((x) => x.name).join(' ou ') }}</p>
        <div v-for="x in p.instead" :key="`d${x.name}`" class="small">
          <p v-if="p.instead.length > 1" class="meta">Contre {{ x.name }} :</p>
          <p v-if="x.diff.length" class="diff"><span v-for="d in x.diff" :key="d.text" :class="{ gain: d.sign > 0, bad: d.sign < 0 }">{{ d.text }}</span></p>
          <p v-else-if="!x.note" class="meta">Aucun chiffre comparable.</p>
          <p v-if="x.note" class="meta">{{ x.note }}</p>
        </div>
        <p v-if="p.instead.some((x) => x.diff.length)" class="small meta">À qualité égale. Pas comptés : runes, dégâts des sorts et effets spéciaux.</p>
        <template v-for="x in p.instead" :key="`g${x.name}`"><p v-if="x.grants.length" class="small bad">Tu perdrais aussi {{ x.grants.length > 1 ? 'les compétences données' : 'la compétence donnée' }} par {{ x.name }} : {{ x.grants.join(', ') }}</p></template>
        <template v-for="x in p.instead" :key="x.name"><p v-for="l in x.only" :key="l.theme" class="small bad">{{ x.name }} est ta seule source trouvée de {{ l.theme }}, dont profite {{ few(l.want) }}</p></template>
        <details class="small"><summary>Ce que tu perdrais</summary>
          <template v-for="x in p.instead" :key="x.name"><p><strong>{{ x.name }}</strong></p><p v-for="(l, k) in x.lines" :key="k">{{ l }}</p><p v-if="!x.lines.length" class="meta">Aucune ligne lue.</p></template>
        </details>
      </template>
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
  <p v-if="view?.missing?.length" class="small"><strong>Il manque encore</strong> de quoi donner : {{ view.missing.join(', ') }}</p>
  <p v-if="asked && !(view && view.pieces.length > 1)" class="hint">Aucun texte du jeu ne relie {{ start ? start.name : onBuild ? 'ton build' : 'ce choix' }} à autre chose{{ theme ? ' sur ce thème' : '' }}. Essaie un autre départ.</p>

  <details v-if="onBuild && own?.flows.length">
    <summary>Ce que ton build donne et utilise</summary>
    <p v-for="f in used" :key="f.theme" class="small"><span class="gain">{{ f.theme }}</span> : {{ few(f.give) }} → {{ few(f.want) }}</p>
    <template v-if="lost.length"><p class="small"><strong>Donné, mais rien trouvé qui en profite</strong></p><p v-for="f in lost" :key="f.theme" class="small">{{ f.theme }} : {{ few(f.give) }}</p></template>
    <template v-if="missing.length"><p class="small"><strong>Utilisé, mais rien trouvé qui le donne</strong></p><p v-for="f in missing" :key="f.theme" class="small">{{ f.theme }} : {{ few(f.want) }}</p></template>
    <p class="meta small">D'après les textes des gemmes, des objets et des passifs.<template v-if="own.unknown.length"> Gemmes non reconnues : {{ own.unknown.join(', ') }}.</template></p>
  </details>
  <details v-if="(start || onBuild) && around.length">
    <summary>Tout ce qui va avec {{ start ? start.name : 'ton build' }} ({{ around.length }}{{ onBuild ? ', les mieux reliés' : '' }})</summary>
    <ul class="hits">
      <li v-for="h in around" :key="h.i"><button class="hit" @click="emit('open', h.i)"><span><span class="tier kind">{{ KIND[h.kind] ?? h.kind }}</span> {{ h.name }}</span>
        <span class="meta small">{{ h.why!.theme }} : {{ h.why!.from }} {{ gives(h.why!) }} → {{ h.why!.to }} en profite : {{ h.why!.toText }}</span></button></li>
    </ul>
  </details>
  <p v-if="!build" class="hint small">Importe un build (onglet Build) pour avoir des idées faites pour lui.</p>
  <p v-if="!start && !onBuild" class="hint small">Pour partir d'une gemme, d'un unique ou d'un passif précis : cherche-le dans Chercher, puis « Idées avec ça ».</p>
  </template>
</template>

<style>
.examples { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; }
.ask button.on { border-color: currentColor; font-weight: 600; }
.mine { display: flex; flex-direction: column; gap: 4px; }
p.big.idea { white-space: normal; overflow: visible; font-size: 20px; }
.diff { display: flex; flex-wrap: wrap; gap: 2px 10px; }
.piece .bad { color: #e2a07a; }
.piece { display: flex; flex-direction: column; gap: 3px; }
.kind { margin-left: 0; text-transform: uppercase; letter-spacing: .04em; }
.start { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
</style>
