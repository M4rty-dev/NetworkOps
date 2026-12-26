import { acl, permits, type Acl } from './acl'
import { parseIp, str } from './ip'
import { val } from './l2'
import type { Net } from './net'
import type { Device, Iface, IkeMsg, Ip, Sa } from './types'

export interface Policy { n: number; enc: string; hash: string; auth: string; group: string }
export interface CMapEnt { map: string; seq: number; peer?: number; ts?: string; acl?: string }
const blk = (d: Pick<Device, 'misc'>, k: string) => d.misc.filter(x => x.startsWith(k)).map(x => { const [h, ...L] = x.split('|'); return { h: h.slice(k.length), L } })
export const policies = (d: Pick<Device, 'misc'>): Policy[] => blk(d, 'crypto isakmp policy ').map(({ h, L }) => ({ n: +h, enc: val(L, 'encryption') ?? 'des', hash: val(L, 'hash') ?? 'sha', auth: val(L, 'authentication') ?? 'rsa-sig', group: val(L, 'group') ?? '1' })).sort((a, b) => a.n - b.n)
export const keyFor = (d: Pick<Device, 'misc'>, peer: number) => { const K = d.misc.flatMap(x => { const m = /^crypto isakmp key (\S+) address (\S+)$/.exec(x); return m ? [{ k: m[1], a: parseIp(m[2])! }] : [] }); return (K.find(x => x.a === peer) ?? K.find(x => x.a === 0))?.k }
export const tsets = (d: Pick<Device, 'misc'>) => blk(d, 'crypto ipsec transform-set ').map(({ h, L }) => ({ name: h.split(' ')[0], t: h.split(' ').slice(1).join(' '), mode: val(L, 'mode') ?? 'tunnel' }))
export const cryptoMap = (d: Pick<Device, 'misc'>, name: string): CMapEnt[] => blk(d, `crypto map ${name} `).map(({ h, L }) => ({ map: name, seq: parseInt(h), peer: parseIp(val(L, 'set peer') ?? '') ?? undefined, ts: val(L, 'set transform-set'), acl: val(L, 'match address') })).sort((a, b) => a.seq - b.seq)
/** Rozhrania, na ktorých je tunel ukončený: crypto map alebo profil na tuneli */
export const tunOf = (d: Device, i: Iface) => { const s = val(i.cfg, 'tunnel source') ?? '', src = parseIp(s) ?? d.ifs.find(x => x.name === s)?.ip[0]?.a ?? null; return { src, dst: parseIp(val(i.cfg, 'tunnel destination') ?? ''), prof: /^ipsec profile (\S+)/.exec(val(i.cfg, 'tunnel protection') ?? '')?.[1], ipsec: val(i.cfg, 'tunnel mode') === 'ipsec ipv4' } }
const sels = (a: Acl | undefined, back: boolean) => (a?.L ?? []).filter(e => e.act === 'permit' && e.s && e.d).map(e => { const f = (s: { a: number; w: number }) => `${str(s.a)}/${str(s.w)}`; return back ? `${e.proto} ${f(e.d!)} ${f(e.s!)}` : `${e.proto} ${f(e.s!)} ${f(e.d!)}` })
/** Dĺžka po zabalení do ESP: nová IP hlavička, SPI a poradie, IV, výplň a kontrolný súčet */
const espLen = (n: number) => 20 + 8 + 16 + Math.ceil((n + 2) / 16) * 16 + 12

/** GRE a IPsec. IKE sa dohodne skutočnými správami na UDP 500, šifrovanie obsahu sa iba označí. */
export class Vpn {
  private busy = new Map<string, { n: number; id: number }>(); private guard = false; private rec = new Set<string>()
  constructor(private net: Net) {}
  /** Tunel je hore, keď má zdroj, cieľ a cestu k cieľu, ktorá nevedie cez tunel. */
  up(d: Device, i: Iface): boolean { if (this.guard) return false; const t = tunOf(d, i); if (!t.dst || !t.src || !d.on) return false; const k = d.id + i.name, v = this.net.ver * 1e6 + this.net.rv, c = this.upc.get(k); if (c?.v === v) return c.up; this.guard = true; let up = false; try { const s = d.ifs.find(x => x.ip.some(a => a.a === t.src)); up = !!s && this.net.link(d, s).up && this.net.direct(d, t.dst) } finally { this.guard = false } this.upc.set(k, { v, up }); return up }
  private upc = new Map<string, { v: number; up: boolean }>()
  sa(d: Device, key: string, peer: number) { return d.sa?.find(x => x.map === key && x.peer === peer) }

  // ---- GRE ----
  gre(d: Device, i: Iface, p: Ip) {
    const t = tunOf(d, i); if (!t.dst || !t.src || !this.net.link(d, i).up) return; const r = this.net.lookup(d, t.dst); if (r && r.out === i.name) { const k = d.id + i.name; if (!this.rec.has(k)) { this.rec.add(k); this.net.log(d, `%TUN-5-RECURDOWN: ${i.name} temporarily disabled due to recursive routing`); this.net.at(60_000, () => this.rec.delete(k)) } return }
    i.c.outP++; i.c.outB += p.len; const q = { src: t.src, dst: t.dst, ttl: 255, proto: 47 as const, df: false, len: p.len + 24, ...(p.dscp ? { dscp: p.dscp } : {}), gre: p }; if (!t.prof) { this.net.sendIp(d, q); return }
    this.encrypt(d, i, { map: i.name, seq: 0, peer: t.dst, ts: val(blk(d, 'crypto ipsec profile ').find(x => x.h === t.prof)?.L ?? [], 'set transform-set') }, { ...q, id: 0, mf: false, off: 0 })
  }

  // ---- IPsec ----
  /** Riadok crypto map, ktorého ACL opisuje tento paket */
  match(d: Device, i: Iface, p: Ip): CMapEnt | null { const m = val(i.cfg, 'crypto map'); if (!m || p.esp || p.udp?.ike) return null; return cryptoMap(d, m).find(e => e.peer && e.acl && permits(d, e.acl, p.src, p.dst)) ?? null }
  /** Nešifrovaný paket, ktorý mal prísť tunelom, router zahodí. */
  plain(d: Device, i: Iface, p: Ip): boolean { const m = val(i.cfg, 'crypto map'); if (!m || p.esp || p.udp?.ike) return false; const e = cryptoMap(d, m).find(e => e.acl && acl(d, e.acl) && permits(d, e.acl, p.dst, p.src, true)); if (!e) return false; this.once(d, 'plain' + p.src, `%CRYPTO-4-RECVD_PKT_NOT_IPSEC: Rec'd packet not an IPSEC packet. (ip) vrf/dest_addr= /${str(p.dst)}, src_addr= ${str(p.src)}, prot= ${p.proto}`); return true }
  private once(d: Device, k: string, m: string) { const x = d.id + k; if (this.rec.has(x)) return; this.rec.add(x); this.net.log(d, m); this.net.at(60_000, () => this.rec.delete(x)) }
  encrypt(d: Device, i: Iface, e: CMapEnt, p: Ip): 'ok' | 'big' | 'noroute' {
    const s = this.sa(d, e.map, e.peer!); if (s?.st !== 'QM_IDLE' || (e.seq > 0 && s.ts !== this.ts(d, e))) { this.ike(d, i, e); return 'ok' } const n = espLen(p.len), src = this.src(d, i); if (n > 1500 && p.df && !p.gre) return 'big'; if (!src) return 'noroute'
    s.out++; return this.net.sendIp(d, { src, dst: e.peer!, ttl: 255, proto: 50, df: false, len: n, ...(p.dscp ? { dscp: p.dscp } : {}), esp: { spi: s.rspi!, seq: s.out, ip: p } })
  }
  private src(d: Device, i: Iface) { return i.name.startsWith('Tunnel') ? tunOf(d, i).src : i.ip[0]?.a }
  private ts(d: Device, e: CMapEnt) { return tsets(d).find(t => t.name === e.ts)?.t }
  /** Začne IKE: najprv fáza 1 (politika a kľúč), potom fáza 2 (transform-set a ACL). */
  private ike(d: Device, i: Iface, e: CMapEnt) {
    const k = `${d.id}|${e.map}|${e.peer}`, src = this.src(d, i); if (this.busy.has(k) || !src) return; const id = ++this.net.s.seq, s: Sa = { peer: e.peer!, st: 'MM_NO_STATE', map: e.map, spi: this.spi(), out: 0, in: 0, t: this.net.s.t }; d.sa = [...(d.sa ?? []).filter(x => !(x.map === e.map && x.peer === e.peer)), s]; const b = { n: 0, id }; this.busy.set(k, b)
    const ph1: IkeMsg = { ph: 1, id, pol: policies(d).map(p => [p.enc, p.hash, p.auth, p.group].join('/')), key: keyFor(d, e.peer!) ?? '' }, ph2 = (): IkeMsg => ({ ph: 2, id, ts: this.ts(d, e) ?? '', sel: e.seq ? sels(acl(d, e.acl!), false).join(';') : 'gre', spi: s.spi })
    const go = () => { if (this.busy.get(k) !== b) return; if (b.n++ >= 4) { this.busy.delete(k); return } this.tx(d, src, e.peer!, s.st === 'MM_KEY_EXCH' && !s.why ? ph2() : ph1); this.net.at(2000, go) }; go()
  }
  private spi() { return Math.floor(this.net.rnd() * 0xffffffff) >>> 0 }
  private tx(d: Device, src: number, dst: number, m: IkeMsg) { this.net.sendIp(d, { src, dst, ttl: 255, proto: 17, df: false, len: 200, udp: { sp: 500, dp: 500, len: 180, ike: m } }) }
  ikeIn(d: Device, src: number, dst: number, m: IkeMsg): boolean {
    const M = [...d.ifs.flatMap(i => { const m = val(i.cfg, 'crypto map'); return m ? cryptoMap(d, m).filter(e => e.peer === src).map(e => ({ i, e })) : [] }), ...d.ifs.flatMap(i => { const t = tunOf(d, i); return i.name.startsWith('Tunnel') && t.prof && t.dst === src ? [{ i, e: { map: i.name, seq: 0, peer: src, ts: val(blk(d, 'crypto ipsec profile ').find(x => x.h === t.prof)?.L ?? [], 'set transform-set') } as CMapEnt }] : [] })]; if (!policies(d).length && !M.length) return false
    if (m.ph === 1 && m.spi !== undefined) { d.sa = (d.sa ?? []).filter(x => !(x.peer === src)); return true } // druhá strana tunel zrušila
    if (!m.re) { // odpovedajúca strana
      if (m.ph === 1) { const mine = policies(d).map(p => [p.enc, p.hash, p.auth, p.group].join('/')), pol = m.pol!.find(x => mine.includes(x)), key = keyFor(d, src); if (!pol) { this.once(d, 'pol' + src, `%CRYPTO-6-IKMP_NO_POLICY: ISAKMP: no acceptable policy offered by peer ${str(src)}`); this.tx(d, dst, src, { ph: 1, re: true, id: m.id, ok: false }); return true } if (key !== m.key) { this.once(d, 'key' + src, `%CRYPTO-4-IKMP_BAD_MESSAGE: IKE message from ${str(src)} failed its sanity check or is malformed`); this.tx(d, dst, src, { ph: 1, re: true, id: m.id, ok: false, pol: [pol] }); return true } this.tx(d, dst, src, { ph: 1, re: true, id: m.id, ok: true, pol: [pol] }); return true }
      const hit = M.find(({ e }) => this.ts(d, e) === m.ts && (e.seq ? sels(acl(d, e.acl ?? ''), true).join(';') === m.sel : m.sel === 'gre')); if (!hit) { this.once(d, 'prop' + src, M.some(({ e }) => this.ts(d, e) === m.ts) ? `%CRYPTO-6-IPSEC_USING_DEFAULT: proxy identities not supported from peer ${str(src)}` : `%CRYPTO-6-IPSEC_TRANSFORM: no matching transform-set offered by peer ${str(src)}`); this.tx(d, dst, src, { ph: 2, re: true, id: m.id, ok: false }); return true }
      const old = this.sa(d, hit.e.map, src), s: Sa = { peer: src, st: 'QM_IDLE', map: hit.e.map, ts: m.ts, spi: old?.rspi === m.spi ? old!.spi : this.spi(), rspi: m.spi, out: 0, in: 0, t: this.net.s.t }; d.sa = [...(d.sa ?? []).filter(x => x !== old), s]; this.tx(d, dst, src, { ph: 2, re: true, id: m.id, ok: true, spi: s.spi }); return true
    }
    for (const s of d.sa ?? []) { const k = `${d.id}|${s.map}|${s.peer}`, b = this.busy.get(k); if (!b || b.id !== m.id || s.peer !== src) continue
      if (m.ph === 1) { if (!m.ok) { if (m.pol) s.st = 'MM_KEY_EXCH'; s.why = m.pol ? 'key' : 'policy'; return true } if (s.st !== 'MM_NO_STATE') return true; s.st = 'MM_KEY_EXCH'; const h = M.find(x => x.e.map === s.map); if (h) this.tx(d, dst, src, { ph: 2, id: m.id, ts: this.ts(d, h.e) ?? '', sel: h.e.seq ? sels(acl(d, h.e.acl ?? ''), false).join(';') : 'gre', spi: s.spi }); return true }
      if (!m.ok) { s.st = 'QM_IDLE'; s.why = 'proposal'; s.ts = '-'; this.busy.delete(k); this.net.at(4000, () => { if (s.why) d.sa = d.sa?.filter(x => x !== s) }); return true } s.st = 'QM_IDLE'; delete s.why; const h = M.find(x => x.e.map === s.map); s.ts = h && this.ts(d, h.e); s.rspi = m.spi; this.busy.delete(k); return true } return true
  }
  /** Rozbalí GRE alebo ESP a paket spracuje, akoby prišiel z tunela. */
  input(d: Device, i: Iface, p: Ip) {
    if (p.esp) { const s = d.sa?.find(x => x.spi === p.esp!.spi); if (!s) { this.once(d, 'spi' + p.src, `%CRYPTO-4-RECVD_PKT_INV_SPI: decaps: rec'd IPSEC packet has invalid spi for destaddr=${str(p.dst)}, prot=50, spi=0x${p.esp.spi.toString(16).toUpperCase()}, srcaddr=${str(p.src)}, input interface=${i.name}`); if (keyFor(d, p.src)) this.tx(d, p.dst, p.src, { ph: 1, id: 0, spi: p.esp.spi }); return } s.in++; const q = p.esp.ip; if (q.gre) { this.input(d, i, q); return } this.net.ipIn(d, i, q, true); return }
    const t = d.ifs.find(x => { if (!x.name.startsWith('Tunnel')) return false; const y = tunOf(d, x); return y.dst === p.src && y.src === p.dst }); if (!t || !this.net.link(d, t).up) return; t.c.inP++; t.c.inB += p.gre!.len; this.net.ipIn(d, t, p.gre!)
  }
  /** Zruší tunely, napríklad po zmene nastavenia. Druhej strane to oznámi. */
  clear(d: Device, tell = true) { const S = d.sa ?? []; d.sa = []; for (const k of [...this.busy.keys()]) if (k.startsWith(d.id + '|')) this.busy.delete(k); if (tell) for (const s of S) { const src = this.net.srcFor(d, s.peer); if (src && s.st === 'QM_IDLE') this.tx(d, src, s.peer, { ph: 1, id: 0, spi: s.spi }) } }
}
