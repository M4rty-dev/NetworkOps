import { Builder, isIos, Net } from '../engine/net'
import type { NetState } from '../engine/types'

/** Úpravy topológie v sandboxe. Pracujú s tým istým stavom, na ktorom beží simulácia. */
export type AddKind = 'router' | 'switch' | 'l3' | 'linux' | 'win' | 'mac' | 'server' | 'ap' | 'wlc' | 'laptop'
export interface Saved { name: string; at: string; net: NetState }
const free = (net: Net, pre: string, by: 'id' | 'host') => { for (let k = 1; ; k++) if (!net.s.devs.some(d => d[by].toLowerCase() === (pre + k).toLowerCase())) return pre + k }

export const emptyNet = () => new Builder(1).done()
export const addDevice = (net: Net, kind: AddKind, x: number, y: number) => {
  const b = new Builder(net.s.devs.length * 97 + 13); b.s = net.s; b.k = 1 + Math.max(0, ...net.s.devs.map(d => +d.id.replace(/\D/g, '') || 0)) * 40 + net.s.devs.length * 40; const id = free(net, 'x', 'id'), o = { x, y, label: { router: 'Router', switch: 'Switch', l3: 'L3 switch', linux: 'Pracovná stanica', win: 'Windows stanica', mac: 'Stanica macOS', server: 'Server', ap: 'Prístupový bod', wlc: 'Wireless LAN Controller', laptop: 'Notebook s Wi-Fi' }[kind], boot: net.s.t }
  const d = kind === 'router' ? b.router(id, free(net, 'R', 'host'), {}, [], o) : kind === 'switch' ? b.switch(id, free(net, 'SW', 'host'), null, {}, o) : kind === 'l3' ? b.l3(id, free(net, 'D', 'host'), o) : kind === 'ap' || kind === 'wlc' ? b.wl(id, kind, free(net, kind === 'ap' ? 'AP' : 'WLC', 'host'), undefined, null, { wlans: [], ...(kind === 'ap' ? { ctl: null, joined: null, radios: [{ band: '2.4', ch: 1, on: true, width: 20 }, { band: '5', ch: 36, on: true, width: 20 }] } : { radius: null }) }, o) : b.host(id, free(net, kind === 'server' ? 'srv' : kind === 'laptop' ? 'nb' : 'pc', 'host'), undefined, null, { ...o, ...(kind === 'laptop' ? { nic: 'wlan0', spec: { dhcp: true } } : {}), ...(kind === 'mac' ? { os: 'mac' as const, model: 'Workstation macOS', nic: 'en0' } : {}), ...(kind === 'win' ? { os: 'win' as const, model: 'Workstation Windows' } : {}), ...(kind === 'server' ? { model: 'Server 1U' } : {}) })
  if (d.kind === 'linux') d.ifs[0].ip = []; if (kind === 'laptop') d.ifs[0].wifi = { ssid: '', sec: 'open', key: '', dist: {}, bands: ['2.4', '5'] }; if (isIos(d)) d.startup = null; placeWifi(net, id); net.refresh(); return d
}
/** Vzdialenosť k AP v sandboxe vychádza z polohy na ploche: 20 bodov je 1 meter. */
export const placeWifi = (net: Net, id: string) => { const m = net.dev(id); let hit = false; for (const c of net.s.devs) { const w = c.ifs[0]?.wifi; if (w) for (const a of net.s.devs) if (a.kind === 'ap' && (a === m || c === m)) { w.dist[a.id] = Math.max(1, Math.round(Math.hypot(a.x - c.x, a.y - c.y) / 20)); hit = true } } if (hit) net.refresh() }
export const removeDevice = (net: Net, id: string) => { net.s.cables = net.s.cables.filter(c => c.a.d !== id && c.b.d !== id); net.s.devs = net.s.devs.filter(d => d.id !== id); net.refresh() }
export const freePorts = (net: Net, id: string) => { const d = net.dev(id); return d.ifs.filter(i => !i.virt && !net.cableAt(d, i)).map(i => i.name) }
export const connect = (net: Net, a: string, ai: string, b: string, bi: string) => { if (a === b || !freePorts(net, a).includes(ai) || !freePorts(net, b).includes(bi)) return false; const used = new Set(net.s.cables.map(c => c.id)); let k = 1; while (used.has('c' + k)) k++; net.s.cables.push({ id: 'c' + k, a: { d: a, i: ai }, b: { d: b, i: bi }, plugged: true, noise: 0 }); net.refresh(); return true }
export const removeCable = (net: Net, id: string) => { net.s.cables = net.s.cables.filter(c => c.id !== id); net.refresh() }

/** Kontrola importovanej topológie: radšej odmietne celý súbor, než by simulácia spadla neskôr. */
export const parseNet = (text: string): NetState => {
  let x: NetState; try { const j = JSON.parse(text); x = j.net ?? j } catch { throw new Error('Súbor nie je platný JSON.') }
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v), ok = x && Array.isArray(x.devs) && Array.isArray(x.cables) && num(x.t) && num(x.epoch) && num(x.rng) && num(x.seq) && x.devs.length <= 60
    && x.devs.every(d => typeof d.id === 'string' && ['router', 'switch', 'linux', 'cloud', 'ap', 'wlc'].includes(d.kind) && (d.kind === 'ap' || d.kind === 'wlc') === !!d.wl && typeof d.host === 'string' && num(d.x) && num(d.y) && [d.ifs, d.routes, d.arp, d.macs, d.arpS, d.misc, d.log].every(Array.isArray) && d.ifs.every(i => typeof i.name === 'string' && typeof i.mac === 'string' && Array.isArray(i.ip) && num(i.mtu) && i.c && num(i.c.inP)))
    && x.cables.every(c => [c.a, c.b].every(e => x.devs.find(d => d.id === e?.d)?.ifs.some(i => i.name === e.i)))
  if (!ok) throw new Error('Súbor neobsahuje platnú topológiu NetworkOps.'); return x
}
