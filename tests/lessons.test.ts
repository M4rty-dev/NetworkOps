import { expect, it } from 'vitest'
import { MODULES, SKILLS } from '../src/content/curriculum'
import { DRILLS, drill, drillFor } from '../src/content/drill'
import { TEMPLATES } from '../src/content/incidents'
import { gradeLab, LABS, startLab } from '../src/content/labs'
import { LESSONS } from '../src/content/lessons'
import type { Ran } from '../src/engine/cli'
import { exec } from '../src/engine/exec'
import { shellFor } from '../src/engine/shells'

const IDS = Array.from({ length: 9 }, (_, k) => `c1.${k + 9}`)
it('moduly 9 až 17 majú výklad, otázky, úlohy, záverečnú prax a incidenty', () => { for (const m of IDS) { expect(MODULES.some(x => x.id === m)).toBe(true); const l = LESSONS.find(x => x.module === m)!; expect(l.sections.length, m).toBeGreaterThanOrEqual(6); expect(l.quiz.length, m).toBeGreaterThanOrEqual(12); const L = LABS.filter(x => x.module === m); expect(L.filter(x => !x.exam).length, m).toBeGreaterThanOrEqual(2); expect(L.filter(x => x.exam), m).toHaveLength(1); const S = SKILLS.filter(s => s.modules.includes(m)).map(s => s.id); expect(TEMPLATES.filter(t => t.needs.some(n => S.includes(n))).length, m).toBeGreaterThanOrEqual(2) } })
it('otázky majú štyri rôzne možnosti, tému a vysvetlenie', () => { const ids = new Set<string>(); for (const q of LESSONS.flatMap(l => l.quiz)) { expect(ids.has(q.id)).toBe(false); ids.add(q.id); expect(q.a, q.q).toHaveLength(4); expect(new Set(q.a).size, q.q).toBe(4); expect(q.why.length, q.q).toBeGreaterThan(20); expect(q.topic && q.q.length > 10, q.id).toBeTruthy() } for (const l of LESSONS) for (const x of l.sections) if (x.table) for (const r of x.table.rows) expect(r.length, x.h).toBe(x.table.head.length) })
it.each(LABS.map(l => [l.id, l] as const))('%s: na začiatku nesplnená, postup ju splní', (_, l) => {
  for (const seed of [1, 77, 4242]) {
    const n = startLab(l, seed), log: (Ran & { dev: string })[] = [], before = gradeLab(l, n, log); expect(before.every(Boolean), l.id).toBe(false)
    for (const [dev, lines, ans] of l.solve(n)) { const sh = shellFor(n, dev, r => log.push(r)), a = [...(ans ?? [])]; for (const x of lines) expect(exec(n, sh, x, a), x).not.toMatch(/Invalid input|Incomplete command|syntax error|RTNETLINK|^% (?!Generating|Please|All)/m) }
    expect(gradeLab(l, n, log).map((ok, k) => ok ? '' : l.checks[k].what).filter(Boolean), l.id).toEqual([]); if (l.ask) { expect(l.ask.ok(l.ask.answer(n), n), l.id).toBe(true); expect(l.ask.ok('nic', n), l.id).toBe(false) }
  }
})
it('výpočty: odpoveď sedí sama so sebou a zlá neprejde', () => { for (const d of DRILLS) for (const k of d.kinds) for (let s = 0; s < 60; s++) { const x = drill(k, s * 7919 + 3); expect(x.ok(x.answer), `${k} ${x.q} ${x.answer}`).toBe(true); expect(x.ok('1.2.3.4') && k !== 'network', x.q).toBe(false); expect(x.ok(''), x.q).toBe(false); expect(x.how.length).toBeGreaterThan(20) } expect(drillFor('c1.11', 5)!.q).toBe(drillFor('c1.11', 5)!.q); expect(drillFor('c1.9', 5)).toBeNull() })
it('výpočty: ručne overené príklady', () => { const f = (k: Parameters<typeof drill>[0], re: RegExp) => { for (let s = 0; s < 9e4; s++) { const x = drill(k, s); if (re.test(x.q)) return x.answer } return null }; expect(f('mask', /\/27\?/)).toBe('255.255.255.224'); expect(f('hosts', /\/26\?/)).toBe('62'); expect(f('fit', /pre 30 /)).toBe('/27'); expect(f('fit', /pre 62 /)).toBe('/26'); expect(f('fit', /pre 400 /)).toBe('/23') })
