import { BCAST, inNet, ip as IP, netOf, parseIp, str } from './ip'
import { ip6, parse6, str6, type Addr } from './ip6'
import { defaultServices, Services } from './services'
import { Tcp } from './tcp'
import type { Arp, Cable, Captured, Counters, DevCfg, Device, End, Frame, Hop, Icmp, Iface, Ip, Kind, LinkInfo, NetState, RibRoute, Tcp as Seg, Udp } from './types'
import { on6, V6 } from './v6'

export const zero = (): Counters => ({ inP: 0, inB: 0, outP: 0, outB: 0, bc: 0, crc: 0, runts: 0, giants: 0, inErr: 0, coll: 0, late: 0, outErr: 0 })
const LONG: [RegExp, string, string][] = [[/^GigabitEthernet/, 'Gi', 'Gig '], [/^FastEthernet/, 'Fa', 'Fas '], [/^Vlan/, 'Vl', 'Vlan '], [/^Loopback/, 'Lo', 'Loop ']]
export const shortIf = (n: string) => { for (const [r, s] of LONG) if (r.test(n)) return n.replace(r, s); return n }
export const cdpIf = (n: string) => { for (const [r, , s] of LONG) if (r.test(n)) return n.replace(r, s); return n }
export const isIos = (d: Device) => d.kind === 'router' || d.kind === 'switch'
/** Router preposiela pakety medzi rozhraniami, ostatné zariadenia iba prijímajú svoje. */
const forwards = (k: Kind) => k === 'router' || k === 'cloud'
/** Konfigurácia bez toho, čo sa zariadenie naučilo zo siete (DHCP, SLAAC, Router Advertisement) */
export const cfgOf = (d: Device): DevCfg => structuredClone(norm({ host: d.host, ifs: d.ifs, routes: d.routes.filter(r => !r.dhcp), gw: d.gw, arpS: d.arpS, misc: d.misc, routes6: d.routes6.filter(r => r.ra === undefined), dns: d.dns.filter(x => !x.dhcp).map(x => x.a), dhcpd: d.dhcpd }))
/** Rovnaké poradie a úplnosť polí aj pre konfigurácie uložené staršou verziou */
const norm = (c: Partial<DevCfg> & Pick<DevCfg, 'host' | 'ifs' | 'routes' | 'gw' | 'arpS' | 'misc'>): DevCfg => ({ host: c.host, ifs: c.ifs.map(({ name, up, ip, speed, duplex, mtu, desc, proxyArp, ip6, v6, auto6, dhcp }) => ({ name, up, ip: ip.filter(x => !x.dhcp), speed, duplex, mtu, desc, proxyArp, ip6: (ip6 ?? []).filter(a => a.how !== 'slaac' && a.how !== 'll').map(({ dup: _, ...a }) => a), v6: v6 ?? false, auto6: auto6 ?? false, dhcp: dhcp ?? false })), routes: c.routes, gw: c.gw, arpS: c.arpS, misc: c.misc, routes6: c.routes6 ?? [], dns: c.dns ?? [], dhcpd: c.dhcpd ?? { pools: [], excl: [] } })
export const sameCfg = (a: DevCfg | null, b: DevCfg | null) => JSON.stringify(a && norm(a)) === JSON.stringify(b && norm(b))
/** Doplní polia, ktoré stav uložený staršou verziou ešte nemá. Nič existujúce nemení. */
export const upgrade = (s: NetState): NetState => {
  for (const d of s.devs) { for (const i of d.ifs) { i.ip6 ??= []; i.v6 ??= d.kind === 'linux'; i.auto6 ??= d.kind === 'linux'; i.dhcp ??= false }
    if (d.startup) { const k = d.startup.ifs[0] && !('v6' in d.startup.ifs[0]); d.startup = norm(d.startup); if (k) for (const i of d.startup.ifs) { i.v6 = d.kind === 'linux'; i.auto6 = d.kind === 'linux' } }
    d.nd ??= []; d.routes6 ??= []; d.svc ??= defaultServices(d); d.conns ??= []; d.leases ??= []; d.dhcpd ??= { pools: [], excl: [] }; d.dns ??= []; d.zone ??= []; d.fwd ??= null }
  return s
}
const group = (m: string) => m === BCAST || m.startsWith('3333')

type IcmpFn = (p: Ip, t: number) => void
interface Ev { t: number; n: number; f: () => void }
const ARP_IOS = 4 * 36e5, MAC_AGE = 3e5

/**
 * Deterministický simulátor siete riadený udalosťami. Celý stav je v `s` a dá sa uložiť ako JSON.
 * Nič tu nevie o incidentoch ani o rozhraní: či ping prejde, rozhodne iba stav zariadení a káblov.
 */
export class Net {
  private q: Ev[] = []; private n = 0; private wait = new Map<string, Ip[]>(); private last = new Map<string, boolean>(); private frag = new Map<string, number>(); private unreach = new Map<string, number>()
  private icmpFn = new Map<string, Set<IcmpFn>>(); private capFn = new Set<(c: Captured) => void>(); private logFn = new Set<(d: Device, m: string) => void>(); private chgFn = new Set<() => void>(); private capN = 0
  readonly v6: V6; readonly tcp: Tcp; readonly svc: Services; private ports = new Map<string, () => void>()
  constructor(public s: NetState) { upgrade(s); this.v6 = new V6(this); this.tcp = new Tcp(this); this.svc = new Services(this); for (const d of s.devs) for (const i of d.ifs) if (i.dhcp && !i.ip.length && this.link(d, i).up) this.svc.start(d, i); for (const d of s.devs) for (const i of d.ifs) this.last.set(d.id + i.name, this.link(d, i).up) }

  // ---- pomocné ----
  dev(id: string) { return this.s.devs.find(d => d.id === id)! }
  ifc(d: Device, name: string) { return d.ifs.find(i => i.name === name) }
  rnd() { let t = (this.s.rng = (this.s.rng + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  now() { return this.s.epoch + this.s.t }
  /** Naplánuje udalosť v simulovanom čase */
  at(ms: number, f: () => void) { const e = { t: this.s.t + ms, n: this.n++, f }; let i = this.q.length; while (i > 0 && (this.q[i - 1].t > e.t)) i--; this.q.splice(i, 0, e) }
  /** Posunie čas o ms a vykoná všetko, čo sa malo medzitým stať. */
  advance(ms: number) { this.until(() => false, ms) }
  /** Beží, kým neplatí podmienka, najviac max ms. Vráti, koľko času ubehlo. */
  until(ok: () => boolean, max: number) { const t0 = this.s.t, end = t0 + max; while (!ok()) { const e = this.q[0]; if (!e || e.t > end) { this.s.t = end; break } this.q.shift(); this.s.t = Math.max(this.s.t, e.t); e.f() } return this.s.t - t0 }
  onIcmp(d: string, f: IcmpFn) { const s = this.icmpFn.get(d) ?? new Set(); s.add(f); this.icmpFn.set(d, s); return () => { s.delete(f) } }
  onCapture(f: (c: Captured) => void) { this.capFn.add(f); return () => { this.capFn.delete(f) } }
  onLog(f: (d: Device, m: string) => void) { this.logFn.add(f); return () => { this.logFn.delete(f) } }
  onChange(f: () => void) { this.chgFn.add(f); return () => { this.chgFn.delete(f) } }
  log(d: Device, m: string) { d.log.push({ t: this.s.t, m }); if (d.log.length > 200) d.log.shift(); this.logFn.forEach(f => f(d, m)) }

  // ---- fyzická vrstva ----
  cableAt(d: Device, i: Iface): Cable | undefined { return this.s.cables.find(c => (c.a.d === d.id && c.a.i === i.name) || (c.b.d === d.id && c.b.i === i.name)) }
  peer(d: Device, i: Iface): { d: Device; i: Iface; c: Cable } | null { const c = this.cableAt(d, i); if (!c) return null; const e: End = c.a.d === d.id && c.a.i === i.name ? c.b : c.a, p = this.dev(e.d); return { d: p, i: this.ifc(p, e.i)!, c } }
  /** Autonegotiation: ak má jedna strana duplex nastavený napevno, prestane vyjednávať. Druhá zistí iba rýchlosť a pri 10/100 zostane na half duplexe. */
  link(d: Device, i: Iface): LinkInfo {
    const off = (why: LinkInfo['why']): LinkInfo => ({ up: false, speed: i.max, dup: i.duplex === 'half' ? 'half' : 'full', mismatch: false, why })
    if (!d.on) return off('off'); if (!i.up) return off('admin')
    if (i.virt) return i.name.startsWith('Vlan') ? (d.ifs.some(x => !x.virt && this.link(d, x).up) ? { ...off('ok'), up: true } : off('peer')) : { ...off('ok'), up: true }
    const p = this.peer(d, i); if (!p || !p.c.plugged) return off('nocable'); if (!p.i.up || !p.d.on) return off('peer')
    const side = (a: Iface, b: Iface) => { const sp = a.speed !== 'auto' ? a.speed : b.speed !== 'auto' ? b.speed : Math.min(a.max, b.max) as 10 | 100 | 1000; return { sp, du: a.duplex !== 'auto' ? a.duplex : b.duplex === 'auto' || sp === 1000 ? 'full' as const : 'half' as const } }
    const m = side(i, p.i), o = side(p.i, i); if (m.sp !== o.sp || m.sp > i.max || m.sp > p.i.max) return off('speed')
    return { up: true, speed: m.sp, dup: m.du, mismatch: m.du !== o.du, why: 'ok' }
  }
  /** Po každej zmene konfigurácie alebo kábla: hlásenia o linkách, zmazanie záznamov na spadnutých portoch, gratuitous ARP. */
  refresh() {
    for (const d of this.s.devs) for (const i of d.ifs) {
      const k = d.id + i.name, was = this.last.get(k), l = this.link(d, i); if (was === l.up) continue; this.last.set(k, l.up)
      if (isIos(d) && d.on) { if (!i.up) this.log(d, `%LINK-5-CHANGED: Interface ${i.name}, changed state to administratively down`); else this.log(d, `%LINK-3-UPDOWN: Interface ${i.name}, changed state to ${l.up ? 'up' : 'down'}`); this.log(d, `%LINEPROTO-5-UPDOWN: Line protocol on Interface ${i.name}, changed state to ${l.up ? 'up' : 'down'}`) }
      if (!l.up) { d.macs = d.macs.filter(m => m.port !== i.name); d.arp = d.arp.filter(a => a.ifn !== i.name); if (i.l3) { this.v6.down(d, i); if (i.dhcp) this.svc.forget(d, i) } } else if (i.l3) { this.announce(d, i); this.v6.up(d, i); if (i.dhcp) this.svc.start(d, i) }
    }
    for (const d of this.s.devs) if (isIos(d)) for (const i of d.ifs) { const k = 'dx' + d.id + i.name, l = this.link(d, i), p = l.mismatch ? this.peer(d, i) : null, bad = !!p && isIos(p.d); if (bad && !this.last.get(k)) this.log(d, `%CDP-4-DUPLEX_MISMATCH: duplex mismatch discovered on ${i.name} (${l.dup === 'full' ? 'not ' : ''}half duplex), with ${p!.d.host} ${p!.i.name} (${l.dup === 'full' ? '' : 'not '}half duplex).`); this.last.set(k, bad) }
    this.chgFn.forEach(f => f())
  }
  /** Oznámi zmenu, ktorú si zariadenie urobilo samo, napríklad pri DHCP. */
  touched() { this.chgFn.forEach(f => f()) }
  announce(d: Device, i: Iface) { for (const a of i.ip) this.at(5, () => this.sendArp(d, i, { op: 1, smac: i.mac, sip: a.a, tmac: '0'.repeat(12), tip: a.a }, BCAST)) }
  plug(id: string, on: boolean) { this.s.cables.find(c => c.id === id)!.plugged = on; this.refresh() }
  newCable(id: string) { const c = this.s.cables.find(c => c.id === id)!; c.plugged = false; this.refresh(); c.noise = 0; c.plugged = true; this.refresh() }
  apply(d: Device, c: DevCfg) { const x = structuredClone(c); d.host = x.host; d.routes = x.routes; d.gw = x.gw; d.arpS = x.arpS; d.misc = x.misc; d.routes6 = x.routes6; d.dns = x.dns.map(a => ({ a })); d.dhcpd = x.dhcpd; d.ifs = d.ifs.filter(i => !i.name.startsWith('Loopback') || x.ifs.some(y => y.name === i.name)); for (const y of x.ifs) if (y.name.startsWith('Loopback') && !this.ifc(d, y.name)) this.loopback(d, y.name); for (const i of d.ifs) Object.assign(i, x.ifs.find(y => y.name === i.name)) }
  loopback(d: Device, name: string) { d.ifs.push({ name, mac: d.ifs[0].mac, up: true, l3: true, virt: true, ip: [], speed: 'auto', duplex: 'auto', max: 1000, mtu: 1514, desc: '', proxyArp: false, c: zero(), ip6: [], v6: false, auto6: false, dhcp: false }) }
  /** Reštart: running-config sa zahodí a načíta sa uložená konfigurácia. */
  reboot(d: Device) { if (d.startup) this.apply(d, d.startup); else for (const i of d.ifs) { i.ip = []; i.up = d.kind === 'switch' && !i.virt; i.desc = ''; i.speed = i.duplex = 'auto'; i.ip6 = []; i.v6 = false } if (!d.startup) { d.routes6 = []; d.dns = []; d.dhcpd = { pools: [], excl: [] }; d.routes = []; d.gw = null; d.arpS = []; d.misc = []; d.host = d.kind === 'switch' ? 'Switch' : 'Router' } d.arp = []; d.nd = []; d.leases = []; d.macs = []; d.log = []; this.tcp.reset(d); for (const v of d.svc) v.on = v.boot; for (const i of d.ifs) { i.c = zero(); this.last.set(d.id + i.name, false) } d.boot = this.s.t; this.refresh() }

  private tx(d: Device, i: Iface, f: Frame) {
    const l = this.link(d, i); if (!l.up) return; const p = this.peer(d, i)!, hop: Hop = { cable: p.c.id, d: d.id, i: i.name }; if (f.ip?.path) f = { ...f, ip: { ...f.ip, path: [...f.ip.path, hop] } }
    i.c.outP++; i.c.outB += f.len; this.cap(d, i, 'out', f); const k = f.len / 1518
    if (l.mismatch && this.rnd() < .35 * k) { this.clash(i, p.i, l.dup); return }
    if (p.c.noise && this.rnd() < 1 - (1 - p.c.noise) ** k) { p.i.c.crc++; p.i.c.inErr++; return }
    if (f.len - 18 > Math.max(1500, p.i.mtu)) { p.i.c.giants++; p.i.c.inErr++; return }
    this.at(.03 + f.len * 8 / l.speed / 1000, () => this.rx(p.d, p.i, f))
  }
  /** Strata pri rozdielnom duplexe: half strana vidí late collisions, full strana poškodené rámce. */
  private clash(a: Iface, b: Iface, mine: 'full' | 'half', n = 1) { const [h, f] = mine === 'half' ? [a, b] : [b, a]; h.c.late += n; h.c.coll += n; h.c.outErr += n; f.c.crc += n; f.c.inErr += n; f.c.runts += Math.ceil(n / 2) }
  private cap(d: Device, i: Iface, dir: 'in' | 'out', f: Frame) { if (this.capFn.size) { const c = { n: ++this.capN, t: this.s.t, d: d.id, i: i.name, dir, f }; this.capFn.forEach(g => g(c)) } }
  private rx(d: Device, i: Iface, f: Frame) {
    if (!this.link(d, i).up) return; i.c.inP++; i.c.inB += f.len; if (f.dst === BCAST) i.c.bc++; this.cap(d, i, 'in', f)
    if (d.kind === 'switch') this.bridge(d, i, f); else if (f.dst === i.mac || f.dst === BCAST || (f.ip6 && this.v6.member(i, d, f.dst))) this.up(d, i, f)
  }

  // ---- switching ----
  private bridge(d: Device, i: Iface | null, f: Frame) {
    if (i) { const e = d.macs.find(m => m.mac === f.src); if (e) { e.port = i.name; e.t = this.s.t } else d.macs.push({ mac: f.src, port: i.name, t: this.s.t }) }
    d.macs = d.macs.filter(m => this.s.t - m.t < MAC_AGE)
    const svi = d.ifs.find(x => x.virt && x.l3); if (i && svi && (f.dst === svi.mac || f.dst === BCAST) && this.link(d, svi).up) this.up(d, svi, f); if (svi && f.dst === svi.mac) return
    const hit = group(f.dst) ? undefined : d.macs.find(m => m.mac === f.dst)
    if (hit) { if (hit.port !== i?.name) this.tx(d, this.ifc(d, hit.port)!, f) } else for (const o of d.ifs) if (!o.virt && o.name !== i?.name) this.tx(d, o, f)
  }
  send(d: Device, i: Iface, f: Frame) { if (i.virt) { if (this.link(d, i).up) this.bridge(d, null, f) } else this.tx(d, i, f) }

  // ---- ARP ----
  private sendArp(d: Device, i: Iface, arp: Arp, dst: string) { this.send(d, i, { src: i.mac, dst, type: 0x0806, len: 64, arp }) }
  private up(d: Device, i: Iface, f: Frame) { if (f.arp) this.arpIn(d, i, f.arp); else if (f.ip) this.ipIn(d, i, f.ip); else if (f.ip6) this.v6.input(d, i, f.ip6) }
  private arpIn(d: Device, i: Iface, a: Arp) {
    const mine = i.ip.some(x => x.a === a.tip); if (i.ip.some(x => x.a === a.sip) && a.smac !== i.mac) { if (isIos(d)) this.log(d, `%IP-4-DUPADDR: Duplicate address ${str(a.sip)} on ${i.name}, sourced by ${a.smac.replace(/(....)(?!$)/g, '$1.')}`); if (mine && a.op === 1 && a.sip === a.tip) this.at(1, () => this.sendArp(d, i, { op: 2, smac: i.mac, sip: a.tip, tmac: a.smac, tip: a.sip }, a.smac)); return }
    const e = d.arp.find(x => x.ip === a.sip && x.ifn === i.name), lock = e?.st === 'ok' && d.kind === 'linux' && this.s.t - e.t < 1000
    if (e && !lock) { const pend = e.st !== 'ok'; e.mac = a.smac; e.t = this.s.t; e.st = 'ok'; if (pend) this.flush(d, i, a.sip) } else if (!e && mine && a.sip) d.arp.push({ ip: a.sip, mac: a.smac, ifn: i.name, t: this.s.t, st: 'ok' })
    if (a.op !== 1 || a.sip === a.tip) return
    const reply = () => this.at(isIos(d) ? .4 : .1, () => this.sendArp(d, i, { op: 2, smac: i.mac, sip: a.tip, tmac: a.smac, tip: a.sip }, a.smac))
    if (mine) reply(); else if (forwards(d.kind) && i.proxyArp && i.ip.some(x => inNet(a.sip, x.a, x.p))) { const r = this.lookup(d, a.tip); if (r && r.out !== i.name) reply() }
  }
  private flush(d: Device, i: Iface, a: number) { const k = `${d.id}|${i.name}|${a}`, w = this.wait.get(k); this.wait.delete(k); w?.forEach(p => this.l2(d, i, a, p)) }
  /** Nájde MAC adresu next hopu. Cisco prvý paket pri neznámej adrese zahodí, Linux ho nechá čakať. */
  private l2(d: Device, i: Iface, nh: number, p: Ip) {
    const st = d.arpS.find(x => x.ip === nh), e = d.arp.find(x => x.ip === nh && x.ifn === i.name), mac = st?.mac ?? (e?.st === 'ok' && (!isIos(d) || this.s.t - e.t < ARP_IOS) ? e.mac : null)
    if (mac) { this.send(d, i, { src: i.mac, dst: mac, type: 0x0800, len: Math.max(64, p.len + 18), ip: p }); if (e && d.kind === 'linux' && this.s.t - e.t > 60_000 && !st) { e.t = this.s.t - 1000; this.ask(d, i, nh) } return }
    if (isIos(d)) { if (!e) d.arp.push({ ip: nh, mac: '', ifn: i.name, t: this.s.t, st: 'wait' }); this.ask(d, i, nh); return }
    const k = `${d.id}|${i.name}|${nh}`, w = this.wait.get(k); if (w) { if (w.length < 3) w.push(p); return } this.wait.set(k, [p])
    const x = e ?? { ip: nh, mac: '', ifn: i.name, t: this.s.t, st: 'wait' as const }; if (!e) d.arp.push(x); x.st = 'wait'; this.ask(d, i, nh)
    for (const n of [1, 2]) this.at(n * 1000, () => { if (x.st === 'wait') this.ask(d, i, nh) })
    this.at(3000, () => { const w = this.wait.get(k); if (x.st !== 'wait' || !w) return; x.st = 'fail'; this.wait.delete(k); for (const q of w) if (d.kind === 'linux' && i.ip.some(a => a.a === q.src)) this.deliver(d, { ...q, src: q.src, dst: q.src, icmp: { type: 3, code: 1, id: 0, seq: 0, len: 0, inner: q } }) })
  }
  private ask(d: Device, i: Iface, nh: number) { const own = i.ip.find(x => inNet(nh, x.a, x.p)) ?? i.ip[0]; if (own) this.sendArp(d, i, { op: 1, smac: i.mac, sip: own.a, tmac: '0'.repeat(12), tip: nh }, BCAST) }

  // ---- smerovanie ----
  /** Smerovacia tabuľka zo skutočného stavu: connected iba pri funkčnom rozhraní, statická iba pri dosiahnuteľnom next hope. */
  rib(d: Device): RibRoute[] {
    const out: RibRoute[] = [], host = !forwards(d.kind)
    for (const i of d.ifs) if (i.l3 && (d.kind === 'linux' ? i.up && d.on : this.link(d, i).up)) for (const a of i.ip) { out.push({ src: 'C', n: netOf(a.a, a.p), p: a.p, ad: 0, out: i.name }); if (!host && a.p < 32) out.push({ src: 'L', n: a.a, p: 32, ad: 0, out: i.name }) }
    const st = [...d.routes, ...(d.kind === 'switch' && d.gw !== null ? [{ n: 0, p: 0, nh: d.gw, ad: 1 }] : [])], conn = out.filter(r => r.src === 'C')
    const cand: RibRoute[] = []; for (const r of st) { if (r.nh === undefined) { if (conn.some(c => c.out === r.dev)) cand.push({ ...r, src: 'S', out: r.dev! }); continue }
      const c = conn.filter(c => inNet(r.nh!, c.n, c.p) && (!r.dev || r.dev === c.out)).sort((a, b) => b.p - a.p)[0]; if (c) cand.push({ ...r, src: 'S', out: c.out, via: r.nh }); else { const via = st.find(x => x !== r && x.p > 0 && x.nh !== undefined && inNet(r.nh!, x.n, x.p) && conn.some(c => inNet(x.nh!, c.n, c.p))); if (via) cand.push({ ...r, src: 'S', out: conn.find(c => inNet(via.nh!, c.n, c.p))!.out, via: via.nh }) } }
    for (const r of cand) if (!out.some(o => o.n === r.n && o.p === r.p) && !cand.some(o => o !== r && o.n === r.n && o.p === r.p && (o.ad < r.ad || (o.ad === r.ad && cand.indexOf(o) < cand.indexOf(r))))) out.push(r)
    return out
  }
  /** Longest Prefix Match */
  lookup(d: Device, a: number): RibRoute | null { let b: RibRoute | null = null; for (const r of this.rib(d)) if (inNet(a, r.n, r.p) && (!b || r.p > b.p)) b = r; return b }
  own(d: Device, a: number) { return d.ifs.some(i => i.l3 && i.up && i.ip.some(x => x.a === a)) }
  srcFor(d: Device, a: number): number | null { const r = this.lookup(d, a); if (!r) return this.own(d, a) ? a : null; const i = this.ifc(d, r.out)!, nh = r.via ?? a; return (i.ip.find(x => inNet(nh, x.a, x.p)) ?? i.ip[0])?.a ?? null }
  /** Odošle vlastný paket zariadenia. 'big' znamená, že sa pre DF nezmestí do MTU rozhrania. */
  sendIp(d: Device, p: Omit<Ip, 'id' | 'mf' | 'off'>): 'ok' | 'noroute' | 'big' {
    const q: Ip = { ...p, id: ++this.s.seq & 0xffff, mf: false, off: 0 }; if (this.own(d, q.dst)) { this.at(.05, () => this.deliver(d, q)); return 'ok' }
    const r = this.lookup(d, q.dst); if (!r) return 'noroute'; const i = this.ifc(d, r.out)!; if (q.len > i.mtu && q.df) return 'big'
    this.emit(d, i, r.via ?? q.dst, q); return 'ok'
  }
  private emit(d: Device, i: Iface, nh: number, p: Ip) {
    if (p.len <= i.mtu) { this.l2(d, i, nh, p); return }
    const max = (i.mtu - 20) & ~7, data = p.len - 20; for (let o = 0; o < data; o += max) { const n = Math.min(max, data - o); this.l2(d, i, nh, { ...p, len: n + 20, off: p.off + o, mf: p.mf || o + n < data }) }
  }
  private ipIn(d: Device, i: Iface, p: Ip) {
    if (p.dst === 0xffffffff) { if (p.udp) this.svc.udp(d, p.src, p.dst, p.udp, i); return }
    if (this.own(d, p.dst) || i.ip.some(x => p.dst === ((netOf(x.a, x.p) | ~(x.p ? (0xffffffff << (32 - x.p)) : 0)) >>> 0))) { this.deliver(d, p); return }
    if (!forwards(d.kind)) return
    if (p.ttl <= 1) { this.err(d, p, 11, 0, i.ip[0]?.a); return }
    const r = this.lookup(d, p.dst); if (!r) { const k = d.id + p.src, l = this.unreach.get(k) ?? -1e9; if (this.s.t - l >= 500) { this.unreach.set(k, this.s.t); this.err(d, p, 3, 1, i.ip[0]?.a) } return }
    const o = this.ifc(d, r.out)!, q = { ...p, ttl: p.ttl - 1 }; if (q.len > o.mtu && q.df) { this.err(d, p, 3, 4, i.ip[0]?.a, o.mtu); return }
    this.at(.05, () => this.emit(d, o, r.via ?? q.dst, q))
  }
  private err(d: Device, p: Ip, type: number, code: number, src?: number, mtu?: number) { if (p.icmp && [3, 11].includes(p.icmp.type)) return; const s = src ?? this.srcFor(d, p.src); if (s) this.sendIp(d, { src: s, dst: p.src, ttl: isIos(d) ? 255 : 64, proto: 1, df: false, len: 56, icmp: { type, code, id: 0, seq: 0, len: 28, inner: p, ...(mtu ? { mtu } : {}) } }) }
  private deliver(d: Device, p: Ip) {
    if (p.mf || p.off) { const k = `${d.id}|${p.src}|${p.id}`, got = (this.frag.get(k) ?? 0) + p.len - 20, whole = 8 + (p.icmp?.len ?? 0); if (got < whole) { this.frag.set(k, got); return } this.frag.delete(k); p = { ...p, mf: false, off: 0, len: whole + 20 } }
    if (p.icmp?.type === 8) { const src = this.own(d, p.dst) ? p.dst : this.srcFor(d, p.src); if (src) this.sendIp(d, { src, dst: p.src, ttl: isIos(d) ? 255 : 64, proto: 1, df: p.df && p.len <= 1500, len: p.len, icmp: { ...p.icmp, type: 0 }, ...(p.path ? { path: p.path } : {}) }); return }
    if (p.udp) { if (!this.svc.udp(d, p.src, p.dst, p.udp)) this.err(d, p, 3, 3, p.dst); return }
    if (p.tcp) { this.tcp.input(d, p.src, p.dst, p.tcp); return }
    const n = p.icmp?.inner; if (n?.tcp && p.icmp!.type === 3 && p.icmp!.code !== 4) this.tcp.unreachable(d, n.src, n.tcp.sp); if (n?.udp && p.icmp!.type === 3) this.ports.get(`${d.id}|${n.udp.sp}`)?.()
    if (p.icmp) this.icmpFn.get(d.id)?.forEach(f => f(p, this.s.t))
  }

  // ---- spoločné pre IPv4 aj IPv6 ----
  addrOf(t: string): Addr | null { return parseIp(t) ?? parse6(t) }
  srcOf(d: Device, a: Addr): Addr | null { return typeof a === 'number' ? this.srcFor(d, a) : this.v6.srcFor(d, a) }
  sendTo(d: Device, src: Addr, dst: Addr, x: { tcp?: Seg; udp?: Udp }, len: number) { if (typeof dst === 'number') this.sendIp(d, { src: src as number, dst, ttl: isIos(d) ? 255 : 64, proto: x.tcp ? 6 : 17, df: !!x.tcp, len: len + 20, ...x }); else this.v6.send(d, { src: src as string, dst, hl: isIos(d) ? 255 : 64, nh: x.tcp ? 6 : 17, len, ...x }) }
  /** Paket na 255.255.255.255, router ho ďalej nepustí */
  broadcast(d: Device, i: Iface, src: number, udp: Udp) { this.send(d, i, { src: i.mac, dst: BCAST, type: 0x0800, len: udp.len + 38, ip: { src, dst: 0xffffffff, ttl: 255, proto: 17, id: ++this.s.seq & 0xffff, df: false, mf: false, off: 0, len: udp.len + 20, udp } }) }
  /** Zavolá sa, keď na zdrojový port UDP príde Port alebo Host Unreachable. */
  onUnreach(d: Device, port: number, f: () => void) { const k = `${d.id}|${port}`, un = this.v6.on(d.id, p => { if (p.icmp?.type === 1 && p.icmp.inner?.udp?.sp === port) f() }); this.ports.set(k, f); return () => { this.ports.delete(k); un() } }
  reachAny(d: Device, a: Addr, tries = 4) { return typeof a === 'number' ? this.reach(d, a, tries) : this.v6.reach(d, a, tries) }

  // ---- merania ----
  /** Jeden ping bez výpisu. Vráti odpoveď alebo chybu, null pri vypršaní. */
  echo(d: Device, dst: number, o: { len?: number; ttl?: number; df?: boolean; wait?: number; src?: number; path?: boolean } = {}): { p: Ip; ms: number } | null {
    const id = ++this.s.seq, len = o.len ?? 56, src = o.src ?? this.srcFor(d, dst); if (!src) return null; let r: { p: Ip; ms: number } | null = null; const t0 = this.s.t
    const un = this.onIcmp(d.id, (p, t) => { const c = p.icmp!; if ((c.type === 0 && c.id === id) || c.inner?.icmp?.id === id) r ??= { p, ms: t - t0 } })
    if (this.sendIp(d, { src, dst, ttl: o.ttl ?? 64, proto: 1, df: !!o.df, len: len + 28, icmp: { type: 8, code: 0, id, seq: 1, len }, ...(o.path ? { path: [] } : {}) }) === 'ok') this.until(() => !!r, o.wait ?? 4000); un(); return r
  }
  /** Dostupnosť bez vplyvu náhodnej straty: stačí jedna odpoveď z viacerých pokusov. */
  reach(d: Device, dst: number, tries = 4) { for (let k = 0; k < tries; k++) if (this.echo(d, dst)?.p.icmp!.type === 0) return true; return false }
  /**
   * Model TCP prenosu. Cestu zistí skutočným paketom, stratu a kapacitu spočíta z liniek, ktorými prešiel.
   * Je to výpočet (Mathisov vzorec), nie simulácia každého segmentu.
   */
  flow(d: Device, dst: number, sec = 10): { mbps: number; retr: number; why: 'ok' | 'unreachable' | 'blackhole' } {
    let r: ReturnType<Net['echo']> = null; for (let k = 0; k < 6 && r?.p.icmp?.type !== 0; k++) r = this.echo(d, dst, { path: true }); if (r?.p.icmp?.type !== 0) return { mbps: 0, retr: 0, why: 'unreachable' }
    const hops = r.p.path ?? [], back = hops.findIndex(h => h.d === this.s.devs.find(x => this.own(x, dst))?.id), fwd = back > 0 ? hops.slice(0, back) : hops, me = this.ifc(d, this.lookup(d, dst)!.out)!, far = back > 0 ? this.ifc(this.dev(hops[back].d), hops[back].i)! : me; let mtu = Math.min(me.mtu, far.mtu)
    for (const h of hops) { const x = this.dev(h.d), i = this.ifc(x, h.i)!; if (forwards(x.kind)) mtu = Math.min(mtu, i.mtu) }
    let cap = 1000, ok = 1; for (const h of fwd) { const x = this.dev(h.d), i = this.ifc(x, h.i)!, p = this.peer(x, i)!, l = this.link(x, i); if (mtu > Math.max(1500, p.i.mtu) || (p.d.kind === 'switch' && mtu > p.i.mtu)) return { mbps: 0, retr: 6, why: 'blackhole' }; cap = Math.min(cap, l.speed * (l.dup === 'half' ? .55 : 1)); if (l.mismatch) ok *= .93; ok *= 1 - p.c.noise }
    const loss = 1 - ok, mss = mtu - 40, wire = cap * mss / (mtu + 38), mbps = loss > 1e-6 ? Math.min(wire, mss * 8 / 1000 / (1.2 + loss * 200) * 1.22 / Math.sqrt(loss)) : wire, j = 1 + (this.rnd() - .5) * .03, rate = mbps * j, n = Math.round(rate * 1e6 * sec / 8 / mss)
    for (const h of fwd) { const x = this.dev(h.d), i = this.ifc(x, h.i)!, p = this.peer(x, i)!, l = this.link(x, i); i.c.outP += n; i.c.outB += n * (mtu + 18); const bad = Math.round(n * (1 - (1 - p.c.noise) * (l.mismatch ? .93 : 1))); p.i.c.inP += n - bad; p.i.c.inB += (n - bad) * (mtu + 18); if (l.mismatch) this.clash(i, p.i, l.dup, bad); else { p.i.c.crc += bad; p.i.c.inErr += bad } }
    return { mbps: rate, retr: Math.round(n * loss), why: 'ok' }
  }
  clone() { return new Net(structuredClone(this.s)) }
}

// ---- stavanie siete ----
const OUI: Record<Kind, string> = { router: '70db98', switch: '0cd996', linux: '3cecef', cloud: '001a2b' }
export interface IfSpec { ip?: string; ip6?: string; dhcp?: boolean; speed?: Iface['speed']; duplex?: Iface['duplex']; mtu?: number; desc?: string; up?: boolean }
/** Deterministický staviteľ: rovnaké volania dajú rovnaké MAC adresy. */
export class Builder {
  s: NetState; k = 0
  constructor(seed: number, epoch = Date.UTC(2026, 11, 26, 7, 30)) { this.s = { devs: [], cables: [], t: 0, epoch, rng: (seed ^ 0x9e3779b9) >>> 0, seq: seed & 0xff } }
  private mac(k: Kind) { this.k++; return OUI[k] + ((this.s.rng + this.k * 0x1f35) & 0xffffff).toString(16).padStart(6, '0') }
  private iface(k: Kind, name: string, max: Iface['max'], o: IfSpec = {}, x: Partial<Iface> = {}): Iface { const c = o.ip?.split('/'); return { name, mac: this.mac(k), up: o.up ?? true, l3: k !== 'switch', ip: c ? [{ a: IP(c[0]), p: +c[1] }] : [], speed: o.speed ?? 'auto', duplex: o.duplex ?? 'auto', max, mtu: o.mtu ?? 1500, desc: o.desc ?? '', proxyArp: false, c: zero(), ip6: o.ip6 ? [{ a: ip6(o.ip6.split('/')[0]), p: +o.ip6.split('/')[1], how: 'static' }] : [], v6: k === 'linux', auto6: k === 'linux', dhcp: !!o.dhcp, ...x } }
  private add(d: Partial<Device> & Pick<Device, 'id' | 'kind' | 'model' | 'host' | 'ifs'>) { const x: Device = { label: '', x: 0, y: 0, routes: [], gw: null, arpS: [], misc: [], startup: null, arp: [], macs: [], on: true, boot: 0, log: [], nd: [], routes6: [], svc: [], conns: [], leases: [], dhcpd: { pools: [], excl: [] }, dns: [], zone: [], fwd: null, ...d }; x.svc = defaultServices(x); this.s.devs.push(x); return x }
  router(id: string, host: string, ifs: Record<string, IfSpec>, routes: string[] = [], o: Partial<Device> = {}) {
    const names = ['GigabitEthernet0/0/0', 'GigabitEthernet0/0/1', 'GigabitEthernet0/1/0'], d = this.add({ id, kind: 'router', model: 'ISR4331', host, ifs: names.map(n => this.iface('router', n, 1000, ifs[shortIf(n)] ?? { up: false })), ...o }); d.routes = routes.map(r => { const [a, nh] = r.split(' '), [n, p] = a.split('/'); return { n: IP(n), p: +p, nh: IP(nh), ad: 1 } }); return d }
  switch(id: string, host: string, mgmt: { ip: string; gw: string } | null, desc: Record<string, string> = {}, o: Partial<Device> = {}) {
    const ifs = [...Array.from({ length: 24 }, (_, k) => this.iface('switch', `FastEthernet0/${k + 1}`, 100, { desc: desc[`Fa0/${k + 1}`] })), ...[1, 2].map(k => this.iface('switch', `GigabitEthernet0/${k}`, 1000, { desc: desc[`Gi0/${k}`] })), this.iface('switch', 'Vlan1', 1000, mgmt ? { ip: mgmt.ip } : { up: false }, { virt: true, l3: true })]
    return this.add({ id, kind: 'switch', model: 'WS-C2960-24TT-L', host, ifs, gw: mgmt ? IP(mgmt.gw) : null, ...o }) }
  host(id: string, host: string, addr: string | undefined, gw: string | null, o: Partial<Device> & { nic?: string; spec?: IfSpec } = {}) { const { nic = 'eth0', spec, ...x } = o, d = this.add({ id, kind: 'linux', model: 'Workstation', host, ifs: [this.iface('linux', nic, 1000, { ip: addr, ...spec })], ...x }); if (gw) d.routes = [{ n: 0, p: 0, nh: IP(gw), dev: nic, ad: 0 }]; return d }
  cloud(id: string, host: string, addr: string, inside: string[], routes: string[], o: Partial<Device> = {}) { const d = this.add({ id, kind: 'cloud', model: 'Provider', host, ifs: [this.iface('cloud', 'wan0', 1000, { ip: addr }), ...inside.map((a, k) => this.iface('cloud', `net${k}`, 1000, { ip: a }, { virt: true }))], ...o }); d.routes = routes.map(r => { const [a, nh] = r.split(' '), [n, p] = a.split('/'); return { n: IP(n), p: +p, nh: IP(nh), ad: 1 } }); return d }
  cable(a: string, b: string) { const e = (x: string): End => { const [d, i] = x.split(':'), v = this.s.devs.find(q => q.id === d)!; const f = v.ifs.find(q => shortIf(q.name) === i || q.name === i); if (!f) throw new Error('no iface ' + x); return { d, i: f.name } }; const c: Cable = { id: 'c' + (this.s.cables.length + 1), a: e(a), b: e(b), plugged: true, noise: 0 }; this.s.cables.push(c); return c }
  done() { for (const d of this.s.devs) d.startup = cfgOf(d); return new Net(this.s) }
}
export const text = (a: Addr) => typeof a === 'number' ? str(a) : str6(a)
export { on6 }
export type { Icmp }
