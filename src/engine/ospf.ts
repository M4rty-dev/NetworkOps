import { inNet, mask, netOf, parseIp, str } from './ip'
import { ANY6, isLL, net6 } from './ip6'
import { has, isL3, val } from './l2'
import type { Net } from './net'
import type { Addr, Device, Iface, Lsa, OsNbr, OsRt, OspfMsg, OspfSt } from './types'
import { ll, on6, routes6 } from './v6'

type V = 2 | 3
/** Rozhranie, na ktorom OSPF beží, s hodnotami z konfigurácie */
export interface OsCfg { i: Iface; area: number; cost: number; hello: number; dead: number; pri: number; type: 'BROADCAST' | 'POINT_TO_POINT' | 'LOOPBACK'; passive: boolean }
const ALL = 0xe0000005, DRS = 0xe0000006, ALL6 = 'ff020000000000000000000000000005', RETR = 5000
export const OSMAC = { 5: '01005e000005', 6: '01005e000006', v5: '333300000005', v6: '333300000006' }
const head = (v: V) => v === 2 ? 'router ospf ' : 'ipv6 router ospf '
/** Proces OSPF z konfigurácie: číslo a riadky pod ním */
export const proc = (d: Pick<Device, 'misc'>, v: V): { pid: number; L: string[] } | null => { const x = d.misc.find(y => y.startsWith(head(v))); if (!x) return null; const [h, ...L] = x.split('|'); return { pid: +h.split(' ').at(-1)!, L } }
export const areaOf = (s: string) => /^\d+$/.test(s) ? +s : parseIp(s) ?? 0
const bwOf = (net: Net, d: Device, i: Iface) => +(val(i.cfg, 'bandwidth') ?? 0) || (i.name.startsWith('Tunnel') ? 100 : (i.name.startsWith('Port-channel') ? net.l2.bundle(d, i).reduce((s, m) => s + net.link(d, m).speed, 0) || 1000 : net.link(d, i).speed) * 1000)
/** Rozhrania patriace do procesu: cez network a wildcard masku alebo priamo na rozhraní */
export const osIfs = (net: Net, d: Device, v: V): OsCfg[] => {
  const p = proc(d, v); if (!p || !(d.kind === 'router' || isL3(d)) || (v === 3 && !routes6(d))) return []; const ref = +(val(p.L, 'auto-cost reference-bandwidth') ?? 100), pre = v === 2 ? 'ip ospf' : 'ipv6 ospf', nets = p.L.flatMap(x => { const m = /^network (\S+) (\S+) area (\S+)$/.exec(x); return m ? [{ a: parseIp(m[1])!, w: parseIp(m[2])!, ar: areaOf(m[3]) }] : [] }).sort((a, b) => a.w - b.w), all = has(p.L, 'passive-interface default')
  return d.ifs.flatMap(i => {
    if (!i.l3 || (v === 2 ? !i.ip[0] : !on6(i))) return []; const own = /^(\d+) area (\S+)$/.exec(i.cfg.find(x => new RegExp(`^${pre} \\d+ area `).test(x))?.slice(pre.length + 1) ?? ''), n = v === 2 ? nets.find(x => ((i.ip[0].a & ~x.w) >>> 0) === ((x.a & ~x.w) >>> 0)) : undefined, area = own && +own[1] === p.pid ? areaOf(own[2]) : n?.ar; if (area === undefined) return []
    const lo = i.name.startsWith('Loopback'), nt = val(i.cfg, `${pre} network`), hello = +(val(i.cfg, `${pre} hello-interval`) ?? 10), type = nt === 'point-to-point' || (i.name.startsWith('Tunnel') && nt !== 'broadcast') ? 'POINT_TO_POINT' as const : lo ? 'LOOPBACK' as const : 'BROADCAST' as const
    return [{ i, area, hello, type, dead: +(val(i.cfg, `${pre} dead-interval`) ?? hello * 4), pri: +(val(i.cfg, `${pre} priority`) ?? 1), cost: +(val(i.cfg, `${pre} cost`) ?? 0) || (lo ? 1 : Math.min(65535, Math.max(1, Math.floor(ref * 1000 / bwOf(net, d, i))))), passive: lo || has(p.L, `passive-interface ${i.name}`) || (all && !has(p.L, `no passive-interface ${i.name}`)) }]
  })
}
/** Router ID: nastavené, inak najvyššia adresa loopbacku, inak najvyššia adresa zapnutého rozhrania */
export const pickRid = (net: Net, d: Device, v: V): number => { const own = parseIp(val(proc(d, v)?.L ?? [], 'router-id') ?? ''); if (own !== null) return own; const up = d.ifs.filter(i => i.l3 && i.ip[0] && net.link(d, i).up), lo = up.filter(i => i.name.startsWith('Loopback')), L = (lo.length ? lo : up).map(i => i.ip[0].a); return L.length ? Math.max(...L) : 0 }
const key = (l: Pick<Lsa, 'k' | 'id' | 'adv'>) => `${l.k}|${l.id}|${l.adv}`

/**
 * OSPFv2 a OSPFv3 s jednou oblasťou. Susedia sa nájdu cez Hello, vymenia si databázu cez DBD, LSR, LSU a LSAck
 * a každý router si z nej sám spočíta najkratšie cesty. Každý router vie iba to, čo mu prišlo v paketoch.
 */
export class Ospf {
  private run = new Set<string>(); private spf = new Set<string>(); private last = new Map<string, string>()
  constructor(private net: Net) { net.at(0, () => this.sync()) }
  st(d: Device, v: V): OspfSt | undefined { return d.ospf?.[v === 2 ? 'v2' : 'v3'] }
  /** Je rámec na skupinovú adresu OSPF určený tomuto rozhraniu? */
  mac(d: Device, i: Iface, m: string) { return (m === OSMAC[5] || m === OSMAC[6]) ? !!this.st(d, 2)?.ifs[i.name] : (m === OSMAC.v5 || m === OSMAC.v6) ? !!this.st(d, 3)?.ifs[i.name] : false }
  private me(d: Device, v: V, i: Iface) { return v === 2 ? i.ip[0]?.a ?? 0 : this.st(d, 3)!.rid }
  private log(d: Device, v: V, m: string) { this.net.log(d, m.replace('%OSPF-', v === 2 ? '%OSPF-' : '%OSPFv3-').replace('Process ', v === 2 ? 'Process ' : 'Process OSPFv3-').replace(/(OSPFv3-\d+),/, '$1-IPv6,')) }

  /** Po zmene konfigurácie alebo linky: spustí a zastaví rozhrania, obnoví vlastné LSA. */
  sync() { for (const d of this.net.s.devs) if (d.ospf || d.misc.some(x => x.startsWith('router ospf ') || x.startsWith('ipv6 router ospf '))) for (const v of [2, 3] as const) this.one(d, v) }
  private one(d: Device, v: V) {
    const p = proc(d, v), slot = v === 2 ? 'v2' as const : 'v3' as const; if (!p || !d.on) { if (d.ospf?.[slot]) { delete d.ospf[slot]; this.net.touched() } return }
    const o = d.ospf ??= {}; let s = o[slot]; if (!s || s.pid !== p.pid) { s = o[slot] = { pid: p.pid, rid: 0, ifs: {}, nb: [], db: [], rt: [] } }
    if (!s.rid) { s.rid = pickRid(this.net, d, v); if (!s.rid) { const k = d.id + v + 'nr'; if (!this.last.has(k)) { this.last.set(k, '1'); this.net.log(d, v === 2 ? `%OSPF-4-NORTRID: OSPF process ${p.pid} failed to allocate unique router-id and cannot start` : `%OSPFv3-4-NORTRID: Process OSPFv3-${p.pid}-IPv6 could not pick a router-id, please configure manually`) } return } }
    const C = osIfs(this.net, d, v), now = this.net.s.t
    for (const n of Object.keys(s.ifs)) if (!C.some(c => c.i.name === n && this.net.link(d, c.i).up)) { delete s.ifs[n]; for (const x of s.nb.filter(x => x.ifn === n)) this.kill(d, v, x, C.some(c => c.i.name === n) ? 'Interface down or detached' : 'Interface down or detached') }
    for (const c of C) {
      if (!this.net.link(d, c.i).up) continue; const k = [c.area, c.type, c.passive, c.hello, c.dead, v === 2 ? `${c.i.ip[0].a}/${c.i.ip[0].p}` : ''].join('|'), x = s.ifs[c.i.name]; if (x && x.k === k) continue
      if (x) for (const n of s.nb.filter(n => n.ifn === c.i.name)) this.kill(d, v, n, 'Interface down or detached')
      s.ifs[c.i.name] = { st: c.type === 'LOOPBACK' ? 'LOOP' : c.type === 'POINT_TO_POINT' ? 'P2P' : c.passive ? 'DR' : 'WAIT', dr: c.passive && c.type === 'BROADCAST' ? this.me(d, v, c.i) : 0, bdr: 0, t: now, hi: -1e9, k }
    }
    this.origin(d, v); this.loop(d, v)
  }
  private loop(d: Device, v: V) { const k = d.id + v; if (this.run.has(k)) return; this.run.add(k); this.calc(d, v); const f = () => { if (!this.net.s.devs.includes(d) || !this.st(d, v)) { this.run.delete(k); return } if (d.on) this.tick(d, v); this.net.at(1000, f) }; this.net.at(100 + (parseInt(d.ifs[0].mac.slice(-3), 16) * 7) % 800, f) }
  private tick(d: Device, v: V) {
    const s = this.st(d, v)!, now = this.net.s.t; if (!s.rid) { this.one(d, v); return } const C = osIfs(this.net, d, v)
    // zrušené LSA sa ešte minútu pamätá, aby ho starší záznam od suseda neoživil
    if (s.db.some(l => l.x && now - l.t > 60_000)) s.db = s.db.filter(l => !l.x || now - l.t <= 60_000)
    for (const n of [...s.nb]) if (now - n.t > n.dead * 1000) this.kill(d, v, n, 'Dead timer expired')
    for (const c of C) {
      const x = s.ifs[c.i.name]; if (!x || c.passive || x.st === 'LOOP') continue
      if (x.st === 'WAIT' && now - x.t >= c.dead * 1000) this.elect(d, v, c); if (now - x.hi >= c.hello * 1000) { x.hi = now; this.hello(d, v, c) }
      for (const n of s.nb) if (n.ifn === c.i.name && now - n.rt >= RETR) this.retry(d, v, c, n)
    }
  }
  /** clear ip ospf process */
  reset(d: Device, v: V) { const s = this.st(d, v); if (!s) return; for (const n of [...s.nb]) this.kill(d, v, n, 'Process 1 cleared'.replace('Process 1 cleared', 'Interface down or detached')); s.rid = pickRid(this.net, d, v); s.ifs = {}; s.db = []; s.rt = []; this.last.delete(d.id + v + 'nr'); this.one(d, v) }

  // ---- susedia ----
  private kill(d: Device, v: V, n: OsNbr, why: string) { const s = this.st(d, v); if (!s) return; const was = n.st; s.nb = s.nb.filter(x => x !== n); if (was !== 'INIT') this.log(d, v, `%OSPF-5-ADJCHG: Process ${s.pid}, Nbr ${str(n.rid)} on ${n.ifn} from ${was} to DOWN, Neighbor Down: ${why}`); const c = osIfs(this.net, d, v).find(c => c.i.name === n.ifn), x = s.ifs[n.ifn]; if (c && x && c.type === 'BROADCAST' && x.st !== 'WAIT') this.elect(d, v, c); this.origin(d, v) }
  private tx(d: Device, v: V, i: Iface, m: OspfMsg, to?: Addr, drs = false) {
    const len = 24 + (m.lsa ? m.lsa.length * 48 : m.h ? m.h.length * 20 + 8 : m.keys ? m.keys.length * 12 : 24)
    if (v === 3) { const src = ll(i)?.a; if (src) this.net.v6.send(d, { src, dst: (to as string) ?? (drs ? ALL6.slice(0, -1) + '6' : ALL6), hl: 1, nh: 89, len, ospf: m }, i.name); return }
    if (to !== undefined) this.net.sendVia(d, i, to as number, { src: i.ip[0].a, dst: to as number, ttl: 1, proto: 89, df: false, len: len + 20, ospf: m }); else this.net.multi(d, i, drs ? OSMAC[6] : OSMAC[5], { src: i.ip[0].a, dst: drs ? DRS : ALL, ttl: 1, proto: 89, df: false, len: len + 20, ospf: m })
  }
  private base(d: Device, v: V, c: OsCfg, ty: OspfMsg['ty']): OspfMsg { return { v, ty, rid: this.st(d, v)!.rid, area: c.area } }
  private hello(d: Device, v: V, c: OsCfg) { const s = this.st(d, v)!, x = s.ifs[c.i.name]; this.tx(d, v, c.i, { ...this.base(d, v, c, 'hello'), hello: c.hello, dead: c.dead, pri: c.pri, dr: x.dr, bdr: x.bdr, ...(v === 2 ? { mask: mask(c.i.ip[0].p) } : {}), nbrs: s.nb.filter(n => n.ifn === c.i.name).map(n => n.rid) }) }
  input(d: Device, i: Iface, src: Addr, m: OspfMsg) {
    const v = m.v, s = this.st(d, v); if (!s?.rid || !d.on) return; const c = osIfs(this.net, d, v).find(c => c.i === i), x = s.ifs[i.name]; if (!c || !x || c.passive) return; const once = (t: string, g: string) => { const k = `${d.id}${v}${i.name}${t}`, l = this.last.get(k); if (l && this.net.s.t - +l < 60_000) return; this.last.set(k, String(this.net.s.t)); this.log(d, v, g) }
    if (m.area !== c.area) { once('area', `%OSPF-4-ERRRCV: Received invalid packet: mismatched area ID, from ${c.area ? 'area ' + m.area : 'backbone area must be virtual-link but not found'} from ${typeof src === 'number' ? str(src) : 'neighbor'}, ${i.name}`); return }
    if (m.rid === s.rid) { once('dup', `%OSPF-4-DUP_RTRID_NBR: OSPF detected duplicate router-id ${str(m.rid)} from ${typeof src === 'number' ? str(src) : 'neighbor'} on interface ${i.name}`); return }
    let n = s.nb.find(y => y.ifn === i.name && y.rid === m.rid); const now = this.net.s.t
    if (m.ty === 'hello') {
      if (m.hello !== c.hello || m.dead !== c.dead || (v === 2 && c.type === 'BROADCAST' && m.mask !== mask(i.ip[0].p)) || (v === 2 && !inNet(src as number, i.ip[0].a, i.ip[0].p))) return
      if (!n) { n = { rid: m.rid, ip: src, ifn: i.name, st: 'INIT', pri: m.pri!, dr: 0, bdr: 0, t: now, rt: now, need: [], un: [], dead: c.dead }; s.nb.push(n) } const chg = n.dr !== m.dr || n.bdr !== m.bdr || n.pri !== m.pri; n.t = now; n.ip = src; n.dr = m.dr!; n.bdr = m.bdr!; n.pri = m.pri!
      const id = v === 2 ? src as number : m.rid; if (!m.nbrs!.includes(s.rid)) { if (n.st !== 'INIT') { const w = n.st; n.st = 'INIT'; n.need = []; n.un = []; this.log(d, v, `%OSPF-5-ADJCHG: Process ${s.pid}, Nbr ${str(n.rid)} on ${i.name} from ${w} to INIT, 1-Way`); if (c.type === 'BROADCAST' && x.st !== 'WAIT') this.elect(d, v, c); this.origin(d, v) } if (now - x.hi > 500) { x.hi = now; this.hello(d, v, c) } return }
      const fresh = n.st === 'INIT'; if (fresh) n.st = '2WAY'
      if (c.type === 'BROADCAST') { if (x.st === 'WAIT') { if (m.bdr === id || (m.dr === id && !m.bdr)) this.elect(d, v, c) } else if (fresh || chg) this.elect(d, v, c) }
      this.adj(d, v, c, n); return
    }
    // DBD od suseda, ktorý nás už pozná, znamená obojsmernú komunikáciu (RFC 2328, 10.6)
    if (n?.st === 'INIT' && m.ty === 'dbd') { n.st = '2WAY'; if (c.type === 'BROADCAST' && x.st !== 'WAIT') this.elect(d, v, c); this.adj(d, v, c, n) }
    if (!n || n.st === 'INIT' || n.st === '2WAY') return
    if (m.ty === 'dbd') {
      if (m.mtu! > i.mtu) return // sused má väčšie MTU, DBD sa zahodí a susedstvo zostane v ExStart
      if (m.init) { if (n.st === 'EXSTART') n.st = 'EXCHANGE'; else if (n.st === 'FULL' && !n.un.length) { this.dbd(d, v, c, n); return } this.dbd(d, v, c, n); return }
      if (n.st === 'FULL') return; if (n.st === 'EXSTART') { n.st = 'EXCHANGE'; this.dbd(d, v, c, n) }
      n.need = m.h!.filter(([k, q]) => { const l = s.db.find(y => key(y) === k); return !l || l.seq < q }).map(y => y[0]); n.rt = now; if (n.need.length) { n.st = 'LOADING'; this.tx(d, v, i, { ...this.base(d, v, c, 'lsr'), keys: n.need }, n.ip) } else this.full(d, v, c, n); return
    }
    if (m.ty === 'lsr') { const L = m.keys!.flatMap(k => s.db.filter(l => key(l) === k)); if (L.length) this.tx(d, v, i, { ...this.base(d, v, c, 'lsu'), lsa: L }, n.ip); return }
    if (m.ty === 'ack') { n.un = n.un.filter(k => { const a = m.h!.find(y => y[0] === k), l = s.db.find(y => key(y) === k); return !a || !l || a[1] < l.seq }); return }
    if (m.ty === 'lsu') {
      const ack: [string, number][] = []; let ch = false
      for (const l of m.lsa!) {
        const k = key(l), o = s.db.find(y => key(y) === k); n.need = n.need.filter(y => y !== k); if (o && l.seq === o.seq) { n.un = n.un.filter(y => y !== k); ack.push([k, l.seq]); continue } if (o && l.seq < o.seq) { this.tx(d, v, i, { ...this.base(d, v, c, 'lsu'), lsa: [o] }, n.ip); continue }
        ack.push([k, l.seq]); if (l.adv === s.rid) { const own = this.make(d, v).find(y => key(y) === k); const nl: Lsa = own ? { ...own, seq: l.seq + 1, t: now } : { ...l, x: true, seq: l.seq + 1, t: now }; s.db = [...s.db.filter(y => key(y) !== k), nl]; this.flood(d, v, [nl]); ch = true; continue }
        const nl = { ...l, t: now }; s.db = [...s.db.filter(y => key(y) !== k), nl]; this.flood(d, v, [nl], i.name, n.rid); ch = true
      }
      if (ack.length) this.tx(d, v, i, { ...this.base(d, v, c, 'ack'), h: ack }, n.ip); if (n.st === 'LOADING' && !n.need.length) this.full(d, v, c, n); if (ch) this.calc(d, v)
    }
  }
  /** Má byť so susedom úplné susedstvo? Na zdieľanej sieti iba s DR a BDR. */
  private want(d: Device, v: V, c: OsCfg, n: OsNbr) { if (c.type === 'POINT_TO_POINT') return true; const x = this.st(d, v)!.ifs[c.i.name], id = v === 2 ? n.ip as number : n.rid; return x.st !== 'WAIT' && (x.st === 'DR' || x.st === 'BDR' || x.dr === id || x.bdr === id) }
  private adj(d: Device, v: V, c: OsCfg, n: OsNbr) { if (n.st === '2WAY') { if (this.want(d, v, c, n)) { n.st = 'EXSTART'; n.rt = this.net.s.t; this.first(d, v, c, n) } } else if (n.st !== 'INIT' && !this.want(d, v, c, n)) { n.st = '2WAY'; n.need = []; n.un = []; this.origin(d, v) } }
  private first(d: Device, v: V, c: OsCfg, n: OsNbr) { this.tx(d, v, c.i, { ...this.base(d, v, c, 'dbd'), mtu: c.i.mtu, init: true }, n.ip) }
  private dbd(d: Device, v: V, c: OsCfg, n: OsNbr) { this.tx(d, v, c.i, { ...this.base(d, v, c, 'dbd'), mtu: c.i.mtu, h: this.st(d, v)!.db.map(l => [key(l), l.seq]) }, n.ip) }
  private retry(d: Device, v: V, c: OsCfg, n: OsNbr) { n.rt = this.net.s.t; const s = this.st(d, v)!; if (n.st === 'EXSTART') this.first(d, v, c, n); else if (n.st === 'EXCHANGE') { this.first(d, v, c, n); this.dbd(d, v, c, n) } else if (n.st === 'LOADING') this.tx(d, v, c.i, { ...this.base(d, v, c, 'lsr'), keys: n.need }, n.ip); else if (n.st === 'FULL' && n.un.length) { const L = s.db.filter(l => n.un.includes(key(l))); n.un = L.map(key); if (L.length) this.tx(d, v, c.i, { ...this.base(d, v, c, 'lsu'), lsa: L }, n.ip) } }
  private full(d: Device, v: V, c: OsCfg, n: OsNbr) { if (n.st === 'FULL') return; const s = this.st(d, v)!; n.st = 'FULL'; n.need = []; this.log(d, v, `%OSPF-5-ADJCHG: Process ${s.pid}, Nbr ${str(n.rid)} on ${c.i.name} from LOADING to FULL, Loading Done`); this.origin(d, v); this.calc(d, v) }
  /** Voľba DR a BDR. Kto už DR je, ten ním zostane, aj keď príde router s vyššou prioritou. */
  private elect(d: Device, v: V, c: OsCfg) {
    const s = this.st(d, v)!, x = s.ifs[c.i.name], my = this.me(d, v, c.i); let dr = x.dr, bdr = x.bdr
    for (let k = 0; k < 2; k++) {
      const L = [...(c.pri ? [{ id: my, rid: s.rid, pri: c.pri, dr, bdr }] : []), ...s.nb.filter(n => n.ifn === c.i.name && n.st !== 'INIT' && n.pri > 0).map(n => ({ id: v === 2 ? n.ip as number : n.rid, rid: n.rid, pri: n.pri, dr: n.dr, bdr: n.bdr }))], best = (A: typeof L) => A.reduce<typeof L[number] | null>((b, y) => !b || y.pri > b.pri || (y.pri === b.pri && y.rid > b.rid) ? y : b, null)
      const B = L.filter(y => y.dr !== y.id), b = best(B.filter(y => y.bdr === y.id)) ?? best(B), a = best(L.filter(y => y.dr === y.id)) ?? b, was = [dr === my, bdr === my].join(); bdr = b?.id ?? 0; dr = a?.id ?? 0
      // druhé kolo treba iba vtedy, keď sa zmenila vlastná rola (RFC 2328, 9.4 krok 4)
      if ([dr === my, bdr === my].join() === was) break
    }
    if (bdr === dr) bdr = 0; const st = dr === my ? 'DR' as const : bdr === my ? 'BDR' as const : 'DROTHER' as const, ch = x.dr !== dr || x.bdr !== bdr || x.st !== st; x.dr = dr; x.bdr = bdr; x.st = st
    if (ch) { x.hi = this.net.s.t; this.hello(d, v, c); for (const n of s.nb) if (n.ifn === c.i.name) this.adj(d, v, c, n); this.origin(d, v) }
  }

  // ---- databáza ----
  /** Vlastné LSA podľa aktuálneho stavu */
  private make(d: Device, v: V): Lsa[] {
    const s = this.st(d, v)!, C = osIfs(this.net, d, v), p = proc(d, v)!, L: Lsa[] = [], links: NonNullable<Lsa['links']> = [], b = { adv: s.rid, seq: 0, t: this.net.s.t }
    const pfx = (c: OsCfg): { n: Addr; p: number }[] => v === 2 ? [{ n: c.type === 'LOOPBACK' ? c.i.ip[0].a : netOf(c.i.ip[0].a, c.i.ip[0].p), p: c.type === 'LOOPBACK' ? 32 : c.i.ip[0].p }] : c.i.ip6.filter(a => !isLL(a.a) && !a.dup).map(a => ({ n: c.type === 'LOOPBACK' ? a.a : net6(a.a, a.p), p: c.type === 'LOOPBACK' ? 128 : a.p }))
    for (const c of C) {
      const x = s.ifs[c.i.name]; if (!x) continue; const F = s.nb.filter(n => n.ifn === c.i.name && n.st === 'FULL'), my = this.me(d, v, c.i), stub = () => pfx(c).forEach(q => links.push({ t: 's', id: 0, d: 0, m: c.type === 'LOOPBACK' ? 1 : c.cost, n: q.n, p: q.p }))
      if (c.type === 'POINT_TO_POINT') { for (const n of F) links.push({ t: 'p', id: n.rid, d: my, m: c.cost }); stub() }
      else if (c.type === 'BROADCAST' && F.length && x.dr && (x.st === 'DR' || F.some(n => (v === 2 ? n.ip : n.rid) === x.dr))) { const id = this.netId(d, v, c.i, x.dr); links.push({ t: 't', id, d: my, m: c.cost }); if (v === 3) pfx(c).forEach(q => links.push({ t: 's', id: 0, d: 0, m: c.cost, n: q.n, p: q.p })); if (x.st === 'DR') L.push({ ...b, k: 'N', id, rt: [s.rid, ...F.map(n => n.rid)], ...(v === 2 ? { n: netOf(c.i.ip[0].a, c.i.ip[0].p), p: c.i.ip[0].p } : {}) }) } else stub()
    }
    const def = val(p.L, 'default-information originate'), ext: Lsa[] = [], out = (n: Addr, q: number, m: number) => ext.push({ ...b, k: 'E', id: typeof n === 'number' ? n : parseInt(n.slice(8, 16), 16), n, p: q, m }); if (def !== undefined) { const has0 = def.includes('always') || (v === 2 ? this.net.rib(d).some(r => r.p === 0 && r.src !== 'O') : this.net.v6.rib(d).some(r => r.p === 0 && r.src !== 'O')); if (has0) out(v === 2 ? 0 : ANY6, 0, 1) }
    const R = v === 2 ? this.net.rib(d) : this.net.v6.rib(d); for (const src of [['S', 'static'], ['C', 'connected']] as const) if (p.L.some(x => x === `redistribute ${src[1]} subnets` || x === `redistribute ${src[1]}`)) for (const r of R) if (r.src === src[0] && r.p > 0 && !C.some(c => c.i.name === r.out && src[0] === 'C')) out(r.n as Addr, r.p, 20)
    L.unshift({ ...b, k: 'R', id: s.rid, links, ...(ext.length ? { asbr: true as const } : {}) }); return [...L, ...ext]
  }
  /** Číslo siete s DR: pri v2 adresa DR, pri v3 Router ID DR spolu s číslom jeho rozhrania */
  private netId(d: Device, v: V, i: Iface, dr: number) { if (v === 2) return dr; const s = this.st(d, 3)!; if (dr === s.rid) return (dr ^ (d.ifs.indexOf(i) + 1) * 65537) >>> 0; const n = s.nb.find(n => n.ifn === i.name && n.rid === dr), p = this.net.s.devs.find(x => x.ospf?.v3?.rid === dr && x.ifs.some(y => y.ip6.some(a => a.a === n?.ip))), j = p?.ifs.findIndex(y => y.ip6.some(a => a.a === n?.ip)) ?? 0; return (dr ^ (j + 1) * 65537) >>> 0 }
  private origin(d: Device, v: V) {
    const s = this.st(d, v); if (!s?.rid) return; const W = this.make(d, v), mine = s.db.filter(l => l.adv === s.rid), body = (l: Lsa) => JSON.stringify({ ...l, seq: 0, t: 0 }), out: Lsa[] = []
    for (const w of W) { const o = mine.find(l => key(l) === key(w)); if (o && !o.x && body(o) === body(w)) continue; const n = { ...w, seq: (o?.seq ?? 0x80000000) + 1 }; s.db = [...s.db.filter(l => l !== o), n]; out.push(n) }
    for (const o of mine) if (!o.x && !W.some(w => key(w) === key(o))) { const x: Lsa = { ...o, x: true, seq: o.seq + 1, t: this.net.s.t }; s.db = [...s.db.filter(l => l !== o), x]; out.push(x) } if (out.length) { this.flood(d, v, out); this.calc(d, v) }
  }
  private flood(d: Device, v: V, L: Lsa[], from?: string, rid?: number) {
    const s = this.st(d, v)!; for (const c of osIfs(this.net, d, v)) { const x = s.ifs[c.i.name]; if (!x || c.passive) continue; if (c.i.name === from && x.st !== 'DR') continue; const N = s.nb.filter(n => n.ifn === c.i.name && ['EXCHANGE', 'LOADING', 'FULL'].includes(n.st) && !(c.i.name === from && n.rid === rid)); if (!N.length) continue; for (const n of N) { n.un = [...new Set([...n.un, ...L.map(key)])]; n.rt = this.net.s.t } this.tx(d, v, c.i, { ...this.base(d, v, c, 'lsu'), lsa: L }, undefined, x.st === 'DROTHER') }
  }

  // ---- výpočet ciest ----
  private calc(d: Device, v: V) { const k = d.id + v; if (this.spf.has(k)) return; this.spf.add(k); this.net.at(50, () => { this.spf.delete(k); const s = this.st(d, v); if (!s || !this.net.s.devs.includes(d)) return; const old = new Map(s.rt.map(r => [`${r.n}/${r.p}/${r.cost}/${JSON.stringify(r.nh)}`, r.t])), R = this.tree(d, v); s.rt = R.map(r => ({ ...r, t: old.get(`${r.n}/${r.p}/${r.cost}/${JSON.stringify(r.nh)}`) ?? this.net.s.t })); this.net.touched() }) }
  /** Dijkstrov algoritmus nad databázou. Spojenie platí, iba keď ho uvádzajú obe strany. */
  private tree(d: Device, v: V): OsRt[] {
    const s = this.st(d, v)!, R = new Map<number, Lsa>(), N = new Map<number, Lsa>(); for (const l of s.db) if (l.x) continue; else if (l.k === 'R') R.set(l.adv, l); else if (l.k === 'N') N.set(l.id, l); const C = osIfs(this.net, d, v)
    type H = { ifn: string; via?: Addr }; const D = new Map<string, { c: number; nh: H[]; done: boolean }>(), uniq = (L: H[]) => L.filter((x, k) => L.findIndex(y => y.ifn === x.ifn && y.via === x.via) === k), root = 'R' + s.rid; D.set(root, { c: 0, nh: [], done: false })
    for (;;) {
      let k: string | null = null; for (const [q, x] of D) if (!x.done && (k === null || x.c < D.get(k)!.c || (x.c === D.get(k)!.c && q[0] === 'N' && k[0] === 'R'))) k = q; if (k === null) break; const x = D.get(k)!; x.done = true; const id = +k.slice(1)
      const go = (q: string, c: number, nh: H[]) => { const o = D.get(q); if (!o || c < o.c) D.set(q, { c, nh: uniq(nh), done: false }); else if (c === o.c && !o.done) o.nh = uniq([...o.nh, ...nh]) }
      if (k[0] === 'R') { for (const l of R.get(id)?.links ?? []) { if (l.t === 'p' && R.get(l.id)?.links!.some(y => y.t === 'p' && y.id === id)) { const n = k === root ? s.nb.filter(n => n.rid === l.id && n.st === 'FULL' && C.some(c => c.i.name === n.ifn && this.me(d, v, c.i) === l.d && c.type === 'POINT_TO_POINT')) : []; go('R' + l.id, x.c + l.m, k === root ? n.map(n => ({ ifn: n.ifn, via: n.ip })) : x.nh) } else if (l.t === 't' && N.get(l.id)?.rt!.includes(id)) { const c = k === root && C.find(c => s.ifs[c.i.name]?.dr && this.netId(d, v, c.i, s.ifs[c.i.name].dr) === l.id); go('N' + l.id, x.c + l.m, k === root ? c ? [{ ifn: c.i.name }] : [] : x.nh) } } }
      else for (const r of N.get(id)!.rt!) { const l = R.get(r)?.links!.find(y => y.t === 't' && y.id === id); if (l && r !== s.rid) go('R' + r, x.c, x.nh.map(h => h.via === undefined ? { ifn: h.ifn, via: v === 2 ? l.d : s.nb.find(n => n.ifn === h.ifn && n.rid === r)?.ip } : h).filter(h => h.via !== undefined)) }
    }
    const out: OsRt[] = [], add = (n: Addr, p: number, cost: number, nh: H[], from: number, ext?: true, fwd = 0) => { if (!nh.length) return; const o = out.find(r => r.n === n && r.p === p); if (!o) out.push({ n, p, cost, nh, t: 0, from, ...(ext ? { ext } : {}), ...(ext ? { fwd } : {}) } as OsRt); else if (!ext && !o.ext && cost < o.cost) { o.cost = cost; o.nh = nh; o.from = from } else if (!!ext === !!o.ext && cost === o.cost) { const f = (o as OsRt & { fwd?: number }).fwd ?? 0; if (ext && fwd < f) { o.nh = nh; (o as OsRt & { fwd?: number }).fwd = fwd; o.from = from } else if (!ext || fwd === f) o.nh = uniq([...o.nh, ...nh]) } else if (ext && o.ext && cost < o.cost) { o.cost = cost; o.nh = nh; o.from = from } }
    for (const [k, x] of D) if (k[0] === 'N') { const l = N.get(+k.slice(1))!; if (l.n !== undefined) add(l.n, l.p!, x.c, x.nh.filter(h => h.via !== undefined), l.adv) } else if (k !== root) for (const l of R.get(+k.slice(1))?.links ?? []) if (l.t === 's') add(l.n!, l.p!, x.c + l.m, x.nh, +k.slice(1))
    for (const l of s.db) if (!l.x && l.k === 'E' && l.adv !== s.rid) { const x = D.get('R' + l.adv); if (x && !(l.p === 0 && this.make(d, v).some(m => m.k === 'E' && m.p === 0))) add(l.n!, l.p!, l.m!, x.nh, l.adv, true, x.c) } return out
  }
}
