// Les dégâts du build suivi, calculés par le vrai moteur de Path of Building (data/moteur/pob, licence MIT) dans un petit programme à part.
// Il ne touche ni au jeu ni à Internet : il lit le code du build et répond des chiffres. Lancé à la demande, arrêté après 5 minutes sans question.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { constants, setPriority } from 'node:os';
import { join } from 'node:path';
import type { EngineLoad, EnginePart, EngineStep } from '../engine/damage.ts';

export interface Sets { spec: number; skills?: number; items?: number; config?: number }
type Reply = { id: number; ready?: true; error?: string; done?: true } & Partial<EngineLoad> & Partial<EnginePart> & Partial<Pick<EngineStep, 'plan'>>;
interface Job { id: number; ask: object; on: (r: Reply) => void; end: (e?: Error) => void }

/** Le dossier du moteur ; dans l'installateur il est à côté de l'archive de l'appli (asarUnpack). */
export const engineDir = join(import.meta.dirname, '..', '..', 'data', 'moteur').replace('app.asar', 'app.asar.unpacked');
/** Windows : luajit.exe livré. Ailleurs (essais) : celui que donne la variable LUAJIT. */
export const luajit = () => (process.platform === 'win32' ? join(engineDir, 'luajit.exe') : process.env.LUAJIT);

export function makeDamage({ idle = 5 * 60_000, silent = 60_000, exe = luajit() }: { idle?: number; silent?: number; exe?: string } = {}) {
  let child: ChildProcessWithoutNullStreams | null = null, rest: NodeJS.Timeout | undefined, watch: NodeJS.Timeout | undefined, next = 1, loaded = '', load: EngineLoad | null = null;
  const jobs: Job[] = [];
  let running: Job | null = null, ready = false, wait: { key: string; got: Promise<EngineLoad> } | null = null;
  function stop(why?: string) {
    const p = child;
    child = null; ready = false; loaded = ''; load = null; clearTimeout(rest); clearTimeout(watch);
    p?.kill();
    const waiting = [...(running ? [running] : []), ...jobs.splice(0)];
    running = null;
    for (const j of waiting) j.end(new Error(why ?? 'arrêté'));
  }
  // un moteur muet trop longtemps est arrêté : la question suivante en relance un neuf
  const alive = () => { clearTimeout(watch); if (running) watch = setTimeout(() => stop('Le calcul ne répond plus.'), silent); };
  function pump() {
    clearTimeout(rest);
    if (running || !ready) return;
    running = jobs.shift() ?? null;
    if (!running) { rest = setTimeout(() => stop(), idle); rest.unref?.(); return; }
    child!.stdin.write(`${JSON.stringify({ ...running.ask, id: running.id })}\n`);
    alive();
  }
  function start() {
    if (child) return;
    if (!exe || !existsSync(exe)) throw new Error('Moteur de calcul introuvable.');
    const p = spawn(exe, ['../../degats.lua'], { cwd: join(engineDir, 'pob', 'src'), windowsHide: true, env: { SystemRoot: process.env.SystemRoot ?? '' } });
    child = p;
    // le jeu passe avant
    try { if (p.pid) setPriority(p.pid, constants.priority.PRIORITY_LOW); } catch { /* sans importance */ }
    let buf = '';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', (d: string) => {
      buf += d;
      const lines = buf.split('\n');
      buf = lines.pop()!;
      for (const l of lines) {
        if (p !== child || !l.startsWith('@@')) continue;
        let r: Reply;
        try { r = JSON.parse(l.slice(2)) as Reply; } catch { continue; }
        if (r.ready) { ready = true; pump(); continue; }
        if (!running || r.id !== running.id) continue;
        alive();
        const j = running;
        if (r.error || r.done || r.groups) { running = null; clearTimeout(watch); if (r.error) { loaded = ''; j.end(new Error(r.error)); } else { j.on(r); j.end(); } pump(); } else j.on(r);
      }
    });
    p.stderr.resume();
    p.stdin.on('error', () => {});
    p.on('error', () => { if (p === child) stop('Le moteur de calcul ne démarre pas.'); });
    p.on('exit', () => { if (p === child) stop('Le moteur de calcul s’est arrêté.'); });
  }
  const send = (ask: object, on: (r: Reply) => void) => new Promise<void>((ok, no) => { try { start(); } catch (e) { no(e as Error); return; } jobs.push({ id: next++, ask, on, end: (e) => (e ? no(e) : ok()) }); pump(); });
  return {
    /** Les compétences du build et leurs dégâts ; une seule fois par build et par étape. key : ce qui les distingue. */
    load(key: string, xml: string, sets: Partial<Sets>): Promise<EngineLoad> {
      if (loaded === key && load) return Promise.resolve(load);
      if (wait?.key === key) return wait.got;
      let answer: EngineLoad | null = null;
      const got = send({ cmd: 'load', xml, ...sets }, (r) => { answer = r as EngineLoad; loaded = key; load = answer; }).then(() => answer!);
      const mine = (wait = { key, got });
      const done = () => { if (wait === mine) wait = null; };
      got.then(done, done);
      return got;
    },
    /** Les améliorations testées une par une ; on : à chaque sorte finie (passifs, soutiens, uniques, runes). */
    solve: (group: number, goal: 'damage' | 'survive', on: (p: EnginePart) => void) => send({ cmd: 'solve', goal, group }, (r) => { if (r.part) on(r as EnginePart); }),
    /** Une suite de changements, chacun mesuré avec les précédents en place ; le premier pas (0) est le build tel qu'il est. */
    plan: (group: number, on: (s: EngineStep) => void) => send({ cmd: 'plan', group }, (r) => { if (r.plan !== undefined) on(r as unknown as EngineStep); }),
    /** Le joueur est passé à autre chose : un calcul en cours ne sert plus. */
    cancel() { if (running || jobs.length) stop(); },
    stop: () => stop(),
    get busy() { return !!running; },
  };
}
