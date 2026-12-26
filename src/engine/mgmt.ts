import { permits } from './acl'
import { ip as IP, parseIp, str } from './ip'
import { has, val } from './l2'
import { isIos, type Net } from './net'
import { hash } from './services'
import type { Device, Iface, Ip, NtpMsg, SnmpMsg, TftpMsg, Udp } from './types'

export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const z = (n: number, k = 2) => String(Math.floor(n)).padStart(k, '0')
/** Čas zariadenia vrátane odchýlky jeho hodín */
export const clockOf = (net: Net, d: Device, t = net.s.t) => new Date(net.s.epoch + t + (d.clk?.off ?? 0))
export const synced = (d: Device) => d.clk?.st !== undefined && d.clk.st < 16
export const master = (d: Pick<Device, 'misc'>) => { const m = d.misc.find(x => x.startsWith('ntp master')); return m ? +(m.split(' ')[2] ?? 8) : null }
export const SEV = ['emergencies', 'alerts', 'critical', 'errors', 'warnings', 'notifications', 'informational', 'debugging']
export const sevOf = (s: string): number | null => /^[0-7]$/.test(s) ? +s : (k => k < 0 ? null : k)(SEV.findIndex(x => x === s))
export const LOGF = '/var/log/network.log', TRAPF = '/var/log/snmptrapd.log', TFTP = '/srv/tftp/'
const iso = (d: Date) => `${MON[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2)} ${z(d.getUTCHours())}:${z(d.getUTCMinutes())}:${z(d.getUTCSeconds())}`
/** Pridá riadok do súboru, drží posledných 400 riadkov */
export const append = (d: Device, f: string, line: string) => { const F = (d.files ??= {}), L = (F[f] ?? '').split('\n').slice(-400); if (L.at(-1) === '') L.pop(); F[f] = [...L, line, ''].join('\n') }

// ---- SNMP ----
export interface Oid { oid: string; name: string; t: 'STRING' | 'INTEGER' | 'Counter32' | 'Gauge32' | 'Timeticks' | 'OID'; v: string; set?: (v: string) => string | null }
const ENT = '1.3.6.1.2.1.'
/** Časť MIB-II, ktorú simulátor ponúka. Hodnoty sa čítajú priamo zo stavu zariadenia. */
export const mib = (net: Net, d: Device): Oid[] => {
  const up = Math.floor((net.s.t - d.boot) / 10), sys = (k: string) => val(d.misc, 'snmp-server ' + k) ?? '', put = (k: string) => (v: string) => { d.misc = [...d.misc.filter(x => !x.startsWith(`snmp-server ${k} `)), `snmp-server ${k} ${v}`]; return null }
  const o: Oid[] = [{ oid: ENT + '1.1.0', name: 'SNMPv2-MIB::sysDescr.0', t: 'STRING', v: d.kind === 'router' ? 'Cisco IOS XE Software, ISR Software (simulated)' : d.kind === 'switch' ? 'Cisco IOS Software, Catalyst Software (simulated)' : 'Linux ' + d.host }, { oid: ENT + '1.3.0', name: 'DISMAN-EVENT-MIB::sysUpTimeInstance', t: 'Timeticks', v: `(${up}) ${Math.floor(up / 8640000)} days, ${Math.floor(up / 360000) % 24}:${z(up / 6000 % 60)}:${z(up / 100 % 60)}.${z(up % 100)}` }, { oid: ENT + '1.4.0', name: 'SNMPv2-MIB::sysContact.0', t: 'STRING', v: sys('contact'), set: put('contact') }, { oid: ENT + '1.5.0', name: 'SNMPv2-MIB::sysName.0', t: 'STRING', v: d.host, set: v => { if (!/^[\w.-]{1,63}$/.test(v)) return 'wrongValue'; d.host = v; return null } }, { oid: ENT + '1.6.0', name: 'SNMPv2-MIB::sysLocation.0', t: 'STRING', v: sys('location'), set: put('location') }, { oid: ENT + '2.1.0', name: 'IF-MIB::ifNumber.0', t: 'INTEGER', v: String(d.ifs.length) }]
  const row = (n: string, name: string, t: Oid['t'], f: (i: Iface) => string, set?: (i: Iface) => (v: string) => string | null) => d.ifs.forEach((i, k) => o.push({ oid: `${ENT}2.2.1.${n}.${k + 1}`, name: `IF-MIB::${name}.${k + 1}`, t, v: f(i), ...(set ? { set: set(i) } : {}) })), st = (b: boolean) => b ? 'up(1)' : 'down(2)'
  row('2', 'ifDescr', 'STRING', i => i.name); row('5', 'ifSpeed', 'Gauge32', i => String((net.link(d, i).up ? net.link(d, i).speed : i.max) * 1e6)); row('7', 'ifAdminStatus', 'INTEGER', i => st(i.up), i => v => { if (v !== '1' && v !== '2') return 'wrongValue'; i.up = v === '1'; net.at(0, () => net.refresh()); return null }); row('8', 'ifOperStatus', 'INTEGER', i => st(net.link(d, i).up)); row('10', 'ifInOctets', 'Counter32', i => String(i.c.inB)); row('14', 'ifInErrors', 'Counter32', i => String(i.c.inErr)); row('16', 'ifOutOctets', 'Counter32', i => String(i.c.outB)); row('20', 'ifOutErrors', 'Counter32', i => String(i.c.outErr)); return o
}
const cmpOid = (a: string, b: string) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let k = 0; k < Math.max(x.length, y.length); k++) { const q = (x[k] ?? -1) - (y[k] ?? -1); if (q) return q } return 0 }
export const NAMES: Record<string, string> = { system: ENT + '1', sysDescr: ENT + '1.1', sysUpTime: ENT + '1.3', sysContact: ENT + '1.4', sysName: ENT + '1.5', sysLocation: ENT + '1.6', interfaces: ENT + '2', ifNumber: ENT + '2.1', ifTable: ENT + '2.2', ifDescr: ENT + '2.2.1.2', ifSpeed: ENT + '2.2.1.5', ifAdminStatus: ENT + '2.2.1.7', ifOperStatus: ENT + '2.2.1.8', ifInOctets: ENT + '2.2.1.10', ifInErrors: ENT + '2.2.1.14', ifOutOctets: ENT + '2.2.1.16', ifOutErrors: ENT + '2.2.1.20', 'mib-2': '1.3.6.1.2.1' }
/** Meno alebo číselné OID na číselné */
export const oidOf = (s: string): string | null => { const t = s.replace(/^[\w-]+::/, '').replace(/^\./, ''); if (/^\d+(\.\d+)*$/.test(t)) return t; const m = /^([A-Za-z][\w-]*)((?:\.\d+)*)$/.exec(t); return m && NAMES[m[1]] ? NAMES[m[1]] + m[2] : null }
/** Používateľ SNMPv3 v tvare meno:otlačok auth:otlačok priv */
export const v3 = (u: string, a = '', p = '') => `${u}:${a && hash(a)}:${p && hash(p)}`

interface Assoc { st: number; reach: number; n: number; last: number; off: number; ref?: number }
interface Load { got: number; first: number; last: number; jit: number; tr: number | null; max: number; seen: Set<number> }

/** Správa siete: NTP, Syslog, SNMP, TFTP a prijímanie záťaže z iperf3 -u. Všetko ide v paketoch, takže to môže zastaviť ACL aj výpadok linky. */
export class Mgmt {
  private as = new Map<string, Map<number, Assoc>>(); private run = new Set<string>(); private cb = new Map<number, (m: SnmpMsg) => void>(); private tf = new Map<number, (m: TftpMsg) => void>(); private busy = false; readonly loads = new Map<number, Load>()
  constructor(private net: Net) { net.at(0, () => this.sync()) }
  servers(d: Device) { return d.misc.flatMap(x => { const m = /^ntp server (\S+)/.exec(x), a = m && parseIp(m[1]); return a ? [{ a, prefer: x.endsWith(' prefer') }] : [] }) }
  sync() { for (const d of this.net.s.devs) if (d.misc.some(x => x.startsWith('ntp '))) this.start(d); else if (d.clk?.st !== undefined) { d.clk = { off: d.clk.off } } }
  private start(d: Device) {
    const m = master(d); if (m !== null && !this.servers(d).length) d.clk = { off: d.clk?.off ?? 0, st: m, src: IP('127.127.1.1'), ok: this.net.s.t }; else if (m === null && d.clk?.src === IP('127.127.1.1')) d.clk = { off: d.clk.off }
    if (this.run.has(d.id)) return; this.run.add(d.id); const f = () => { if (!this.net.s.devs.includes(d) || !d.misc.some(x => x.startsWith('ntp '))) { this.run.delete(d.id); this.as.delete(d.id); return } if (d.on) this.poll(d); this.net.at(4000, f) }; this.net.at(500, f)
  }
  assoc(d: Device) { return this.as.get(d.id) ?? new Map<number, Assoc>() }
  private poll(d: Device) {
    const A = this.as.get(d.id) ?? new Map<number, Assoc>(), now = this.net.s.t; this.as.set(d.id, A); const S = this.servers(d); for (const a of [...A.keys()]) if (!S.some(s => s.a === a)) A.delete(a)
    for (const s of S) { const x = A.get(s.a) ?? { st: 16, reach: 0, n: 0, last: -1e9, off: 0 }; A.set(s.a, x); if (x.n >= 4 && now - x.last < 64_000) continue; x.last = now; x.reach = (x.reach << 1) & 0xff; x.n++; const src = this.net.srcFor(d, s.a); if (src) this.net.sendIp(d, { src, dst: s.a, ttl: 255, proto: 17, df: false, len: 76, udp: { sp: 123, dp: 123, len: 48, ntp: { mode: 3, st: d.clk?.st ?? 16, off: d.clk?.off ?? 0 } } }) }
    const ok = S.filter(s => { const x = A.get(s.a)!; return x.reach && x.st < 16 && x.n >= 3 }).sort((a, b) => +b.prefer - +a.prefer || A.get(a.a)!.st - A.get(b.a)!.st)[0], was = d.clk?.st ?? 16
    if (ok) { const x = A.get(ok.a)!, first = d.clk?.src !== ok.a || was >= 16; d.clk = { off: x.off, src: ok.a, st: x.st + 1, ok: now }; if (first) this.net.log(d, `%NTP-5-PEERSYNC: NTP synced to peer ${str(ok.a)}`) } else { const m = master(d); if (m !== null) d.clk = { off: d.clk?.off ?? 0, st: m, src: IP('127.127.1.1'), ok: now }; else if (d.clk?.st !== undefined) { d.clk = { off: d.clk.off }; this.net.log(d, '%NTP-4-UNSYNC: NTP sync is lost') } }
  }
  /** Odpovedá zariadenie na NTP? Linux má službu chrony, router iba ak je sám nastavený alebo zosynchronizovaný. */
  private ntp(d: Device, src: number, dst: number, m: NtpMsg): boolean {
    if (m.mode === 4) { const x = this.as.get(d.id)?.get(src); if (x) { x.reach |= 1; x.st = m.st; x.off = m.off; x.ref = m.ref } return true }
    const lin = d.svc.some(s => s.on && s.unit === 'chrony'), st = lin ? 2 : isIos(d) && d.misc.some(x => x.startsWith('ntp ')) ? d.clk?.st ?? 16 : null; if (st === null) return false; this.net.sendIp(d, { src: dst, dst: src, ttl: isIos(d) ? 255 : 64, proto: 17, df: false, len: 76, udp: { sp: 123, dp: 123, len: 48, ntp: { mode: 4, st, off: d.clk?.off ?? 0, ref: lin ? undefined : d.clk?.src } } }); return true
  }
  boot(d: Device) { this.as.delete(d.id) }

  // ---- Syslog a SNMP trapy ----
  syslog(d: Device, m: string) {
    if (this.busy || !isIos(d) || !d.on) return; const H = d.misc.flatMap(x => { const h = /^logging host (\S+)/.exec(x); return h ? [parseIp(h[1])!] : [] }), T = d.misc.filter(x => x.startsWith('snmp-server host ')); if (!H.length && !T.length) return; const sev = +(/^%[\w-]+?-(\d)-/.exec(m)?.[1] ?? 6), lvl = sevOf(val(d.misc, 'logging trap') ?? '') ?? 6
    this.busy = true; try {
      const own = val(d.misc, 'logging source-interface'), n = (this.no.get(d.id) ?? 0) + 1; this.no.set(d.id, n); if (sev <= lvl) for (const h of H) { const s = this.net.ifc(d, own ?? '')?.ip[0]?.a ?? this.net.srcFor(d, h); if (s) this.net.sendIp(d, { src: s, dst: h, ttl: 255, proto: 17, df: false, len: 28 + m.length + 40, udp: { sp: 514, dp: 514, len: m.length + 40, syslog: `<${this.fac(d) * 8 + sev}>${n}: ${synced(d) ? '' : '*'}${iso(clockOf(this.net, d))}: ${m}` } }) }
      const tr = /^%LINK-[35]-(?:UPDOWN|CHANGED): Interface (\S+), changed state to (up|down|administratively down)/.exec(m); if (tr && has(d.misc, 'snmp-server enable traps')) for (const t of T) { const w = t.split(' '), h = parseIp(w[2])!, s = this.net.srcFor(d, h), k = d.ifs.findIndex(i => i.name === tr[1]) + 1; if (s) this.net.sendIp(d, { src: s, dst: h, ttl: 255, proto: 17, df: false, len: 120, udp: { sp: 62000, dp: 162, len: 92, snmp: { op: 'trap', id: 0, v: w[4] ?? '2c', com: w.at(-1)!, oid: tr[2] === 'up' ? 'IF-MIB::linkUp' : 'IF-MIB::linkDown', val: `ifIndex.${k} = ${k}, ifDescr.${k} = ${tr[1]}` } } }) }
    } finally { this.busy = false }
  }
  private no = new Map<string, number>()
  fac(d: Device) { return 16 + +(/^local([0-7])$/.exec(val(d.misc, 'logging facility') ?? '')?.[1] ?? 7) }

  // ---- UDP ----
  udp(d: Device, src: number, dst: number, u: Udp, p?: Ip): boolean | null {
    const on = (unit: string) => d.svc.some(s => s.on && s.unit === unit)
    if (u.ntp) return this.ntp(d, src, dst, u.ntp); if (u.syslog !== undefined) { if (!on('rsyslog')) return false; append(d, LOGF, `${iso(clockOf(this.net, d))} ${str(src)} ${u.syslog.replace(/^<\d+>/, '')}`); return true }
    if (u.snmp) { const m = u.snmp; if (m.op === 'trap') { if (!on('snmptrapd')) return false; append(d, TRAPF, `${iso(clockOf(this.net, d))} ${str(src)} ${m.oid} ${m.val}`); return true } if (m.op === 'resp') { this.cb.get(m.id)?.(m); return true } return this.agent(d, src, dst, u.sp, m) }
    if (u.tftp) { if (u.dp !== 69) { this.tf.get(u.tftp.id)?.(u.tftp); return true } if (!on('tftpd-hpa')) return false; const m = u.tftp, f = TFTP + m.f, F = (d.files ??= {}), r: TftpMsg = m.op === 'wrq' ? (F[f] = m.data!, { op: 'ack', f: m.f, id: m.id }) : F[f] === undefined ? { op: 'err', f: m.f, id: m.id } : { op: 'data', f: m.f, id: m.id, data: F[f] }; this.net.at(20 + (r.data?.length ?? 0) / 500, () => this.net.sendIp(d, { src: dst, dst: src, ttl: 64, proto: 17, df: false, len: 544, udp: { sp: 40069, dp: u.sp, len: 524, tftp: r } })); return true }
    if (u.load) { if (!on('iperf3')) return false; const L = u.load, x = this.loads.get(L.id) ?? { got: 0, first: this.net.s.t, last: 0, jit: 0, tr: null, max: 0, seen: new Set<number>() }, tr = this.net.s.t - L.t; if (x.tr !== null) x.jit += (Math.abs(tr - x.tr) - x.jit) / 16; x.tr = tr; x.max = Math.max(x.max, tr); x.got++; x.last = this.net.s.t; this.loads.set(L.id, x); void p; return true } return null
  }
  private agent(d: Device, src: number, dst: number, sp: number, m: SnmpMsg): boolean {
    if (!isIos(d) || !d.misc.some(x => /^snmp-server (community|user)/.test(x))) return false; let rw = false
    if (m.v === '3') { const [u, a, q] = m.com.split(':'), U = d.misc.find(x => x.startsWith(`snmp-server user ${u} `)); if (!U) return true; const g = U.split(' ')[3], G = d.misc.find(x => x.startsWith(`snmp-server group ${g} v3 `)), lv = G?.split(' ')[4], ha = / auth \S+ (\S+)/.exec(U)?.[1] ?? '', hp = / priv aes 128 (\S+)/.exec(U)?.[1] ?? ''; if (!G || (lv !== 'noauth' && ha !== a) || (lv === 'priv' && hp !== q)) return true; rw = / write /.test(G) }
    else { const c = d.misc.find(x => x.startsWith(`snmp-server community ${m.com} `)); if (!c) return true; const w = c.split(' '); if (w[4] && !permits(d, w[4], src)) return true; rw = w[3] === 'RW' }
    const M = mib(this.net, d).sort((a, b) => cmpOid(a.oid, b.oid)), back = (o: Partial<SnmpMsg>) => this.net.at(3, () => this.net.sendIp(d, { src: dst, dst: src, ttl: 255, proto: 17, df: false, len: 110, udp: { sp: 161, dp: sp, len: 82, snmp: { ...m, op: 'resp', ...o } } })); if (m.op === 'set') { const x = M.find(y => y.oid === m.oid); if (!rw) back({ err: 'noAccess' }); else if (!x?.set) back({ err: 'notWritable' }); else { const e = x.set(m.val ?? ''); this.net.touched(); back(e ? { err: e } : { val: `${x.name} = ${x.t}: ${m.val}` }) } return true }
    const x = m.op === 'get' ? M.find(y => y.oid === m.oid) : M.find(y => cmpOid(y.oid, m.oid) > 0); back(x ? { oid: x.oid, val: `${x.name} = ${x.t}: ${x.v}` } : { err: m.op === 'get' ? 'noSuchObject' : 'endOfMibView' }); return true
  }
  /** Pošle požiadavku SNMP. Bez odpovede ju dvakrát zopakuje. */
  snmp(d: Device, to: number, m: Omit<SnmpMsg, 'id'>, cb: (m: SnmpMsg | null) => void) { const id = ++this.net.s.seq, sp = 41000 + id % 9000; let done = false, n = 0; const fin = (x: SnmpMsg | null) => { if (done) return; done = true; this.cb.delete(id); un(); cb(x) }, un = this.net.onUnreach(d, sp, () => fin(null)); this.cb.set(id, fin); const go = () => { if (done) return; const src = this.net.srcFor(d, to); if (n++ >= 3 || !src) { fin(null); return } this.net.sendIp(d, { src, dst: to, ttl: 64, proto: 17, df: false, len: 90, udp: { sp, dp: 161, len: 62, snmp: { ...m, id } } }); this.net.at(1000, go) }; go() }
  /** Prenos súboru cez TFTP. V simulátore ide celý súbor v jednej správe. */
  tftp(d: Device, to: number, op: 'rrq' | 'wrq', f: string, data: string | undefined, cb: (m: TftpMsg | null) => void) { const id = ++this.net.s.seq, sp = 42000 + id % 9000, src = this.net.srcFor(d, to); let done = false; const fin = (x: TftpMsg | null) => { if (done) return; done = true; this.tf.delete(id); un(); cb(x) }, un = this.net.onUnreach(d, sp, () => fin(null)); this.tf.set(id, fin); let n = 0; const go = () => { if (done) return; if (n++ >= 4 || !src) { fin(null); return } this.net.sendIp(d, { src, dst: to, ttl: 255, proto: 17, df: false, len: 60, udp: { sp, dp: 69, len: 32, tftp: { op, f, id, ...(data !== undefined ? { data } : {}) } } }); this.net.at(3000, go) }; go() }
}
