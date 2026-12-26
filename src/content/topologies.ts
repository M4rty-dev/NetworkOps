import { str } from '../engine/ip'
import { Builder, shortIf, type Net } from '../engine/net'
import { str6 } from '../engine/ip6'
import { Rng } from '../engine/rng'
import type { Device, Iface } from '../engine/types'

import { camp, macNet, managed, virt } from './labnets'
import { campusTopo, staticTopo, vlanTopo, wlanTopo } from './topologies2'
import { bankTopo, bbrTopo, cloudTopo, dcTopo, ecampusTopo, ospfTopo, schoolTopo, vpnTopo } from './topologies3'

export type TopoId = 'office' | 'two' | 'branch' | 'home' | 'vlan' | 'campus' | 'static' | 'wlan' | 'ospf' | 'vpn' | 'bbranch' | 'bank' | 'dc' | 'school' | 'ecampus' | 'cloud'
/** Zdravá sieť a úlohy zariadení v nej. Poruchy pracujú s úlohami, nie s konkrétnymi názvami. */
export interface Topo {
  id: TopoId; name: string; net: Net
  /** pracovné stanice, prvá patrí tomu, kto incident nahlásil */
  users: string[]; server: string; r: string; sw: string; dept: string; site: string
  /** druhý router a switch, ak ich topológia má */
  r2?: string; sw2?: string; peer?: string; internet: string; wan: string
  /** VLAN používateľov, serverov a správy, spoločný začiatok adries a porty: prvá stanica, stanica na druhom switchi, server */
  v?: { a: number; b: number; m: number; net: string; pa: string; pc: string; ps: string }; notes?: string[]
}
export const DEPT = [['Financie', 'fin'], ['Ľudské zdroje', 'hr'], ['Logistika', 'log'], ['Predaj', 'sales'], ['Zákaznícka podpora', 'sup'], ['Nákup', 'proc'], ['Marketing', 'mkt'], ['Právne oddelenie', 'legal']] as const
export const SITE = [['Bratislava', 'ba'], ['Košice', 'ke'], ['Žilina', 'za'], ['Nitra', 'nr'], ['Trnava', 'tt'], ['Prešov', 'po'], ['Banská Bystrica', 'bb']] as const
export const SRV = ['srv-file', 'srv-app', 'srv-docs', 'srv-erp', 'srv-print'], PUB = '198.51.100.10'
const lan = (r: Rng, used: Set<string>): string => { for (;;) { const b = r.pick([() => `10.${r.int(1, 250)}.${r.int(0, 250)}`, () => `172.${r.int(16, 31)}.${r.int(0, 250)}`, () => `192.168.${r.int(2, 250)}`])(); const k = b.split('.').slice(0, 2).join('.'); if (!used.has(k) || b.startsWith('192')) { if (used.has(b)) continue; used.add(k); used.add(b); return b } } }
const hosts = (r: Rng, n: number) => r.some(Array.from({ length: 180 }, (_, k) => k + 20), n)
const ports = (r: Rng, n: number) => r.some(Array.from({ length: 22 }, (_, k) => k + 2), n).map(k => `Fa0/${k}`)

/** Jedna LAN: router, switch, tri stanice, server a internet */
const office = (seed: number): Topo => {
  const r = new Rng(seed), b = new Builder(seed), [dept, dc] = r.pick(DEPT), [site, sc] = r.pick(SITE), u = new Set<string>(), L = lan(r, u), h = hosts(r, 4), p = ports(r, 4), w = `203.0.113.${r.int(4, 60) * 4}`, wn = +w.split('.')[3], gwA = `${L}.${r.pick([1, 1, 254])}`, up = r.pick(['Gi0/1', 'Gi0/2']), srv = r.pick(SRV)
  b.router('r1', `r-${sc}-01`, { 'Gi0/0/0': { ip: gwA + '/24', desc: `LAN ${dept}` }, 'Gi0/1/0': { ip: `203.0.113.${wn + 2}/30`, desc: 'WAN' } }, [`0.0.0.0/0 203.0.113.${wn + 1}`], { x: 480, y: 180, label: 'Router' })
  b.switch('sw1', `sw-${sc}-01`, { ip: `${L}.2/24`, gw: gwA }, { [up]: `uplink r-${sc}-01`, [p[3]]: srv }, { x: 480, y: 300, label: 'Access switch' })
  const us = [0, 1, 2].map(k => { b.host('u' + k, `ws-${dc}-${String(r.int(1, 3) * 10 + k)}`, `${L}.${h[k]}/24`, gwA, { x: 230 + k * 140, y: 430, label: dept }); return 'u' + k })
  b.host('srv', srv, `${L}.${h[3]}/24`, gwA, { x: 680, y: 430, label: 'Server', model: 'Server 1U' }); b.cloud('isp', 'isp', `203.0.113.${wn + 1}/30`, [PUB + '/24'], [`${L}.0/24 203.0.113.${wn + 2}`], { x: 480, y: 60, label: 'Poskytovateľ' })
  b.cable('r1:Gi0/0/0', 'sw1:' + up); us.forEach((x, k) => b.cable(x + ':eth0', 'sw1:' + p[k])); b.cable('srv:eth0', 'sw1:' + p[3]); b.cable('r1:Gi0/1/0', 'isp:wan0')
  return { id: 'office', name: `Kancelária ${site}`, net: b.done(), users: us, server: 'srv', r: 'r1', sw: 'sw1', dept, site, internet: PUB, wan: 'Gi0/1/0' }
}
/** Dve LAN za jedným routerom: používatelia a servery */
const two = (seed: number): Topo => {
  const r = new Rng(seed), b = new Builder(seed), [dept, dc] = r.pick(DEPT), [site, sc] = r.pick(SITE), u = new Set<string>(), A = lan(r, u), B = lan(r, u), h = hosts(r, 5), p = ports(r, 3), q = ports(r, 2), wn = r.int(4, 60) * 4, [s1, s2] = r.some(SRV, 2)
  b.router('r1', `r-${sc}-01`, { 'Gi0/0/0': { ip: A + '.1/24', desc: `LAN ${dept}` }, 'Gi0/0/1': { ip: B + '.1/24', desc: 'LAN Servery' }, 'Gi0/1/0': { ip: `203.0.113.${wn + 2}/30`, desc: 'WAN' } }, [`0.0.0.0/0 203.0.113.${wn + 1}`], { x: 500, y: 180, label: 'Router' })
  b.switch('sw1', `sw-${sc}-01`, { ip: A + '.2/24', gw: A + '.1' }, { 'Gi0/1': `uplink r-${sc}-01` }, { x: 300, y: 300, label: 'Switch používatelia' }); b.switch('sw2', `sw-${sc}-02`, { ip: B + '.2/24', gw: B + '.1' }, { 'Gi0/1': `uplink r-${sc}-01`, [q[0]]: s1, [q[1]]: s2 }, { x: 715, y: 300, label: 'Switch servery' })
  const us = [0, 1, 2].map(k => { b.host('u' + k, `ws-${dc}-${r.int(1, 3) * 10 + k}`, `${A}.${h[k]}/24`, A + '.1', { x: 150 + k * 150, y: 430, label: dept }); b.cable(`u${k}:eth0`, 'sw1:' + p[k]); return 'u' + k })
  b.host('srv', s1, `${B}.${h[3]}/24`, B + '.1', { x: 605, y: 430, label: 'Server', model: 'Server 1U' }); b.host('srv2', s2, `${B}.${h[4]}/24`, B + '.1', { x: 825, y: 430, label: 'Server', model: 'Server 1U' }); b.cloud('isp', 'isp', `203.0.113.${wn + 1}/30`, [PUB + '/24'], [`${A}.0/24 203.0.113.${wn + 2}`, `${B}.0/24 203.0.113.${wn + 2}`], { x: 500, y: 60, label: 'Poskytovateľ' })
  b.cable('srv:eth0', 'sw2:' + q[0]); b.cable('srv2:eth0', 'sw2:' + q[1]); b.cable('r1:Gi0/0/0', 'sw1:Gi0/1'); b.cable('r1:Gi0/0/1', 'sw2:Gi0/1'); b.cable('r1:Gi0/1/0', 'isp:wan0')
  return { id: 'two', name: `Pobočka ${site}`, net: b.done(), users: us, server: 'srv', peer: 'srv2', r: 'r1', sw: 'sw1', sw2: 'sw2', dept, site, internet: PUB, wan: 'Gi0/1/0' }
}
/** Centrála a pobočka spojené linkou /30, statické smerovanie */
const branch = (seed: number): Topo => {
  const r = new Rng(seed), b = new Builder(seed), [dept, dc] = r.pick(DEPT), [S1, S2] = r.some(SITE, 2), u = new Set<string>(), A = lan(r, u), B = lan(r, u), h = hosts(r, 4), p = ports(r, 3), q = ports(r, 1), wn = r.int(4, 60) * 4, T = `10.255.${r.int(0, 200)}.${r.int(0, 60) * 4}`, t = (k: number) => T.replace(/\d+$/, x => String(+x + k)), srv = r.pick(SRV)
  b.router('r1', `r-${S1[1]}-hq`, { 'Gi0/0/0': { ip: B + '.1/24', desc: 'LAN centrála' }, 'Gi0/0/1': { ip: t(1) + '/30', desc: `link r-${S2[1]}-br` }, 'Gi0/1/0': { ip: `203.0.113.${wn + 2}/30`, desc: 'WAN' } }, [`${A}.0/24 ${t(2)}`, `0.0.0.0/0 203.0.113.${wn + 1}`], { x: 660, y: 180, label: 'Router centrála' })
  b.router('r2', `r-${S2[1]}-br`, { 'Gi0/0/0': { ip: A + '.1/24', desc: `LAN ${dept}` }, 'Gi0/0/1': { ip: t(2) + '/30', desc: `link r-${S1[1]}-hq` } }, [`0.0.0.0/0 ${t(1)}`], { x: 320, y: 180, label: 'Router pobočka' })
  b.switch('sw1', `sw-${S2[1]}-01`, { ip: A + '.2/24', gw: A + '.1' }, { 'Gi0/1': `uplink r-${S2[1]}-br` }, { x: 320, y: 300, label: 'Switch pobočka' }); b.switch('sw2', `sw-${S1[1]}-01`, { ip: B + '.2/24', gw: B + '.1' }, { 'Gi0/1': `uplink r-${S1[1]}-hq`, [q[0]]: srv }, { x: 660, y: 300, label: 'Switch centrála' })
  const us = [0, 1, 2].map(k => { b.host('u' + k, `ws-${dc}-${r.int(1, 3) * 10 + k}`, `${A}.${h[k]}/24`, A + '.1', { x: 170 + k * 150, y: 430, label: dept }); b.cable(`u${k}:eth0`, 'sw1:' + p[k]); return 'u' + k })
  b.host('srv', srv, `${B}.${h[3]}/24`, B + '.1', { x: 660, y: 430, label: 'Server', model: 'Server 1U' }); b.cloud('isp', 'isp', `203.0.113.${wn + 1}/30`, [PUB + '/24'], [`${A}.0/24 203.0.113.${wn + 2}`, `${B}.0/24 203.0.113.${wn + 2}`, `${T}/30 203.0.113.${wn + 2}`], { x: 840, y: 60, label: 'Poskytovateľ' })
  b.cable('srv:eth0', 'sw2:' + q[0]); b.cable('r2:Gi0/0/0', 'sw1:Gi0/1'); b.cable('r1:Gi0/0/0', 'sw2:Gi0/1'); b.cable('r1:Gi0/0/1', 'r2:Gi0/0/1'); b.cable('r1:Gi0/1/0', 'isp:wan0')
  return { id: 'branch', name: `${S1[0]} a pobočka ${S2[0]}`, net: b.done(), users: us, server: 'srv', r: 'r2', r2: 'r1', sw: 'sw1', sw2: 'sw2', dept, site: S2[0], internet: PUB, wan: 'Gi0/0/1' }
}
/** Homelab. Adresy a zariadenia sú pevné, menia sa iba poruchy. NAT sa zatiaľ nesimuluje, domáci router má preto cesty späť do oboch LAN. */
const home = (seed: number): Topo => {
  const b = new Builder(seed); b.router('r1', 'R1', { 'Gi0/0/0': { ip: '10.10.10.1/24', desc: 'LAN1' }, 'Gi0/0/1': { ip: '10.10.20.1/24', desc: 'LAN2' }, 'Gi0/1/0': { ip: '192.168.100.10/24', desc: 'WAN' } }, ['0.0.0.0/0 192.168.100.1'], { x: 500, y: 180, label: 'Cisco ISR 4300' })
  b.switch('sw1', 'SW1', { ip: '10.10.10.2/24', gw: '10.10.10.1' }, { 'Gi0/1': 'uplink R1', 'Fa0/1': 'fedora' }, { x: 320, y: 300, label: 'Catalyst 2960' }); b.switch('sw2', 'SW2', { ip: '10.10.20.2/24', gw: '10.10.20.1' }, { 'Gi0/1': 'uplink R1', 'Fa0/1': 'srv-infra-01' }, { x: 680, y: 300, label: 'Catalyst 2960' })
  b.host('u0', 'fedora', '10.10.10.50/24', '10.10.10.1', { x: 320, y: 430, label: 'Pracovná stanica' }); b.host('srv', 'srv-infra-01', '10.10.20.50/24', '10.10.20.1', { x: 680, y: 430, label: 'Ubuntu Server', model: 'Server 1U' }); b.cloud('isp', 'wan-router', '192.168.100.1/24', [PUB + '/24'], ['10.10.10.0/24 192.168.100.10', '10.10.20.0/24 192.168.100.10'], { x: 500, y: 60, label: 'Domáci WAN router' })
  b.cable('u0:eth0', 'sw1:Fa0/1'); b.cable('srv:eth0', 'sw2:Fa0/1'); b.cable('r1:Gi0/0/0', 'sw1:Gi0/1'); b.cable('r1:Gi0/0/1', 'sw2:Gi0/1'); b.cable('r1:Gi0/1/0', 'isp:wan0')
  return { id: 'home', name: 'Homelab', net: b.done(), users: ['u0'], server: 'srv', r: 'r1', sw: 'sw1', sw2: 'sw2', dept: 'Homelab', site: 'Doma', internet: PUB, wan: 'Gi0/1/0' }
}
export const TOPO: Record<TopoId, (seed: number) => Topo> = { office, two, branch, home, vlan: vlanTopo, campus: campusTopo, static: staticTopo, wlan: wlanTopo, ospf: ospfTopo, vpn: vpnTopo, bbranch: bbrTopo, bank: bankTopo, dc: dcTopo, school: schoolTopo, ecampus: ecampusTopo, cloud: cloudTopo }
export const TOPO_NAME: Record<TopoId, string> = { office: 'Jedna LAN', two: 'Dve LAN a router', branch: 'Centrála a pobočka', home: 'Homelab', vlan: 'VLAN a Router-on-a-Stick', campus: 'Budova s L3 switchmi', static: 'Tri routery', wlan: 'Wi-Fi s WLC', ospf: 'Tri mestá s OSPF', vpn: 'Dve lokality cez internet', bbranch: 'Banková pobočka', bank: 'Centrála banky', dc: 'Dátové centrum', school: 'Školská sieť', ecampus: 'Podnikový areál', cloud: 'Hybridný cloud' }
export const addrOf = (net: Net, id: string) => net.dev(id).ifs.find(i => i.ip[0])!.ip[0].a
export const S = (net: Net, id: string) => str(addrOf(net, id))
/** Prevádzka pred incidentom: naplní ARP a MAC tabuľky aj počítadlá skutočnými paketmi. */
export const warm = (t: Topo) => { const { net } = t, srv = addrOf(net, t.server); for (const u of [...t.users, t.server, ...(t.peer ? [t.peer] : [])]) { const d = net.dev(u); net.echo(d, srv, { wait: 1500 }); net.echo(d, srv, { wait: 1500 }); net.echo(d, d.routes[0]?.nh ?? srv, { wait: 1500 }); net.flow(d, srv, 2) } net.advance(60_000) }

/** Dokumentácia zdravej siete: to, čo by mal mať správca k dispozícii. */
export interface Doc { devices: { host: string; role: string; ifn: string; ip: string; gw: string; ip6?: string }[]; cables: { a: string; b: string }[]; routes: { host: string; to: string; via: string }[]; /** doplňujúce údaje pre správcu, napríklad prihlásenie */ notes?: string[] }
const v6doc = (d: Device, i: Iface) => { const a = i.ip6.find(x => x.how === 'static' || x.how === 'eui'); return a ? { ip6: `${str6(a.a)}/${a.p}` } : d.kind === 'linux' && i.ip6.some(x => x.how === 'slaac') ? { ip6: 'SLAAC' } : {} }
export const docOf = (net: Net): Doc => ({
  devices: net.s.devs.flatMap(d => d.ifs.filter(i => (i.ip.length || i.ip6.some(a => a.how === 'static')) && !(d.kind === 'cloud' && i.virt)).map(i => ({ host: d.host, role: d.label, ifn: shortIf(i.name), ip: i.dhcp ? 'DHCP' : i.ip[0] ? `${str(i.ip[0].a)}/${i.ip[0].p}` : '', gw: i.dhcp ? 'DHCP' : d.gw !== null ? str(d.gw) : d.kind === 'linux' && d.routes[0]?.nh !== undefined ? str(d.routes[0].nh) : '', ...v6doc(d, i) }))),
  cables: net.s.cables.map(c => ({ a: `${net.dev(c.a.d).host} ${shortIf(c.a.i)}`, b: `${net.dev(c.b.d).host} ${shortIf(c.b.i)}` })),
  routes: net.s.devs.filter(d => d.kind === 'router').flatMap(d => [...d.routes.map(r => ({ host: d.host, to: `${str(r.n)}/${r.p}`, via: r.nh !== undefined ? str(r.nh) : r.dev! })), ...d.routes6.filter(r => r.ra === undefined).map(r => ({ host: d.host, to: `${str6(r.n)}/${r.p}`, via: r.nh ? str6(r.nh) : r.dev! }))]),
})
/** Homelab na cvičenie príkazov, navyše s Windows stanicou v LAN1 */
export const practiceNet = (seed: number): Topo => { const t = home(seed), b = new Builder(seed); b.s = t.net.s; b.k = 500; b.host('w0', 'pc-win', '10.10.10.51/24', '10.10.10.1', { x: 520, y: 430, label: 'Windows', model: 'Workstation Windows', os: 'win' }); b.cable('w0:eth0', 'sw1:Fa0/2'); const s = b.s.devs.find(d => d.id === 'srv')!; s.zone = [{ name: 'firma.example', type: 'NS', value: 'srv-infra-01.firma.example' }, { name: 'srv-infra-01.firma.example', type: 'A', value: '10.10.20.50' }, { name: 'intranet.firma.example', type: 'CNAME', value: 'srv-infra-01.firma.example' }]; return { ...t, net: b.done() } }
/** Ukážky, ktoré potrebujú server správy, hypervízor, kontajnery alebo L3 switch */
const EXTRA: Record<string, [(seed: number) => Net, string, string]> = { m0: [managed, 'mon', 'mon'], d0: [virt, 'dck', 'kvm'], k0: [virt, 'kvm', 'dck'], d1: [camp, 'd1', 'pc1'], a0: [macNet, 'mac', 'srv'] }
/** Sieť pre krátku úlohu ku príkazu. Bezdrôtové príkazy majú vlastnú, s AP a WLC. */
export const exampleNet = (dev: string, seed: number): { t: Topo; dev: string } => EXTRA[dev] ? { t: { ...home(seed), net: EXTRA[dev][0](seed), users: [EXTRA[dev][1]], server: EXTRA[dev][2] }, dev: EXTRA[dev][1] } : dev === 'n0' || dev === 'n1' ? { t: TOPO.wlan(seed), dev: dev === 'n0' ? 'u0' : 'u1' } : { t: practiceNet(seed), dev }
