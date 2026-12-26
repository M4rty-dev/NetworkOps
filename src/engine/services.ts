import { acl, permits } from './acl'
import { inNet, mask, netOf, str } from './ip'
import { isL3 } from './l2'
import type { Net } from './net'
import { rest } from './rest'
import type { Handler } from './tcp'
import type { Addr, Device, DhcpMsg, Iface, Ip, Pool, Rec, RecType, Service, Udp } from './types'

const svc = (name: string, unit: string, port: number, on = true, proto: 'tcp' | 'udp' = 'tcp'): Service => ({ name, unit, port, proto, on, boot: on })
/** Čo beží na čerstvom Linuxe. Server má navyše web, ostatné služby sa dajú zapnúť. */
export const defaultServices = (d: Pick<Device, 'kind' | 'model' | 'os'>): Service[] => d.kind === 'cloud' ? [svc('http', 'nginx', 80), svc('dns', 'named', 53, true, 'udp')] : d.kind !== 'linux' || d.os === 'win' ? [] : [svc('ssh', 'ssh', 22), svc('iperf3', 'iperf3', 5201), ...(d.model.startsWith('Server') ? [svc('http', 'nginx', 80), svc('dns', 'named', 53, false, 'udp'), svc('syslog', 'rsyslog', 514, false, 'udp'), svc('snmptrap', 'snmptrapd', 162, false, 'udp'), svc('tftp', 'tftpd-hpa', 69, false, 'udp'), svc('ntp', 'chrony', 123, false, 'udp'), svc('tacacs', 'tac_plus', 49, false), svc('docker', 'docker', 0, false)] : [])]
/** Riadok VTY: heslo, overenie a povolené protokoly */
export const vty = (d: Device) => (d.misc.find(x => x.startsWith('line vty')) ?? 'line vty 0 4|login').split('|').slice(1)
export const vtyOpen = (d: Device, how: 'ssh' | 'telnet') => { const v = vty(d), t = v.find(x => x.startsWith('transport input')); return !t || t === 'transport input all' || t.split(' ').slice(2).includes(how) }
export const hasKey = (d: Device) => d.misc.some(x => x.startsWith('crypto key'))
/** Heslá sa neukladajú v čitateľnej podobe, stačí odtlačok na porovnanie. */
export const hash = (s: string) => { let h = 0x811c9dc5; for (const c of 'sim' + s) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0; return h.toString(16).padStart(8, '0') }

export type Answer = { rcode: 'NOERROR' | 'NXDOMAIN' | 'SERVFAIL' | 'REFUSED'; ans: Rec[]; aa: boolean; server: Addr; ms: number } | { fail: 'timeout' | 'refused' | 'noserver' | 'unreachable'; server?: Addr }
interface Client { xid: number; st: 'DISCOVER' | 'REQUEST'; cb?: (ok: boolean) => void; tok: number; say?: (m: DhcpMsg, i: Iface) => void }
const LEASE = 86_400_000

/** DNS, DHCP a služby, ktoré počúvajú na portoch. */
export class Services {
  private dh = new Map<string, Client>(); private ask = new Map<number, (r: Udp['dns']) => void>()
  constructor(private net: Net) {}
  /** Otvorené porty zariadenia vrátane správy cez VTY na zariadeniach Cisco */
  ports(d: Device): Service[] { if (d.kind === 'router' || d.kind === 'switch') return [...(hasKey(d) && vtyOpen(d, 'ssh') ? [svc('ssh', 'ssh', 22)] : []), ...(vtyOpen(d, 'telnet') ? [svc('telnet', 'telnet', 23)] : []), ...(d.misc.includes('ip http server') ? [svc('http', 'http', 80)] : []), ...(d.misc.includes('ip http secure-server') ? [svc('https', 'https', 443)] : []), ...(d.misc.some(x => /^snmp-server (community|user)/.test(x)) ? [svc('snmp', 'snmp', 161, true, 'udp')] : []), ...(d.misc.some(x => x.startsWith('ntp ')) ? [svc('ntp', 'ntp', 123, true, 'udp')] : [])]; return [...d.svc.filter(s => s.on), ...(d.ctr ?? []).filter(c => c.on && !d.svc.some(s => s.on && s.port === c.port)).map(c => svc('http', 'docker-proxy', c.port))] }
  accept(d: Device, port: number, src?: Addr): Handler | null {
    if ((port === 22 || port === 23) && typeof src === 'number' && (d.kind === 'router' || d.kind === 'switch')) { const a = vty(d).find(x => x.startsWith('access-class '))?.split(' ')[1]; if (a && acl(d, a) && !permits(d, a, src)) return null }
    const s = this.ports(d).find(x => x.port === port && x.proto === 'tcp' && x.bind !== 'lo'); if (!s) return null; const tcp = this.net.tcp
    if (s.name === 'https') return { data: (k, t) => { const r = rest(this.net, d, t); tcp.send(k, r); tcp.close(k) } }; if (s.name === 'tacacs') return { data: (k, t) => { const [, u, h, key] = t.split(' '), c = d.rad?.clients.find(x => x.ip === k.c.ra), U = d.rad?.users.find(x => x.u === u); tcp.send(k, !c || c.key !== key ? 'ERROR' : U && hash(U.k) === h ? `PASS ${U.p ?? 1}` : 'FAIL'); tcp.close(k) } }
    if (s.name === 'http') return { data: (k, t) => { const m = /^(GET|HEAD) (\S+)/.exec(t), body = `<h1>${d.ctr?.find(c => c.on && c.port === port)?.name ?? d.host}</h1>\n`, ok = m?.[2] === '/'; tcp.send(k, `HTTP/1.1 ${m ? ok ? '200 OK' : '404 Not Found' : '400 Bad Request'}\r\nServer: nginx\r\nContent-Type: text/html\r\nContent-Length: ${ok ? body.length : 0}\r\nConnection: close\r\n\r\n${ok && m[1] === 'GET' ? body : ''}`); tcp.close(k) } }
    if (s.name === 'ssh') return { open: k => tcp.send(k, `SSH-2.0-${d.kind === 'linux' ? 'OpenSSH_9.6' : 'Cisco-1.25'}\r\n`) }
    return {}
  }

  // ---- UDP ----
  /** false znamená, že na porte nikto nepočúva a odosielateľ dostane Port Unreachable. */
  udp(d: Device, src: Addr, dst: Addr, u: Udp, i?: Iface, p?: Ip): boolean {
    if (typeof src === 'number') { if (u.ike) return this.net.vpn.ikeIn(d, src, dst as number, u.ike); const r = this.net.mgmt.udp(d, src, dst as number, u, p); if (r !== null) return r }
    if (u.hsrp) { if (i) this.net.fhrp.input(d, i, src as number, u.hsrp); return true } if (u.capwap) { this.net.wlan.capwap(d, src as number, u.capwap); return true } if (u.radius) return this.net.wlan.radius(d, src as number, dst as number, u.radius)
    if (u.dhcp6) { this.net.dhcp6.input(d, i ?? null, src as string, u.dhcp6, u.dp); return true }
    if (u.dhcp) { if (u.dp === 67) this.server(d, i, u.dhcp, dst as number); else if (u.dp === 68) this.client(d, i, u.dhcp); return true }
    if (u.dns?.reply) { const f = this.ask.get(u.dns.id); this.ask.delete(u.dns.id); f?.(u.dns); return true }
    if (u.dp === 53 && u.dns && this.ports(d).some(s => s.port === 53)) { this.answer(d, u.dns.q, u.dns.type, r => this.net.sendTo(d, dst, src, { udp: { sp: 53, dp: u.sp, len: 60, dns: { ...u.dns!, reply: true, ...r } } }, 60)); return true } return false
  }

  // ---- DNS ----
  private answer(d: Device, q: string, type: RecType, cb: (r: { rcode: 'NOERROR' | 'NXDOMAIN' | 'SERVFAIL' | 'REFUSED'; ans: Rec[]; aa: boolean }) => void) {
    const ans: Rec[] = []; let n = q; for (let k = 0; k < 5; k++) { const c = d.zone.find(r => r.name === n && r.type === 'CNAME'); if (!c || type === 'CNAME') break; ans.push(c); n = c.value } ans.push(...d.zone.filter(r => r.name === n && r.type === type))
    if (d.zone.some(r => r.name === n)) { cb({ rcode: 'NOERROR', ans, aa: true }); return }
    const zones = new Set(d.zone.filter(r => r.type === 'NS').map(r => r.name)); if ([...zones].some(z => n === z || n.endsWith('.' + z))) { cb({ rcode: 'NXDOMAIN', ans, aa: true }); return }
    if (d.fwd === null) { cb({ rcode: d.kind === 'cloud' ? 'NXDOMAIN' : 'REFUSED', ans, aa: false }); return }
    this.query(d, d.fwd, n, type, r => 'fail' in r ? cb({ rcode: 'SERVFAIL', ans: [], aa: false }) : cb({ rcode: r.rcode, ans: [...ans, ...r.ans], aa: false }))
  }
  /** Jedna otázka jednému serveru, najviac tri pokusy */
  query(d: Device, server: Addr, q: string, type: RecType, cb: (r: Answer) => void, wait = 5000, tries = 3) {
    const src = this.net.srcOf(d, server); if (src === null) { cb({ fail: 'unreachable', server }); return } const id = ++this.net.s.seq & 0xffff, sp = 40000 + id % 20000, t0 = this.net.s.t; let done = false; const fin = (r: Answer) => { if (done) return; done = true; this.ask.delete(id); un(); cb(r) }
    const un = this.net.onUnreach(d, sp, () => fin({ fail: 'refused', server })); this.ask.set(id, r => fin({ rcode: r!.rcode!, ans: r!.ans ?? [], aa: !!r!.aa, server, ms: this.net.s.t - t0 }))
    const go = (k: number) => { if (done) return; if (k >= tries) { fin({ fail: 'timeout', server }); return } this.net.sendTo(d, src, server, { udp: { sp, dp: 53, len: 28 + q.length, dns: { id, q, type, reply: false } } }, 28 + q.length); this.net.at(wait, () => go(k + 1)) }; go(0)
  }
  /** Preklad mena cez nastavené servery. Druhý server sa pýta iba vtedy, keď prvý neodpovie. */
  resolve(d: Device, name: string, type: RecType, cb: (r: Answer) => void) { const L = d.dns.map(x => x.a), go = (k: number) => { if (k >= L.length) { cb({ fail: 'noserver' }); return } this.query(d, L[k], name.toLowerCase().replace(/\.$/, ''), type, r => 'fail' in r && k + 1 < L.length ? go(k + 1) : cb(r), 2500, 3) }; go(0) }
  /** Synchrónny preklad na kontroly riešenia */
  lookup(d: Device, name: string, type: 'A' | 'AAAA' = 'A'): Addr | null { let r: Answer | null = null; this.resolve(d, name, type, x => { r = x }); this.net.until(() => r !== null, 12_000); const x = r as Answer | null, a = x && !('fail' in x) ? x.ans.find(y => y.type === type) : undefined; return a ? this.net.addrOf(a.value) : null }

  // ---- DHCP ----
  private bc(d: Device, i: Iface, src: number, sp: number, dp: number, m: DhcpMsg) { this.net.broadcast(d, i, src, { sp, dp, len: 308, dhcp: m }) }
  /** Klient: Discover, Offer, Request, Acknowledge. Bez odpovede to skúša znova, ako skutočný klient. */
  start(d: Device, i: Iface, cb?: (ok: boolean) => void, say?: Client['say']) {
    const k = d.id + i.name, c: Client = { xid: Math.floor(this.net.rnd() * 4294967296) >>> 0, st: 'DISCOVER', cb, tok: 0, say }; this.dh.set(k, c); let n = 0
    const go = () => { if (this.dh.get(k) !== c || !i.dhcp || !this.net.link(d, i).up) return; if (n === 4) { c.cb?.(false); c.cb = undefined } c.st = 'DISCOVER'; const m: DhcpMsg = { op: 'DISCOVER', xid: c.xid, mac: i.mac, yi: 0, srv: 0 }; say?.(m, i); this.bc(d, i, 0, 68, 67, m); this.net.at(n % 5 < 4 ? 1000 * 2 ** (n % 5) : 45_000, go); n++ }; this.net.at(5, go)
  }
  stop(d: Device, i: Iface) { this.dh.delete(d.id + i.name) }
  release(d: Device, i: Iface) { const a = i.ip.find(x => x.dhcp); if (a) { const g = d.routes.find(r => r.dhcp)?.nh; if (g !== undefined) this.net.sendTo(d, a.a, g, { udp: { sp: 68, dp: 67, len: 308, dhcp: { op: 'RELEASE', xid: 0, mac: i.mac, yi: a.a, srv: g } } }, 308) } this.forget(d, i) }
  forget(d: Device, i: Iface) { this.net.rv++; this.stop(d, i); i.ip = i.ip.filter(x => !x.dhcp); d.routes = d.routes.filter(r => !r.dhcp); d.dns = d.dns.filter(x => !(x.dhcp && typeof x.a === 'number')) }
  private client(d: Device, i: Iface | undefined, m: DhcpMsg) {
    if (!i?.dhcp) return; const k = d.id + i.name, c = this.dh.get(k); if (!c || m.xid !== c.xid || m.mac !== i.mac) return; c.say?.(m, i)
    if (m.op === 'OFFER' && c.st === 'DISCOVER') { c.st = 'REQUEST'; const r: DhcpMsg = { op: 'REQUEST', xid: c.xid, mac: i.mac, yi: m.yi, srv: m.srv }; this.net.at(1, () => { c.say?.(r, i); this.bc(d, i, 0, 68, 67, r) }) }
    else if (m.op === 'ACK' && c.st === 'REQUEST') { this.dh.delete(k); const P = m.pool!; i.ip = [...i.ip.filter(x => !x.dhcp), { a: m.yi, p: P.p, dhcp: true }]; d.routes = d.routes.filter(r => !r.dhcp); const ios = d.kind === 'router' || d.kind === 'switch'; if (P.gw !== undefined && (ios || !d.routes.some(r => r.p === 0))) d.routes.push({ n: 0, p: 0, nh: P.gw, ...(ios ? {} : { dev: i.name }), ad: ios ? 254 : 0, dhcp: true }); d.dns = d.dns.filter(x => !(x.dhcp && typeof x.a === 'number')); if (P.dns !== undefined) d.dns.push({ a: P.dns, dhcp: true }); this.net.announce(d, i); this.net.touched(); c.cb?.(true) }
    else if (m.op === 'NAK') this.start(d, i, c.cb, c.say)
  }
  private excluded(d: Device, a: number) { return d.dhcpd.excl.some(e => a >= e.a && a <= e.b) }
  private pick(d: Device, P: Pool, mac: string): number | null {
    const R = d.dhcpd.pools.find(x => x.hw === mac && x.host !== undefined && inNet(x.host, P.n, P.p)); if (R) return R.host!; const res = new Set(d.dhcpd.pools.flatMap(x => x.host !== undefined ? [x.host] : []))
    d.leases = d.leases.filter(l => this.net.s.t - l.t < LEASE); const old = d.leases.find(l => l.mac === mac && l.pool === P.name); if (old && !this.excluded(d, old.ip) && inNet(old.ip, P.n, P.p)) return old.ip
    const last = (P.n | ~mask(P.p)) >>> 0; for (let a = P.n + 1; a < last; a++) if (!this.excluded(d, a) && !res.has(a) && !d.leases.some(l => l.ip === a) && !d.ifs.some(i => i.ip.some(x => x.a === a)) && !d.arp.some(e => e.ip === a && e.st === 'ok' && e.mac !== mac)) return a; return null
  }
  /** Broadcast klienta prepošle ako unicast na adresu z ip helper-address, odpoveď servera vráti do siete klienta. */
  private relay(d: Device, i: Iface | undefined, m: DhcpMsg): boolean {
    if (m.gi && /OFFER|ACK|NAK/.test(m.op)) { const o = d.ifs.find(x => x.ip.some(a => a.a === m.gi)); if (o) { const { gi: _, ...x } = m; this.net.at(1, () => this.bc(d, o, m.gi!, 67, 68, x)) } return true }
    const me = i?.ip[0]; if (!i || !me || m.gi || m.op === 'RELEASE') return false; for (const x of i.cfg) { const to = /^ip helper-address (\S+)/.exec(x)?.[1], a = to && this.net.addrOf(to); if (typeof a === 'number') this.net.at(1, () => this.net.sendTo(d, me.a, a, { udp: { sp: 67, dp: 67, len: 308, dhcp: { ...m, gi: me.a } } }, 308)) } return false
  }
  private server(d: Device, i: Iface | undefined, m: DhcpMsg, dst: number) {
    if (this.relay(d, i, m)) return
    if (m.gi) { if (d.kind !== 'router' && !isL3(d)) return; const P = d.dhcpd.pools.find(p => p.p > 0 && inNet(m.gi!, p.n, p.p)); if (!P) return; const back = (x: DhcpMsg) => this.net.at(5, () => this.net.sendTo(d, dst, m.gi!, { udp: { sp: 67, dp: 67, len: 308, dhcp: { ...x, gi: m.gi } } }, 308)); if (m.op === 'DISCOVER') { const a = this.pick(d, P, m.mac); if (a !== null) back({ op: 'OFFER', xid: m.xid, mac: m.mac, yi: a, srv: dst, pool: P }) } else if (m.op === 'REQUEST' && this.net.own(d, m.srv)) { if (this.pick(d, P, m.mac) !== m.yi && d.leases.some(l => l.ip === m.yi && l.mac !== m.mac)) { back({ op: 'NAK', xid: m.xid, mac: m.mac, yi: 0, srv: dst }); return } d.leases = [...d.leases.filter(l => l.mac !== m.mac || l.pool !== P.name), { ip: m.yi, mac: m.mac, t: this.net.s.t, pool: P.name }]; back({ op: 'ACK', xid: m.xid, mac: m.mac, yi: m.yi, srv: m.srv, pool: P }) } return }
    if (m.op === 'RELEASE') { d.leases = d.leases.filter(l => l.mac !== m.mac); return } const me = i?.ip[0]; if (!i || !me || (d.kind !== 'router' && !isL3(d))) return; const P = d.dhcpd.pools.find(p => p.p > 0 && inNet(me.a, p.n, p.p)); if (!P) return
    if (m.op === 'DISCOVER') { const a = this.pick(d, P, m.mac); if (a !== null) this.net.at(5, () => this.bc(d, i, me.a, 67, 68, { op: 'OFFER', xid: m.xid, mac: m.mac, yi: a, srv: me.a, pool: P })) }
    else if (m.op === 'REQUEST' && m.srv === me.a) { if (this.pick(d, P, m.mac) !== m.yi && d.leases.some(l => l.ip === m.yi && l.mac !== m.mac)) { this.bc(d, i, me.a, 67, 68, { op: 'NAK', xid: m.xid, mac: m.mac, yi: 0, srv: me.a }); return } d.leases = [...d.leases.filter(l => l.mac !== m.mac || l.pool !== P.name), { ip: m.yi, mac: m.mac, t: this.net.s.t, pool: P.name }]; this.net.at(5, () => this.bc(d, i, me.a, 67, 68, { op: 'ACK', xid: m.xid, mac: m.mac, yi: m.yi, srv: me.a, pool: P })) }
  }
}
export const poolText = (p: Pool) => `${str(netOf(p.n, p.p))} ${str(mask(p.p))}`
/** Prešlo by prihlásenie cez SSH s týmto menom a heslom? */
export const sshLogin = (d: Device, user: string, pw: string) => d.kind === 'linux' || (vty(d).includes('login local') && d.misc.some(x => x.startsWith(`username ${user} `) && x.endsWith(hash(pw))))
