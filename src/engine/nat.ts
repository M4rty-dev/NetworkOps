import { permits } from './acl'
import { inNet, parseIp, prefixOf } from './ip'
import { has } from './l2'
import type { Net } from './net'
import type { Device, Iface, Ip, NatEntry } from './types'

export interface NPool { name: string; a: number; b: number; p: number }
export interface NRule { key: string; list: string; pool?: string; ifn?: string; over: boolean }
/** Nastavenie NAT z riadkov konfigurácie */
export const natCfg = (d: Pick<Device, 'misc'>) => {
  const st: NatEntry[] = [], pools: NPool[] = [], rules: NRule[] = []
  for (const x of d.misc) { if (!x.startsWith('ip nat ')) continue; let m = /^ip nat inside source static (tcp|udp) (\S+) (\d+) (?:interface )?(\S+) (\d+)$/.exec(x); if (m) { st.push({ pro: m[1] as 'tcp', il: parseIp(m[2])!, ilp: +m[3], ig: parseIp(m[4]) ?? 0, igp: +m[5], t: 0, st: true, ...(parseIp(m[4]) === null ? { rule: m[4] } : {}) }); continue }
    m = /^ip nat inside source static (\S+) (\S+)$/.exec(x); if (m) { st.push({ pro: '---', il: parseIp(m[1])!, ig: parseIp(m[2])!, t: 0, st: true }); continue } m = /^ip nat pool (\S+) (\S+) (\S+) netmask (\S+)$/.exec(x); if (m) { pools.push({ name: m[1], a: parseIp(m[2])!, b: parseIp(m[3])!, p: prefixOf(parseIp(m[4])!)! }); continue }
    m = /^ip nat inside source list (\S+) (pool|interface) (\S+)( overload)?$/.exec(x); if (m) rules.push({ key: x, list: m[1], ...(m[2] === 'pool' ? { pool: m[3] } : { ifn: m[3] }), over: !!m[4] }) }
  return { st, pools, rules }
}
const L4 = (p: Ip) => p.tcp ? { pro: 'tcp' as const, sp: p.tcp.sp, dp: p.tcp.dp } : p.udp ? { pro: 'udp' as const, sp: p.udp.sp, dp: p.udp.dp } : p.icmp && (p.icmp.type === 8 || p.icmp.type === 0) ? { pro: 'icmp' as const, sp: p.icmp.id, dp: p.icmp.id } : null
const LIFE = { tcp: 86_400_000, udp: 300_000, icmp: 60_000, '---': 86_400_000 }
const setSrc = (p: Ip, a: number, port?: number): Ip => ({ ...p, src: a, ...(port === undefined ? {} : p.tcp ? { tcp: { ...p.tcp, sp: port } } : p.udp ? { udp: { ...p.udp, sp: port } } : p.icmp ? { icmp: { ...p.icmp, id: port } } : {}) })
const setDst = (p: Ip, a: number, port?: number): Ip => ({ ...p, dst: a, ...(port === undefined ? {} : p.tcp ? { tcp: { ...p.tcp, dp: port } } : p.udp ? { udp: { ...p.udp, dp: port } } : p.icmp ? { icmp: { ...p.icmp, id: port } } : {}) })

/** Preklad adries: statický, dynamický z poolu a PAT. Tabuľka prekladov je v zariadení a záznamy v nej časom vypršia. */
export class Nat {
  constructor(private net: Net) {}
  on(d: Device) { return d.misc.some(x => x.startsWith('ip nat inside source ')) }
  inside(i: Iface) { return has(i.cfg, 'ip nat inside') }
  outside(i: Iface) { return has(i.cfg, 'ip nat outside') }
  /** Platné záznamy; TCP po ukončení spojenia vyprší skôr */
  table(d: Device): NatEntry[] { const now = this.net.s.t, L = (d.nat ??= []); const k = L.filter(e => now - e.t < LIFE[e.pro]); if (k.length !== L.length) d.nat = k; return d.nat }
  private ifaceIp(d: Device, n: string) { return d.ifs.find(i => i.name === n)?.ip[0]?.a }
  private statics(d: Device) { return natCfg(d).st.map(e => e.rule ? { ...e, ig: this.ifaceIp(d, e.rule) ?? 0 } : e) }
  /** Odpovedá router na ARP za túto verejnú adresu? */
  owns(d: Device, i: Iface, a: number) { if (!this.outside(i) || !this.on(d) || !i.ip.some(x => inNet(a, x.a, x.p))) return false; const c = natCfg(d); return c.st.some(e => e.ig === a) || c.rules.some(r => { const P = c.pools.find(p => p.name === r.pool); return !!P && a >= P.a && a <= P.b }) }

  /** Paket z inside do outside. null znamená, že sa preložiť nedá a zahodí sa. Paket mimo pravidiel ide bez zmeny. */
  out(d: Device, p: Ip, i: Iface): Ip | null {
    if (!this.on(d) || !this.outside(i)) return p; const T = this.table(d), now = this.net.s.t, l = L4(p), S = this.statics(d)
    // chybové hlásenie ICMP nesie pôvodný paket, preloží sa podľa neho
    const q = p.icmp?.inner; if (q) { const k = L4(q), e = [...T, ...S].find(e => e.il === q.dst && (e.pro === '---' || (e.pro === k?.pro && e.ilp === k.dp))); return e ? { ...setSrc(p, p.src === q.dst ? e.ig : p.src), icmp: { ...p.icmp!, inner: setDst(q, e.ig, e.igp) } } : p }
    const s = S.find(e => e.il === p.src && (e.pro === '---' || (e.pro === l?.pro && e.ilp === l.sp))); if (s) { this.note(d, s, p, l, false); return setSrc(p, s.ig, s.igp) }
    const old = T.find(e => !e.st && e.il === p.src && (e.pro === '---' ? !l : false)) ?? (l && T.find(e => e.pro === l.pro && e.il === p.src && e.ilp === l.sp && e.igp !== undefined && (e.pro === 'icmp' || (e.ol === p.dst && e.olp === l.dp)))); if (old) { old.t = now; this.fin(old, p); if (old.pro !== '---') this.touch(T, old) ; return setSrc(p, old.ig, old.igp) }
    const c = natCfg(d); for (const r of c.rules) {
      if (!permits(d, r.list, p.src, p.dst)) continue
      if (r.over) { if (!l) return null; const P = c.pools.find(x => x.name === r.pool), igs = r.ifn ? [this.ifaceIp(d, r.ifn)] : P ? Array.from({ length: Math.min(64, P.b - P.a + 1) }, (_, k) => P.a + k) : []; for (const ig of igs) { if (ig === undefined) return null; let g = l.sp; const used = (x: number) => T.some(e => e.pro === l.pro && e.ig === ig && e.igp === x) || S.some(e => e.pro === l.pro && e.ig === ig && e.igp === x); for (let k = 0; used(g) && k < 5000; k++) g = g >= 65535 ? 1024 : g + 1; T.push({ pro: l.pro, ig, igp: g, il: p.src, ilp: l.sp, ol: p.dst, olp: l.dp, t: now, rule: r.key }); return setSrc(p, ig, g) } return null }
      const P = c.pools.find(x => x.name === r.pool), base = T.find(e => e.pro === '---' && e.il === p.src && e.rule === r.key); let ig = base?.ig ?? null; if (base) base.t = now
      if (ig === null && r.ifn) ig = this.ifaceIp(d, r.ifn) ?? null; if (ig === null && P) for (let a = P.a; a <= P.b; a++) if (!T.some(e => e.pro === '---' && e.ig === a) && !S.some(e => e.ig === a)) { ig = a; break }
      if (ig === null) { this.net.log(d, `%IOSXE-6-PLATFORM: R0/0: cpp_cp: QFP:0.0 %NAT-6-ADDR_ALLOC_FAILURE: Address allocation failed; pool 1 may be exhausted`); return null } if (!base) T.push({ pro: '---', ig, il: p.src, t: now, rule: r.key }); this.note(d, { pro: '---', ig, il: p.src, t: now, rule: r.key }, p, l, false); return setSrc(p, ig)
    }
    return p
  }
  private touch(_T: NatEntry[], _e: NatEntry) { const b = _T.find(x => x.pro === '---' && x.il === _e.il); if (b) b.t = this.net.s.t }
  private fin(e: NatEntry, p: Ip) { if (p.tcp && /[FR]/.test(p.tcp.f)) e.t = this.net.s.t - LIFE.tcp + 60_000 }
  /** Pri preklade bez portov ukazuje IOS aj jednotlivé spojenia. */
  private note(d: Device, e: NatEntry, p: Ip, l: ReturnType<typeof L4>, back: boolean) { if (!l) return; const T = this.table(d), ol = back ? p.src : p.dst, [ip, op] = back ? [l.dp, l.sp] : [l.sp, l.dp], x = T.find(y => y.pro === l.pro && y.il === e.il && y.ilp === (e.ilp ?? ip) && y.ol === ol && y.olp === op); if (x) { x.t = this.net.s.t; this.fin(x, p) } else T.push({ pro: l.pro, ig: e.ig, igp: e.igp ?? ip, il: e.il, ilp: e.ilp ?? ip, ol, olp: op, t: this.net.s.t, ...(e.st ? { st: true } : {}), ...(e.rule && !e.st ? { rule: e.rule } : {}) }) }

  /** Paket z outside. Preloží cieľ späť na vnútornú adresu, ak pre neho existuje záznam. */
  in(d: Device, p: Ip, i: Iface): Ip {
    if (!this.on(d) || !this.outside(i)) return p; const T = this.table(d), S = this.statics(d), l = L4(p), q = p.icmp?.inner
    if (q) { const k = L4(q), e = [...T.filter(x => x.pro !== '---'), ...S, ...T].find(e => e.ig === q.src && (e.pro === '---' || (e.pro === k?.pro && e.igp === k.sp))); return e ? { ...p, dst: p.dst === q.src ? e.il : p.dst, icmp: { ...p.icmp!, inner: setSrc(q, e.il, e.ilp) } } : p }
    const s = S.find(e => e.ig === p.dst && (e.pro === '---' || (e.pro === l?.pro && e.igp === l.dp))); if (s) { this.note(d, s, p, l, true); return setDst(p, s.il, s.ilp) }
    const e = (l && T.find(e => e.pro === l.pro && e.ig === p.dst && e.igp === l.dp && (e.pro === 'icmp' || (e.ol === p.src && e.olp === l.sp)))) || T.find(e => e.pro === '---' && e.ig === p.dst); if (!e) return p; e.t = this.net.s.t; this.fin(e, p); if (e.pro === '---') { this.note(d, e, p, l, true); return setDst(p, e.il) } return setDst(p, e.il, e.ilp)
  }
}
