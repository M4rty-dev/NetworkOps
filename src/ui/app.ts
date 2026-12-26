import { useEffect, useReducer } from 'react'
import { access, fill, makeTicket, pick } from '../game/adaptive'
import { toResult } from '../game/evaluate'
import { load, save } from '../game/store'
import type { Saved } from '../game/lab'
import { saveLab } from '../game/study'
import type { Closing, PlayMode, Profile, Result, Ticket } from '../game/types'
import { build, TEMPLATES, type Scenario } from '../content/incidents'
import { gradeLab, LABS, startLab, type Lab } from '../content/labs'
import { TOPO, warm } from '../content/topologies'
import type { NetState } from '../engine/types'
import { beep, desktop, disk, failed } from './disk'
import { Session } from './session'
import { setTermFont } from './term'

export const MODE: Record<PlayMode, [string, string]> = {
  training: ['Tréning', 'Vysvetľuje príkazy a pojmy priebežne, stav liniek vidíš v topológii.'], guided: ['S nápovedou', 'Nápovedy po krokoch: najprv oblasť, potom príkaz, riešenie až nakoniec.'],
  independent: ['Samostatne', 'Bez nápovedy, k dispozícii je iba pomoc v termináli. Počíta sa do kariéry.'], assessment: ['Skúška', 'Bez nápovedy a s časovým limitom z nastavení. Výsledok uvidíš po uzavretí.'],
}
export type Route = 'ops' | 'incidents' | 'terminal' | 'topology' | 'inventory' | 'analyzer' | 'sandbox' | 'academy' | 'training' | 'stats' | 'settings' | 'report'
const LAB = 'networkops-lab', TOPOS = 'networkops-topologies', TASK = 'networkops-task', now = () => new Date(), seed = () => crypto.getRandomValues(new Uint32Array(1))[0] >>> 2, cache = new Map<string, Scenario>()
/** Scenár ticketu sa počíta raz, zoznam ho potrebuje kvôli textu a oddeleniu. */
export const scenarioOf = (t: Ticket) => { const k = `${t.template}|${t.topo}|${t.seed}`; let s = cache.get(k); if (!s) { s = build(t.template, t.topo, t.seed); cache.set(k, s); if (cache.size > 40) cache.delete(cache.keys().next().value!) } return s }
const homeNet = () => { const t = TOPO.home(seed()); warm(t); return t.net.s }

export type Cur = 'inc' | 'task' | 'lab'
class App {
  p: Profile; damaged: boolean; route: Route = 'ops'; inc: Session | null = null; lab: Session; /** rozrobená praktická úloha modulu */ task: Session | null = null; cur: Cur = 'lab'; mod = ''; modTab = 'read'; report = 0; doc = ''; layout = 0; toast = ''; private subs = new Set<() => void>(); private tt = 0
  constructor() {
    const l = load(disk); this.damaged = l.damaged; this.p = l.profile; let net: NetState | null = null; try { const t = disk.read(LAB); if (t) net = JSON.parse(t) } catch { /* poškodený sandbox sa nahradí homelabom */ } if (!net?.devs) net = homeNet(); this.lab = new Session('lab', net)
    if (this.p.active) try { this.attach(Session.incident(this.p.active)) } catch { this.p = { ...this.p, active: null } }
    try { const j = JSON.parse(disk.read(TASK) ?? 'null') as { id: string; net: NetState; log: Session['log']; elapsed: number; hints: number } | null, l = j && LABS.find(x => x.id === j.id); if (j && l) { this.task = new Session('task', j.net); Object.assign(this.task, { lab: l, log: j.log, elapsed: j.elapsed, hints: j.hints }) } } catch { /* poškodená úloha sa začne odznova */ }
    // nový vzhľad sa nastaví raz, potom platí voľba z nastavení
    if ((this.p.look ?? 1) < 2) this.p = { ...this.p, look: 2, settings: { ...this.p.settings, theme: 'light' } }
    this.p = fill(this.p, seed(), now()); this.apply(); this.run(); this.save(); setInterval(() => this.save(), 5000); void this.daily()
    addEventListener('pagehide', () => this.save()); document.addEventListener('visibilitychange', () => { if (document.hidden) this.save() })
  }
  get s() { return (this.cur === 'inc' && this.inc) || (this.cur === 'task' && this.task) || this.lab }
  subscribe(f: () => void) { this.subs.add(f); return () => { this.subs.delete(f) } }
  emit() { this.subs.forEach(f => f()) }
  say(t: string) { this.toast = t; clearTimeout(this.tt); this.tt = window.setTimeout(() => { this.toast = ''; this.emit() }, 4000); this.emit() }
  save() { if (this.inc) this.p.active = this.inc.active(); save(disk, this.p); disk.write(LAB, JSON.stringify(this.lab.net.s)); const t = this.task; disk.write(TASK, t ? JSON.stringify({ id: t.lab!.id, net: t.net.s, log: t.log, elapsed: t.elapsed, hints: t.hints }) : 'null') }
  set(f: (p: Profile) => Profile) { this.p = f(this.p); this.apply(); this.save(); this.emit() }
  private apply() { document.documentElement.dataset.theme = this.p.settings.theme; setTermFont(this.p.settings.terminalFont) }
  /** V jednej chvíli beží iba tá sieť, s ktorou sa pracuje. Ostatné čakajú. */
  private run() { const on = this.s; for (const x of [this.inc, this.task, this.lab]) if (x !== on) x?.stop(); on.start() }
  use(c: Cur) { if (this.cur !== c) { this.cur = c; this.layout++; this.run() } this.emit() }
  go(r: Route) { if (r === 'sandbox') this.use('lab'); if (r === 'training' && this.route === 'training') this.mod = ''; this.route = r; this.emit(); document.querySelector('main')?.scrollTo(0, 0) }

  private attach(s: Session) { this.inc = s; this.cur = 'inc'; s.onLimit = () => { this.say('Čas vypršal, incident sa uzavrel.'); this.close({ cause: '' as Closing['cause'], device: '', summary: '', change: '', verification: '' }) } }
  start(t: Ticket, mode: PlayMode) {
    if (this.inc) return; const sc = scenarioOf(t), lim = mode === 'assessment' && this.p.settings.timeLimitMin ? this.p.settings.timeLimitMin * 60_000 : null, s = new Session('incident', structuredClone(sc.broken), t, mode, sc, lim)
    this.attach(s); this.p = { ...this.p, tickets: this.p.tickets.filter(x => x.id !== t.id) }; this.layout++; this.run(); this.save(); beep(this.p.settings.sounds); this.go('terminal')
  }
  resume() { this.use('inc'); this.go('terminal') }
  /** Vráti ticket do frontu, rozpracovaný stav sa zahodí. */
  release() { const t = this.inc?.ticket; if (!t) return; this.drop(); this.p = { ...this.p, tickets: [t, ...this.p.tickets].slice(0, 8), active: null }; this.save(); this.go('incidents') }
  private drop() { this.inc?.dispose(); this.inc = null; this.cur = 'lab'; this.layout++; this.run() }
  close(c: Closing) { const s = this.inc; if (!s) return; const r = toResult(s.scenario!, s.active(), c, now().toISOString()); this.drop(); this.p = fill({ ...this.p, active: null, history: [...this.p.history, r] }, seed(), now()); this.report = this.p.history.length - 1; this.save(); beep(this.p.settings.sounds, r.solved ? 880 : 330); this.go('report') }
  /** Nový ticket k vybranej téme. Šablóna sa neprezradí, vyberie sa náhodne. */
  byTopic(skills: string[], ahead: boolean, ids?: string[]): Ticket | null {
    const sd = seed(); let id: string, topo; if (skills.length || ids) { const T = TEMPLATES.filter(t => (ids ? ids.includes(t.id) : t.needs.some(n => skills.includes(n))) && (ahead || access(this.p, t) !== 'ahead')); if (!T.length) return null; const t = T[sd % T.length]; id = t.id; topo = t.topo[(sd >> 5) % t.topo.length] } else { const x = pick(this.p, sd); id = x.t.id; topo = x.topo }
    const m = makeTicket(this.p, id, topo, sd, now()); this.p = { ...m.p, tickets: [m.ticket, ...m.p.tickets] }; this.save(); this.emit(); return m.ticket
  }
  again(r: Result): Ticket { const T = TEMPLATES.find(t => t.id === r.ticket.template)!, sd = seed(), m = makeTicket(this.p, T.id, T.topo[sd % T.topo.length], sd, now()); this.p = { ...m.p, tickets: [m.ticket, ...m.p.tickets] }; this.save(); this.emit(); return m.ticket }
  openModule(id: string, tab = 'read') { this.mod = id; this.modTab = tab; this.route = 'training'; this.emit(); document.querySelector('main')?.scrollTo(0, 0) }
  /** Úloha beží vo vlastnej sieti, incident ani sandbox nemení. */
  startTask(l: Lab) { this.task?.dispose(); this.task = new Session('task', startLab(l, seed()).s); this.task.lab = l; this.cur = 'task'; this.layout++; this.run(); this.save(); this.go('terminal') }
  checkTask() { const t = this.task!, l = t.lab!, ok = gradeLab(l, t.net, t.log); return ok }
  finishTask() { const l = this.task!.lab!; this.p = saveLab(this.p, l.module, l.id, !!l.exam); this.save(); beep(this.p.settings.sounds); this.emit() }
  leaveTask() { const m = this.task?.lab?.module; this.task?.dispose(); this.task = null; if (this.cur === 'task') { this.cur = 'lab'; this.layout++; this.run() } this.save(); if (m) this.openModule(m, 'tasks'); else this.emit() }
  openReport(k: number) { this.report = k; this.go('report') }
  openDoc(id: string) { this.doc = id; this.go('academy') }

  resetLab() { this.lab.load(homeNet()); this.layout++; this.emit() }
  loadLab(n: NetState, sc: Scenario | null = null) { this.lab.load(structuredClone(n), sc); this.layout++; this.emit() }
  labTopo(id: keyof typeof TOPO) { const t = TOPO[id](seed()); warm(t); this.loadLab(t.net.s) }
  topologies(): Saved[] { try { return JSON.parse(disk.read(TOPOS) ?? '[]') } catch { return [] } }
  saveTopologies(l: Saved[]) { disk.write(TOPOS, JSON.stringify(l)); this.emit() }
  replace(p: Profile) { this.inc?.dispose(); this.inc = null; if (p !== this.p) { this.task?.dispose(); this.task = null } this.cur = 'lab'; this.p = { ...p, look: 2 }; if (p.active) try { this.attach(Session.incident(p.active)) } catch { this.p = { ...p, active: null } } this.p = fill(this.p, seed(), now()); this.layout++; this.apply(); this.run(); this.save(); this.emit() }
  /** V desktopovej verzii sa raz denne pri spustení uloží záloha sama. */
  private async daily() { if (!desktop || !this.p.history.length) return; try { const last = (await desktop.listBackups())[0]?.at; if (!last || last.slice(0, 10) !== now().toISOString().slice(0, 10)) await desktop.saveBackup(JSON.stringify(this.p)) } catch { /* zálohovať sa dá aj ručne v nastaveniach */ } }
  async backup() { if (!desktop) return; this.save(); await desktop.saveBackup(JSON.stringify(this.p)); this.say('Záloha je uložená.') }
}
export const app = new App()
failed.say = t => app.say(t)
export const useApp = () => { const [, f] = useReducer((x: number) => x + 1, 0); useEffect(() => app.subscribe(f), []); return app }
if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') (window as unknown as { app: App }).app = app
