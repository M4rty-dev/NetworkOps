import type { CmdKind, Gen, Ran, Shell } from './cli'
import { ip, str } from './ip'
import type { Net } from './net'
import type { Device, Sec } from './types'

export const SEC: Record<Sec, string> = { open: 'bez zabezpečenia', wep: 'WEP (prelomené)', wpa2: 'WPA2-Personal', wpa3: 'WPA3-Personal', ent: 'WPA2-Enterprise (802.1X)' }
export const CHAN = { '2.4': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], '5': [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140] } as const
const addr = (x: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(x) && x.split('.').every(o => +o < 256) ? ip(x) : null
/** Webová správa AP a WLC. Každý úkon je jeden riadok, takže sa zapisuje, hodnotí a testuje rovnako ako príkaz. */
export class Gui implements Shell {
  history: string[] = []; banner = ''; pageSize = 24
  constructor(private net: Net, private id: string, private ran: (r: Ran) => void = () => {}) {}
  private get d(): Device { return this.net.dev(this.id) }
  prompt() { return '' }
  tab() { return null }
  help() { return null }
  /** Prístupové body, ktoré toto rozhranie spravuje */
  aps() { return this.d.kind === 'ap' ? [this.d] : this.net.s.devs.filter(x => x.kind === 'ap' && x.wl!.joined === this.d.id) }
  *run(line: string): Gen {
    const a = line.trim().split(/\s+/), l = a[0] === 'gui' ? a.slice(1) : a, page = l[0] === 'page', err = page ? '' : this.act(l), kind: CmdKind = page ? 'diag' : 'config'
    this.ran({ dev: this.id, host: this.d.host, line: guiText(l), cmd: 'gui ' + l.join(' '), kind, ok: !err, mode: 'web' }); if (err) { yield err + '\n'; return } if (!page) { this.net.refresh(); this.net.wlan.rejoin() }
  }
  private act(l: string[]): string {
    const d = this.d, w = d.wl!, [c, x, k] = l, v = l.slice(3).join(' ')
    if (c === 'wlan') {
      if (d.kind === 'ap' && w.ctl) return 'Siete tohto AP spravuje WLC.'
      if (x === 'add') { const id = [1, 2, 3, 4, 5, 6, 7, 8].find(n => !w.wlans.some(y => y.id === n)); if (!id) return 'Viac ako 8 sietí sa pridať nedá.'; w.wlans.push({ id, ssid: '', vlan: 0, sec: 'open', key: '', on: false }); return '' }
      const y = w.wlans.find(n => n.id === +x); if (!y) return 'Sieť neexistuje.'
      if (k === 'remove') { w.wlans = w.wlans.filter(n => n !== y); return '' }
      if (k === 'ssid') { if (!v || v.length > 32) return 'Názov siete musí mať 1 až 32 znakov.'; if (w.wlans.some(n => n !== y && n.ssid === v)) return 'Takýto názov už iná sieť má.'; y.ssid = v; return '' }
      if (k === 'vlan') { if (!/^\d+$/.test(v) || +v > 4094) return 'VLAN musí byť číslo 1 až 4094, 0 znamená bez značky.'; y.vlan = +v; return '' }
      if (k === 'sec') { if (!(v in SEC)) return 'Neznáme zabezpečenie.'; y.sec = v as Sec; if (v !== 'wpa2' && v !== 'wpa3') y.key = ''; return '' }
      if (k === 'key') { if (v.length < 8 || v.length > 63) return 'Heslo musí mať 8 až 63 znakov.'; y.key = v; return '' }
      if (k === 'on') { if (v === 'yes' && !y.ssid) return 'Najprv zadaj názov siete.'; if (v === 'yes' && (y.sec === 'wpa2' || y.sec === 'wpa3') && !y.key) return 'Najprv zadaj heslo.'; y.on = v === 'yes'; return '' }
      if (k === 'hidden') { y.hidden = v === 'yes'; return '' }
      return 'Neznáme nastavenie.'
    }
    if (c === 'radius') { if (x === 'none') { w.radius = null; return '' } const r = addr(x ?? ''); if (r === null) return 'Neplatná adresa servera.'; const key = l.slice(2).join(' '); if (!key) return 'Chýba zdieľaný kľúč.'; w.radius = { ip: r, key }; return '' }
    if (c === 'channel' || c === 'radio' || c === 'width' || c === 'ap') {
      const [act, band, val, ap] = c === 'ap' ? [l[2], l[3], l[4], this.aps().find(q => q.host === x)] : [c, x, k, d.kind === 'ap' && !w.ctl ? d : undefined]
      if (!ap) return 'AP nie je na tento controller prihlásené.'; const r = ap.wl!.radios?.find(q => q.band === band); if (!r) return 'Také rádio AP nemá.'
      if (act === 'channel') { if (!(CHAN[r.band] as readonly number[]).includes(+val)) return `Kanál ${val} v pásme ${r.band} GHz nie je povolený.`; r.ch = +val; return '' }
      if (act === 'width') { const W = r.band === '5' ? [20, 40, 80] : [20, 40]; if (!W.includes(+val)) return 'Túto šírku kanála rádio nepodporuje.'; r.width = +val as 20 | 40 | 80; return '' }
      if (act === 'radio') { r.on = val === 'on'; return '' } return 'Neznáme nastavenie.'
    }
    if (c === 'wlc' && d.kind === 'ap') { if (x === 'none') { w.ctl = null; w.joined = null; return '' } const r = addr(x ?? ''); if (r === null) return 'Neplatná adresa WLC.'; if (w.ctl !== r) w.joined = null; w.ctl = r; return '' }
    if (c === 'mgmt') { const [h, p] = (x ?? '').split('/'), r = addr(h), g = addr(k ?? ''); if (r === null || !(+p > 7 && +p < 31)) return 'Adresu zadaj aj s prefixom, napríklad 10.0.99.5/24.'; if (k && g === null) return 'Neplatná adresa gateway.'; d.ifs[0].ip = [{ a: r, p: +p }]; d.routes = g === null ? [] : [{ n: 0, p: 0, nh: g, ad: 0 }]; this.net.announce(d, d.ifs[0]); return '' }
    return 'Neznáme nastavenie.'
  }
}
const PAGE: Record<string, string> = { wlans: 'siete', aps: 'prístupové body', radius: 'RADIUS', clients: 'klienti', mgmt: 'správa zariadenia' }
/** Úkon vo webovej správe slovami, do záznamu a do postupu úlohy */
export const guiText = (a: string[]): string => {
  const l = a[0] === 'gui' ? a.slice(1) : a, [c, x, k] = l, v = l.slice(3).join(' '), yes = v === 'yes'
  if (c === 'page') return `Web: otvorené ${PAGE[x] ?? x}`; if (c === 'radius') return x === 'none' ? 'Web: RADIUS server odstránený' : `Web: RADIUS server ${x}, zdieľaný kľúč ${l.slice(2).join(' ')}`; if (c === 'wlc') return x === 'none' ? 'Web: AP pracuje samostatne' : `Web: adresa WLC ${x}`; if (c === 'mgmt') return `Web: adresa na správu ${x}${k ? `, gateway ${k}` : ''}`
  if (c === 'wlan') return x === 'add' ? 'Web: pridaná nová sieť' : `Web: sieť ${x}, ${k === 'ssid' ? `názov ${v}` : k === 'vlan' ? `VLAN ${v}` : k === 'sec' ? `zabezpečenie ${SEC[v as Sec] ?? v}` : k === 'key' ? `heslo ${v}` : k === 'on' ? (yes ? 'zapnutá' : 'vypnutá') : k === 'hidden' ? (yes ? 'názov skrytý' : 'názov viditeľný') : 'odstránená'}`
  const [act, band, val, ap] = c === 'ap' ? [l[2], l[3], l[4], x] : [c, x, k, '']; return `Web: ${ap ? ap + ', ' : ''}${band} GHz ${act === 'channel' ? `kanál ${val}` : act === 'width' ? `šírka ${val} MHz` : val === 'on' ? 'zapnuté' : 'vypnuté'}`
}
/** Klienti pripojení cez AP, ktoré zariadenie spravuje */
export const wifiClients = (net: Net, d: Device) => net.s.devs.flatMap(x => x.ifs.filter(i => i.wifi).map(i => ({ d: x, i, w: i.wifi! }))).filter(c => d.kind === 'ap' ? c.w.as?.ap === d.id || !c.w.as && c.w.dist[d.id] !== undefined : c.w.as ? c.w.as.wlc === d.id : net.s.devs.some(a => a.kind === 'ap' && a.wl!.joined === d.id && c.w.dist[a.id] !== undefined))
export const mgmtOf = (d: Device) => d.ifs[0].ip[0] ? `${str(d.ifs[0].ip[0].a)}/${d.ifs[0].ip[0].p}` : ''
