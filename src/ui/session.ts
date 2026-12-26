import { useEffect, useReducer } from 'react'
import { beat, build, type Scenario } from '../content/incidents'
import type { Lab } from '../content/labs'
import type { Ran } from '../engine/cli'
import { shellFor } from '../engine/shells'
import { Net, shortIf } from '../engine/net'
import type { Captured, Device, NetState } from '../engine/types'
import type { ActiveIncident, LogItem, PlayMode, Ticket } from '../game/types'
import { Term } from './term'

const CAP_MAX = 3000
/** Živá sieť na obrazovke: beží v skutočnom čase, drží terminály, zachytávanie a záznam postupu. */
export class Session {
  net: Net; log: LogItem[] = []; hints = 0; elapsed = 0; terms: Term[] = []; caps: Captured[] = []; capOn: { dev: string; ifn: string } | null = null; busy = new Set<string>(); selected: { type: 'dev' | 'cable'; id: string } | null = null
  lastCmd: Ran | null = null; lab: Lab | null = null; onRan: (r: Ran) => void = () => {}; onLimit: () => void = () => {}
  private waits: { ok: () => boolean; end: number; go: () => void }[] = []; private timer = 0; private last = 0; private ui = 0; private nextBeat = 2000; private subs = new Set<() => void>(); private cnt = new Map<string, number>(); private n = 0
  constructor(readonly kind: 'incident' | 'lab' | 'practice' | 'task', s: NetState, public ticket: Ticket | null = null, public mode: PlayMode | null = null, public scenario: Scenario | null = null, public limitMs: number | null = null) { this.net = new Net(s); this.hook() }
  static incident(a: ActiveIncident) { const s = new Session('incident', a.net, a.ticket, a.mode, build(a.ticket.template, a.ticket.topo, a.ticket.seed), a.limitMs); s.log = a.log; s.hints = a.hints; s.elapsed = a.elapsedMs; return s }
  /** Stav liniek sa ukazuje iba tam, kde nejde o samostatné riešenie. */
  get live() { return !this.lab?.exam && this.mode !== 'independent' && this.mode !== 'assessment' }
  private hook() { this.net.onCapture(c => { const o = this.capOn; if (o && (!o.dev || o.dev === c.d) && (!o.ifn || o.ifn === c.i)) { this.caps.push(c); if (this.caps.length > CAP_MAX) this.caps.splice(0, 500) } }); this.net.onLog((d, m) => this.terms.forEach(t => t.syslog(d.id, m))) }
  /** Vymení celú sieť, napríklad pri načítaní topológie do sandboxu. */
  load(s: NetState, sc: Scenario | null = null) { this.terms.forEach(t => t.dispose()); this.terms = []; this.waits = []; this.caps = []; this.capOn = null; this.selected = null; this.log = []; this.net = new Net(s); this.scenario = sc; this.nextBeat = s.t + 2000; this.cnt.clear(); this.hook(); this.emit() }

  subscribe(f: () => void) { this.subs.add(f); return () => { this.subs.delete(f) } }
  emit() { this.subs.forEach(f => f()) }
  start() { if (this.timer) return; this.last = performance.now(); this.timer = window.setInterval(() => { const n = performance.now(); this.tick(Math.min(1000, n - this.last)); this.last = n }, 40) }
  stop() { clearInterval(this.timer); this.timer = 0 }
  dispose() { this.stop(); this.terms.forEach(t => t.dispose()); this.terms = [] }

  /** Posunie sieť o dt. Čakajúce príkazy sa zobudia presne v čase udalosti, preto môže bežať viac terminálov naraz. */
  tick(dt: number) {
    const net = this.net; let left = dt
    for (let k = 0; left > 1e-6 && k < 5000; k++) {
      const end = Math.min(...this.waits.map(w => w.end)), step = Math.max(0, Math.min(left, end - net.s.t)); left -= net.until(() => this.waits.some(w => w.ok()), step)
      const hit = this.waits.filter(w => w.ok() || net.s.t >= w.end - 1e-6); if (hit.length) { this.waits = this.waits.filter(w => !hit.includes(w)); hit.forEach(w => w.go()) } if (net !== this.net) return
    }
    if (net.s.t > this.nextBeat) { this.nextBeat = net.s.t + 1500 + net.rnd() * 2500; beat(net) }
    this.elapsed += dt; this.ui += dt; if (this.ui < 250) return; this.ui = 0; this.busy.clear()
    for (const d of net.s.devs) for (const i of d.ifs) { const k = d.id + '|' + i.name, v = i.c.inP + i.c.outP; if (this.cnt.has(k) && this.cnt.get(k) !== v) this.busy.add(k); this.cnt.set(k, v) }
    if (this.limitMs !== null && this.elapsed >= this.limitMs) { this.limitMs = null; this.onLimit() } this.emit()
  }
  wait(ok: () => boolean, max: number, go: () => void) { const w = { ok, end: this.net.s.t + max, go }; this.waits.push(w); return () => { this.waits = this.waits.filter(x => x !== w) } }

  dev(id: string): Device | undefined { return this.net.dev(id) }
  shell(dev: string) { const f = (r: Ran) => { this.log.push({ at: Math.round(this.elapsed), type: 'command', dev: r.dev, host: r.host, line: r.line, cmd: r.cmd, kind: r.kind, ok: r.ok }); if (r.mode !== 'web') this.lastCmd = r; this.onRan(r); this.emit() }; return shellFor(this.net, dev, f) }
  open(dev: string, id?: string) { const t = new Term(this, dev, id ?? `t${++this.n}-${dev}-${Date.now().toString(36)}`); this.terms.push(t); this.emit(); return t }
  term(id: string, dev: string) { return this.terms.find(t => t.id === id) ?? (this.net.dev(dev) ? this.open(dev, id) : null) }
  close(id: string) { const t = this.terms.find(x => x.id === id); if (t) { t.dispose(); this.terms = this.terms.filter(x => x !== t); this.emit() } }

  cableText(id: string) { const c = this.net.s.cables.find(x => x.id === id)!; return `${this.net.dev(c.a.d).host} ${shortIf(c.a.i)} – ${this.net.dev(c.b.d).host} ${shortIf(c.b.i)}` }
  private note(type: LogItem['type'], line: string, cmd: string, dev: string, ok: boolean) { this.log.push({ at: Math.round(this.elapsed), type, dev, host: this.net.dev(dev)?.host ?? '', line, cmd, kind: 'physical', ok }); this.emit() }
  /** Fyzický zásah. Ak bol kábel v poriadku, zásah sa v hodnotení berie ako zbytočný. */
  cable(id: string, op: 'plug' | 'unplug' | 'new' | 'damage') { const c = this.net.s.cables.find(x => x.id === id); if (!c) return; const need = op === 'plug' ? !c.plugged : op === 'new' ? !c.plugged || c.noise > 0 : false, txt = this.cableText(id); if (op === 'new') this.net.newCable(id); else if (op === 'damage') { c.noise = .03; this.net.refresh() } else this.net.plug(id, op === 'plug'); this.note('physical', { plug: 'Zapojený kábel ', unplug: 'Odpojený kábel ', new: 'Vymenený kábel ', damage: 'Poškodený kábel ' }[op] + txt, op, c.a.d, need) }
  inspect(id: string) { const c = this.net.s.cables.find(x => x.id === id)!; if (this.log.at(-1)?.cmd !== 'inspect ' + id) this.note('note', 'Kontrola kábla ' + this.cableText(id), 'inspect ' + id, c.a.d, true) }
  hint(text: string) { this.hints++; this.note('hint', text, 'hint', '', true) }
  active(): ActiveIncident { return { ticket: this.ticket!, mode: this.mode!, startedAt: this.ticket!.created, elapsedMs: Math.round(this.elapsed), limitMs: this.limitMs, net: this.net.s, log: this.log, hints: this.hints } }
}
export const useSession = (s: Session | null) => { const [, f] = useReducer((x: number) => x + 1, 0); useEffect(() => s?.subscribe(f), [s]); return s }
export const clock = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), z = (n: number) => String(n).padStart(2, '0'); return (h ? h + ':' + z(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + z(s % 60) }
