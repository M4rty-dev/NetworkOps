import { expect, it } from 'vitest'
import { LESSONS } from '../src/content/lessons'
import { newProfile } from '../src/game/profile'
import { parse, exportJson } from '../src/game/store'
import { emptyStudy, grade, makeQuiz, passed, right, saveLab, saveQuiz, tasksDone } from '../src/game/study'

const good = (i: ReturnType<typeof makeQuiz>[number]): string | number => i.kind === 'pick' ? 0 : i.d.answer
it('test má desať rôznych otázok a pri výpočtových moduloch tri výpočty', () => { for (const l of LESSONS) for (let s = 1; s < 40; s++) { const q = makeQuiz(l.module, s * 991); expect(q).toHaveLength(10); expect(new Set(q.map(i => i.kind === 'pick' ? i.q.q : i.d.q)).size, l.module).toBeGreaterThan(8); expect(q.filter(i => i.kind === 'calc')).toHaveLength(['c1.5', 'c1.11', 'c1.12'].includes(l.module) ? 3 : 0); for (const i of q) if (i.kind === 'pick') expect([...i.order].sort()).toEqual([0, 1, 2, 3]) } expect(makeQuiz('c1.xvlastny', 1)).toEqual([]) })
it('hodnotenie: body, zvládnuté a nezvládnuté témy', () => { const q = makeQuiz('c1.9', 5), a = q.map(good); expect(grade(q, a).score).toBe(100); const b = [...a]; const k = q.findIndex(i => i.kind === 'pick'); b[k] = 2; const g = grade(q, b); expect(g.score).toBe(90); const x = q[k]; expect(x.kind === 'pick' && g.topics[x.q.topic]).toBe(false); expect(right(q[k], undefined)).toBe(false) })
it('téma s chybou má v ďalšom teste prednosť', () => { const st = { ...emptyStudy(), topics: { DAD: false } }; for (let s = 1; s < 30; s++) expect(makeQuiz('c1.9', s, st).some(i => i.kind === 'pick' && i.q.topic === 'DAD')).toBe(true) })
it('modul je splnený až s teóriou aj praktickou skúškou a zápis prežije export', () => {
  let p = newProfile(); const q = makeQuiz('c1.12', 7); p = saveQuiz(p, 'c1.12', grade(q, q.map(good)), '2026-12-26'); expect(passed(p.study['c1.12'])).toBe(false); p = saveLab(p, 'c1.12', 'x12', true); expect(passed(p.study['c1.12'])).toBe(true); p = saveLab(p, 'c1.12', 'x12', true); expect(p.study['c1.12'].labs).toEqual(['x12']); expect(tasksDone(p, 'c1.12')).toEqual({ done: 1, all: 3 })
  p = saveQuiz(p, 'c1.12', grade(q, []), '2026-12-27'); expect(p.study['c1.12'].best).toBe(100); expect(p.study['c1.12'].tries).toBe(2); expect(parse(exportJson(p)).study).toEqual(p.study); expect(parse(JSON.stringify({ ...p, study: { 'c1.9': { best: 'x' }, 'c1.10': 5 } })).study).toEqual({}); const { study: _s, look: _l, ...old } = p; void _s; void _l; expect(parse(JSON.stringify(old)).study).toEqual({}); expect(parse(JSON.stringify(old)).look).toBeUndefined()
})
