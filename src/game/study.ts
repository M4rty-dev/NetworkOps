import { drillFor, type Drill } from '../content/drill'
import { labsFor } from '../content/labs'
import { lesson, type Question } from '../content/lessons'
import { Rng } from '../engine/rng'
import type { ModuleStudy, Profile } from './types'

/** Otázka testu: výber z možností alebo výpočet s vlastnou odpoveďou */
export type Item = { kind: 'pick'; q: Question; order: number[] } | { kind: 'calc'; d: Drill; topic: string }
export const PASS = 80, COUNT = 10
export const topicOf = (i: Item) => i.kind === 'pick' ? i.q.topic : i.topic
export const emptyStudy = (): ModuleStudy => ({ best: 0, tries: 0, at: '', exam: false, labs: [], topics: {} })
/** Vyberie desať otázok. Témy, v ktorých boli chyby, majú prednosť, zvyšok sa mieša. */
export const makeQuiz = (module: string, seed: number, st?: ModuleStudy): Item[] => {
  const l = lesson(module); if (!l) return []; const r = new Rng(seed), calc: Item[] = drillFor(module, 1) ? [0, 1, 2].map(k => ({ kind: 'calc' as const, d: drillFor(module, r.int(1, 2 ** 30) + k)!, topic: 'Výpočty' })) : []
  const weak = new Set(Object.entries(st?.topics ?? {}).filter(([, ok]) => !ok).map(([t]) => t)), all = r.some(l.quiz, l.quiz.length), Q = [...all.filter(q => weak.has(q.topic)), ...all.filter(q => !weak.has(q.topic))].slice(0, COUNT - calc.length); return r.some([...Q.map(q => ({ kind: 'pick' as const, q, order: r.some([0, 1, 2, 3], 4) })), ...calc], COUNT)
}
export const right = (i: Item, a: string | number | undefined) => i.kind === 'pick' ? a === 0 : typeof a === 'string' && i.d.ok(a)
export interface Grade { score: number; ok: boolean[]; topics: Record<string, boolean> }
/** Téma je zvládnutá, keď sú v teste správne všetky jej otázky. */
export const grade = (items: Item[], ans: (string | number | undefined)[]): Grade => { const ok = items.map((i, k) => right(i, ans[k])), topics: Record<string, boolean> = {}; items.forEach((i, k) => { const t = topicOf(i); topics[t] = (topics[t] ?? true) && ok[k] }); return { score: Math.round(ok.filter(Boolean).length / items.length * 100), ok, topics } }
const upd = (p: Profile, m: string, f: (s: ModuleStudy) => ModuleStudy): Profile => ({ ...p, study: { ...p.study, [m]: f(p.study[m] ?? emptyStudy()) } })
export const saveQuiz = (p: Profile, m: string, g: Grade, at: string) => upd(p, m, s => ({ ...s, best: Math.max(s.best, g.score), tries: s.tries + 1, at, topics: { ...s.topics, ...g.topics } }))
export const saveLab = (p: Profile, m: string, id: string, exam: boolean) => upd(p, m, s => ({ ...s, exam: s.exam || exam, labs: s.labs.includes(id) ? s.labs : [...s.labs, id] }))
/** Záverečný test má dve časti: otázky aspoň na 80 % a praktickú skúšku. */
export const passed = (s?: ModuleStudy) => !!s && s.best >= PASS && s.exam
export const tasksDone = (p: Profile, m: string) => { const L = labsFor(m); return { done: L.filter(l => p.study[m]?.labs.includes(l.id)).length, all: L.length } }
