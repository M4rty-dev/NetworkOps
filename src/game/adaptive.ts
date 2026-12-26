import { CAUSES, type CauseId } from '../content/causes'
import { SKILLS, type State } from '../content/curriculum'
import { TEMPLATES, type Template } from '../content/incidents'
import type { TopoId } from '../content/topologies'
import { Rng } from '../engine/rng'
import type { Profile, Result, Ticket } from './types'

const RANK: Record<State, number> = { none: 0, study: 1, theory: 2, practice: 3 }
/** Vedomosť platí sama alebo cez niektorý z jej modulov, berie sa lepší stav. */
export const skillState = (p: Pick<Profile, 'modules' | 'skills'>, id: string): State => { const s = SKILLS.find(x => x.id === id), all = [p.skills[id] ?? 'none', ...(s?.modules.map(m => p.modules[m] ?? 'none') ?? [])]; return all.sort((a, b) => RANK[b] - RANK[a])[0] }
export type Access = 'open' | 'learn' | 'ahead'
/** open: všetko zvládnuté, learn: niečo práve študuje, ahead: chýba prebraté učivo */
export const access = (p: Pick<Profile, 'modules' | 'skills'>, t: Template): Access => { const s = t.needs.map(n => RANK[skillState(p, n)]); return s.some(x => x === 0) ? 'ahead' : s.some(x => x === 1) ? 'learn' : 'open' }
export const missing = (p: Pick<Profile, 'modules' | 'skills'>, t: Template) => t.needs.filter(n => RANK[skillState(p, n)] < 2)

export interface SkillStat { id: string; tries: number; avg: number; clean: number }
/** Priemer posledných piatich výsledkov, staršie chyby časom prestanú vážiť. */
export const skillStats = (h: Result[]): SkillStat[] => SKILLS.map(s => { const r = h.filter(x => x.skills.includes(s.id)), last = r.slice(-5); return { id: s.id, tries: r.length, avg: last.length ? last.reduce((a, x) => a + (x.solved ? x.score : Math.min(40, x.score)), 0) / last.length : 0, clean: r.filter(x => x.solved && !x.hints && x.mode !== 'training').length } }).filter(s => s.tries)
export const weak = (h: Result[]) => skillStats(h).filter(s => s.avg < 70).sort((a, b) => a.avg - b.avg)
/** Praktické zvládnutie: tri čisté riešenia s dobrým hodnotením, bez nápovedy a mimo tréningu. */
export const proven = (h: Result[], id: string) => h.filter(x => x.skills.includes(id) && x.solved && !x.hints && x.score >= 80 && (x.mode === 'independent' || x.mode === 'assessment')).length >= 3

export const pick = (p: Profile, seed: number, avoid: string[] = []): { t: Template; topo: TopoId } => {
  const r = new Rng(seed), W = new Set(p.settings.repeatWeak ? weak(p.history).map(s => s.id) : []), done = (t: Template) => p.history.filter(h => h.ticket.template === t.id && h.solved).length, pool = TEMPLATES.filter(t => access(p, t) !== 'ahead' && t.level <= p.settings.difficulty + 0 && !avoid.includes(t.id)), use = pool.length ? pool : TEMPLATES.filter(t => access(p, t) !== 'ahead'), all = use.length ? use : TEMPLATES.filter(t => t.level === 1)
  const w = all.map(t => (1 + t.needs.filter(n => W.has(n)).length * 3) / (1 + done(t))); let x = r.next() * w.reduce((a, b) => a + b, 0); const t = all[Math.max(0, w.findIndex(v => (x -= v) < 0))]; return { t, topo: r.pick(t.topo.filter(k => k !== 'home').length ? t.topo.filter(k => k !== 'home') : t.topo) }
}
export const ticketNo = (n: number, year: number) => `INC-${year}-${String(n).padStart(4, '0')}`
/** Doplní front na požadovaný počet. Šablóny sa vo fronte neopakujú, kým je z čoho vyberať. */
export const fill = (p: Profile, seed: number, now: Date, size = 6): Profile => { const tickets = [...p.tickets]; let n = p.nextTicket; const r = new Rng(seed); while (tickets.length < size) { const s = r.int(1, 2 ** 30), { t, topo } = pick(p, s, tickets.map(x => x.template)), ago = r.int(3, 55) * 60_000; tickets.push({ id: ticketNo(n++, now.getFullYear()), template: t.id, topo, seed: s, priority: t.prio, created: new Date(+now - ago).toISOString() }) } return { ...p, tickets, nextTicket: n } }
export const makeTicket = (p: Profile, template: string, topo: TopoId, seed: number, now: Date): { p: Profile; ticket: Ticket } => { const t = TEMPLATES.find(x => x.id === template)!, ticket: Ticket = { id: ticketNo(p.nextTicket, now.getFullYear()), template, topo, seed, priority: t.prio, created: now.toISOString() }; return { p: { ...p, nextTicket: p.nextTicket + 1 }, ticket } }

/** Kariéra podľa preukázaných vedomostí, nie podľa počtu hodín. */
export const POSITIONS: { name: string; causes: number; avg: number; level: 1 | 2 | 3 }[] = [
  { name: 'IT Support Intern', causes: 0, avg: 0, level: 1 }, { name: 'IT Support Technician', causes: 3, avg: 60, level: 1 }, { name: 'Junior Network Technician', causes: 6, avg: 65, level: 1 }, { name: 'Network Technician', causes: 9, avg: 70, level: 2 }, { name: 'Junior Network Administrator', causes: 12, avg: 75, level: 2 }, { name: 'Network Administrator', causes: 15, avg: 80, level: 3 }, { name: 'Network Engineer', causes: 17, avg: 85, level: 3 }, { name: 'Senior Network Engineer', causes: CAUSES.length, avg: 90, level: 3 },
]
export interface Career { index: number; name: string; causes: CauseId[]; avg: number; top: number; next: { name: string; need: string[] } | null }
export const career = (h: Result[]): Career => {
  const own = h.filter(x => x.solved && !x.hints && (x.mode === 'independent' || x.mode === 'assessment')), causes = [...new Set(own.map(x => x.actual.cause))], best = own.slice(-15), avg = best.length ? Math.round(best.reduce((a, x) => a + x.score, 0) / best.length) : 0, top = Math.max(0, ...own.map(x => TEMPLATES.find(t => t.id === x.ticket.template)?.level ?? 0))
  let index = 0; POSITIONS.forEach((q, k) => { if (k === index + 1 && causes.length >= q.causes && avg >= q.avg && top >= q.level) index = k }); const n = POSITIONS[index + 1]
  return { index, name: POSITIONS[index].name, causes, avg, top, next: n ? { name: n.name, need: [...(causes.length < n.causes ? [`samostatne vyriešiť ${n.causes} rôznych príčin, zatiaľ ${causes.length}`] : []), ...(avg < n.avg ? [`priemer aspoň ${n.avg} bodov, zatiaľ ${avg}`] : []), ...(top < n.level ? [`vyriešiť incident náročnosti ${n.level}`] : [])] } : null }
}
