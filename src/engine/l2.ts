import type { Net } from './net'
import { macDot } from './ip'
import { shortIf } from './names'
import type { Device, Frame, Iface } from './types'

/** Riadky nastavenia rozhrania alebo zariadenia: hodnota za kľúčom, '' pri príznaku, undefined keď riadok nie je */
export const val = (L: string[], k: string) => L.find(x => x === k || x.startsWith(k + ' '))?.slice(k.length + 1)
export const has = (L: string[], k: string) => L.includes(k)
const RANK = ['encapsulation', 'no switchport', 'switchport access', 'switchport trunk native', 'switchport trunk allowed', 'switchport mode', 'switchport nonegotiate', 'switchport voice', 'switchport port-security', 'ip dhcp', 'ip arp', 'ip verify', 'storm-control', 'power inline', 'vrf forwarding', 'ip helper', 'mdix', 'no cdp', 'channel-group', 'spanning-tree', 'standby', 'ipv6']
export const sortCfg = (L: string[]) => [...L].sort((a, b) => { const r = (x: string) => { const k = RANK.findIndex(y => x.startsWith(y)); return k < 0 ? 99 : k }; return r(a) - r(b) || (a < b ? -1 : a > b ? 1 : 0) })
/** Nastaví riadok začínajúci kľúčom k. null ho zmaže. */
export const put = (i: Iface, k: string, v: string | null) => { i.cfg = i.cfg.filter(x => x !== k && !x.startsWith(k + ' ')); if (v !== null) i.cfg = sortCfg([...i.cfg, v ? `${k} ${v}` : k]) }
/** Zoznam VLAN v tvare 10,20-25 */
export const vlist = (s: string): number[] | null => { const o = new Set<number>(); for (const x of s.split(',')) { const m = /^(\d+)(?:-(\d+))?$/.exec(x.trim()); if (!m) return null; const a = +m[1], b = +(m[2] ?? m[1]); if (a < 1 || b > 4094 || b < a) return null; for (let k = a; k <= b; k++) o.add(k) } return [...o].sort((a, b) => a - b) }
export const vstr = (L: number[]) => { const o: string[] = []; const S = [...L].sort((a, b) => a - b); for (let k = 0; k < S.length;) { let e = k; while (S[e + 1] === S[e] + 1) e++; o.push(e === k ? `${S[k]}` : e === k + 1 ? `${S[k]},${S[e]}` : `${S[k]}-${S[e]}`); k = e + 1 } return o.join(',') }

export type Role = 'R' | 'D' | 'A' | 'B'
export type St = 'BLK' | 'LIS' | 'LRN' | 'FWD'
export interface Bid { p: number; mac: string }
export interface StpPort { role: Role; st: St; cost: number; id: number; prio: number; edge: boolean; inc?: 'PVID_Inc' | 'TYPE_Inc' | 'ROOT_Inc'; /** čo druhá strana oznamuje */ dbr: Bid; dcost: number; dport: number }
export interface Tree { on: boolean; bid: Bid; root: Bid; cost: number; rp: Port | null; ports: Map<Port, StpPort>; t: number }
/** Logický port switcha: fyzický port alebo celý Port-channel */
export interface Port { d: Device; i: Iface; mem: Iface[]; up: boolean; mbps: number; full: boolean; trunk: boolean; acc: number; voice: number; native: number; allow: Set<number> | null; peer: Port | null; ext: boolean; pf: boolean; num: number }
export interface Chan { id: number; po: Iface; proto: 'LACP' | 'PAgP' | '-'; mem: { i: Iface; f: 'P' | 'I' | 's' | 'D' }[] }
export interface Sw { d: Device; ports: Port[]; by: Map<string, Port>; vl: Set<number>; trees: Map<number, Tree>; chans: Chan[]; storm: Set<number>; /** L3 Port-channel a jeho zapojené porty */ l3: Map<string, Iface[]> }

const FD = 15_000, MAXAGE = 20_000
export const isL3 = (d: Device) => d.kind === 'switch' && /^WS-C3/.test(d.model)
export const l2port = (d: Device, i: Iface) => d.kind === 'switch' && !i.l3 && (!i.virt || i.name.startsWith('Port-channel'))
export const rapid = (d: Device) => val(d.misc, 'spanning-tree mode') === 'rapid-pvst'
export const cmpBid = (a: Bid, b: Bid) => a.p - b.p || (a.mac < b.mac ? -1 : a.mac > b.mac ? 1 : 0)
export const baseMac = (d: Device) => (d.ifs.find(i => i.name === 'Vlan1') ?? d.ifs[0]).mac
export const prioOf = (d: Device, v: number) => +(val(d.misc, `spanning-tree vlan ${v} priority`) ?? 32768)
export const speedCost = (m: number) => m >= 10_000 ? 2 : m > 1000 ? 3 : m === 1000 ? 4 : m >= 800 ? 5 : m >= 600 ? 6 : m >= 500 ? 7 : m >= 400 ? 8 : m >= 300 ? 9 : m >= 200 ? 12 : m >= 100 ? 19 : m >= 20 ? 56 : 100
export const chan = (i: Iface) => { const m = /^(\d+) mode (\w+)$/.exec(val(i.cfg, 'channel-group') ?? ''); return m ? { id: +m[1], mode: m[2] as 'on' | 'active' | 'passive' | 'desirable' | 'auto' } : null }
/** Nastavenie, ktoré sa musí zhodovať medzi členom a jeho Port-channel */
const sig = (i: Iface) => i.cfg.filter(x => /^switchport (mode|access|trunk|nonegotiate|voice)/.test(x)).join('|')
export const pmode = (i: Iface) => { const m = val(i.cfg, 'switchport mode'); return m === 'access' || m === 'trunk' ? m : m === 'dynamic desirable' ? 'des' as const : 'auto' as const }
const nego = (i: Iface) => pmode(i) !== 'access' && !has(i.cfg, 'switchport nonegotiate')
export const secured = (i: Iface) => has(i.cfg, 'switchport port-security')
export const secMax = (i: Iface) => +(val(i.cfg, 'switchport port-security maximum') ?? 1)
export const secMode = (i: Iface) => (val(i.cfg, 'switchport port-security violation') ?? 'shutdown') as 'shutdown' | 'restrict' | 'protect'
/** Staticky zapísané a sticky adresy z nastavenia */
export const secMacs = (i: Iface) => i.cfg.flatMap(x => { const m = /^switchport port-security mac-address (sticky )?([0-9a-f.]{14})$/.exec(x); return m ? [{ mac: m[2].replace(/\./g, ''), sticky: !!m[1] }] : [] })
export const snoopVlans = (d: Device) => has(d.misc, 'ip dhcp snooping') ? new Set(vlist(val(d.misc, 'ip dhcp snooping vlan') ?? '') ?? []) : new Set<number>()
export const daiVlans = (d: Device) => new Set(vlist(val(d.misc, 'ip arp inspection vlan') ?? '') ?? [])

/**
 * Druhá vrstva: VLAN, trunky, DTP, EtherChannel, STP a ochrany portov.
 * Pohľad na switche sa počíta zo stavu a drží sa do ďalšej zmeny. Časovače STP sú uložené v zariadení.
 */
export class L2 {
  private view: Map<string, Sw> | null = null; private ver = -1; private timer = new Set<number>(); private rate = new Map<string, { t: number; n: number }>()
  constructor(private net: Net) {}
  sw(d: Device): Sw { if (!this.view || this.ver !== this.net.ver) { this.ver = this.net.ver; this.view = this.build() } return this.view.get(d.id)! }
  port(d: Device, i: Iface) { return this.sw(d).by.get(i.name) }
  /** Zapojení členovia L3 Port-channel */
  bundle(d: Device, i: Iface): Iface[] { return d.kind === 'switch' ? this.sw(d).l3.get(i.name) ?? [] : [] }
  pickMember(d: Device, M: Iface[], f: Frame) { return this.choose(d, M, f) }

  // ---- výpočet ----
  private build() {
    const net = this.net, V = new Map<string, Sw>(), S = net.s.devs.filter(d => d.kind === 'switch'), flag = new Map<Iface, 'P' | 'I' | 's' | 'D'>()
    // EtherChannel: najprv zhoda nastavenia na vlastnej strane, potom dohoda s druhou stranou
    const po = (d: Device, id: number) => d.ifs.find(i => i.name === 'Port-channel' + id), sus = new Set<Iface>()
    for (const d of S) for (const i of d.ifs) { const c = chan(i); if (!c) continue; const p = po(d, c.id); if (p && (sig(p) !== sig(i) || p.l3 !== i.l3)) sus.add(i) }
    for (const d of S) for (const i of d.ifs) {
      const c = chan(i); if (!c) continue; const l = net.link(d, i), q = net.peer(d, i); if (!l.up || !q) { flag.set(i, 'D'); continue } if (sus.has(i)) { flag.set(i, 's'); continue }
      const o = q.d.kind === 'switch' ? chan(q.i) : null, m = c.mode; flag.set(i, m === 'on' ? 'P' : o && !sus.has(q.i) && ((m === 'active' && /active|passive/.test(o.mode)) || (m === 'passive' && o.mode === 'active') || (m === 'desirable' && /desirable|auto/.test(o.mode)) || (m === 'auto' && o.mode === 'desirable')) ? 'P' : 'I')
    }
    // členovia jednej skupiny musia viesť do tej istej skupiny toho istého suseda a mať rovnakú rýchlosť
    for (const d of S) { const G = new Map<number, Iface[]>(); for (const i of d.ifs) { const c = chan(i); if (c && flag.get(i) === 'P') G.set(c.id, [...(G.get(c.id) ?? []), i]) } for (const L of G.values()) { const k = (i: Iface) => { const q = net.peer(d, i)!; return `${q.d.id}|${chan(q.i)?.id}|${net.link(d, i).speed}` }; for (const i of L) if (chan(i)!.mode !== 'on' ? k(i) !== k(L[0]) : net.link(d, i).speed !== net.link(d, L[0]).speed) flag.set(i, 's') } }
    for (const d of S) {
      const ports: Port[] = [], by = new Map<string, Port>(), chans: Chan[] = [], phys = d.ifs.filter(i => !i.virt), l3 = new Map<string, Iface[]>()
      const mk = (i: Iface, mem: Iface[], num: number): Port => { const L = mem.map(m => net.link(d, m)).filter(l => l.up); return { d, i, mem, up: i.up && L.length > 0, mbps: L.reduce((s, l) => s + l.speed, 0), full: L.every(l => l.dup === 'full'), trunk: false, acc: +(val(i.cfg, 'switchport access vlan') ?? 1), voice: +(val(i.cfg, 'switchport voice vlan') ?? 0), native: +(val(i.cfg, 'switchport trunk native vlan') ?? 1), allow: this.allowed(i), peer: null, ext: false, pf: false, num } }
      for (const i of d.ifs) if (i.name.startsWith('Port-channel')) { const id = +i.name.slice(12), M = phys.filter(x => chan(x)?.id === id), mem = M.filter(x => flag.get(x) === 'P'), m0 = M[0] && chan(M[0])!.mode; chans.push({ id, po: i, proto: !m0 || m0 === 'on' ? '-' : /active|passive/.test(m0) ? 'LACP' : 'PAgP', mem: M.map(x => ({ i: x, f: flag.get(x)! })) }); if (i.l3) { l3.set(i.name, i.up ? mem : []); continue } const p = mk(i, mem, 64 + id); ports.push(p); by.set(i.name, p); for (const x of mem) by.set(x.name, p) }
      phys.forEach((i, k) => { if (i.l3 || by.has(i.name) || flag.get(i) === 's') return; const p = mk(i, [i], k + 1); ports.push(p); by.set(i.name, p) })
      V.set(d.id, { d, ports, by, vl: new Set((d.vlans ?? [{ id: 1, name: 'default' }]).map(v => v.id)), trees: new Map(), chans, storm: new Set(), l3 })
    }
    // druhá strana a dohoda DTP
    for (const s of V.values()) for (const p of s.ports) { if (!p.up) continue; const q = net.peer(s.d, p.mem.find(m => net.link(s.d, m).up)!)!; p.peer = V.get(q.d.id)?.by.get(q.i.name) ?? null; p.ext = !p.peer }
    for (const s of V.values()) for (const p of s.ports) { const m = pmode(p.i), o = p.peer && pmode(p.peer.i), on = !!p.peer && nego(p.peer.i) && nego(p.i); p.trunk = m === 'trunk' || (m === 'des' && on && o !== 'access') || (m === 'auto' && on && (o === 'trunk' || o === 'des')); const own = val(p.i.cfg, 'spanning-tree portfast'); p.pf = own === 'trunk' || (own === '' && !p.trunk) || (own === undefined && !p.trunk && has(s.d.misc, 'spanning-tree portfast default')) }
    this.trees(V); return V
  }
  private allowed(i: Iface): Set<number> | null { const a = val(i.cfg, 'switchport trunk allowed vlan'); return a === undefined ? null : new Set(a === 'none' ? [] : vlist(a) ?? []) }
  /** Prenáša port danú VLAN? Trunk iba povolené a existujúce, access iba svoju a hlasovú. */
  carries(s: Sw, p: Port, v: number) { return p.up && s.vl.has(v) && (p.trunk ? !p.allow || p.allow.has(v) : p.acc === v || p.voice === v) }

  // ---- STP ----
  /** Každá VLAN na switchi je jeden bridge. Výsledok je ten, na ktorom sa BPDU ustália: root bridge, cesty k nemu a roly portov. */
  private trees(V: Map<string, Sw>) {
    interface N { s: Sw; v: number; bid: Bid; root: Bid; cost: number; L: { p: Port; o: N; op: Port; cost: number; id: number; prio: number; oid: number; inc?: StpPort['inc'] }[]; free: Port[]; T: Tree }
    const all = new Map<string, N>(), pid = (p: Port, v: number) => { const pr = +(val(p.i.cfg, `spanning-tree vlan ${v} port-priority`) ?? val(p.i.cfg, 'spanning-tree port-priority') ?? 128); return { pr, id: pr * 4096 + p.num } }, cst = (p: Port, v: number) => +(val(p.i.cfg, `spanning-tree vlan ${v} cost`) ?? val(p.i.cfg, 'spanning-tree cost') ?? speedCost(p.mbps))
    for (const s of V.values()) for (const v of s.vl) { const bid = { p: prioOf(s.d, v) + v, mac: baseMac(s.d) }, T: Tree = { on: !has(s.d.misc, `no spanning-tree vlan ${v}`), bid, root: bid, cost: 0, rp: null, ports: new Map(), t: 0 }; s.trees.set(v, T); all.set(s.d.id + '|' + v, { s, v, bid, root: bid, cost: 0, L: [], free: [], T }) }
    const loose = new Map<string, string>(), find = (k: string): string => { const x = loose.get(k) ?? k; return x === k ? k : find(x) }, storms = new Set<string>()
    for (const n of all.values()) for (const p of n.s.ports) {
      if (!this.carries(n.s, p, n.v) || (p.voice === n.v && !p.trunk && p.acc !== n.v)) continue; const q = p.peer; if (!q) { n.free.push(p); continue }
      if (!n.T.on) { n.free.push(p); const vb = p.trunk && p.native !== n.v ? n.v : q.trunk ? q.native : q.acc, o = V.get(q.d.id)!.vl.has(vb) && this.carries(V.get(q.d.id)!, q, vb) ? all.get(q.d.id + '|' + vb) : undefined, a = n.s.d.id + '|' + n.v, b = q.d.id + '|' + vb; if (o && !o.T.on && (a < b || (a === b && p.num < q.num))) { const x = find(a), y = find(b); if (x === y) storms.add(x); else { if (storms.has(x)) storms.add(y); loose.set(x, y) } } continue }
      const plain = !p.trunk || p.native === n.v, ov = !plain ? (q.trunk ? n.v : -1) : q.trunk ? q.native : q.acc, o = ov > 0 && V.get(q.d.id)!.vl.has(ov) && this.carries(V.get(q.d.id)!, q, ov) ? all.get(q.d.id + '|' + ov) : undefined
      const inc: StpPort['inc'] = p.trunk && q.trunk && p.native !== q.native && (n.v === p.native || n.v === q.native) ? 'PVID_Inc' : !p.trunk && q.trunk && o?.T.on !== false ? 'TYPE_Inc' : undefined
      if (inc && !o) { n.L.push({ p, o: n, op: q, cost: 0, id: 0, prio: 128, oid: 0, inc }); continue }
      // switch bez STP BPDU iba prepošle, preto sa pre susedov správa ako kábel
      let to = o, tp = q; for (let k = 0; to && !to.T.on && k < 20; k++) { const nx: { o: N; q: Port }[] = []; for (const w of to.s.ports) if (w !== tp && w.peer && this.carries(to.s, w, to.v)) { const z = w.peer, zv = w.trunk && w.native !== to.v ? to.v : z.trunk ? z.native : z.acc, zo = all.get(z.d.id + '|' + zv); if (zo && this.carries(zo.s, z, zv)) nx.push({ o: zo, q: z }) } if (nx.length !== 1) to = undefined; else { to = nx[0].o; tp = nx[0].q } }
      if (!to || !to.T.on) { n.free.push(p); continue } if (tp === p) { n.free.push(p); continue }
      const a = pid(p, n.v), b = pid(tp, to.v); n.L.push({ p, o: to, op: tp, cost: cst(p, n.v), id: a.id, prio: a.pr, oid: b.id, inc })
    }
    // slučka vo VLAN, kde STP niekto vypol: broadcast sa v nej točí donekonečna
    if (storms.size) for (const [k, n] of all) if ([...storms].some(x => find(x) === find(k))) n.s.storm.add(n.v)
    const guard = (n: N, l: N['L'][number]) => val(l.p.i.cfg, 'spanning-tree guard') === 'root', seen = (n: N, l: N['L'][number]) => !l.inc && !guard(n, l) && !l.o.L.some(x => x.op === l.p && x.inc)
    const less = (a: [Bid, number, Bid, number, number], b: [Bid, number, Bid, number, number]) => cmpBid(a[0], b[0]) || a[1] - b[1] || cmpBid(a[2], b[2]) || a[3] - b[3] || a[4] - b[4], rp = new Map<N, N['L'][number]>()
    for (let k = 0, ch = true; ch && k < 200; k++) { ch = false; for (const n of all.values()) { if (!n.T.on) continue; let best: { l: N['L'][number]; x: [Bid, number, Bid, number, number] } | null = null; for (const l of n.L) if (seen(n, l) && l.o !== n) { const x: [Bid, number, Bid, number, number] = [l.o.root, l.o.cost + l.cost, l.o.bid, l.oid, l.id]; if (!best || less(x, best.x) < 0) best = { l, x } } const own = !best || cmpBid(n.bid, best.x[0]) <= 0, r = own ? n.bid : best!.x[0], c = own ? 0 : best!.x[1]; if (cmpBid(r, n.root) || c !== n.cost || (own ? rp.has(n) : rp.get(n) !== best!.l)) { ch = true; n.root = r; n.cost = c; if (own) rp.delete(n); else rp.set(n, best!.l) } } }
    for (const n of all.values()) {
      const T = n.T, d = n.s.d; T.root = n.root; T.cost = n.cost; T.rp = rp.get(n)?.p ?? null
      for (const p of n.free) { const a = pid(p, n.v); T.ports.set(p, { role: 'D', st: T.on ? this.state(d, n.v, p, 'D', p.pf, false) : 'FWD', cost: cst(p, n.v), id: a.id, prio: a.pr, edge: p.pf, dbr: n.bid, dcost: n.cost, dport: a.id }) }
      for (const l of n.L) {
        if (l.inc) { const a = pid(l.p, n.v); T.ports.set(l.p, { role: 'D', st: 'BLK', cost: cst(l.p, n.v), id: a.id, prio: a.pr, edge: false, inc: l.inc, dbr: n.bid, dcost: n.cost, dport: a.id }); continue }
        const mine: [Bid, number, Bid, number, number] = [n.root, n.cost, n.bid, l.id, 0], his: [Bid, number, Bid, number, number] = [l.o.root, l.o.cost, l.o.bid, l.oid, 0], des = less(mine, his) < 0 || rp.get(l.o)?.op === l.p, role: Role = rp.get(n) === l ? 'R' : des ? 'D' : l.o === n || l.o.s.d === d ? 'B' : 'A'
        const sup = guard(n, l) && role !== 'D', st = sup ? 'BLK' : this.state(d, n.v, l.p, role, false, rapid(d) && rapid(l.o.s.d) && l.p.full); T.ports.set(l.p, { role, st, cost: l.cost, id: l.id, prio: l.prio, edge: false, ...(sup ? { inc: 'ROOT_Inc' as const } : {}), dbr: role === 'D' ? n.bid : l.o.bid, dcost: role === 'D' ? n.cost : l.o.cost, dport: role === 'D' ? l.id : l.oid })
      }
    }
  }
  /** Stav portu z role a z času, ktorý uplynul od zmeny. PortFast a dohoda RSTP preskočia čakanie. */
  private state(d: Device, v: number, p: Port, r: Role, edge: boolean, quick: boolean): St {
    const M = d.stp ??= {}, k = `${v}|${p.i.name}`, now = this.net.s.t; let e = M[k]; if (!e) e = M[k] = { r, t: this.net.ready ? now : now - 60_000 }
    else if (e.r !== r) { const was = e.r === 'R' || e.r === 'D', is = r === 'R' || r === 'D'; if (!was && is) e.t = now + (rapid(d) || this.net.near.has(d.id) ? 0 : MAXAGE); e.r = r }
    if (r === 'A' || r === 'B') return 'BLK'; const x = now - e.t, w = edge ? 0 : quick ? 50 : -1; if (w >= 0) { if (x >= w) return 'FWD'; this.later(e.t + w); return 'BLK' }
    if (x >= 2 * FD) return 'FWD'; this.later(x < 0 ? e.t : x < FD ? e.t + FD : e.t + 2 * FD); return x < 0 ? 'BLK' : x < FD ? 'LIS' : 'LRN'
  }
  private later(t: number) { if (this.timer.has(t)) return; this.timer.add(t); this.net.at(Math.max(0, t - this.net.s.t) + .01, () => { this.timer.delete(t); this.net.refresh() }) }
  /** Po zmene: zabudne časovače neplatných portov, pri zmene topológie zmaže MAC adresy, uplatní BPDU Guard a kontrolu EtherChannel. Vráti true, keď niečo vypol. */
  settle(): boolean {
    let off = false; const net = this.net, kill = (d: Device, i: Iface, why: NonNullable<Iface['err']>, first: string) => { if (i.err) return; i.err = why; off = true; net.log(d, first); net.log(d, `%PM-4-ERR_DISABLE: ${why} error detected on ${shortIf(i.name)}, putting ${shortIf(i.name)} in err-disable state`) }
    for (const d of net.s.devs) if (d.kind === 'switch' && d.on) {
      const s = this.sw(d); for (const p of s.ports) if (p.peer && [...this.sw(p.peer.d).trees.values()].some(t => t.on)) { const g = val(p.i.cfg, 'spanning-tree bpduguard'); if (g === 'enable' || (g !== 'disable' && p.pf && has(d.misc, 'spanning-tree portfast bpduguard default'))) for (const m of p.mem) kill(d, m, 'bpduguard', `%SPANTREE-2-BLOCK_BPDUGUARD: Received BPDU on port ${shortIf(m.name)} with BPDU Guard enabled. Disabling port.`) }
      for (const c of s.chans) { const A = c.mem.filter(m => chan(m.i)!.mode === 'on' && m.f === 'P' && (() => { const q = net.peer(d, m.i)!; return q.d.kind === 'switch' && chan(q.i)?.mode !== 'on' })()); const mk = `${d.id}|${c.id}|mis`; if (A.length < 2) this.rate.delete(mk); else if (!this.rate.has(mk)) { this.rate.set(mk, { t: net.s.t, n: 0 }); this.later(net.s.t + 15_000) } else if (net.s.t - this.rate.get(mk)!.t >= 15_000) for (const m of A) kill(d, m.i, 'channel-misconfig', `%SPANTREE-2-CHNL_MISCFG: Detected loop due to etherchannel misconfiguration of ${shortIf(c.po.name)} ${shortIf(m.i.name)}`) }
      for (const v of s.storm) for (const p of s.ports) if (p.up && p.peer && this.carries(s, p, v) && val(p.i.cfg, 'storm-control broadcast level') && val(p.i.cfg, 'storm-control action') === 'shutdown') for (const m of p.mem) kill(d, m, 'storm-control', `%STORM_CONTROL-3-SHUTDOWN: A packet storm was detected on ${shortIf(m.name)}. The interface has been disabled.`)
      const live = new Set<string>(); for (const [v, t] of s.trees) for (const p of t.ports.keys()) live.add(`${v}|${p.i.name}`); for (const k of Object.keys(d.stp ?? {})) if (!live.has(k)) { delete d.stp![k] }
      for (const [v, t] of s.trees) { const k = `${d.id}|${v}`, now = [...t.ports].filter(([, x]) => !x.edge && x.st === 'FWD').map(([p]) => p.i.name).join(), was = this.fw.get(k); if (was !== undefined && was !== now) this.flush(d, v); this.fw.set(k, now); for (const [p, x] of t.ports) { const e = `${k}|${p.i.name}`, o = this.inc.get(e); if (x.inc !== o) { if (x.inc) { const o6 = `VLAN${String(v).padStart(4, '0')}`; if (x.inc === 'ROOT_Inc') net.log(d, `%SPANTREE-2-ROOTGUARD_BLOCK: Root guard blocking port ${p.i.name} on ${o6}.`); else if (x.inc === 'PVID_Inc') { net.log(d, `%CDP-4-NATIVE_VLAN_MISMATCH: Native VLAN mismatch discovered on ${p.i.name} (${p.native}), with ${p.peer!.d.host} ${p.peer!.i.name} (${p.peer!.native}).`); net.log(d, `%SPANTREE-2-BLOCK_PVID_LOCAL: Blocking ${p.i.name} on ${o6}. Inconsistent local vlan.`) } else net.log(d, `%SPANTREE-7-BLOCK_PORT_TYPE: Blocking ${p.i.name} on ${o6}. Inconsistent port type.`) } this.inc.set(e, x.inc) } } }
    }
    return off
  }
  private fw = new Map<string, string>(); private inc = new Map<string, StpPort['inc']>()
  /** Topology change: všetky switche vo VLAN sa MAC adresy naučia znova */
  private flush(d: Device, v: number) { const seen = new Set<string>(), go = (x: Device) => { if (seen.has(x.id)) return; seen.add(x.id); x.macs = x.macs.filter(m => (m.vlan ?? 1) !== v || this.sw(x).trees.get(v)?.ports.get(this.sw(x).by.get(m.port)!)?.edge); for (const p of this.sw(x).ports) if (p.peer && this.carries(this.sw(x), p, v)) go(p.peer.d) }; go(d) }

  // ---- preposielanie ----
  fwd(s: Sw, p: Port, v: number): St { return s.trees.get(v)?.ports.get(p)?.st ?? (this.carries(s, p, v) ? 'FWD' : 'BLK') }
  /** Je vo VLAN aspoň jeden port, ktorý prenáša dáta? Podľa toho je SVI hore alebo dole. */
  alive(d: Device, v: number) { const s = this.sw(d); return s.vl.has(v) && s.ports.some(p => this.carries(s, p, v) && this.fwd(s, p, v) === 'FWD') }
  /** Rámec prišiel na port. Vráti VLAN, v ktorej pokračuje, alebo null, ak ho switch zahodil. */
  ingress(d: Device, i: Iface, f: Frame): { s: Sw; p: Port; v: number; f: Frame } | null {
    const s = this.sw(d), p = s.by.get(i.name); if (!p?.up) return null; let v: number
    if (p.trunk) v = f.vlan ?? p.native; else if (f.vlan === undefined || f.vlan === p.acc) v = p.acc; else if (f.vlan === p.voice) v = p.voice; else return null
    if (!this.carries(s, p, v)) return null; const st = this.fwd(s, p, v); if (st === 'BLK' || st === 'LIS') return null
    if (f.vlan !== undefined) { const { vlan: _, ...x } = f; f = { ...x, len: f.len - 4 } }
    if (!this.secure(d, p, v, f) || !this.inspect(d, s, p, v, f)) return null; this.learn(d, v, f.src, p.i.name, s.storm.has(v)); return st === 'LRN' || (s.storm.has(v) && this.net.rnd() < .9) ? null : { s, p, v, f }
  }
  private learn(d: Device, v: number, mac: string, port: string, storm: boolean) { const e = d.macs.find(m => m.mac === mac && (m.vlan ?? 1) === v), t = this.net.s.t; if (!e) { d.macs.push({ mac, port, t, vlan: v }); return } if (e.port !== port && (storm || t - e.t < 100)) { const k = d.id + 'flap'; if (t - (this.rate.get(k)?.t ?? -1e9) > 15_000) { this.rate.set(k, { t, n: 0 }); this.net.log(d, `%SW_MATM-4-MACFLAP_NOTIF: Host ${macDot(mac)} in vlan ${v} is flapping between port ${shortIf(e.port)} and port ${shortIf(port)}`) } } e.port = port; e.t = t; e.vlan = v }
  /** Kam rámec pokračuje. Na trunku dostane značku, ak VLAN nie je native. */
  egress(s: Sw, v: number, f: Frame, from: Port | null): { i: Iface; f: Frame }[] {
    const d = s.d, multi = parseInt(f.dst.slice(0, 2), 16) & 1, hit = multi ? undefined : d.macs.find(m => m.mac === f.dst && (m.vlan ?? 1) === v), to = hit ? s.by.get(hit.port) : undefined, L = hit && to ? [to] : s.ports
    return L.filter(p => p !== from && this.carries(s, p, v) && this.fwd(s, p, v) === 'FWD' && !(p.voice === v && p.acc !== v && !p.trunk && !hit)).map(p => ({ i: this.member(p, f), f: (p.trunk && v !== p.native) || (!p.trunk && v !== p.acc) ? { ...f, vlan: v, len: f.len + 4 } : f }))
  }
  /** EtherChannel vyberá linku podľa adresy, jeden tok ide preto vždy jednou linkou. */
  member(p: Port, f: Frame) { return this.choose(p.d, p.mem.filter(m => this.net.link(p.d, m).up), f) }
  private choose(d: Device, L: Iface[], f: Frame) { if (L.length === 1) return L[0]; const how = val(d.misc, 'port-channel load-balance') ?? 'src-mac', n = (m: string) => parseInt(m.slice(-4), 16), k = how.includes('ip') && f.ip ? (how === 'src-ip' ? f.ip.src : how === 'dst-ip' ? f.ip.dst : f.ip.src ^ f.ip.dst) : how === 'dst-mac' ? n(f.dst) : how === 'src-dst-mac' ? n(f.src) ^ n(f.dst) : n(f.src); return L[(k >>> 0) % L.length] }

  // ---- ochrany ----
  private secure(d: Device, p: Port, v: number, f: Frame): boolean {
    const i = p.i; if (!secured(i) || pmode(i) !== 'access') return true; const st = secMacs(i), sec = i.sec ??= { macs: [], viol: 0 }; if (st.some(m => m.mac === f.src) || sec.macs.some(m => m.mac === f.src)) return true
    const other = this.sw(d).ports.some(q => q !== p && secured(q.i) && (secMacs(q.i).some(m => m.mac === f.src) || q.i.sec?.macs.some(m => m.mac === f.src)))
    if (!other && st.length + sec.macs.length < secMax(i)) { if (has(i.cfg, 'switchport port-security mac-address sticky')) i.cfg = sortCfg([...i.cfg, `switchport port-security mac-address sticky ${macDot(f.src)}`]); else sec.macs.push({ mac: f.src, vlan: v }); return true }
    const mode = secMode(i); sec.last = f.src; if (mode === 'protect') return false; sec.viol++; const say = `%PORT_SECURITY-2-PSECURE_VIOLATION: Security violation occurred, caused by MAC address ${macDot(f.src)} on port ${i.name}.`
    if (mode === 'restrict') { if (this.slow(d.id + i.name + 'ps', 5000)) this.net.log(d, say); return false } i.err = 'psecure-violation'; this.net.log(d, `%PM-4-ERR_DISABLE: psecure-violation error detected on ${shortIf(i.name)}, putting ${shortIf(i.name)} in err-disable state`); this.net.log(d, say); this.net.at(0, () => this.net.refresh()); return false
  }
  private slow(k: string, ms: number) { const e = this.rate.get(k), t = this.net.s.t; if (e && t - e.t < ms) return false; this.rate.set(k, { t, n: 0 }); return true }
  /** DHCP snooping a Dynamic ARP Inspection na nedôveryhodných portoch */
  private inspect(d: Device, s: Sw, p: Port, v: number, f: Frame): boolean {
    const m = f.ip?.udp?.dhcp, B = d.snoop ??= []
    if (m && snoopVlans(d).has(v)) {
      const trust = has(p.i.cfg, 'ip dhcp snooping trust'), srv = m.op === 'OFFER' || m.op === 'ACK' || m.op === 'NAK'
      if (!trust) { const lim = +(val(p.i.cfg, 'ip dhcp snooping limit rate') ?? 0); if (lim) { const k = d.id + p.i.name + 'rl', e = this.rate.get(k), t = this.net.s.t; if (!e || t - e.t > 1000) this.rate.set(k, { t, n: 1 }); else if (++e.n > lim) { p.i.err = 'dhcp-rate-limit'; this.net.log(d, `%PM-4-ERR_DISABLE: dhcp-rate-limit error detected on ${shortIf(p.i.name)}, putting ${shortIf(p.i.name)} in err-disable state`); this.net.at(0, () => this.net.refresh()); return false } }
        if (srv || m.gi) { if (this.slow(d.id + p.i.name + 'sn', 5000)) this.net.log(d, `%DHCP_SNOOPING-5-DHCP_SNOOPING_UNTRUSTED_PORT: DHCP_SNOOPING drop message on untrusted port, message type: DHCP${m.op}, MAC sa: ${macDot(f.src)}`); return false } if (m.mac !== f.src) return false }
      if (m.op === 'ACK') { const e = d.macs.find(x => x.mac === m.mac && (x.vlan ?? 1) === v), q = e && s.by.get(e.port); if (e && q && !has(q.i.cfg, 'ip dhcp snooping trust')) d.snoop = [...B.filter(x => !(x.mac === m.mac && x.vlan === v)), { mac: m.mac, ip: m.yi, vlan: v, port: q.i.name, t: this.net.s.t }] }
    }
    // RA Guard: Router Advertisement smie prísť iba z portu smerom k routeru
    if (f.ip6?.icmp?.type === 134 && has(p.i.cfg, 'ipv6 nd raguard')) { if (this.slow(d.id + p.i.name + 'ra', 10_000)) this.net.log(d, `%SISF-4-PAK_DROP: Message dropped A=${f.ip6.src.toUpperCase().match(/.{4}/g)!.join(':')} G=- V=${v} I=${shortIf(p.i.name)} P=NDP::RA Reason=Message unauthorized on port`); return false }
    // IP Source Guard: na porte prejde iba adresa, ktorú tam pridelil DHCP server
    if (f.ip && !m && has(p.i.cfg, 'ip verify source') && !B.some(x => x.ip === f.ip!.src && x.vlan === v && x.port === p.i.name)) return false
    if (f.arp && daiVlans(d).has(v) && !has(p.i.cfg, 'ip arp inspection trust') && f.arp.sip) { const a = f.arp; if (!B.some(x => x.mac === a.smac && x.ip === a.sip && x.vlan === v && x.port === p.i.name)) { if (this.slow(d.id + p.i.name + 'dai', 3000)) this.net.log(d, `%SW_DAI-4-DHCP_SNOOPING_DENY: 1 Invalid ARPs (${a.op === 1 ? 'Req' : 'Res'}) on ${shortIf(p.i.name)}, vlan ${v}.([${macDot(a.smac)}/${ipText(a.sip)}/${macDot(a.tmac)}/${ipText(a.tip)}])`); return false } }
    return true
  }

  /** Automatická obnova err-disabled portov po uplynutí intervalu */
  recover() { for (const d of this.net.s.devs) for (const i of d.ifs) if (i.err && (has(d.misc, 'errdisable recovery cause ' + i.err) || has(d.misc, 'errdisable recovery cause all'))) { const k = d.id + i.name + 'rec'; if (this.rate.has(k)) continue; this.rate.set(k, { t: 0, n: 0 }); this.net.at(1000 * +(val(d.misc, 'errdisable recovery interval') ?? 300), () => { this.rate.delete(k); if (!i.err) return; this.net.log(d, `%PM-4-ERR_RECOVER: Attempting to recover from ${i.err} err-disable state on ${shortIf(i.name)}`); delete i.err; if (i.sec) i.sec.macs = []; this.net.refresh() }) } }

  // ---- BPDU pre analyzátor ----
  /** Hello z každého designated portu. Posiela sa iba počas zachytávania, na výsledok STP nemá vplyv. */
  hello(send: (d: Device, i: Iface, f: Frame) => void) { for (const d of this.net.s.devs) if (d.kind === 'switch' && d.on) for (const [v, t] of this.sw(d).trees) if (t.on) for (const [p, x] of t.ports) if (x.role === 'D' && !x.inc && !(p.voice === v && p.acc !== v)) send(d, p.mem[0], { src: p.mem[0].mac, dst: p.trunk && v !== 1 ? '01000ccccccd' : '0180c2000000', type: 0, len: 64, ...(p.trunk && v !== p.native ? { vlan: v } : {}), bpdu: { ver: rapid(d) ? 2 : 0, vlan: v, root: t.root, cost: t.cost, br: t.bid, port: x.id, role: 'Designated' } }) }
}
const ipText = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
