import { BCAST, inNet, ip as IP, netOf, parseIp, str } from './ip'
import { ip6, parse6, str6, type Addr } from './ip6'
import { defaultServices, Services } from './services'
import { Tcp } from './tcp'
import { Dhcp6 } from './dhcp6'
import { Fhrp } from './fhrp'
import { chan, has, isL3, L2, sortCfg, val, type Port } from './l2'
import { cdpIf, parentOf, shortIf } from './names'
import type { Ace } from './acl'
import type { Arp, Cable, Captured, Counters, DevCfg, Device, End, Frame, Hop, Icmp, Iface, Ip, Kind, LinkInfo, NetState, RibRoute, Tcp as Seg, Udp, Wl } from './types'
import { on6, V6 } from './v6'
import { check4 } from './acl'
import { allowed } from './host'
import { Mgmt } from './mgmt'
import { Nat } from './nat'
import { Ospf } from './ospf'
import { Qos } from './qos'
import { Vpn } from './vpn'
import { Wlan } from './wlan'

export const zero = (): Counters => ({ inP: 0, inB: 0, outP: 0, outB: 0, bc: 0, crc: 0, runts: 0, giants: 0, inErr: 0, coll: 0, late: 0, outErr: 0 })
export { cdpIf, shortIf }
export const isIos = (d: Device) => d.kind === 'router' || d.kind === 'switch'
/** Router preposiela pakety medzi rozhraniami, L3 switch až po príkaze ip routing. Ostatné zariadenia iba prijímajú svoje. */
export const forwards = (d: Device) => d.kind === 'router' || d.kind === 'cloud' || (isL3(d) && has(d.misc, 'ip routing'))
/** Konfigurácia bez toho, čo sa zariadenie naučilo zo siete (DHCP, SLAAC, Router Advertisement) */
export const cfgOf = (d: Device): DevCfg => structuredClone(norm({ host: d.host, ifs: d.ifs, routes: d.routes.filter(r => !r.dhcp), gw: d.gw, arpS: d.arpS, misc: d.misc, routes6: d.routes6.filter(r => r.ra === undefined), dns: d.dns.filter(x => !x.dhcp).map(x => x.a), dhcpd: d.dhcpd }))
/** Rovnaké poradie a úplnosť polí aj pre konfigurácie uložené staršou verziou */
const norm = (c: Partial<DevCfg> & Pick<DevCfg, 'host' | 'ifs' | 'routes' | 'gw' | 'arpS' | 'misc'>): DevCfg => ({ host: c.host, ifs: c.ifs.map(({ name, up, ip, speed, duplex, mtu, desc, proxyArp, ip6, v6, auto6, dhcp, cfg }) => ({ name, up, ip: ip.filter(x => !x.dhcp), speed, duplex, mtu, desc, proxyArp, ip6: (ip6 ?? []).filter(a => a.how !== 'slaac' && a.how !== 'll' && a.how !== 'dhcp').map(({ dup: _, ...a }) => a), v6: v6 ?? false, auto6: auto6 ?? false, dhcp: dhcp ?? false, cfg: sortCfg(cfg ?? []) })), routes: c.routes, gw: c.gw, arpS: c.arpS, misc: [...c.misc].sort(), routes6: c.routes6 ?? [], dns: c.dns ?? [], dhcpd: c.dhcpd ?? { pools: [], excl: [] } })
export const sameCfg = (a: DevCfg | null, b: DevCfg | null) => JSON.stringify(a && norm(a)) === JSON.stringify(b && norm(b))
/** Bežné nastavenie firemných switchov */
export const STD = ['spanning-tree mode rapid-pvst', 'spanning-tree portfast default']
/** Doplní polia, ktoré stav uložený staršou verziou ešte nemá. Nič existujúce nemení. */
export const upgrade = (s: NetState): NetState => {
  for (const d of s.devs) { for (const i of d.ifs) { i.ip6 ??= []; i.v6 ??= d.kind === 'linux'; i.auto6 ??= d.kind === 'linux'; i.dhcp ??= false; i.cfg ??= [] }
    // staršie siete mali switche bez STP; rovnaké správanie dáva RSTP s PortFast na portoch pre stanice
    if (d.kind === 'switch' && !d.vlans) { d.vlans = [{ id: 1, name: 'default' }]; for (const c of [d, d.startup]) if (c) c.misc = [...c.misc, ...STD] }
    if (d.startup) { const k = d.startup.ifs[0] && !('v6' in d.startup.ifs[0]); d.startup = norm(d.startup); if (k) for (const i of d.startup.ifs) { i.v6 = d.kind === 'linux'; i.auto6 = d.kind === 'linux' } }
    d.nd ??= []; d.routes6 ??= []; d.svc ??= defaultServices(d); d.conns ??= []; d.leases ??= []; d.dhcpd ??= { pools: [], excl: [] }; d.dns ??= []; d.zone ??= []; d.fwd ??= null }
  return s
}

/** Rozhrania, ktoré vznikajú príkazom a po reštarte bez konfigurácie zmiznú */
const made = (n: string) => /^(Loopback|Port-channel|Tunnel)|\.\d+$|^Vlan(?!1$)/.test(n)
/** VRF, do ktorej rozhranie patrí */
export const vrfOf = (i: Iface) => val(i.cfg, 'vrf forwarding')
/** Názov ACL na rozhraní pre daný smer */
export const groupOf = (i: Iface, dir: 'in' | 'out') => i.cfg.find(x => x.startsWith('ip access-group ') && x.endsWith(' ' + dir))?.split(' ')[2]
/** AP pripojené na port, ktorý má vypnuté napájanie cez Ethernet */
const unpowered = (p: { d: Device; i: Iface }) => p.d.kind === 'switch' && val(p.i.cfg, 'power inline') === 'never'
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
  readonly v6: V6; readonly tcp: Tcp; readonly svc: Services; readonly l2: L2; readonly fhrp: Fhrp; readonly wlan: Wlan; readonly dhcp6: Dhcp6; readonly ospf: Ospf; readonly nat: Nat; readonly vpn: Vpn; readonly qos: Qos; readonly mgmt: Mgmt; /** poradie zmeny, podľa neho L2 pozná neplatný výpočet */ ver = 0; /** poradie zmeny, ktorá mohla ovplyvniť smerovaciu tabuľku */ rv = 0; ready = false; /** zariadenia, ktorým sa práve zmenila vlastná linka */ near = new Set<string>(); private ports = new Map<string, () => void>()
  constructor(public s: NetState) { upgrade(s); this.l2 = new L2(this); this.fhrp = new Fhrp(this); this.wlan = new Wlan(this); this.dhcp6 = new Dhcp6(this); this.nat = new Nat(this); this.vpn = new Vpn(this); this.qos = new Qos(this); this.mgmt = new Mgmt(this); this.wlan.update(); this.v6 = new V6(this); this.tcp = new Tcp(this); this.svc = new Services(this); this.ospf = new Ospf(this); for (const d of s.devs) for (const i of d.ifs) if (i.dhcp && !i.ip.length && this.link(d, i).up) this.svc.start(d, i); for (const d of s.devs) for (const i of d.ifs) this.last.set(d.id + i.name, this.link(d, i).up); this.l2.settle(); this.ready = true }

  // ---- pomocné ----
  dev(id: string) { const x = this.byId.get(id); if (x && this.s.devs.includes(x)) return x; this.byId = new Map(this.s.devs.map(d => [d.id, d])); return this.byId.get(id)! }
  private byId = new Map<string, Device>()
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
  onCapture(f: (c: Captured) => void) { if (!this.capFn.size) { const go = () => { if (!this.capFn.size) return; this.l2.hello((d, i, x) => this.tx(d, i, x)); this.at(2000, go) }; this.at(500, go) } this.capFn.add(f); return () => { this.capFn.delete(f) } }
  onLog(f: (d: Device, m: string) => void) { this.logFn.add(f); return () => { this.logFn.delete(f) } }
  onChange(f: () => void) { this.chgFn.add(f); return () => { this.chgFn.delete(f) } }
  log(d: Device, m: string) { d.log.push({ t: this.s.t, m, ...(d.clk?.off ? { o: d.clk.off } : {}) }); if (d.log.length > 200) d.log.shift(); this.logFn.forEach(f => f(d, m)); this.mgmt.syslog(d, m) }

  // ---- fyzická vrstva ----
  cableAt(d: Device, i: Iface): Cable | undefined { const C = this.s.cables; if (this.cabN !== C.length || this.cabL !== C) { this.cabN = C.length; this.cabL = C; this.cab.clear(); for (const c of C) { this.cab.set(c.a.d + '|' + c.a.i, c); this.cab.set(c.b.d + '|' + c.b.i, c) } } return this.cab.get(d.id + '|' + i.name) }
  private cab = new Map<string, Cable>(); private cabN = -1; private cabL: Cable[] | null = null; private ribs = new Map<string, RibRoute[]>(); private ribV = -1
  peer(d: Device, i: Iface): { d: Device; i: Iface; c: Cable } | null { if (i.wifi) return this.wlan.peer(d, i); const c = this.cableAt(d, i); if (!c) return null; const e: End = c.a.d === d.id && c.a.i === i.name ? c.b : c.a, p = this.dev(e.d); return { d: p, i: this.ifc(p, e.i)!, c } }
  /** Autonegotiation: ak má jedna strana duplex nastavený napevno, prestane vyjednávať. Druhá zistí iba rýchlosť a pri 10/100 zostane na half duplexe. */
  link(d: Device, i: Iface): LinkInfo {
    const off = (why: LinkInfo['why']): LinkInfo => ({ up: false, speed: i.max, dup: i.duplex === 'half' ? 'half' : 'full', mismatch: false, why })
    if (!d.on) return off('off'); if (!i.up) return off('admin'); if (i.err) return off('err')
    if (i.wifi) return i.wifi.as ? { ...off('ok'), up: true, speed: 100 } : off('radio')
    if (i.virt) { const par = parentOf(i.name), v = i.name.startsWith('Vlan') && d.kind === 'switch' ? +i.name.slice(4) : 0; if (par) { const x = this.ifc(d, par), l = x && this.link(d, x); return !l?.up ? off(l?.why ?? 'off') : { ...l, mismatch: false } } if (v) return this.l2.alive(d, v) ? { ...off('ok'), up: true } : off('peer'); if (i.name.startsWith('Tunnel')) return this.vpn.up(d, i) ? { ...off('ok'), up: true } : off('peer'); if (i.name.startsWith('Port-channel') && i.l3) { const M = this.l2.bundle(d, i); return M.length ? { ...off('ok'), up: true, speed: 1000 } : off('peer') } if (i.name.startsWith('Port-channel')) { const p = this.l2.port(d, i); return p?.up ? { ...off('ok'), up: true, speed: Math.min(1000, p.mbps) as 1000 } : off('peer') } return { ...off('ok'), up: true } }
    const p = this.peer(d, i); if (!p || !p.c.plugged) return off('nocable'); if ((d.kind === 'ap' && unpowered(p)) || (p.d.kind === 'ap' && unpowered({ d, i }))) return off('peer'); if (!p.i.up || p.i.err || !p.d.on) return off('peer')
    const side = (a: Iface, b: Iface) => { const sp = a.speed !== 'auto' ? a.speed : b.speed !== 'auto' ? b.speed : Math.min(a.max, b.max) as 10 | 100 | 1000; return { sp, du: a.duplex !== 'auto' ? a.duplex : b.duplex === 'auto' || sp === 1000 ? 'full' as const : 'half' as const } }
    const m = side(i, p.i), o = side(p.i, i); if (m.sp !== o.sp || m.sp > i.max || m.sp > p.i.max) return off('speed')
    return { up: true, speed: m.sp, dup: m.du, mismatch: m.du !== o.du, why: 'ok' }
  }
  /** Po každej zmene konfigurácie alebo kábla: hlásenia o linkách, zmazanie záznamov na spadnutých portoch, gratuitous ARP. */
  refresh() {
    this.ver++; this.rv++; this.wlan.update(); this.near = new Set(this.s.devs.filter(d => d.kind === 'switch' && d.ifs.some(i => !i.virt && this.last.get(d.id + i.name) !== this.link(d, i).up)).map(d => d.id)); for (let k = 0; k < 4 && this.l2.settle(); k++) this.ver++
    for (const d of this.s.devs) for (const i of d.ifs) {
      const k = d.id + i.name, was = this.last.get(k), l = this.link(d, i); if (was === l.up) continue; this.last.set(k, l.up)
      if (isIos(d) && d.on) { if (!i.up) this.log(d, `%LINK-5-CHANGED: Interface ${i.name}, changed state to administratively down`); else if (!parentOf(i.name) && !/^(Vlan|Tunnel)/.test(i.name)) this.log(d, `%LINK-3-UPDOWN: Interface ${i.name}, changed state to ${l.up ? 'up' : 'down'}`); this.log(d, `%LINEPROTO-5-UPDOWN: Line protocol on Interface ${i.name}, changed state to ${l.up ? 'up' : 'down'}`) }
      if (!l.up) { d.macs = d.macs.filter(m => m.port !== i.name); d.arp = d.arp.filter(a => a.ifn !== i.name); this.fhrp.down(d, i); if (i.l3) { this.v6.down(d, i); if (i.dhcp) this.svc.forget(d, i) } } else if (i.l3) { this.fhrp.up(d, i); this.announce(d, i); this.v6.up(d, i); if (i.dhcp) this.svc.start(d, i) }
    }
    this.fhrp.sync(); this.ospf.sync(); this.mgmt.sync(); this.l2.recover(); for (const d of this.s.devs) if (isIos(d)) for (const i of d.ifs) { const k = 'dx' + d.id + i.name, l = this.link(d, i), p = l.mismatch ? this.peer(d, i) : null, bad = !!p && isIos(p.d); if (bad && !this.last.get(k)) this.log(d, `%CDP-4-DUPLEX_MISMATCH: duplex mismatch discovered on ${i.name} (${l.dup === 'full' ? 'not ' : ''}half duplex), with ${p!.d.host} ${p!.i.name} (${l.dup === 'full' ? '' : 'not '}half duplex).`); this.last.set(k, bad) }
    this.chgFn.forEach(f => f())
  }
  /** Oznámi zmenu, ktorú si zariadenie urobilo samo, napríklad pri DHCP. */
  touched() { this.rv++; this.chgFn.forEach(f => f()) }
  announce(d: Device, i: Iface) { for (const a of i.ip) if (!i.ip.some(x => x.p === 32 && x === a)) this.at(5, () => this.sendArp(d, i, { op: 1, smac: i.mac, sip: a.a, tmac: '0'.repeat(12), tip: a.a }, BCAST)) }
  plug(id: string, on: boolean) { this.s.cables.find(c => c.id === id)!.plugged = on; this.refresh() }
  newCable(id: string) { const c = this.s.cables.find(c => c.id === id)!; c.plugged = false; this.refresh(); c.noise = 0; c.plugged = true; this.refresh() }
  apply(d: Device, c: DevCfg) { const x = structuredClone(c); d.host = x.host; d.routes = x.routes; d.gw = x.gw; d.arpS = x.arpS; d.misc = x.misc; d.routes6 = x.routes6; d.dns = x.dns.map(a => ({ a })); d.dhcpd = x.dhcpd; d.ifs = d.ifs.filter(i => !made(i.name) || x.ifs.some(y => y.name === i.name)); for (const y of x.ifs) if (made(y.name) && !this.ifc(d, y.name)) this.virtual(d, y.name); for (const i of d.ifs) Object.assign(i, x.ifs.find(y => y.name === i.name)); if (d.kind === 'switch') for (const i of d.ifs) if (!i.virt || i.name.startsWith('Port-channel')) i.l3 = has(i.cfg, 'no switchport') }
  /** Rozhranie, ktoré vzniká príkazom: Loopback, SVI, Port-channel alebo podrozhranie routera */
  virtual(d: Device, name: string) { const par = parentOf(name), base = par ? this.ifc(d, par)! : d.ifs.find(i => i.name === 'Vlan1') ?? d.ifs[0], po = name.startsWith('Port-channel'), k = /^Vlan(\d+)$/.exec(name), mac = k ? (BigInt('0x' + base.mac) + BigInt(+k[1] % 256) + 64n).toString(16).padStart(12, '0') : po ? d.ifs.find(i => i.name.endsWith('/1'))!.mac : base.mac, i: Iface = { name, mac, up: true, l3: !po, virt: true, ip: [], speed: 'auto', duplex: 'auto', max: 1000, mtu: name.startsWith('Loopback') ? 1514 : name.startsWith('Tunnel') ? 1476 : 1500, desc: '', proxyArp: d.kind === 'switch' && !po ? false : par ? base.proxyArp : false, c: zero(), ip6: [], v6: false, auto6: false, dhcp: false, cfg: [] }; d.ifs.push(i); this.last.set(d.id + name, false); return i }
  remove(d: Device, name: string) { d.ifs = d.ifs.filter(i => i.name !== name); d.arp = d.arp.filter(a => a.ifn !== name); d.nd = d.nd.filter(a => a.ifn !== name); this.last.delete(d.id + name) }
  /** Reštart: running-config sa zahodí a načíta sa uložená konfigurácia. */
  reboot(d: Device) { if (!d.startup) d.ifs = d.ifs.filter(i => !made(i.name)); if (d.startup) this.apply(d, d.startup); else for (const i of d.ifs) { i.ip = []; i.up = d.kind === 'switch' && !i.virt; i.desc = ''; i.speed = i.duplex = 'auto'; i.ip6 = []; i.v6 = false; i.cfg = []; if (d.kind === 'switch') i.l3 = !!i.virt } for (const i of d.ifs) { delete i.err; delete i.sec; delete i.hs; delete i.vr } delete d.ospf; const im = val(d.misc, 'boot system'); d.ver = im && d.files?.[im]?.startsWith('IMAGE') ? im.slice(6) : undefined; d.nat = []; d.sa = []; d.hits = {}; d.qos = {}; if (d.clk) d.clk = { off: d.clk.off }; this.mgmt.boot(d); d.stp = {}; d.snoop = []; d.leases6 = []; if (d.novlan) { delete d.novlan; d.vlans = [{ id: 1, name: 'default' }] } if (!d.startup) { d.routes6 = []; d.dns = []; d.dhcpd = { pools: [], excl: [] }; d.routes = []; d.gw = null; d.arpS = []; d.misc = []; d.host = d.kind === 'switch' ? 'Switch' : 'Router' } d.arp = []; d.nd = []; d.leases = []; d.macs = []; d.log = []; this.tcp.reset(d); for (const v of d.svc) v.on = v.boot; for (const i of d.ifs) { i.c = zero(); this.last.set(d.id + i.name, false) } d.boot = this.s.t; this.refresh() }

  tx(d: Device, i: Iface, f: Frame) {
    if (i.wifi) { this.wlan.send(d, i, f); return } const l = this.link(d, i); if (!l.up) return; const p = this.peer(d, i)!, hop: Hop = { cable: p.c.id, d: d.id, i: i.name }; if (f.ip?.path) f = { ...f, ip: { ...f.ip, path: [...f.ip.path, hop] } }
    i.c.outP++; i.c.outB += f.len; this.cap(d, i, 'out', f); const k = f.len / 1518
    if (l.mismatch && this.rnd() < .35 * k) { this.clash(i, p.i, l.dup); return }
    if (p.c.noise && this.rnd() < 1 - (1 - p.c.noise) ** k) { p.i.c.crc++; p.i.c.inErr++; return }
    if (f.len - 18 - (f.vlan === undefined ? 0 : 4) > Math.max(1500, p.i.mtu)) { p.i.c.giants++; p.i.c.inErr++; return }
    this.at(.03 + f.len * 8 / l.speed / 1000, () => this.rx(p.d, p.i, f))
  }
  /** Strata pri rozdielnom duplexe: half strana vidí late collisions, full strana poškodené rámce. */
  clash(a: Iface, b: Iface, mine: 'full' | 'half', n = 1) { const [h, f] = mine === 'half' ? [a, b] : [b, a]; h.c.late += n; h.c.coll += n; h.c.outErr += n; f.c.crc += n; f.c.inErr += n; f.c.runts += Math.ceil(n / 2) }
  cap(d: Device, i: Iface, dir: 'in' | 'out', f: Frame) { if (this.capFn.size) { const c = { n: ++this.capN, t: this.s.t, d: d.id, i: i.name, dir, f }; this.capFn.forEach(g => g(c)) } }
  private rx(d: Device, i: Iface, f: Frame) {
    if (!this.link(d, i).up) return; i.c.inP++; i.c.inB += f.len; if (f.dst === BCAST) i.c.bc++; this.cap(d, i, 'in', f)
    if (f.bpdu) return; if (d.kind === 'switch' && !i.l3) this.bridge(d, i, f); else if (d.kind === 'ap' || d.kind === 'wlc') this.wlan.wired(d, i, f)
    else { let o = i; if (i.l3 && d.kind === 'switch') { const c = chan(i), P = c && this.ifc(d, 'Port-channel' + c.id); if (P?.l3) { if (!this.l2.bundle(d, P).includes(i)) return; o = P; o.c.inP++; o.c.inB += f.len } } if (d.kind === 'router') { const x = d.ifs.find(s => parentOf(s.name) === i.name && s.up && (f.vlan !== undefined ? val(s.cfg, 'encapsulation dot1Q')?.split(' ')[0] === String(f.vlan) : val(s.cfg, 'encapsulation dot1Q')?.endsWith(' native'))); if (x) { o = x; f = f.vlan === undefined ? f : { ...f, vlan: undefined, len: f.len - 4 }; o.c.inP++; o.c.inB += f.len } } if (f.vlan !== undefined) return; if (this.mine(d, o, f)) this.up(d, o, f) }
  }
  /** Je rámec určený tomuto rozhraniu? Vlastná adresa, broadcast, skupina, do ktorej patrí, alebo virtuálna adresa HSRP. */
  mine(d: Device, i: Iface, f: Frame) { return f.dst === i.mac || f.dst === BCAST || !!(f.ip6 && this.v6.member(i, d, f.dst)) || this.fhrp.mac(d, i, f.dst) || this.ospf.mac(d, i, f.dst) }

  // ---- switching ----
  private bridge(d: Device, i: Iface | null, f: Frame, vlan = 1) {
    if ((f.h ?? 0) > 12) return; let p: Port | null = null, v = vlan, s = this.l2.sw(d); if (i) { const x = this.l2.ingress(d, i, f); if (!x) return; ({ s, p, v, f } = x) } d.macs = d.macs.filter(m => this.s.t - m.t < MAC_AGE)
    if (i) { const svi = this.ifc(d, 'Vlan' + v); if (svi && this.link(d, svi).up && this.mine(d, svi, f)) { svi.c.inP++; svi.c.inB += f.len; this.up(d, svi, f); if (f.dst === svi.mac || this.fhrp.mac(d, svi, f.dst, true)) return } }
    f = { ...f, h: (f.h ?? 0) + 1 }; for (const o of this.l2.egress(s, v, f, p)) this.tx(d, o.i, o.f)
  }
  send(d: Device, i: Iface, f: Frame) {
    if (!i.virt) { this.tx(d, i, f); return } if (!this.link(d, i).up) return; i.c.outP++; i.c.outB += f.len; if (i.name.startsWith('Port-channel')) { const M = this.l2.bundle(d, i); if (M.length) this.tx(d, this.l2.pickMember(d, M, f), f); return } if (d.kind === 'switch') { this.bridge(d, null, f, +i.name.slice(4)); return } if (d.kind === 'ap' || d.kind === 'wlc') { this.wlan.own(d, i, f); return }
    const par = parentOf(i.name), e = val(i.cfg, 'encapsulation dot1Q')?.split(' '); if (par && e) this.tx(d, this.ifc(d, par)!, e[1] === 'native' ? f : { ...f, vlan: +e[0], len: f.len + 4 })
  }

  // ---- ARP ----
  sendArp(d: Device, i: Iface, arp: Arp, dst: string, src = i.mac) { this.send(d, i, { src, dst, type: 0x0806, len: 64, arp }) }
  up(d: Device, i: Iface, f: Frame) { if (f.arp) this.arpIn(d, i, f.arp); else if (f.ip) this.ipIn(d, i, f.ip); else if (f.ip6) this.v6.input(d, i, f.ip6) }
  private arpIn(d: Device, i: Iface, a: Arp) {
    const vip = this.fhrp.vmac(d, i, a.tip), mine = !!vip || i.ip.some(x => x.a === a.tip) || this.nat.owns(d, i, a.tip); if (i.ip.some(x => x.a === a.sip) && a.smac !== i.mac) { if (isIos(d)) this.log(d, `%IP-4-DUPADDR: Duplicate address ${str(a.sip)} on ${i.name}, sourced by ${a.smac.replace(/(....)(?!$)/g, '$1.')}`); if (mine && a.op === 1 && a.sip === a.tip) this.at(1, () => this.sendArp(d, i, { op: 2, smac: i.mac, sip: a.tip, tmac: a.smac, tip: a.sip }, a.smac)); return }
    const e = d.arp.find(x => x.ip === a.sip && x.ifn === i.name), lock = e?.st === 'ok' && d.kind === 'linux' && this.s.t - e.t < 1000
    if (e && !lock) { const pend = e.st !== 'ok'; e.mac = a.smac; e.t = this.s.t; e.st = 'ok'; if (pend) this.flush(d, i, a.sip) } else if (!e && mine && a.sip) d.arp.push({ ip: a.sip, mac: a.smac, ifn: i.name, t: this.s.t, st: 'ok' })
    if (a.op !== 1 || a.sip === a.tip) return
    const reply = () => this.at(isIos(d) ? .4 : .1, () => this.sendArp(d, i, { op: 2, smac: vip ?? i.mac, sip: a.tip, tmac: a.smac, tip: a.sip }, a.smac, vip ?? undefined))
    if (mine) reply(); else if (forwards(d) && i.proxyArp && i.ip.some(x => inNet(a.sip, x.a, x.p))) { const r = this.lookup(d, a.tip); if (r && r.out !== i.name) reply() }
  }
  private flush(d: Device, i: Iface, a: number) { const k = `${d.id}|${i.name}|${a}`, w = this.wait.get(k); this.wait.delete(k); w?.forEach(p => this.arpTx(d, i, a, p)) }
  /** Nájde MAC adresu next hopu. Cisco prvý paket pri neznámej adrese zahodí, Linux ho nechá čakať. */
  private arpTx(d: Device, i: Iface, nh: number, p: Ip) {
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
  rib(d: Device, vrf?: string): RibRoute[] {
    const k = `${d.id}|${vrf ?? ''}|${d.gw}|${d.routes.length}`, key = this.ver * 1e6 + this.rv; if (this.ribV !== key) { this.ribs.clear(); this.ribV = key } const c = this.ribs.get(k); if (c && isIos(d)) return c; const r = this.ribOf(d, vrf); this.ribs.set(k, r); return r
  }
  private ribOf(d: Device, vrf?: string): RibRoute[] {
    const out: RibRoute[] = [], host = !forwards(d)
    for (const i of d.ifs) if (i.l3 && vrfOf(i) === vrf && (d.kind === 'linux' ? i.up && d.on : this.link(d, i).up)) for (const a of i.ip) { out.push({ src: 'C', n: netOf(a.a, a.p), p: a.p, ad: 0, out: i.name }); if (!host && a.p < 32) out.push({ src: 'L', n: a.a, p: 32, ad: 0, out: i.name }) }
    const st = [...d.routes.filter(r => r.vrf === vrf), ...(!vrf && !forwards(d) && isIos(d) && d.gw !== null ? [{ n: 0, p: 0, nh: d.gw, ad: 1 }] : [])], conn = out.filter(r => r.src === 'C')
    const cand: RibRoute[] = []; for (const r of st) { if (r.nh === undefined) { if (r.dev === 'Null0') cand.push({ ...r, src: 'S', out: 'Null0' }); else if (conn.some(c => c.out === r.dev)) cand.push({ ...r, src: 'S', out: r.dev! }); continue }
      const c = conn.filter(c => inNet(r.nh!, c.n, c.p) && (!r.dev || r.dev === c.out)).sort((a, b) => b.p - a.p)[0]; if (c) cand.push({ ...r, src: 'S', out: c.out, via: r.nh }); else { const via = st.find(x => x !== r && x.p > 0 && x.nh !== undefined && inNet(r.nh!, x.n, x.p) && conn.some(c => inNet(x.nh!, c.n, c.p))); if (via) cand.push({ ...r, src: 'S', out: conn.find(c => inNet(via.nh!, c.n, c.p))!.out, via: via.nh }) } }
    // cesty z OSPF platia, iba kým je rozhranie k susedovi hore
    if (!vrf && d.ospf?.v2) for (const r of d.ospf.v2.rt) { const L = r.nh.filter(h => conn.some(c => c.out === h.ifn)) as { ifn: string; via?: number }[]; if (!L.length) continue; const [a, ...b] = L; cand.push({ src: 'O', n: r.n as number, p: r.p, ad: +(val(this.ospfCfg(d), 'distance') ?? 110), out: a.ifn, ...(a.via !== undefined ? { nh: a.via, via: a.via } : {}), metric: r.cost, t: r.t, ...(r.ext ? { ext: true as const } : {}), ...(b.length ? { alt: b.map(h => ({ out: h.ifn, via: h.via })) } : {}) }) }
    // z rovnakých prefixov vyhrá nižšia administrative distance, rovnocenné statické cesty sa použijú spolu
    const best = new Map<string, RibRoute>(); for (const r of cand) { const k = r.n + '/' + r.p, o = best.get(k); if (!o || r.ad < o.ad) best.set(k, r); else if (r.ad === o.ad && r.src === 'S' && o.src === 'S' && isIos(d) && (r.via !== o.via || r.out !== o.out)) (o.alt ??= []).push({ out: r.out, via: r.via }) }
    for (const r of best.values()) if (!out.some(o => o.n === r.n && o.p === r.p)) out.push(r)
    return out
  }
  private ospfCfg(d: Device) { return d.misc.find(x => x.startsWith('router ospf '))?.split('|') ?? [] }
  /** Longest Prefix Match */
  lookup(d: Device, a: number, vrf?: string): RibRoute | null { let b: RibRoute | null = null; for (const r of this.rib(d, vrf)) if (inNet(a, r.n, r.p) && (!b || r.p > b.p)) b = r; return b?.out === 'Null0' ? null : b }
  /** Existuje cesta, ktorá nevedie cez tunel? Volá sa iba počas zisťovania stavu tunelov. */
  direct(d: Device, a: number) { return this.ribOf(d).some(r => inNet(a, r.n, r.p) && !r.out.startsWith('Tunnel')) }
  /** Pri viacerých rovnocenných cestách vyberie jednu podľa zdroja a cieľa, takže jeden tok ide vždy rovnako. */
  private hop(r: RibRoute, p: { src: number; dst: number }): { out: string; via?: number } { if (!r.alt) return r; const L = [{ out: r.out, via: r.via }, ...r.alt], h = Math.imul((p.src ^ (p.dst >>> 3) ^ p.dst) >>> 0, 0x9e3779b1) >>> 16; return L[h % L.length] }
  own(d: Device, a: number) { return this.fhrp.vip(d, a) || d.ifs.some(i => i.l3 && i.up && i.ip.some(x => x.a === a)) }
  srcFor(d: Device, a: number): number | null { const r = this.lookup(d, a); if (!r) return this.own(d, a) ? a : null; const i = this.ifc(d, r.out)!, nh = r.via ?? a; return (i.ip.find(x => inNet(nh, x.a, x.p)) ?? i.ip[0])?.a ?? null }
  /** Odošle vlastný paket zariadenia. 'big' znamená, že sa pre DF nezmestí do MTU rozhrania. Výstupný ACL vlastné pakety routera nefiltruje. */
  sendIp(d: Device, p: Omit<Ip, 'id' | 'mf' | 'off'>, vrf?: string): 'ok' | 'noroute' | 'big' {
    const q: Ip = { ...p, id: ++this.s.seq & 0xffff, mf: false, off: 0 }; if (!vrf && this.own(d, q.dst)) { this.at(.05, () => this.deliver(d, q)); return 'ok' }
    const r = this.lookup(d, q.dst, vrf); if (!r) return 'noroute'; const h = this.hop(r, q), i = this.ifc(d, h.out)!; if (q.len > i.mtu && q.df) return 'big'
    if (q.proto !== 50 && isIos(d)) { const c = this.vpn.match(d, i, q); if (c) return this.vpn.encrypt(d, i, c, q) }
    this.emit(d, i, h.via ?? q.dst, q); return 'ok'
  }
  /** Paket pre konkrétneho suseda na danom rozhraní */
  sendVia(d: Device, i: Iface, nh: number, p: Omit<Ip, 'id' | 'mf' | 'off'>) { this.emit(d, i, nh, { ...p, id: ++this.s.seq & 0xffff, mf: false, off: 0 }) }
  /** Paket pre skupinu na jednom rozhraní, napríklad OSPF Hello */
  multi(d: Device, i: Iface, mac: string, p: Omit<Ip, 'id' | 'mf' | 'off'>, src = i.mac) { const q: Ip = { ...p, id: ++this.s.seq & 0xffff, mf: false, off: 0 }; if (i.name.startsWith('Tunnel')) this.vpn.gre(d, i, q); else this.send(d, i, { src, dst: mac, type: 0x0800, len: Math.max(64, q.len + 18), ip: q }) }
  emit(d: Device, i: Iface, nh: number, p: Ip) {
    if (i.name.startsWith('Tunnel')) { this.vpn.gre(d, i, p); return }
    const go = () => { if (p.len <= i.mtu) { this.arpTx(d, i, nh, p); return } const max = (i.mtu - 20) & ~7, data = p.len - 20; for (let o = 0; o < data; o += max) { const n = Math.min(max, data - o); this.arpTx(d, i, nh, { ...p, len: n + 20, off: p.off + o, mf: p.mf || o + n < data }) } }
    if (this.qos.on(d, i)) this.qos.push(d, i, p, go); else go()
  }
  private aclLog(d: Device, name: string, e: Ace, p: Ip) { const l = p.tcp ?? p.udp, k = `${d.id}|${name}|${e.seq}|${p.src}|${p.dst}|${l?.dp ?? ''}`, t = this.unreach.get(k) ?? -1e9; if (this.s.t - t < 300_000) return; this.unreach.set(k, this.s.t); const act = e.act === 'permit' ? 'permitted' : 'denied'; this.log(d, l ? `%SEC-6-IPACCESSLOGP: list ${name} ${act} ${p.tcp ? 'tcp' : 'udp'} ${str(p.src)}(${l.sp}) -> ${str(p.dst)}(${l.dp}), 1 packet` : p.icmp ? `%SEC-6-IPACCESSLOGDP: list ${name} ${act} icmp ${str(p.src)} -> ${str(p.dst)} (${p.icmp.type}/${p.icmp.code}), 1 packet` : `%SEC-6-IPACCESSLOGNP: list ${name} ${act} ${p.proto} ${str(p.src)} -> ${str(p.dst)}, 1 packet`) }
  /** Prejde paket cez ACL na rozhraní? Pri zákaze pošle odosielateľovi ICMP Administratively Prohibited. */
  private filter(d: Device, i: Iface, dir: 'in' | 'out', p: Ip, back = i): boolean { if (!isIos(d)) return true; const n = groupOf(i, dir); if (!n) return true; const r = check4(d, n, p); if (r.e?.log) this.aclLog(d, n, r.e, p); if (!r.ok) this.deny(d, p, 13, back); return r.ok }
  /** ICMP Unreachable najviac raz za pol sekundy pre jedného odosielateľa */
  private deny(d: Device, p: Ip, code: number, i: Iface) { const k = d.id + p.src, l = this.unreach.get(k) ?? -1e9; if (this.s.t - l >= 500) { this.unreach.set(k, this.s.t); this.err(d, p, 3, code, i.ip[0]?.a) } }
  /**
   * Prijatý paket v poradí, v akom ho spracuje router: vstupný ACL, označenie QoS, IPsec a GRE, NAT z outside,
   * smerovanie, NAT do outside, šifrovanie a výstupný ACL.
   */
  ipIn(d: Device, i: Iface, p: Ip, dec = false) {
    if (d.kind === 'linux' && !allowed(d, p, this.tcp)) return
    if (!dec && !this.filter(d, i, 'in', p)) return
    if (p.dst === 0xffffffff || p.dst >>> 28 === 14) { if (p.ospf) this.ospf.input(d, i, p.src, p.ospf); else if (p.vrrp) this.fhrp.vrIn(d, i, p.src, p.vrrp); else if (p.udp) this.svc.udp(d, p.src, p.dst, p.udp, i); return }
    if (isIos(d)) { const m = this.qos.mark(d, i, p); if (!m) return; p = m; if (!dec && this.vpn.plain(d, i, p)) return }
    if (p.ospf && this.own(d, p.dst)) { this.ospf.input(d, i, p.src, p.ospf); return } if ((p.gre || p.esp) && this.own(d, p.dst)) { this.vpn.input(d, i, p); return }
    const raw = p; if (isIos(d)) { p = this.nat.in(d, p, i); if (p === raw && this.nat.owns(d, i, p.dst) && !this.own(d, p.dst)) return }
    if (this.own(d, p.dst) || i.ip.some(x => p.dst === ((netOf(x.a, x.p) | ~(x.p ? (0xffffffff << (32 - x.p)) : 0)) >>> 0))) { this.deliver(d, p, vrfOf(i)); return }
    if (!forwards(d)) return
    if (p.ttl <= 1) { this.err(d, raw, 11, 0, i.ip[0]?.a); return }
    const r = this.lookup(d, p.dst, vrfOf(i)); if (!r) { this.deny(d, raw, 1, i); return }
    const h = this.hop(r, p), o = this.ifc(d, h.out)!; let q: Ip = { ...p, ttl: p.ttl - 1 }
    if (isIos(d) && this.nat.on(d) && this.nat.inside(i) && this.nat.outside(o)) { const x = this.nat.out(d, q, o); if (!x) { this.deny(d, raw, 1, i); return } q = x }
    const c = isIos(d) ? this.vpn.match(d, o, q) : null; if (c) { this.at(.05, () => { if (this.vpn.encrypt(d, o, c, q) === 'big') this.err(d, raw, 3, 4, i.ip[0]?.a, o.mtu - 62) }); return }
    if (!this.filter(d, o, 'out', q, i)) return
    if (q.len > o.mtu && q.df) { this.err(d, raw, 3, 4, i.ip[0]?.a, o.mtu); return }
    this.at(.05, () => this.emit(d, o, h.via ?? q.dst, q))
  }
  private err(d: Device, p: Ip, type: number, code: number, src?: number, mtu?: number) { if ((p.icmp && [3, 11].includes(p.icmp.type)) || p.dst >>> 28 === 14 || p.dst === 0xffffffff || !p.src) return; const s = src ?? this.srcFor(d, p.src); if (s) this.sendIp(d, { src: s, dst: p.src, ttl: isIos(d) ? 255 : 64, proto: 1, df: false, len: 56, icmp: { type, code, id: 0, seq: 0, len: 28, inner: p, ...(mtu ? { mtu } : {}) } }) }
  private deliver(d: Device, p: Ip, vrf?: string) {
    if (p.mf || p.off) { const k = `${d.id}|${p.src}|${p.id}`, got = (this.frag.get(k) ?? 0) + p.len - 20, whole = 8 + (p.icmp?.len ?? 0); if (got < whole) { this.frag.set(k, got); return } this.frag.delete(k); p = { ...p, mf: false, off: 0, len: whole + 20 } }
    if (p.icmp?.type === 8) { const src = this.own(d, p.dst) ? p.dst : this.srcFor(d, p.src); if (src) this.sendIp(d, { src, dst: p.src, ttl: isIos(d) ? 255 : 64, proto: 1, df: p.df && p.len <= 1500, len: p.len, ...(p.dscp ? { dscp: p.dscp } : {}), icmp: { ...p.icmp, type: 0 }, ...(p.path ? { path: p.path } : {}) }, vrf); return }
    if (p.ospf || p.gre || p.esp || p.vrrp) return; if (p.udp) { if (!this.svc.udp(d, p.src, p.dst, p.udp, undefined, p)) this.err(d, p, 3, 3, p.dst); return }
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
    for (const h of hops) { const x = this.dev(h.d), i = this.ifc(x, h.i)!; if (forwards(x)) mtu = Math.min(mtu, i.mtu) }
    let cap = 1000, ok = 1; for (const h of fwd) { const x = this.dev(h.d), i = this.ifc(x, h.i)!, p = this.peer(x, i)!, l = this.link(x, i); if (mtu > Math.max(1500, p.i.mtu) || (p.d.kind === 'switch' && mtu > p.i.mtu)) return { mbps: 0, retr: 6, why: 'blackhole' }; cap = Math.min(cap, this.qos.cap(x, i), i.wifi ? this.wlan.rate(x, i) : l.speed * (l.dup === 'half' ? .55 : 1)); if (l.mismatch) ok *= .93; ok *= 1 - p.c.noise }
    const loss = 1 - ok, mss = mtu - 40, wire = cap * mss / (mtu + 38), mbps = loss > 1e-6 ? Math.min(wire, mss * 8 / 1000 / (1.2 + loss * 200) * 1.22 / Math.sqrt(loss)) : wire, j = 1 + (this.rnd() - .5) * .03, rate = mbps * j, n = Math.round(rate * 1e6 * sec / 8 / mss)
    for (const h of fwd) { const x = this.dev(h.d), i = this.ifc(x, h.i)!, p = this.peer(x, i)!, l = this.link(x, i); i.c.outP += n; i.c.outB += n * (mtu + 18); const bad = Math.round(n * (1 - (1 - p.c.noise) * (l.mismatch ? .93 : 1))); p.i.c.inP += n - bad; p.i.c.inB += (n - bad) * (mtu + 18); if (l.mismatch) this.clash(i, p.i, l.dup, bad); else { p.i.c.crc += bad; p.i.c.inErr += bad } }
    return { mbps: rate, retr: Math.round(n * loss), why: 'ok' }
  }
  clone() { return new Net(structuredClone(this.s)) }
}

// ---- stavanie siete ----
const OUI: Record<Kind, string> = { router: '70db98', switch: '0cd996', linux: '3cecef', cloud: '001a2b', ap: '58971e', wlc: 'f8b7e2' }
export interface IfSpec { ip?: string; ip6?: string; dhcp?: boolean; speed?: Iface['speed']; duplex?: Iface['duplex']; mtu?: number; desc?: string; up?: boolean }
/** Deterministický staviteľ: rovnaké volania dajú rovnaké MAC adresy. */
export class Builder {
  s: NetState; k = 0
  constructor(seed: number, epoch = Date.UTC(2026, 11, 26, 7, 30)) { this.s = { devs: [], cables: [], t: 0, epoch, rng: (seed ^ 0x9e3779b9) >>> 0, seq: seed & 0xff } }
  private mac(k: Kind) { this.k++; return OUI[k] + ((this.s.rng + this.k * 0x1f35) & 0xffffff).toString(16).padStart(6, '0') }
  private iface(k: Kind, name: string, max: Iface['max'], o: IfSpec = {}, x: Partial<Iface> = {}): Iface { const c = o.ip?.split('/'); return { name, mac: this.mac(k), up: o.up ?? true, l3: k !== 'switch', ip: c ? [{ a: IP(c[0]), p: +c[1] }] : [], speed: o.speed ?? 'auto', duplex: o.duplex ?? 'auto', max, mtu: o.mtu ?? 1500, desc: o.desc ?? '', proxyArp: false, c: zero(), ip6: o.ip6 ? [{ a: ip6(o.ip6.split('/')[0]), p: +o.ip6.split('/')[1], how: 'static' }] : [], v6: k === 'linux', auto6: k === 'linux', dhcp: !!o.dhcp, cfg: [], ...x } }
  private add(d: Partial<Device> & Pick<Device, 'id' | 'kind' | 'model' | 'host' | 'ifs'>) { const x: Device = { label: '', x: 0, y: 0, routes: [], gw: null, arpS: [], misc: [], startup: null, arp: [], macs: [], on: true, boot: 0, log: [], nd: [], routes6: [], svc: [], conns: [], leases: [], dhcpd: { pools: [], excl: [] }, dns: [], zone: [], fwd: null, ...d }; x.svc = defaultServices(x); this.s.devs.push(x); return x }
  router(id: string, host: string, ifs: Record<string, IfSpec>, routes: string[] = [], o: Partial<Device> = {}) {
    const names = ['GigabitEthernet0/0/0', 'GigabitEthernet0/0/1', 'GigabitEthernet0/1/0'], d = this.add({ id, kind: 'router', model: 'ISR4331', host, ifs: names.map(n => this.iface('router', n, 1000, ifs[shortIf(n)] ?? { up: false })), ...o }); d.routes = routes.map(r => { const [a, nh] = r.split(' '), [n, p] = a.split('/'); return { n: IP(n), p: +p, nh: IP(nh), ad: 1 } }); return d }
  switch(id: string, host: string, mgmt: { ip: string; gw: string } | null, desc: Record<string, string> = {}, o: Partial<Device> = {}) {
    const ifs = [...Array.from({ length: 24 }, (_, k) => this.iface('switch', `FastEthernet0/${k + 1}`, 100, { desc: desc[`Fa0/${k + 1}`] })), ...[1, 2].map(k => this.iface('switch', `GigabitEthernet0/${k}`, 1000, { desc: desc[`Gi0/${k}`] })), this.iface('switch', 'Vlan1', 1000, mgmt ? { ip: mgmt.ip } : { up: false }, { virt: true, l3: true })]
    return this.add({ id, kind: 'switch', model: 'WS-C2960-24TT-L', host, ifs, gw: mgmt ? IP(mgmt.gw) : null, misc: [...STD], vlans: [{ id: 1, name: 'default' }], ...o }) }
  /** L3 switch: 24 gigabitových portov, dva uplinky a Vlan1 */
  l3(id: string, host: string, o: Partial<Device> = {}) { const ifs = [...Array.from({ length: 24 }, (_, k) => this.iface('switch', `GigabitEthernet1/0/${k + 1}`, 1000)), ...[1, 2].map(k => this.iface('switch', `GigabitEthernet1/1/${k}`, 1000)), this.iface('switch', 'Vlan1', 1000, { up: false }, { virt: true, l3: true })]; return this.add({ id, kind: 'switch', model: 'WS-C3650-24TS', host, ifs, misc: [...STD], vlans: [{ id: 1, name: 'default' }], ...o }) }
  /** Access point s jedným káblovým portom a dvomi rádiami, alebo WLC */
  wl(id: string, kind: 'ap' | 'wlc', host: string, addr: string | undefined, gw: string | null, wl: Wl, o: Partial<Device> = {}) { const d = this.add({ id, kind, model: kind === 'ap' ? 'AIR-AP' : 'AIR-CT', host, ifs: [this.iface(kind, 'GigabitEthernet0', 1000, { ip: addr })], wl, ...o }); if (gw) d.routes = [{ n: 0, p: 0, nh: IP(gw), ad: 0 }]; return d }
  host(id: string, host: string, addr: string | undefined, gw: string | null, o: Partial<Device> & { nic?: string; spec?: IfSpec } = {}) { const { nic = 'eth0', spec, ...x } = o, d = this.add({ id, kind: 'linux', model: 'Workstation', host, ifs: [this.iface('linux', nic, 1000, { ip: addr, ...spec })], ...x }); if (gw) d.routes = [{ n: 0, p: 0, nh: IP(gw), dev: nic, ad: 0 }]; return d }
  /** Sieť poskytovateľa. more sú ďalšie linky k zákazníkom: wan1, wan2 */
  cloud(id: string, host: string, addr: string, inside: string[], routes: string[], o: Partial<Device> = {}, more: string[] = []) { const d = this.add({ id, kind: 'cloud', model: 'Provider', host, ifs: [this.iface('cloud', 'wan0', 1000, { ip: addr }), ...more.map((a, k) => this.iface('cloud', 'wan' + (k + 1), 1000, { ip: a })), ...inside.map((a, k) => this.iface('cloud', `net${k}`, 1000, { ip: a }, { virt: true }))], ...o }); d.routes = routes.map(r => { const [a, nh] = r.split(' '), [n, p] = a.split('/'); return { n: IP(n), p: +p, nh: IP(nh), ad: 1 } }); return d }
  cable(a: string, b: string) { const e = (x: string): End => { const [d, i] = x.split(':'), v = this.s.devs.find(q => q.id === d)!; const f = v.ifs.find(q => shortIf(q.name) === i || q.name === i); if (!f) throw new Error('no iface ' + x); return { d, i: f.name } }; const c: Cable = { id: 'c' + (this.s.cables.length + 1), a: e(a), b: e(b), plugged: true, noise: 0 }; this.s.cables.push(c); return c }
  done() { for (const d of this.s.devs) d.startup = cfgOf(d); return new Net(this.s) }
}
export const text = (a: Addr) => typeof a === 'number' ? str(a) : str6(a)
export { on6 }
export type { Icmp }
