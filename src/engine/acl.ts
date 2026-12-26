import { parseIp, str } from './ip'
import { cidr6, in6, parse6, str6 } from './ip6'
import type { Device, Ip, Ip6 } from './types'

/** Jeden riadok ACL. w je wildcard maska: bit 1 znamená, že na ňom nezáleží. */
interface Side { a: number; w: number }
interface Side6 { a: string; p: number }
interface PortM { op: 'eq' | 'neq' | 'gt' | 'lt' | 'range'; a: number; b: number }
export interface Ace { seq: number; act: 'permit' | 'deny' | 'remark'; proto: string; s?: Side; d?: Side; s6?: Side6; d6?: Side6; sp?: PortM; dp?: PortM; est?: true; icmp?: string; log?: true; text: string }
export interface Acl { name: string; kind: 'standard' | 'extended' | 'ipv6'; L: Ace[] }
export const PORTS: Record<string, number> = { 'ftp-data': 20, ftp: 21, telnet: 23, smtp: 25, domain: 53, bootps: 67, bootpc: 68, tftp: 69, www: 80, pop3: 110, ntp: 123, snmp: 161, snmptrap: 162, isakmp: 500, syslog: 514 }
const pname = (n: number) => Object.entries(PORTS).find(([, v]) => v === n)?.[0] ?? String(n)
const ICMP: Record<string, [number, number?]> = { echo: [8], 'echo-reply': [0], unreachable: [3], 'time-exceeded': [11], 'packet-too-big': [3, 4], 'administratively-prohibited': [3, 13] }, ICMP6: Record<string, number> = { 'echo-request': 128, 'echo-reply': 129, 'nd-ns': 135, 'nd-na': 136, 'router-advertisement': 134, 'router-solicitation': 133 }
const PROTO: Record<string, number> = { icmp: 1, tcp: 6, udp: 17, gre: 47, esp: 50, ospf: 89 }, WELL: Record<string, true> = { ip: true, ipv6: true, ...Object.fromEntries(Object.keys(PROTO).map(k => [k, true as const])) }

const w4 = (s: Side) => s.w === 0xffffffff ? 'any' : s.w === 0 ? 'host ' + str(s.a) : `${str(s.a)} ${str(s.w)}`
const w6 = (s: Side6) => s.p === 0 ? 'any' : s.p === 128 ? 'host ' + str6(s.a).toUpperCase() : `${str6(s.a).toUpperCase()}/${s.p}`
const pt = (p?: PortM) => p ? ` ${p.op} ${pname(p.a)}${p.op === 'range' ? ' ' + pname(p.b) : ''}` : ''
/** Zápis riadku tak, ako ho ukazuje running-config */
const write = (e: Omit<Ace, 'text'>, kind: Acl['kind']) => kind === 'standard' ? `${e.act} ${e.s!.w === 0 ? str(e.s!.a) : w4(e.s!)}${e.log ? ' log' : ''}` : `${e.act} ${e.proto} ${kind === 'ipv6' ? w6(e.s6!) : w4(e.s!)}${pt(e.sp)} ${kind === 'ipv6' ? w6(e.d6!) : w4(e.d!)}${pt(e.dp)}${e.icmp ? ' ' + e.icmp : ''}${e.est ? ' established' : ''}${e.log ? ' log' : ''}`

/** Prečíta jeden riadok. Vráti chybu ako číslo slova, na ktorom sa čítanie zastavilo. */
export const parseAce = (line: string, kind: Acl['kind'], seq = 0): Ace | number => {
  const t = line.trim().split(/\s+/), act = ['permit', 'deny', 'remark'].find(x => x.startsWith(t[0]?.toLowerCase() || '?')) as Ace['act'] | undefined; if (!act) return 0; if (act === 'remark') return { seq, act, proto: '', text: 'remark ' + t.slice(1).join(' ') }
  let k = 1; const low = () => t[k]?.toLowerCase() ?? ''
  const side = (): Side | null => { const x = low(); if (x === 'any') { k++; return { a: 0, w: 0xffffffff } } if (x === 'host') { const a = parseIp(t[k + 1] ?? ''); if (a === null) { k++; return null } k += 2; return { a, w: 0 } } const a = parseIp(x); if (a === null) return null; const w = parseIp(t[k + 1] ?? ''); if (w === null) { if (kind === 'standard') { k++; return { a, w: 0 } } k++; return null } k += 2; return { a: (a & ~w) >>> 0, w } }
  const side6 = (): Side6 | null => { const x = low(); if (x === 'any') { k++; return { a: '0'.repeat(32), p: 0 } } if (x === 'host') { const a = parse6(t[k + 1] ?? ''); if (!a) { k++; return null } k += 2; return { a, p: 128 } } const c = cidr6(x); if (!c || !x.includes('/')) return null; k++; return c }
  const num = (): number | null => { const x = low(), n = /^\d+$/.test(x) ? +x : PORTS[x]; if (n === undefined || n > 65535) return null; k++; return n }
  const port = (): PortM | undefined | null => { const op = low(); if (!['eq', 'neq', 'gt', 'lt', 'range'].includes(op)) return undefined; k++; const a = num(); if (a === null) return null; if (op !== 'range') return { op: op as 'eq', a, b: a }; const b = num(); return b === null ? null : { op, a, b } }
  if (kind === 'standard') { const s = side(); if (!s) return k; const log = low() === 'log' ? (k++, true as const) : undefined; if (k < t.length) return k; const e = { seq, act, proto: 'ip', s, ...(log ? { log } : {}) }; return { ...e, text: write(e, kind) } }
  const proto = low(); if (!WELL[proto] || (kind === 'ipv6' ? proto === 'ip' : proto === 'ipv6')) return k; k++; const six = kind === 'ipv6', e: Omit<Ace, 'text'> = { seq, act, proto }
  const s = six ? side6() : side(); if (!s) return k; if (six) e.s6 = s as Side6; else e.s = s as Side; const pp = proto === 'tcp' || proto === 'udp'; if (pp) { const p = port(); if (p === null) return k; if (p) e.sp = p }
  const d = six ? side6() : side(); if (!d) return k; if (six) e.d6 = d as Side6; else e.d = d as Side; if (pp) { const p = port(); if (p === null) return k; if (p) e.dp = p }
  if (proto === 'icmp' && (six ? ICMP6[low()] !== undefined : ICMP[low()])) { e.icmp = low(); k++ } if (proto === 'tcp' && low() === 'established') { e.est = true; k++ } if (low() === 'log') { e.log = true; k++ }
  return k < t.length ? k : { ...e, text: write(e, kind) }
}

// ---- uloženie ----
// V konfigurácii je celý zoznam jeden záznam: ip access-list extended NAZOV|10 permit ...|20 deny ...
const cache = new Map<string, Acl>()
const read = (x: string): Acl => { const c = cache.get(x); if (c) return c; const [h, ...R] = x.split('|'), w = h.split(' '), kind = w[0] === 'ipv6' ? 'ipv6' as const : w[2] as 'standard', a: Acl = { name: w.at(-1)!, kind, L: R.map(r => { const m = /^(\d+) (.*)$/.exec(r)!; return parseAce(m[2], kind, +m[1]) as Ace }) }; if (cache.size > 4000) cache.clear(); cache.set(x, a); return a }
const isAcl = (x: string) => x.startsWith('ip access-list ') || x.startsWith('ipv6 access-list ')
export const acls = (d: Pick<Device, 'misc'>): Acl[] => d.misc.filter(isAcl).map(read)
export const acl = (d: Pick<Device, 'misc'>, name: string, six = false) => { const x = d.misc.find(y => isAcl(y) && y.startsWith('ipv6') === six && y.split('|')[0].endsWith(' ' + name)); return x ? read(x) : undefined }
export const saveAcl = (d: Device, a: Acl) => { dropAcl(d, a.name, a.kind === 'ipv6'); d.misc.push([a.kind === 'ipv6' ? `ipv6 access-list ${a.name}` : `ip access-list ${a.kind} ${a.name}`, ...[...a.L].sort((x, y) => x.seq - y.seq).map(e => `${e.seq} ${e.text}`)].join('|')) }
export const dropAcl = (d: Device, name: string, six = false) => { d.misc = d.misc.filter(y => !(isAcl(y) && y.startsWith('ipv6') === six && y.split('|')[0].endsWith(' ' + name))) }
/** Číslo určuje druh zoznamu: 1 až 99 a 1300 až 1999 je standard */
export const kindOf = (n: number) => (n >= 1 && n <= 99) || (n >= 1300 && n <= 1999) ? 'standard' as const : (n >= 100 && n <= 199) || (n >= 2000 && n <= 2699) ? 'extended' as const : null

// ---- vyhodnotenie ----
const hit = (a: number, s: Side) => ((a & ~s.w) >>> 0) === s.a, port = (n: number, p?: PortM) => !p || (p.op === 'eq' ? n === p.a : p.op === 'neq' ? n !== p.a : p.op === 'gt' ? n > p.a : p.op === 'lt' ? n < p.a : n >= p.a && n <= p.b)
export const match4 = (e: Ace, p: Ip): boolean => {
  if (e.act === 'remark' || !e.s || !hit(p.src, e.s) || (e.d && !hit(p.dst, e.d))) return false; if (e.proto !== 'ip' && PROTO[e.proto] !== p.proto) return false
  if (p.off) return !e.sp && !e.dp && !e.icmp && !e.est; const l = p.tcp ?? p.udp; if ((e.sp || e.dp) && (!l || !port(l.sp, e.sp) || !port(l.dp, e.dp))) return false; if (e.icmp) { const [t, c] = ICMP[e.icmp]; if (!p.icmp || p.icmp.type !== t || (c !== undefined && p.icmp.code !== c)) return false } if (e.est && !(p.tcp && /[AR]/.test(p.tcp.f))) return false; return true
}
const match6 = (e: Ace, p: Ip6): boolean => { if (e.act === 'remark' || !e.s6 || !in6(p.src, e.s6.a, e.s6.p) || !in6(p.dst, e.d6!.a, e.d6!.p)) return false; if (e.proto !== 'ipv6' && (e.proto === 'icmp' ? 58 : PROTO[e.proto]) !== p.nh) return false; const l = p.tcp ?? p.udp; if ((e.sp || e.dp) && (!l || !port(l.sp, e.sp) || !port(l.dp, e.dp))) return false; if (e.icmp && p.icmp?.type !== ICMP6[e.icmp]) return false; return !e.est || !!(p.tcp && /[AR]/.test(p.tcp.f)) }
const count = (d: Device, a: Acl, e: Ace) => { const h = d.hits ??= {}, k = `${a.kind === 'ipv6' ? '6' : ''}${a.name}|${e.seq}`; h[k] = (h[k] ?? 0) + 1 }
/** Prvý zhodný riadok rozhodne, inak platí implicit deny. Zoznam, ktorý neexistuje alebo je prázdny, nefiltruje. */
export const check4 = (d: Device, name: string, p: Ip): { ok: boolean; e?: Ace } => { const a = acl(d, name), L = a?.L.filter(e => e.act !== 'remark') ?? []; if (!a || !L.length) return { ok: true }; const e = L.find(x => match4(x, p)); if (e) count(d, a, e); return { ok: e?.act === 'permit', e } }
export const check6 = (d: Device, name: string, p: Ip6): { ok: boolean; e?: Ace } => { const a = acl(d, name, true), L = a?.L.filter(e => e.act !== 'remark') ?? []; if (!a || !L.length) return { ok: true }; const e = L.find(x => match6(x, p)); if (e) { count(d, a, e); return { ok: e.act === 'permit', e } } return { ok: p.icmp?.type === 135 || p.icmp?.type === 136 } }
/** Sedí adresa v zozname? Používa sa pre NAT, VTY a SNMP, kde ide iba o zdroj. */
export const permits = (d: Device, name: string, src: number, dst = 0, quiet = false): boolean => { const a = acl(d, name); if (!a) return false; const e = a.L.find(x => match4(x, { src, dst, proto: 1, off: 0 } as Ip) || (x.act !== 'remark' && x.proto !== 'ip' && !!x.s && hit(src, x.s) && !!x.d && hit(dst, x.d))); if (e && !quiet) count(d, a, e); return e?.act === 'permit' }

// ---- výpis ----
export const showAcl = (d: Device, only?: string, fam?: 4 | 6) => acls(d).filter(a => (!only || a.name === only) && (!fam || (fam === 6) === (a.kind === 'ipv6'))).sort((a, b) => +(a.kind === 'ipv6') - +(b.kind === 'ipv6')).map(a => (a.kind === 'ipv6' ? `IPv6 access list ${a.name}\n` : `${a.kind === 'standard' ? 'Standard' : 'Extended'} IP access list ${a.name}\n`) + a.L.filter(e => e.act !== 'remark').map(e => { const n = d.hits?.[`${a.kind === 'ipv6' ? '6' : ''}${a.name}|${e.seq}`] ?? 0, m = n ? ` (${n} match${n === 1 ? '' : 'es'})` : ''; return a.kind === 'ipv6' ? `    ${e.text}${m} sequence ${e.seq}\n` : a.kind === 'standard' ? `    ${e.seq} ${e.act} ${e.s!.w === 0xffffffff ? 'any' : e.s!.w === 0 ? str(e.s!.a) : `${str(e.s!.a)}, wildcard bits ${str(e.s!.w)}`}${e.log ? ' log' : ''}${m}\n` : `    ${e.seq} ${e.text}${m}\n` }).join('')).join('')
/** Riadky pre running-config */
export const aclText = (misc: string[]): string[] => acls({ misc }).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })).flatMap(a => /^\d+$/.test(a.name) ? a.L.map(e => `access-list ${a.name} ${e.text}`) : [a.kind === 'ipv6' ? `ipv6 access-list ${a.name}` : `ip access-list ${a.kind} ${a.name}`, ...a.L.map(e => a.kind === 'ipv6' ? ` sequence ${e.seq} ${e.text}` : ` ${e.text}`)])

