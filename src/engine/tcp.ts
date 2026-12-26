import type { Net } from './net'
import type { Addr, Conn, Device, Tcp as Seg } from './types'

export type Fail = 'timeout' | 'refused' | 'unreachable'
export interface Handler { open?: (s: Sock) => void; data?: (s: Sock, text: string) => void; close?: (s: Sock) => void; fail?: (why: Fail) => void }
/** Jeden koniec TCP spojenia. Naraz je na ceste najviac jeden nepotvrdený segment. */
export interface Sock { d: Device; c: Conn; snd: number; rcv: number; q: { f: string; text: string }[]; un: Seg | null; tries: number; tok: number; h: Handler; rtt: number; at: number; retr: number }
const WIN = 64240, MSS = 1440, key = (d: string, la: Addr, lp: number, ra: Addr, rp: number) => [d, la, lp, ra, rp].join('|')

/** TCP s nadviazaním spojenia, číslovaním, potvrdzovaním, opakovaním a ukončením. */
export class Tcp {
  private s = new Map<string, Sock>()
  constructor(private net: Net) { for (const d of net.s.devs) d.conns = [] }
  /** Pozná zariadenie toto spojenie? */
  has(d: Device, la: Addr, lp: number, ra: Addr, rp: number) { return this.s.has(key(d.id, la, lp, ra, rp)) }
  private emit(s: Sock, f: string, text = '') {
    const len = f.includes('P') ? text.length : 0, g: Seg = { sp: s.c.lp, dp: s.c.rp, seq: s.snd, ack: f === 'S' ? 0 : s.rcv, f, win: WIN, len, ...(len ? { data: text } : {}) }; s.snd = (s.snd + len + (/[SF]/.test(f) ? 1 : 0)) >>> 0
    if (len || /[SF]/.test(f)) { s.un = g; s.tries = 0; s.at = this.net.s.t; this.timer(s) } this.out(s.d, s.c.la, s.c.ra, g)
  }
  private out(d: Device, src: Addr, dst: Addr, g: Seg) { this.net.sendTo(d, src, dst, { tcp: g }, 20 + g.len) }
  /** Retransmission: keď potvrdenie nepríde, segment sa pošle znova po 1, 2 a 4 sekundách. */
  private timer(s: Sock) { const k = ++s.tok; this.net.at(1000 * 2 ** s.tries, () => { if (s.tok !== k || !s.un) return; if (++s.tries > (s.c.st === 'SYN-SENT' ? 2 : 4)) { this.drop(s); s.h.fail?.('timeout'); return } s.retr++; this.out(s.d, s.c.la, s.c.ra, s.un); this.timer(s) }) }
  private drop(s: Sock) { s.tok++; s.un = null; this.s.delete(key(s.d.id, s.c.la, s.c.lp, s.c.ra, s.c.rp)); s.d.conns = s.d.conns.filter(c => c !== s.c) }
  private make(d: Device, c: Conn, h: Handler): Sock { const s: Sock = { d, c, snd: Math.floor(this.net.rnd() * 4294967296) >>> 0, rcv: 0, q: [], un: null, tries: 0, tok: 0, h, rtt: 0, at: 0, retr: 0 }; this.s.set(key(d.id, c.la, c.lp, c.ra, c.rp), s); d.conns.push(c); return s }

  open(d: Device, dst: Addr, port: number, h: Handler): Sock | null { const la = this.net.srcOf(d, dst); if (la === null) { h.fail?.('unreachable'); return null } const s = this.make(d, { la, lp: 49152 + (++this.net.s.seq * 7 + Math.floor(this.net.rnd() * 900)) % 16000, ra: dst, rp: port, st: 'SYN-SENT' }, h); this.emit(s, 'S'); return s }
  send(s: Sock, text: string) { for (let k = 0; k < text.length; k += MSS) s.q.push({ f: 'PA', text: text.slice(k, k + MSS) }); this.pump(s) }
  close(s: Sock) { s.q.push({ f: 'FA', text: '' }); this.pump(s) }
  abort(s: Sock) { if (s.c.st !== 'SYN-SENT') this.out(s.d, s.c.la, s.c.ra, { sp: s.c.lp, dp: s.c.rp, seq: s.snd, ack: s.rcv, f: 'RA', win: 0, len: 0 }); this.drop(s) }
  private pump(s: Sock) { if (s.un || !s.q.length || !['ESTAB', 'CLOSE-WAIT'].includes(s.c.st)) return; const x = s.q.shift()!; if (x.f === 'FA') s.c.st = s.c.st === 'CLOSE-WAIT' ? 'LAST-ACK' : 'FIN-WAIT-1'; this.emit(s, x.f, x.text) }

  input(d: Device, src: Addr, dst: Addr, g: Seg) {
    const s = this.s.get(key(d.id, dst, g.dp, src, g.sp)), rst = () => this.out(d, dst, src, { sp: g.dp, dp: g.sp, seq: g.f.includes('A') ? g.ack : 0, ack: (g.seq + g.len + (/[SF]/.test(g.f) ? 1 : 0)) >>> 0, f: 'RA', win: 0, len: 0 })
    if (!s) { if (g.f.includes('R')) return; if (g.f !== 'S') { rst(); return } const h = this.net.svc.accept(d, g.dp, src); if (!h) { rst(); return } const n = this.make(d, { la: dst, lp: g.dp, ra: src, rp: g.sp, st: 'SYN-RECV' }, h); n.rcv = (g.seq + 1) >>> 0; this.emit(n, 'SA'); return }
    if (g.f.includes('R')) { const was = s.c.st; this.drop(s); if (was === 'SYN-SENT') s.h.fail?.('refused'); else s.h.close?.(s); return }
    if (s.un && g.f.includes('A') && g.ack === s.snd) { s.rtt = this.net.s.t - s.at; s.un = null; s.tok++; if (s.c.st === 'SYN-RECV') { s.c.st = 'ESTAB'; s.h.open?.(s) } else if (s.c.st === 'FIN-WAIT-1') s.c.st = 'FIN-WAIT-2'; else if (s.c.st === 'LAST-ACK') { this.drop(s); return } }
    if (s.c.st === 'SYN-SENT') { if (g.f !== 'SA' || s.un) return; s.rcv = (g.seq + 1) >>> 0; s.c.st = 'ESTAB'; this.emit(s, 'A'); s.h.open?.(s); this.pump(s); return }
    if (g.len || /[SF]/.test(g.f)) { if (g.seq !== s.rcv) { this.emit(s, 'A'); return } s.rcv = (s.rcv + g.len + (g.f.includes('F') ? 1 : 0)) >>> 0; this.emit(s, 'A'); if (g.len) s.h.data?.(s, g.data ?? '')
      if (g.f.includes('F')) { if (s.c.st === 'ESTAB') { s.c.st = 'CLOSE-WAIT'; s.h.close?.(s); this.close(s) } else { s.c.st = 'TIME-WAIT'; s.h.close?.(s); this.net.at(60_000, () => this.drop(s)) } } }
    this.pump(s)
  }
  /** ICMP Destination Unreachable pre rozpracované spojenie */
  unreachable(d: Device, la: Addr, lp: number) { for (const s of this.s.values()) if (s.d === d && s.c.la === la && s.c.lp === lp && s.c.st === 'SYN-SENT') { this.drop(s); s.h.fail?.('unreachable'); return } }
  /** Ukončí spojenia zariadenia, napríklad pri reštarte alebo zastavení služby. */
  reset(d: Device, port?: number) { for (const s of [...this.s.values()]) if (s.d === d && (port === undefined || s.c.lp === port)) this.abort(s) }

  /** Skúška portu bez výpisu */
  probe(d: Device, dst: Addr, port: number, wait = 8000): Fail | 'ok' { let r: Fail | 'ok' | null = null; const s = this.open(d, dst, port, { open: () => { r = 'ok' }, fail: w => { r = w } }); this.net.until(() => r !== null, wait); if (s && this.s.has(key(d.id, s.c.la, s.c.lp, s.c.ra, s.c.rp))) this.abort(s); return r ?? 'timeout' }
}
