import { cidr6, in6, isLL, net6, parse6 } from './ip6'
import { val } from './l2'
import type { Net } from './net'
import type { Device, Dhcp6Msg, Iface } from './types'
import { ll } from './v6'

const ALL = 'ff020000000000000000000000010002', LEASE = 172_800_000
export interface Pool6 { name: string; n?: string; p?: number; dns?: string; domain?: string }
/** Pooly DHCPv6 sú v nastavení ako jeden riadok s časťami oddelenými znakom | */
export const pools6 = (d: Device): Pool6[] => d.misc.filter(x => x.startsWith('ipv6 dhcp pool ')).map(x => { const [h, ...L] = x.split('|'), c = cidr6(val(L, 'address prefix') ?? ''); return { name: h.slice(15), ...(c ? { n: net6(c.a, c.p), p: c.p } : {}), dns: parse6(val(L, 'dns-server') ?? '') ?? undefined, domain: val(L, 'domain-name') } })
export const duid = (i: Iface) => '00030001' + i.mac

/** DHCPv6: stavový (adresa aj ostatné údaje) a bezstavový (iba DNS a doména). O spôsobe rozhoduje router príznakmi M a O. */
export class Dhcp6 {
  private c = new Map<string, { xid: number; st: Dhcp6Msg['op']; info: boolean }>()
  constructor(private net: Net) {}
  start(d: Device, i: Iface, info: boolean) {
    const k = d.id + i.name, o = this.c.get(k); if (o && o.info === info) return; if (info ? d.dns.some(x => x.dhcp && typeof x.a === 'string') : i.ip6.some(a => a.how === 'dhcp')) return
    const c = { xid: Math.floor(this.net.rnd() * 0xffffff), st: (info ? 'INFORMATION-REQUEST' : 'SOLICIT') as Dhcp6Msg['op'], info }; this.c.set(k, c); let n = 0; const go = () => { if (this.c.get(k) !== c || !this.net.link(d, i).up || n > 5) { if (this.c.get(k) === c) this.c.delete(k); return } if (c.st !== 'REQUEST') this.mc(d, i, { op: c.st, xid: c.xid, duid: duid(i) }); this.net.at(1000 * 2 ** n, go); n++ }; this.net.at(4, go)
  }
  forget(d: Device, i: Iface) { this.c.delete(d.id + i.name); i.ip6 = i.ip6.filter(a => a.how !== 'dhcp'); d.dns = d.dns.filter(x => !(x.dhcp && typeof x.a === 'string')) }
  private mc(d: Device, i: Iface, m: Dhcp6Msg) { const s = ll(i); if (s) this.net.v6.send(d, { src: s.a, dst: ALL, hl: 1, nh: 17, len: 64, udp: { sp: 546, dp: 547, len: 64, dhcp6: m } }, i.name) }
  input(d: Device, i: Iface | null, src: string, m: Dhcp6Msg, dp: number) {
    if (dp === 546) { if (i) this.client(d, i, m); return }
    // odpoveď servera pre relay agenta ide ďalej ku klientovi na jeho linke
    if (m.link && (m.op === 'ADVERTISE' || m.op === 'REPLY')) { const o = d.ifs.find(x => x.ip6.some(a => a.a === m.link)), s = o && ll(o); if (o && s) { const { link: _, peer, ...x } = m; this.net.v6.send(d, { src: s.a, dst: peer!, hl: 64, nh: 17, len: 80, udp: { sp: 547, dp: 546, len: 80, dhcp6: x } }, o.name) } return }
    if (!m.link && i) for (const x of i.cfg) { const to = parse6(/^ipv6 dhcp relay destination (\S+)/.exec(x)?.[1] ?? ''), g = i.ip6.find(a => !isLL(a.a)), s = to && this.net.v6.srcFor(d, to); if (to && g && s) this.net.v6.send(d, { src: s, dst: to, hl: 64, nh: 17, len: 110, udp: { sp: 547, dp: 547, len: 110, dhcp6: { ...m, link: g.a, peer: src } } }) }
    this.server(d, i, src, m)
  }
  private server(d: Device, i: Iface | null, src: string, m: Dhcp6Msg) {
    const L = pools6(d), nm = i && val(i.cfg, 'ipv6 dhcp server'), P = m.link ? L.find(p => p.n && in6(m.link!, p.n, p.p!)) : L.find(p => p.name === nm); if (!P || (m.link && !d.ifs.some(x => val(x.cfg, 'ipv6 dhcp server') !== undefined))) return
    const back = (x: Partial<Dhcp6Msg>) => this.net.at(4, () => { const y: Dhcp6Msg = { op: 'REPLY', xid: m.xid, duid: m.duid, ...(P.dns ? { dns: P.dns } : {}), ...(P.domain ? { domain: P.domain } : {}), srv: d.id, ...x }; if (m.link) { const s = this.net.v6.srcFor(d, src); if (s) this.net.v6.send(d, { src: s, dst: src, hl: 64, nh: 17, len: 130, udp: { sp: 547, dp: 547, len: 130, dhcp6: { ...y, link: m.link, peer: m.peer } } }) } else if (i) this.net.v6.send(d, { src: ll(i)!.a, dst: src, hl: 64, nh: 17, len: 90, udp: { sp: 547, dp: 546, len: 90, dhcp6: y } }, i.name) })
    if (m.op === 'INFORMATION-REQUEST') { back({}); return } if (!P.n) return
    const B = d.leases6 = (d.leases6 ?? []).filter(l => this.net.s.t - l.t < LEASE); let e = B.find(l => l.duid === m.duid && l.pool === P.name && in6(l.ip, P.n!, P.p!)); if (!e) { let k = parseInt(m.duid.slice(-7), 16) >>> 0; const a = () => P.n!.slice(0, 16) + (BigInt(k) * 0x9e3779b97f4a7c15n & 0x7fffffffffffffffn).toString(16).padStart(16, '0'); while (B.some(l => l.ip === a())) k++; e = { ip: a(), duid: m.duid, t: this.net.s.t, pool: P.name } }
    if (m.op === 'SOLICIT') back({ op: 'ADVERTISE', ip: e.ip }); else if (m.op === 'REQUEST' && m.srv === d.id) { if (!B.includes(e)) d.leases6 = [...B.filter(l => l.duid !== m.duid || l.pool !== P.name), e]; e.t = this.net.s.t; back({ ip: e.ip }) }
  }
  private client(d: Device, i: Iface, m: Dhcp6Msg) {
    const k = d.id + i.name, c = this.c.get(k); if (!c || c.xid !== m.xid || m.duid !== duid(i)) return
    if (m.op === 'ADVERTISE' && c.st === 'SOLICIT') { c.st = 'REQUEST'; this.net.at(1, () => this.mc(d, i, { op: 'REQUEST', xid: c.xid, duid: duid(i), ip: m.ip, srv: m.srv })); this.net.at(4000, () => { if (this.c.get(k) === c) { this.c.delete(k); this.start(d, i, false) } }); return }
    if (m.op !== 'REPLY') return; this.c.delete(k); if (m.ip) { i.ip6 = i.ip6.filter(a => a.how !== 'dhcp'); const a = { a: m.ip, p: 128, how: 'dhcp' as const }; i.ip6.push(a); this.net.v6.dad(d, i, a) } if (m.dns) d.dns = [...d.dns.filter(x => !(x.dhcp && typeof x.a === 'string')), { a: m.dns, dhcp: true }]; this.net.touched()
  }
}
