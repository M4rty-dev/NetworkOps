import { ANY6, eui64, in6, isLL, isMC, lla, mcMac, net6, NODES, ROUTERS, solicited, str6 } from './ip6'
import { has, isL3, val } from './l2'
import type { Net } from './net'
import { check6 } from './acl'
import type { Addr6, Device, Icmp6, Iface, Ip6, NdEntry, RibRoute6 } from './types'

const REACH = 30_000, LIFE = 1_800_000, RA_EVERY = 200_000
type Fn = (p: Ip6, t: number, i: Iface | null) => void
const ios = (d: Device) => d.kind === 'router' || d.kind === 'switch'
/** Router preposiela IPv6 až po príkaze ipv6 unicast-routing. */
export const routes6 = (d: Device) => d.kind === 'cloud' || ((d.kind === 'router' || isL3(d)) && d.misc.includes('ipv6 unicast-routing'))
/** IPv6 beží na rozhraní, keď je zapnuté priamo alebo keď má rozhranie nastavenú adresu. */
/** Router, ktorý si adresu berie zo siete ako klient */
const asClient = (i: Iface) => has(i.cfg, 'ipv6 address autoconfig') || has(i.cfg, 'ipv6 address autoconfig default') || has(i.cfg, 'ipv6 address dhcp')
export const on6 = (i: Iface) => i.l3 && (i.v6 || asClient(i) || i.ip6.some(a => a.how === 'static' || a.how === 'eui' || a.how === 'll-static'))
export const ll = (i: Iface) => i.ip6.find(a => isLL(a.a))

/** IPv6 nad tou istou sieťou: Neighbor Discovery, SLAAC, smerovanie a ICMPv6. */
export class V6 {
  private wait = new Map<string, Ip6[]>(); private fn = new Map<string, Set<Fn>>(); private seq = 0; private loops = new Set<string>()
  constructor(private net: Net) { for (const d of net.s.devs) for (const i of d.ifs) if (on6(i)) { this.fix(i); if (routes6(d)) { this.loop(d, i); net.at(30, () => this.advertise(d, i)) } if ((i.auto6 || asClient(i)) && net.link(d, i).up) this.solicit(d, i) } }
  on(d: string, f: Fn) { const s = this.fn.get(d) ?? new Set(); s.add(f); this.fn.set(d, s); return () => { s.delete(f) } }

  // ---- adresy ----
  /** Link-local adresu dostane každé rozhranie s IPv6 samo, bez IPv6 sa všetky odvodené adresy zmažú. */
  fix(i: Iface) { if (!on6(i)) { i.ip6 = []; return } if (!ll(i)) i.ip6.unshift({ a: lla(i.mac), p: 64, how: 'll' }); if (i.ip6.some(a => a.how === 'll-static')) i.ip6 = i.ip6.filter(a => a.how !== 'll') }
  own(d: Device, a: string) { return d.ifs.some(i => i.l3 && i.up && i.ip6.some(x => x.a === a && !x.dup)) }
  member(i: Iface, d: Device, mac: string) { return on6(i) && (mac === mcMac(NODES) || (routes6(d) && (mac === mcMac(ROUTERS) || (mac === '333300010002' && i.cfg.some(x => x.startsWith('ipv6 dhcp'))))) || i.ip6.some(x => mac === mcMac(solicited(x.a)))) }
  /** Rozhranie práve nabehlo alebo sa mu zmenili adresy. */
  up(d: Device, i: Iface) {
    this.fix(i); if (!on6(i) || !this.net.link(d, i).up) return; for (const a of i.ip6) this.dad(d, i, a)
    if (routes6(d)) { this.loop(d, i); this.net.at(20, () => this.advertise(d, i)) } if (i.auto6 || asClient(i)) this.solicit(d, i)
  }
  down(d: Device, i: Iface) { d.nd = d.nd.filter(n => n.ifn !== i.name); d.routes6 = d.routes6.filter(r => !(r.ra !== undefined && r.dev === i.name)); this.net.dhcp6.forget(d, i); i.ip6 = i.ip6.filter(a => a.how !== 'slaac').map(({ dup: _, ...a }) => a) }
  /** Duplicate Address Detection: spýta sa na vlastnú adresu s neurčeným zdrojom. */
  dad(d: Device, i: Iface, a: Addr6) { delete a.dup; this.net.at(3, () => this.tx(d, i, { src: ANY6, dst: solicited(a.a), hl: 255, nh: 58, len: 24, icmp: this.icmp(135, { target: a.a }) }, mcMac(solicited(a.a)))) }
  private icmp(type: number, o: Partial<Icmp6> = {}): Icmp6 { return { type, code: 0, id: 0, seq: 0, len: 0, ...o } }
  solicit(d: Device, i: Iface) { for (const t of [10, 4000]) this.net.at(t, () => { if ((i.auto6 || asClient(i)) && ll(i) && !d.routes6.some(r => r.ra !== undefined && r.dev === i.name)) this.tx(d, i, { src: ll(i)!.a, dst: ROUTERS, hl: 255, nh: 58, len: 16, icmp: this.icmp(133, { lladdr: i.mac }) }, mcMac(ROUTERS)) }) }
  private loop(d: Device, i: Iface) { const k = d.id + i.name; if (this.loops.has(k)) return; this.loops.add(k); const f = () => { if (!this.net.s.devs.includes(d)) return; this.advertise(d, i); this.net.at(RA_EVERY, f) }; this.net.at(RA_EVERY, f) }
  /** Router Advertisement: prefixy rozhrania a doba, počas ktorej má slúžiť ako default gateway */
  advertise(d: Device, i: Iface, life = LIFE / 1000) { const l = ll(i); if (!l || i.name.startsWith('Loopback') || d.kind === 'cloud' || has(i.cfg, 'ipv6 nd ra suppress all') || (life && !routes6(d)) || !this.net.link(d, i).up) return; const prefixes = i.ip6.filter(a => !isLL(a.a) && !a.dup).map(a => ({ n: net6(a.a, a.p), p: a.p, auto: !has(i.cfg, 'ipv6 nd prefix default no-autoconfig') && !i.cfg.some(x => x.startsWith('ipv6 nd prefix ') && x.endsWith(' no-autoconfig') && this.net.addrOf(x.split(' ')[3].split('/')[0]) === net6(a.a, a.p)) })); this.tx(d, i, { src: l.a, dst: NODES, hl: 255, nh: 58, len: 24 + 32 * prefixes.length, icmp: this.icmp(134, { lladdr: i.mac, prefixes, life, router: true, m: has(i.cfg, 'ipv6 nd managed-config-flag'), o: has(i.cfg, 'ipv6 nd other-config-flag') }) }, mcMac(NODES)) }
  private learn(d: Device, i: Iface, p: Ip6) {
    const c = p.icmp!, P = c.prefixes ?? []; const cl = asClient(i), way = val(i.cfg, 'ipv6 address'); if (!cl && (!i.auto6 || routes6(d))) return; d.routes6 = d.routes6.filter(r => !(r.ra !== undefined && r.dev === i.name && (r.nh === p.src || r.nh === undefined))); if (c.life && (!cl || way === 'autoconfig default')) d.routes6.push({ n: ANY6, p: 0, nh: p.src, dev: i.name, ad: 1, ra: this.net.s.t })
    // SLAAC funguje iba s prefixom /64, iný sa dá použiť len na priame doručenie
    const keep = P.filter(x => x.auto && x.p === 64 && way !== 'dhcp'); if (!ios(d)) for (const x of P) if (!keep.includes(x)) d.routes6.push({ n: x.n, p: x.p, dev: i.name, ad: 0, ra: this.net.s.t })
    if (!c.m && !c.o && !cl) this.net.dhcp6.forget(d, i); else if (cl ? way === 'dhcp' : i.auto6) this.net.dhcp6.start(d, i, !c.m && way !== 'dhcp'); if (!c.m && way !== 'dhcp') i.ip6 = i.ip6.filter(a => a.how !== 'dhcp')
 i.ip6 = i.ip6.filter(a => a.how !== 'slaac' || !c.life || keep.some(x => in6(a.a, x.n, 64)))
    for (const x of keep) { const a = x.n.slice(0, 16) + eui64(i.mac); if (!i.ip6.some(y => y.a === a)) { const n: Addr6 = { a, p: 64, how: 'slaac' }; i.ip6.push(n); this.dad(d, i, n) } }
  }

  // ---- smerovanie ----
  rib(d: Device): RibRoute6[] {
    const out: RibRoute6[] = []; for (const i of d.ifs) if (on6(i) && (ios(d) ? this.net.link(d, i).up : i.up && d.on)) for (const a of i.ip6) if (!isLL(a.a) && !a.dup && a.how !== 'dhcp') { if (!out.some(r => r.src === 'C' && r.out === i.name && r.p === a.p && r.n === net6(a.a, a.p))) out.push({ src: 'C', n: net6(a.a, a.p), p: a.p, ad: 0, out: i.name }); if (ios(d) && a.p < 128) out.push({ src: 'L', n: a.a, p: 128, ad: 0, out: i.name }) }
    const conn = out.filter(r => r.src === 'C'), cand: RibRoute6[] = [], live = (n?: string) => { const i = d.ifs.find(x => x.name === n); return !!i && on6(i) && (ios(d) ? this.net.link(d, i).up : i.up) }
    for (const r of d.routes6) { if (r.ra !== undefined && this.net.s.t - r.ra > LIFE) continue; const src = r.ra !== undefined ? 'ND' as const : 'S' as const; if (r.nh === undefined || isLL(r.nh)) { if (live(r.dev)) cand.push({ ...r, src, out: r.dev!, via: r.nh }); continue } const c = conn.filter(c => in6(r.nh!, c.n, c.p) && (!r.dev || r.dev === c.out)).sort((a, b) => b.p - a.p)[0]; if (c) cand.push({ ...r, src, out: c.out, via: r.nh }) }
    if (d.ospf?.v3) for (const r of d.ospf.v3.rt) { const L = r.nh.filter(h => live(h.ifn)) as { ifn: string; via?: string }[]; if (!L.length) continue; const [a, ...b] = L; cand.push({ src: 'O', n: r.n as string, p: r.p, ad: 110, out: a.ifn, dev: a.ifn, ...(a.via ? { nh: a.via, via: a.via } : {}), metric: r.cost, ...(r.ext ? { ext: true as const } : {}), ...(b.length ? { alt: b.map(h => ({ out: h.ifn, via: h.via })) } : {}) }) }
    for (const r of cand) if (!out.some(o => o.n === r.n && o.p === r.p) && !cand.some(o => o !== r && o.n === r.n && o.p === r.p && (o.ad < r.ad || (o.ad === r.ad && cand.indexOf(o) < cand.indexOf(r))))) out.push(r); return out
  }
  lookup(d: Device, a: string): RibRoute6 | null { let b: RibRoute6 | null = null; for (const r of this.rib(d)) if (in6(a, r.n, r.p) && (!b || r.p > b.p)) b = r; return b }
  /** Zdrojová adresa: pre link-local cieľ link-local, inak globálna, najlepšie z rovnakého prefixu */
  srcFor(d: Device, a: string, ifn?: string): string | null { if (this.own(d, a)) return a; const r = isLL(a) || isMC(a) ? null : this.lookup(d, a), i = d.ifs.find(x => x.name === (r?.out ?? ifn)); if (!i) return null; if (isLL(a) || a.startsWith('ff02')) return ll(i)?.a ?? null; const G = (x: Iface) => x.ip6.filter(y => !isLL(y.a) && !y.dup); return (G(i).find(y => in6(r?.via && !isLL(r.via) ? r.via : a, y.a, y.p)) ?? G(i).find(y => y.how !== 'slaac') ?? G(i)[0] ?? (ios(d) ? d.ifs.flatMap(G)[0] : undefined) ?? ll(i))?.a ?? null }
  /** Odošle vlastný paket. Pre link-local a multicast treba určiť rozhranie. */
  send(d: Device, p: Omit<Ip6, 'n'>, ifn?: string): 'ok' | 'noroute' | 'big' {
    const q: Ip6 = { ...p, n: ++this.seq }; if (this.own(d, q.dst)) { this.net.at(.05, () => this.deliver(d, null, q)); return 'ok' }
    if (isMC(q.dst) || isLL(q.dst)) { const i = d.ifs.find(x => x.name === ifn); if (!i || !on6(i)) return 'noroute'; if (isMC(q.dst)) this.tx(d, i, q, mcMac(q.dst)); else this.l2(d, i, q.dst, q); return 'ok' }
    const r = this.lookup(d, q.dst); if (!r) return 'noroute'; const h = this.hop(r, q), i = d.ifs.find(x => x.name === h.out)!; if (q.len + 40 > i.mtu) return 'big'; this.l2(d, i, h.via ?? q.dst, q); return 'ok'
  }
  private hop(r: RibRoute6, p: { src: string; dst: string }): { out: string; via?: string } { if (!r.alt) return r; const L = [{ out: r.out, via: r.via }, ...r.alt], n = (a: string) => parseInt(a.slice(-6), 16) ^ parseInt(a.slice(8, 14), 16); return L[((n(p.src) ^ n(p.dst)) >>> 0) % L.length] }
  /** ipv6 traffic-filter na rozhraní */
  private filter(d: Device, i: Iface, dir: 'in' | 'out', p: Ip6, back: Iface): boolean { if (!ios(d)) return true; const n = i.cfg.find(x => x.startsWith('ipv6 traffic-filter ') && x.endsWith(' ' + dir))?.split(' ')[2]; if (!n) return true; const r = check6(d, n, p); if (!r.ok && !isMC(p.dst)) this.err(d, p, 1, 1, back); return r.ok }
  private tx(d: Device, i: Iface, p: Omit<Ip6, 'n'> & { n?: number }, mac: string) { this.net.send(d, i, { src: i.mac, dst: mac, type: 0x86dd, len: Math.max(64, p.len + 58), ip6: { ...p, n: p.n ?? ++this.seq } }) }

  // ---- Neighbor Discovery ----
  private ns(d: Device, i: Iface, a: string, mac?: string) { const s = i.ip6.find(x => !isLL(x.a) && !x.dup && in6(a, x.a, x.p)) ?? ll(i); if (s) this.tx(d, i, { src: s.a, dst: mac ? a : solicited(a), hl: 255, nh: 58, len: 32, icmp: this.icmp(135, { target: a, lladdr: i.mac }) }, mac ?? mcMac(solicited(a))) }
  private l2(d: Device, i: Iface, nh: string, p: Ip6) {
    const e = d.nd.find(x => x.ip === nh && x.ifn === i.name)
    if (e && (e.st === 'ok' || e.st === 'probe')) { this.tx(d, i, p, e.mac); if (e.st === 'ok' && this.net.s.t - e.t > REACH) this.probe(d, i, e); return }
    const k = `${d.id}|${i.name}|${nh}`, w = this.wait.get(k); if (w) { if (w.length < 3) w.push(p); return } this.wait.set(k, [p]); const x: NdEntry = e ?? { ip: nh, mac: '', ifn: i.name, t: this.net.s.t, st: 'wait' }; if (!e) d.nd.push(x); x.st = 'wait'; this.ns(d, i, nh)
    for (const n of [1000, 2000]) this.net.at(n, () => { if (x.st === 'wait') this.ns(d, i, nh) })
    this.net.at(3000, () => { const w = this.wait.get(k); if (x.st !== 'wait' || !w) return; this.wait.delete(k); if (ios(d)) d.nd = d.nd.filter(y => y !== x); else x.st = 'fail'; for (const q of w) this.err(d, q, 1, 3, i) })
  }
  /** Neighbor Unreachability Detection: starý záznam sa použije, ale zároveň sa overí. */
  private probe(d: Device, i: Iface, e: NdEntry) { e.st = 'probe'; this.ns(d, i, e.ip, e.mac); this.net.at(1000, () => { if (e.st === 'probe') this.ns(d, i, e.ip, e.mac) }); this.net.at(2500, () => { if (e.st === 'probe') d.nd = d.nd.filter(y => y !== e) }) }
  private note(d: Device, i: Iface, ip: string, mac: string, solicitedReply: boolean, router?: boolean) {
    let e = d.nd.find(x => x.ip === ip && x.ifn === i.name); if (!e) { if (solicitedReply && router === undefined) return; e = { ip, mac, ifn: i.name, t: this.net.s.t - (solicitedReply ? 0 : REACH + 1), st: 'ok' }; d.nd.push(e) } else { if (solicitedReply || e.mac !== mac || e.st !== 'ok') e.t = this.net.s.t; e.mac = mac; e.st = 'ok' } if (router !== undefined) e.router = router
    const k = `${d.id}|${i.name}|${ip}`, w = this.wait.get(k); this.wait.delete(k); w?.forEach(p => this.l2(d, i, ip, p))
  }

  // ---- príjem ----
  input(d: Device, i: Iface, p: Ip6) {
    if (!on6(i)) return; if (!this.filter(d, i, 'in', p, i)) return; const c = p.icmp; if (p.ospf) { this.net.ospf.input(d, i, p.src, p.ospf); return }
    if (c && c.type >= 133 && c.type <= 136) {
      if (p.hl !== 255) return
      if (c.type === 135) { const mine = i.ip6.find(a => a.a === c.target); if (p.src === ANY6) { if (mine && !mine.dup) this.na(d, i, c.target!, NODES, mcMac(NODES), false); return } if (c.lladdr) this.note(d, i, p.src, c.lladdr, false); if (mine && !mine.dup) this.na(d, i, c.target!, p.src, c.lladdr ?? '', true) }
      else if (c.type === 136) { const mine = i.ip6.find(a => a.a === c.target); if (mine && c.lladdr !== i.mac) { if (!c.solicited && !mine.dup) { mine.dup = true; if (ios(d)) this.net.log(d, `%IPV6_ND-4-DUPLICATE: Duplicate address ${str6(mine.a).toUpperCase()} on ${i.name}`) } return } const e = d.nd.find(x => x.ip === c.target && x.ifn === i.name); if (e) this.note(d, i, c.target!, c.lladdr!, !!c.solicited, c.router) }
      else if (c.type === 133) { if (routes6(d)) { if (c.lladdr && p.src !== ANY6) this.note(d, i, p.src, c.lladdr, false); this.net.at(2, () => this.advertise(d, i)) } }
      else { if (c.lladdr) this.note(d, i, p.src, c.lladdr, false, true); this.learn(d, i, p) } return
    }
    if (isMC(p.dst) || this.own(d, p.dst)) { this.deliver(d, i, p); return } if (!routes6(d) || isLL(p.dst) || isLL(p.src)) return
    if (p.hl <= 1) { this.err(d, p, 3, 0, i); return } const r = this.lookup(d, p.dst); if (!r) { this.err(d, p, 1, 0, i); return }
    const h = this.hop(r, p), o = d.ifs.find(x => x.name === h.out)!; if (!this.filter(d, o, 'out', p, i)) return; if (p.len + 40 > o.mtu) { this.err(d, p, 2, 0, i, o.mtu); return } this.net.at(.05, () => this.l2(d, o, h.via ?? p.dst, { ...p, hl: p.hl - 1 }))
  }
  private na(d: Device, i: Iface, target: string, dst: string, mac: string, sol: boolean) { this.net.at(ios(d) ? .4 : .1, () => this.tx(d, i, { src: target, dst, hl: 255, nh: 58, len: 32, icmp: this.icmp(136, { target, lladdr: i.mac, solicited: sol, router: routes6(d) }) }, mac || mcMac(NODES))) }
  private err(d: Device, p: Ip6, type: number, code: number, i: Iface | null, mtu?: number) { if (p.src === ANY6 || (p.icmp && p.icmp.type < 128)) return; const c = this.icmp(type, { code, len: 48, inner: p, ...(mtu ? { mtu } : {}) }); if (this.own(d, p.src)) { this.net.at(.01, () => this.deliver(d, i, { src: p.src, dst: p.src, hl: 64, nh: 58, len: 48, icmp: c, n: ++this.seq })); return } const g = i?.ip6.find(a => !isLL(a.a) && !a.dup)?.a ?? this.srcFor(d, p.src, i?.name); if (g) this.send(d, { src: isLL(p.src) ? ll(i!)!.a : g, dst: p.src, hl: ios(d) ? 255 : 64, nh: 58, len: 48, icmp: c }, i?.name) }
  private deliver(d: Device, i: Iface | null, p: Ip6) {
    const c = p.icmp; if (c?.type === 128) { const src = isMC(p.dst) ? this.srcFor(d, p.src, i?.name) : p.dst; if (src) this.send(d, { src, dst: p.src, hl: ios(d) ? 255 : 64, nh: 58, len: p.len, icmp: { ...c, type: 129 } }, i?.name); return }
    if (p.udp) { if (!this.net.svc.udp(d, p.src, p.dst, p.udp, i ?? undefined)) this.err(d, p, 1, 4, i); return } if (p.tcp) { this.net.tcp.input(d, p.src, p.dst, p.tcp); return }
    if (c?.inner?.tcp && c.type !== 2) this.net.tcp.unreachable(d, c.inner.src, c.inner.tcp.sp); this.fn.get(d.id)?.forEach(f => f(p, this.net.s.t, i))
  }

  // ---- merania ----
  echo(d: Device, dst: string, o: { len?: number; hl?: number; wait?: number; src?: string; ifn?: string } = {}): { p: Ip6; ms: number } | null {
    const id = ++this.net.s.seq, len = o.len ?? 56, src = o.src ?? this.srcFor(d, dst, o.ifn); if (!src) return null; let r: { p: Ip6; ms: number } | null = null; const t0 = this.net.s.t, un = this.on(d.id, (p, t) => { const c = p.icmp; if (c && ((c.type === 129 && c.id === id) || c.inner?.icmp?.id === id)) r ??= { p, ms: t - t0 } })
    if (this.send(d, { src, dst, hl: o.hl ?? 64, nh: 58, len: len + 8, icmp: this.icmp(128, { id, seq: 1, len }) }, o.ifn) === 'ok') this.net.until(() => !!r, o.wait ?? 4000); un(); return r
  }
  reach(d: Device, dst: string, tries = 4) { for (let k = 0; k < tries; k++) if (this.echo(d, dst)?.p.icmp!.type === 129) return true; return false }
}
