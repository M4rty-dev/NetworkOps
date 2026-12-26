import type { Net } from './net'
import { BCAST } from './ip'
import { val } from './l2'
import type { Cable, Device, Frame, Iface, Radio, RadiusMsg, Udp, WifiClient, Wlan as W } from './types'

export interface Seen { ap: Device; radio: Radio; wlan: W; rssi: number; bssid: string; /** WLC, ktorý AP riadi */ wlc: Device | null }
/** Úroveň signálu v dBm podľa vzdialenosti, 5 GHz sa tlmí viac */
export const rssi = (m: number, band: Radio['band']) => Math.round((band === '5' ? -47 : -41) - 27 * Math.log10(Math.max(1, m)))
const MIN = -80, DEAD = 'server RADIUS neodpovedá'
/** Prekrývajú sa kanály v pásme 2,4 GHz? Čisté sú iba 1, 6 a 11. */
export const overlap = (a: Radio, b: Radio) => a.band === b.band && (a.band === '5' ? a.ch === b.ch : Math.abs(a.ch - b.ch) < 5)
export const bssid = (ap: Device, r: Radio, w: W) => { const m = ap.ifs[0].mac; return m.slice(0, 11) + ((parseInt(m[11], 16) & 8) | (r.band === '5' ? 4 : 0) | (w.id & 3)).toString(16) }

/** Bezdrôtová sieť: pripojenie klientov, AP samostatné alebo riadené cez WLC (tunel CAPWAP) a overenie RADIUS. */
export class Wlan {
  private wait = new Map<number, (m: RadiusMsg) => void>(); private busy = new Set<string>(); private run = new Set<string>(); private seen = new Map<string, number>()
  constructor(private net: Net) { net.at(0, () => this.tick()) }
  private clients() { return this.net.s.devs.flatMap(d => d.ifs.filter(i => i.wifi).map(i => ({ d, i, w: i.wifi! }))) }
  wlcOf(ap: Device) { return ap.wl?.joined ? this.net.dev(ap.wl.joined) ?? null : null }
  /** Siete, ktoré AP práve vysiela */
  wlans(ap: Device): W[] { const L = ap.wl!.ctl ? this.wlcOf(ap)?.wl?.wlans ?? [] : ap.wl!.wlans; return L.filter(w => w.on) }
  /** AP bez napájania z PoE portu nevysiela. */
  power(ap: Device) { const p = this.net.peer(ap, ap.ifs[0]); return !p || val(p.i.cfg, 'power inline') !== 'never' }
  scan(c: WifiClient): Seen[] { return this.net.s.devs.filter(d => d.kind === 'ap' && d.on && this.power(d) && c.dist[d.id] !== undefined).flatMap(ap => (ap.wl!.radios ?? []).filter(r => r.on && c.bands.includes(r.band)).flatMap(r => this.wlans(ap).map(w => ({ ap, radio: r, wlan: w, rssi: rssi(c.dist[ap.id], r.band), bssid: bssid(ap, r, w), wlc: this.wlcOf(ap) })))).filter(x => x.rssi >= MIN - 8).sort((a, b) => b.rssi - a.rssi) }
  /** Prepočíta, ku ktorému AP je ktorý klient pripojený. */
  update() {
    for (const { d, i, w } of this.clients()) {
      const old = w.as; if (!i.up || !d.on || !w.ssid) { w.as = null; w.why = i.up ? 'bez profilu' : 'karta je vypnutá'; continue } const L = this.scan(w).filter(x => x.wlan.ssid === w.ssid && x.rssi >= MIN); if (!L.length) { w.as = null; w.why = 'sieť sa nenašla'; continue }
      const S = L.filter(x => x.wlan.sec === w.sec); if (!S.length) { w.as = null; w.why = 'iné zabezpečenie'; continue } const best = S.filter(x => x.radio.band === '5' && x.rssi >= -70)[0] ?? S[0], stay = old && S.find(x => x.ap.id === old.ap && x.radio.band === old.band), pick = stay && best.rssi - stay.rssi < 8 && stay.rssi >= -72 && !(stay.radio.band === '2.4' && best.radio.band === '5' && best.rssi >= -70) ? stay : best
      if (w.sec === 'ent') { const k = `${pick.wlc?.id ?? pick.ap.id}|${w.ssid}|${w.user}|${w.key}`; if (w.eap?.k !== k) { w.as = null; w.why = 'overuje sa'; this.eap(d, i, w, pick, k); continue } if (!w.eap.ok) { w.as = null; if (w.why !== DEAD) w.why = 'overenie zlyhalo'; else if (!this.busy.has('r' + d.id)) { this.busy.add('r' + d.id); this.net.at(30_000, () => { this.busy.delete('r' + d.id); if (w.eap && !w.eap.ok && w.why === DEAD) { delete w.eap; this.net.refresh() } }) } continue } } else if (w.sec !== 'open' && pick.wlan.key !== w.key) { w.as = null; w.why = 'nesprávne heslo'; continue }
      w.as = { ap: pick.ap.id, ssid: w.ssid, band: pick.radio.band, vlan: pick.wlan.vlan, ...(pick.wlc ? { wlc: pick.wlc.id } : {}) }; w.why = undefined; if (old && old.ap !== w.as.ap) this.net.at(5, () => this.net.announce(d, i))
    }
  }
  peer(d: Device, i: Iface): { d: Device; i: Iface; c: Cable } | null { const a = i.wifi!.as; if (!a) return null; const ap = this.net.dev(a.ap); return { d: ap, i: ap.ifs[0], c: { id: 'air-' + d.id, a: { d: d.id, i: i.name }, b: { d: ap.id, i: ap.ifs[0].name }, plugged: true, noise: 0 } } }
  /** Rušenie iných AP na mieste klienta: 1 bez rušenia, menej pri prekrývaní kanálov */
  clean(c: WifiClient): number { const a = c.as; if (!a) return 0; const me = this.net.dev(a.ap).wl!.radios!.find(r => r.band === a.band)!; let q = 1; for (const o of this.net.s.devs) if (o.kind === 'ap' && o.id !== a.ap && o.on && c.dist[o.id] !== undefined) for (const r of o.wl!.radios ?? []) if (r.on && overlap(me, r) && rssi(c.dist[o.id], r.band) > -82) q *= r.ch === me.ch ? .6 : .3; return q }
  /** Skutočná priepustnosť v Mb/s, rádio je zdieľané a half duplex */
  rate(_d: Device, i: Iface): number { const w = i.wifi!, a = w.as; if (!a) return 0; const r = this.net.dev(a.ap).wl!.radios!.find(x => x.band === a.band)!, s = rssi(w.dist[a.ap], a.band), top = (a.band === '5' ? 210 : 65) * (r.width / 20) ** .8 * (a.band === '5' ? .5 : 1); return Math.max(1, top * Math.min(1, Math.max(.06, (s + 85) / 30)) * this.clean(w)) }

  // ---- rámce ----
  send(d: Device, i: Iface, f: Frame) { const a = i.wifi!.as; if (!a || !i.up || !d.on) return; if (f.ip?.path) f = { ...f, ip: { ...f.ip, path: [...f.ip.path, { cable: 'air-' + d.id, d: d.id, i: i.name }] } }; i.c.outP++; i.c.outB += f.len; this.net.cap(d, i, 'out', f); if (this.lost(i)) { i.c.outErr++; return } const ap = this.net.dev(a.ap); this.net.at(this.delay(d, i, f), () => { if (i.wifi!.as?.ap === ap.id) this.fromAir(ap, d, i, f) }) }
  /** 802.11 stratené rámce opakuje. Strata sa prejaví až pri slabom signále alebo silnom rušení. */
  private lost(i: Iface) { const w = i.wifi!, s = rssi(w.dist[w.as!.ap], w.as!.band), p = (s < -76 ? .15 : 0) + (this.clean(w) < .35 ? .12 : 0); return p > 0 && this.net.rnd() < p }
  private delay(d: Device, i: Iface, f: Frame) { return 1.2 + f.len * 8 / this.rate(d, i) / 1000 + this.net.rnd() }
  private toAir(d: Device, i: Iface, f: Frame) { const { vlan, ...x } = f, g = vlan === undefined ? f : { ...x, len: f.len - 4 }; this.net.at(this.delay(d, i, g), () => { if (!i.wifi?.as || this.lost(i)) return; i.c.inP++; i.c.inB += g.len; if (g.dst === BCAST) i.c.bc++; this.net.cap(d, i, 'in', g); if (this.net.mine(d, i, g)) this.net.up(d, i, g) }) }
  private local(at: Device, vlan: number, f: Frame, not?: string) { const multi = parseInt(f.dst.slice(0, 2), 16) & 1; for (const c of this.clients()) { const a = c.w.as; if (a && a.ap === at.id && !a.wlc && a.vlan === vlan && c.d.id !== not && (multi || c.i.mac === f.dst)) this.toAir(c.d, c.i, f) } }
  private fromAir(ap: Device, d: Device, i: Iface, f: Frame) {
    const a = i.wifi!.as!, w = a.wlc && this.net.dev(a.wlc); if (w) { this.tunnel(ap, w, { f, vlan: a.vlan, cl: d.id }); return }
    this.local(ap, a.vlan, f, d.id); this.net.tx(ap, ap.ifs[0], a.vlan ? { ...f, vlan: a.vlan, len: f.len + 4 } : f)
  }
  /** Rámec klienta ide medzi AP a WLC zabalený v UDP. Réžia tunela sa do veľkosti nepočíta. */
  private tunnel(from: Device, to: Device, c: NonNullable<Udp['capwap']>) { const s = from.ifs[0].ip[0], t = to.ifs[0].ip[0]; if (!s || !t) return; const ip = c.f?.ip; if (ip?.path) c = { ...c, f: { ...c.f!, ip } }; this.net.sendIp(from, { src: s.a, dst: t.a, ttl: 255, proto: 17, df: false, len: Math.min(1500, (c.f?.len ?? 40) + 28), udp: { sp: c.f ? 5247 : 5246, dp: c.f ? 5247 : 5246, len: c.f?.len ?? 40, capwap: c } }) }
  /** Rámec z kábla na AP alebo WLC */
  wired(d: Device, i: Iface, f: Frame) {
    if (f.vlan === undefined && this.net.mine(d, i, f)) { this.net.up(d, i, f); if (f.dst === i.mac) return } const v = f.vlan ?? 0, multi = parseInt(f.dst.slice(0, 2), 16) & 1
    if (d.kind === 'ap') { if (!d.wl!.ctl) this.local(d, v, f); return } const aps = new Set<string>(); for (const c of this.clients()) { const a = c.w.as; if (a?.wlc === d.id && a.vlan === v && (multi || c.i.mac === f.dst)) { if (multi) { if (aps.has(a.ap)) continue; aps.add(a.ap) } const { vlan: _, ...x } = f; this.tunnel(d, this.net.dev(a.ap), { f: v ? { ...x, len: f.len - 4 } : f, vlan: v, cl: multi ? '' : c.d.id }) } }
  }
  own(d: Device, i: Iface, f: Frame) { this.net.tx(d, i, f) }
  capwap(d: Device, src: number, c: NonNullable<Udp['capwap']>) {
    if (c.ctl === 'join') { if (d.kind === 'wlc') { const ap = this.net.s.devs.find(x => x.kind === 'ap' && x.ifs[0].ip.some(a => a.a === src)); if (ap) this.tunnel(d, ap, { vlan: 0, cl: '', ctl: 'ok' }) } return }
    if (c.ctl === 'ok') { this.seen.set(d.id, this.net.s.t); const w = this.net.s.devs.find(x => x.kind === 'wlc' && x.ifs[0].ip.some(a => a.a === src)); if (w && d.wl!.joined !== w.id) { d.wl!.joined = w.id; this.net.refresh() } return }
    if (!c.f) return; if (d.kind === 'ap') { const multi = parseInt(c.f.dst.slice(0, 2), 16) & 1; for (const x of this.clients()) { const a = x.w.as; if (a?.ap === d.id && a.wlc && a.vlan === c.vlan && (multi ? x.i.mac !== c.f.src : x.i.mac === c.f.dst)) this.toAir(x.d, x.i, c.f) } return }
    // WLC: rámec klienta vychádza na VLAN svojej siete, alebo ide k inému klientovi
    this.wired(d, d.ifs[0], { ...c.f, ...(c.vlan ? { vlan: c.vlan, len: c.f.len + 4 } : {}) }); this.net.tx(d, d.ifs[0], c.vlan ? { ...c.f, vlan: c.vlan, len: c.f.len + 4 } : c.f)
  }
  /** Lightweight AP sa hlási na WLC a každých 10 sekúnd overuje spojenie. */
  private tick() { const L = this.net.s.devs.filter(d => d.kind === 'ap' && d.wl?.ctl); if (!L.length) return; for (const d of L) { const a = d.ifs[0].ip[0], t = this.net.s.t; if (!this.seen.has(d.id)) this.seen.set(d.id, t); if (d.wl!.joined && t - this.seen.get(d.id)! > 25_000) { d.wl!.joined = null; this.net.refresh() } if (a) this.net.sendIp(d, { src: a.a, dst: d.wl!.ctl!, ttl: 255, proto: 17, df: false, len: 68, udp: { sp: 5246, dp: 5246, len: 40, capwap: { vlan: 0, cl: d.id, ctl: 'join' } } }) } this.net.at(8000, () => this.tick()) }
  /** Spustí hlásenie AP po zmene nastavenia. */
  rejoin() { for (const d of this.net.s.devs) if (d.kind === 'ap' && d.wl && !d.wl.ctl) d.wl.joined = null; if (!this.run.has('t')) { this.run.add('t'); this.net.at(100, () => { this.run.delete('t'); this.tick() }) } }

  // ---- 802.1X ----
  private eap(d: Device, _i: Iface, w: WifiClient, s: Seen, k: string) {
    const b = `${d.id}|${k}`; if (this.busy.has(b)) return; this.busy.add(b); const at = s.wlc ?? s.ap, R = at.wl!.radius, id = ++this.net.s.seq; let n = 0, end = false; const fin = (ok: boolean) => { if (end) return; end = true; this.busy.delete(b); this.wait.delete(id); w.why = undefined; w.eap = { k, ok }; this.net.refresh() }
    this.wait.set(id, m => fin(m.op === 'Access-Accept')); const go = () => { if (end) return; if (!R || n++ >= 3) { end = true; this.busy.delete(b); this.wait.delete(id); w.why = DEAD; w.eap = { k, ok: false }; this.net.refresh(); return } const src = this.net.srcFor(at, R.ip); if (src) this.net.sendIp(at, { src, dst: R.ip, ttl: 255, proto: 17, df: false, len: 148, udp: { sp: 1812, dp: 1812, len: 120, radius: { id, op: 'Access-Request', user: w.user ?? '', k: w.key, sec: R.key } } }); this.net.at(2000, go) }; this.net.at(20, go)
  }
  /** Overenie správcu zariadenia cez RADIUS. null znamená, že server neodpovedal. */
  ask(at: Device, ip: number, sec: string, user: string, k: string, cb: (m: RadiusMsg | null) => void) { const id = ++this.net.s.seq; let n = 0, end = false; const fin = (m: RadiusMsg | null) => { if (end) return; end = true; this.wait.delete(id); cb(m) }; this.wait.set(id, fin); const go = () => { if (end) return; const src = this.net.srcFor(at, ip); if (n++ >= 3 || !src) { fin(null); return } this.net.sendIp(at, { src, dst: ip, ttl: 255, proto: 17, df: false, len: 148, udp: { sp: 1645, dp: 1812, len: 120, radius: { id, op: 'Access-Request', user, k, sec } } }); this.net.at(3000, go) }; go() }
  radius(d: Device, src: number, dst: number, m: RadiusMsg): boolean {
    if (m.op !== 'Access-Request') { this.wait.get(m.id)?.(m); return true } if (!d.svc.some(s => s.on && s.unit === 'freeradius')) return false; const c = d.rad?.clients.find(x => x.ip === src); if (!c || c.key !== m.sec) return true
    const U = d.rad!.users.find(u => u.u === m.user && u.k === m.k), ok = !!U; this.net.at(3, () => this.net.sendIp(d, { src: dst, dst: src, ttl: 64, proto: 17, df: false, len: 80, udp: { sp: 1812, dp: 1812, len: 52, radius: { ...m, op: ok ? 'Access-Accept' : 'Access-Reject', k: '', sec: '', ...(U?.p ? { p: U.p } : {}) } } })); return true
  }
}
