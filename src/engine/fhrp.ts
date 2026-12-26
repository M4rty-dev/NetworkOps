import { parseIp, str } from './ip'
import { has, val } from './l2'
import type { Net } from './net'
import type { Device, Frame, Hs, HsrpMsg, Iface } from './types'

export interface Group { g: number; ip: number | null; prio: number; preempt: boolean; ver: 1 | 2 }
/** Skupiny HSRP z nastavenia rozhrania */
export const groups = (i: Iface): Group[] => { const G = new Set<number>(), ver = has(i.cfg, 'standby version 2') ? 2 as const : 1 as const; for (const x of i.cfg) { const m = /^standby (\d+) /.exec(x); if (m) G.add(+m[1]) } return [...G].sort((a, b) => a - b).map(g => ({ g, ver, ip: parseIp(val(i.cfg, `standby ${g} ip`) ?? ''), prio: +(val(i.cfg, `standby ${g} priority`) ?? 100), preempt: has(i.cfg, `standby ${g} preempt`) })) }
export const vMac = (g: number, ver: 1 | 2) => ver === 1 ? '00000c07ac' + g.toString(16).padStart(2, '0') : '00000c9ff' + g.toString(16).padStart(3, '0')
const HELLO = 3000, HOLD = 10_000, MC = { 1: { ip: 0xe0000002, mac: '01005e000002' }, 2: { ip: 0xe0000066, mac: '01005e000066' } }

/** HSRP: routery sa cez Hello dohodnú, kto odpovedá na virtuálnu adresu. Každá strana vie iba to, čo jej prišlo. */
export class Fhrp {
  private run = new Set<string>()
  constructor(private net: Net) { net.at(0, () => this.sync()) }
  /** Spustí nové skupiny a zabudne zrušené. */
  sync() { for (const d of this.net.s.devs) for (const i of d.ifs) if (i.hs || i.cfg.some(x => x.startsWith('standby '))) this.one(d, i) }
  private one(d: Device, i: Iface) { const G = groups(i), up = this.net.link(d, i).up; for (const k of Object.keys(i.hs ?? {})) if (!G.some(g => g.g === +k)) delete i.hs![k]; for (const g of G) { if (g.ip === null) continue; const h = (i.hs ??= {})[g.g] ??= { st: 'Init', t: this.net.s.t, n: 0 }; if (up && h.st === 'Init') this.to(d, i, g, h, 'Listen'); this.loop(d, i, g.g) } }
  up(d: Device, i: Iface) { this.one(d, i) }
  down(d: Device, i: Iface) { for (const [g, h] of Object.entries(i.hs ?? {})) { if (h.st !== 'Init') this.net.log(d, `%HSRP-5-STATECHANGE: ${i.name} Grp ${g} state ${h.st} -> Init`); i.hs![g] = { st: 'Init', t: this.net.s.t, n: 0 } } }
  private loop(d: Device, i: Iface, g: number) { const k = `${d.id}|${i.name}|${g}`; if (this.run.has(k)) return; this.run.add(k); const f = () => { if (!this.net.s.devs.includes(d) || !d.ifs.includes(i) || !i.hs?.[g]) { this.run.delete(k); return } this.tick(d, i, g); this.net.at(1000, f) }; this.net.at(200 + (d.ifs[0].mac.charCodeAt(11) * 37) % 700, f) }
  private to(d: Device, i: Iface, g: Group, h: Hs, st: Hs['st']) { if (h.st === st) return; if (d.on && h.st !== 'Init' || st === 'Active') this.net.log(d, `%HSRP-5-STATECHANGE: ${i.name} Grp ${g.g} state ${h.st} -> ${st}`); h.st = st; h.t = this.net.s.t; h.n = -1e9; if (st === 'Active') { delete h.act; if (h.sby && h.sby.ip === i.ip[0]?.a) delete h.sby; this.garp(d, i, g) } }
  private garp(d: Device, i: Iface, g: Group) { const m = vMac(g.g, g.ver); this.net.at(1, () => this.net.sendArp(d, i, { op: 1, smac: m, sip: g.ip!, tmac: '0'.repeat(12), tip: g.ip! }, 'f'.repeat(12), m)) }
  private tick(d: Device, i: Iface, n: number) {
    const h = i.hs![n], g = groups(i).find(x => x.g === n), now = this.net.s.t; if (!g || g.ip === null || !i.ip[0] || !this.net.link(d, i).up || h.st === 'Init') return
    if (h.act && now - h.act.t > HOLD) delete h.act; if (h.sby && now - h.sby.t > HOLD) delete h.sby
    if (h.st === 'Listen' && now - h.t >= HOLD && (!h.act || !h.sby)) this.to(d, i, g, h, 'Speak'); else if (h.st === 'Speak' && now - h.t >= HOLD && !h.sby) this.to(d, i, g, h, 'Standby'); else if (h.st === 'Standby' && !h.act) this.to(d, i, g, h, 'Active')
    if (h.st !== 'Listen' && now - h.n >= HELLO) { h.n = now; this.say(d, i, g, h, 'hello') }
  }
  private say(d: Device, i: Iface, g: Group, h: Hs, op: HsrpMsg['op']) { const m = MC[g.ver]; this.net.send(d, i, { src: h.st === 'Active' ? vMac(g.g, g.ver) : i.mac, dst: m.mac, type: 0x0800, len: 66, ip: { src: i.ip[0].a, dst: m.ip, ttl: 1, proto: 17, id: ++this.net.s.seq & 0xffff, df: false, mf: false, off: 0, len: 48, udp: { sp: 1985, dp: 1985, len: 28, hsrp: { g: g.g, ver: g.ver, st: h.st, prio: g.prio, vip: g.ip!, op } } } }) }
  input(d: Device, i: Iface, src: number, m: HsrpMsg) {
    const g = groups(i).find(x => x.g === m.g && x.ver === m.ver), h = i.hs?.[m.g]; if (!g || !h || h.st === 'Init' || !i.ip[0]) return; const now = this.net.s.t, me = i.ip[0].a, high = g.prio > m.prio || (g.prio === m.prio && me > src)
    if (m.st === 'Active') {
      if (h.st === 'Active') { if (high) this.say(d, i, g, h, 'coup'); else { h.act = { ip: src, prio: m.prio, t: now }; this.to(d, i, g, h, 'Speak') } return }
      if (g.preempt && g.prio > m.prio) { this.to(d, i, g, h, 'Active'); this.say(d, i, g, h, 'coup'); h.n = now; return } h.act = { ip: src, prio: m.prio, t: now }; if (h.sby?.ip === src) delete h.sby
    } else if (m.st === 'Standby') { if (h.st === 'Standby') { if (high) return; this.to(d, i, g, h, 'Listen') } h.sby = { ip: src, prio: m.prio, t: now } }
    else if (m.st === 'Speak' && h.st === 'Speak' && !high) this.to(d, i, g, h, 'Listen'); else if (m.st === 'Speak' && h.st === 'Standby' && !high) this.to(d, i, g, h, 'Listen')
  }
  private act(d: Device, i: Iface, f: (g: Group) => boolean) { return i.hs && this.net.link(d, i).up ? groups(i).find(g => i.hs![g.g]?.st === 'Active' && f(g)) : undefined }
  /** Patrí rámec s touto MAC adresou HSRP na rozhraní? strict: iba virtuálna adresa aktívneho routera */
  mac(d: Device, i: Iface, m: string, strict = false) { return !!i.hs && ((!strict && (m === MC[1].mac || m === MC[2].mac)) || !!this.act(d, i, g => vMac(g.g, g.ver) === m)) }
  /** Virtuálna MAC, ktorou aktívny router odpovie na ARP */
  vmac(d: Device, i: Iface, a: number): string | null { const g = this.act(d, i, g => g.ip === a); return g ? vMac(g.g, g.ver) : null }
  vip(d: Device, a: number) { return d.ifs.some(i => !!this.act(d, i, g => g.ip === a)) }
}
export const hsText = (i: Iface, g: Group) => { const h = i.hs?.[g.g], me = i.ip[0]?.a; return { st: h?.st ?? 'Init', active: h?.st === 'Active' ? 'local' : h?.act ? str(h.act.ip) : 'unknown', standby: h?.st === 'Standby' ? 'local' : h?.sby && h.sby.ip !== me ? str(h.sby.ip) : 'unknown' } }
export type { Frame }
