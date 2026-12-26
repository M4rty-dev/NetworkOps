import { check4 } from './acl'
import { parentOf } from './names'
import { val } from './l2'
import type { Net } from './net'
import type { Device, Iface, Ip } from './types'

export const DSCP: Record<string, number> = { default: 0, cs1: 8, af11: 10, af12: 12, af13: 14, cs2: 16, af21: 18, af22: 20, af23: 22, cs3: 24, af31: 26, af32: 28, af33: 30, cs4: 32, af41: 34, af42: 36, af43: 38, cs5: 40, ef: 46, cs6: 48, cs7: 56 }
export const dscpName = (n: number) => Object.entries(DSCP).find(([, v]) => v === n)?.[0] ?? String(n)
export const dscpOf = (s: string): number | null => /^\d+$/.test(s) && +s < 64 ? +s : DSCP[s.toLowerCase()] ?? null
export interface CMap { name: string; any: boolean; m: string[] }
export interface PClass { name: string; L: string[] }
export const cmaps = (d: Pick<Device, 'misc'>): CMap[] => d.misc.filter(x => x.startsWith('class-map ')).map(x => { const [h, ...m] = x.split('|'), w = h.split(' '); return { name: w[2], any: w[1] === 'match-any', m } })
/** Politika je zoznam tried s ich akciami */
export const pmap = (d: Pick<Device, 'misc'>, name: string): PClass[] | null => { const x = d.misc.find(y => y.split('|')[0] === 'policy-map ' + name); if (!x) return null; const C: PClass[] = []; for (const l of x.split('|').slice(1)) if (l.startsWith('class ')) C.push({ name: l.slice(6), L: [] }); else C.at(-1)?.L.push(l); return C }
const PROTO: Record<string, (p: Ip) => boolean> = { http: p => p.tcp?.dp === 80 || p.tcp?.sp === 80, https: p => p.tcp?.dp === 443 || p.tcp?.sp === 443, ssh: p => p.tcp?.dp === 22 || p.tcp?.sp === 22, dns: p => p.udp?.dp === 53 || p.udp?.sp === 53, icmp: p => !!p.icmp, rtp: p => !!p.udp && p.udp.dp >= 16384 && p.udp.dp <= 32767 }
export const PROTOS = Object.keys(PROTO)
interface Pk { p: Ip; go: () => void; t: number }
interface Q { busy: boolean; q: Map<string, Pk[]>; served: Map<string, number>; /** fair-queue: koľko bajtov už odoslal ktorý tok */ flow: Map<string, number>; tok: Map<string, { t: number; b: number }> }
const DEPTH = 64, flowOf = (p: Ip) => `${p.src}|${p.dst}|${p.proto}|${(p.udp ?? p.tcp)?.sp ?? ''}|${(p.udp ?? p.tcp)?.dp ?? ''}`, longest = (L: Pk[]) => { const m = new Map<string, number>(); for (const x of L) m.set(flowOf(x.p), (m.get(flowOf(x.p)) ?? 0) + 1); return [...m].reduce((a, b) => b[1] > a[1] ? b : a)[0] }

/**
 * Fronty na výstupe rozhrania. Bežia iba tam, kde je pomalá linka (10 Mb/s) alebo politika QoS;
 * na rýchlych rozhraniach sa pakety nečakajú, aby simulácia zostala rýchla.
 */
export class Qos {
  private s = new Map<string, Q>()
  constructor(private net: Net) {}
  private policy(d: Device, i: Iface, dir: 'input' | 'output') { const n = val(i.cfg, 'service-policy ' + dir); return n ? { n, C: pmap(d, n) } : null }
  /** Tvarovanie: rýchlosť z triedy class-default nadradenej politiky a jej vnorená politika */
  private plan(d: Device, i: Iface): { rate: number; C: PClass[] } { const P = this.policy(d, i, 'output')?.C ?? [], sh = P.find(c => c.name === 'class-default' && c.L.some(x => x.startsWith('shape average '))), rate = sh ? +val(sh.L, 'shape average')! / 1000 : this.speed(d, i), ch = sh && val(sh.L, 'service-policy'); return { rate, C: (ch && pmap(d, ch)) || P } }
  private speed(d: Device, i: Iface) { const x = this.net.ifc(d, parentOf(i.name) ?? i.name)!; return this.net.link(d, x).speed * 1000 }
  on(d: Device, i: Iface) { return (d.kind === 'router' || d.kind === 'switch') && (!!val(i.cfg, 'service-policy output') || (d.kind === 'router' && !i.virt && this.net.link(d, i).speed === 10)) }
  /** Najvyššia rýchlosť v Mb/s, akú výstup dovolí jednému toku */
  cap(d: Device, i: Iface) { return this.on(d, i) ? this.plan(d, i).rate / 1000 : 1e9 }
  private is(d: Device, c: CMap | undefined, p: Ip): boolean { if (!c) return false; const f = (m: string): boolean => { const [k, ...v] = m.replace(/^match (ip )?/, '').split(' '); return k === 'dscp' ? v.some(x => dscpOf(x) === (p.dscp ?? 0)) : k === 'access-group' ? (check4(d, v.at(-1)!, p).e?.act === 'permit') : k === 'protocol' ? !!PROTO[v[0]]?.(p) : k === 'any' }; return c.m.length > 0 && (c.any ? c.m.some(f) : c.m.every(f)) }
  private cls(d: Device, C: PClass[], p: Ip): PClass { const M = cmaps(d); return C.find(c => c.name !== 'class-default' && this.is(d, M.find(m => m.name === c.name), p)) ?? C.find(c => c.name === 'class-default') ?? { name: 'class-default', L: [] } }
  private count(d: Device, i: Iface, dir: string, c: string, p: Ip, drop = false) { const k = `${i.name}|${dir}|${c}`, e = (d.qos ??= {})[k] ??= { p: 0, b: 0, drop: 0 }; if (drop) e.drop++; else { e.p++; e.b += p.len + 18 } }
  private act(d: Device, q: Q, i: Iface, dir: string, c: PClass, p: Ip): Ip | null {
    const pol = val(c.L, 'police'); if (pol) { const cir = +pol.replace('cir ', '').split(' ')[0]; if (!this.bucket(q, c.name + 'pol', cir / 8000, Math.max(1500, cir / 8 / 4), p.len + 18)) { this.count(d, i, dir, c.name, p, true); return null } }
    const set = val(c.L, 'set dscp') ?? val(c.L, 'set ip dscp'); return set !== undefined ? { ...p, dscp: dscpOf(set) ?? 0 } : p
  }
  /** Token bucket: rate v bajtoch za ms */
  private bucket(q: Q, k: string, rate: number, burst: number, n: number) { const now = this.net.s.t, e = q.tok.get(k) ?? { t: now, b: burst }; e.b = Math.min(burst, e.b + (now - e.t) * rate); e.t = now; q.tok.set(k, e); if (e.b < n) return false; e.b -= n; return true }
  private st(d: Device, i: Iface, dir: string) { const k = `${d.id}|${i.name}|${dir}`; let q = this.s.get(k); if (!q) this.s.set(k, q = { busy: false, q: new Map(), served: new Map(), flow: new Map(), tok: new Map() }); return q }
  /** Vstupná politika: označí paket alebo ho pri prekročení rýchlosti zahodí. */
  mark(d: Device, i: Iface, p: Ip): Ip | null { const P = this.policy(d, i, 'input')?.C; if (!P) return p; const c = this.cls(d, P, p), q = this.st(d, i, 'input'), x = this.act(d, q, i, 'input', c, p); if (x) this.count(d, i, 'input', c.name, p); return x }
  push(d: Device, i: Iface, p: Ip, go: () => void) {
    const { rate, C } = this.plan(d, i), q = this.st(d, i, 'output'), c = this.cls(d, C, p), x = this.act(d, q, i, 'output', c, p); if (!x) return; const pr = val(c.L, 'priority'), n = p.len + 18, L = q.q.get(c.name) ?? []; q.q.set(c.name, L)
    // prioritná fronta má pri zahltení strop, aby neobrala ostatné triedy
    if (pr !== undefined && q.busy && pr !== '' && !this.bucket(q, c.name + 'llq', this.kbps(pr, rate) / 8, Math.max(3000, this.kbps(pr, rate) / 8 * 200), n)) { this.count(d, i, 'output', c.name, p, true); return }
    const fair = c.L.includes('fair-queue'), k = flowOf(p); if (L.length >= DEPTH) { const big = fair ? longest(L) : k, at = big === k ? -1 : L.findLastIndex(x => flowOf(x.p) === big); if (at < 0) { this.count(d, i, 'output', c.name, p, true); return } this.count(d, i, 'output', c.name, L[at].p, true); L.splice(at, 1) } if (fair && !L.some(x => flowOf(x.p) === k)) { const act = L.map(x => q.flow.get(flowOf(x.p)) ?? 0); q.flow.set(k, Math.max(q.flow.get(k) ?? 0, act.length ? Math.min(...act) : 0)) } this.count(d, i, 'output', c.name, p); if (x !== p) p.dscp = x.dscp; L.push({ p, go, t: this.net.s.t }); if (!q.busy) this.run(d, i, q)
  }
  private kbps(s: string, rate: number) { return s.startsWith('percent') ? rate * +s.split(' ')[1] / 100 : +s.split(' ')[0] }
  /** Najprv prioritná fronta, potom trieda, ktorá zatiaľ dostala najmenej zo svojho podielu */
  private run(d: Device, i: Iface, q: Q) {
    const { rate, C } = this.plan(d, i), live = [...q.q].filter(([, L]) => L.length); if (!live.length) { q.busy = false; q.served.clear(); q.flow.clear(); return } q.busy = true
    const of = (n: string) => C.find(c => c.name === n), weight = (n: string) => { const c = of(n), b = c && (val(c.L, 'bandwidth remaining') ?? val(c.L, 'bandwidth')); if (b) return Math.max(1, this.kbps(b, rate)); const used = C.reduce((s, y) => s + (val(y.L, 'bandwidth') ? this.kbps(val(y.L, 'bandwidth')!, rate) : val(y.L, 'priority') ? this.kbps(val(y.L, 'priority')!, rate) : 0), 0); return Math.max(rate * .05, rate - used) }
    const pick = live.find(([n]) => val(of(n)?.L ?? [], 'priority') !== undefined) ?? live.reduce((a, b) => (q.served.get(b[0]) ?? 0) / weight(b[0]) < (q.served.get(a[0]) ?? 0) / weight(a[0]) ? b : a), at = of(pick[0])?.L.includes('fair-queue') ? pick[1].reduce((b, y, j) => (q.flow.get(flowOf(y.p)) ?? 0) < (q.flow.get(flowOf(pick[1][b].p)) ?? 0) ? j : b, 0) : 0, x = pick[1].splice(at, 1)[0], n = x.p.len + 18; q.flow.set(flowOf(x.p), (q.flow.get(flowOf(x.p)) ?? 0) + n); q.served.set(pick[0], (q.served.get(pick[0]) ?? 0) + n); x.go(); this.net.at(n * 8 / rate, () => this.run(d, i, q))
  }
  depth(d: Device, i: Iface, c: string) { return this.s.get(`${d.id}|${i.name}|output`)?.q.get(c)?.length ?? 0 }
}
