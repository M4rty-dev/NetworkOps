import { ip, netOf, str } from '../engine/ip'
import { ip6, isLL, net6, str6 } from '../engine/ip6'
import { shortIf, type Net } from '../engine/net'
import { hash } from '../engine/services'
import type { Rng } from '../engine/rng'
import type { Iface } from '../engine/types'
import type { Topo } from './topologies'
import { conf } from './topologies2'

/** Rozšírenia topológií. Pridávajú sa až k hotovej sieti, preto pôvodné topológie aj staré tickety zostávajú rovnaké. */
export type Prep = 'v6' | 'dns' | 'dhcp' | 'ssh' | 'win' | /** dve linky medzi switchmi: spojené do EtherChannel, alebo oddelené */ 'ec' | 'dual' | 'dhcp6'
export const DOMAIN = 'firma.example', LOGIN = { user: 'admin', pw: 'Spravca2026', enable: 'Router2026' }
const NET6 = '2001:db8:ffff::10', iface = (n: Net, id: string, i: string) => n.dev(id).ifs.find(x => shortIf(x.name) === i || x.name === i)!
const put = (i: Iface, a: string, p = 64) => { i.ip6 = i.ip6.filter(x => x.how !== 'll-static' || !isLL(ip6(a))); i.ip6.push({ a: ip6(a), p, how: isLL(ip6(a)) ? 'll-static' : 'static' }); i.ip6 = i.ip6.filter(x => x.how !== 'll' || !i.ip6.some(y => y.how === 'll-static')) }
const LANS: Record<string, [string, string, number][]> = { office: [['r1', 'Gi0/0/0', 1]], two: [['r1', 'Gi0/0/0', 1], ['r1', 'Gi0/0/1', 2]], home: [['r1', 'Gi0/0/0', 1], ['r1', 'Gi0/0/1', 2]], branch: [['r2', 'Gi0/0/0', 1], ['r1', 'Gi0/0/0', 2]] }
/** Router a rozhranie, za ktorým je server */
export const srvPort = (t: Topo): [string, string] => LANS[t.id].at(-1)!.slice(0, 2) as [string, string]
export const lan6 = (t: Topo, which: 'users' | 'server') => { const [d, i] = which === 'users' ? LANS[t.id][0] : srvPort(t), a = iface(t.net, d, i).ip6.find(x => !isLL(x.a))!; return net6(a.a, 64) }
export const srv6 = (t: Topo) => t.net.dev(t.server).ifs[0].ip6.find(a => a.how === 'static')!.a
export const INET6 = ip6(NET6)

const P: Record<Prep, (t: Topo, r: Rng) => void> = {
  /** Dual stack: každá LAN má vlastný /64, stanice používajú SLAAC, server pevnú adresu. */
  v6: (t, r) => {
    const n = t.net, site = r.int(0x100, 0xfff).toString(16), pre = (k: number | string) => `2001:db8:${site}:${k}::`; for (const [d, i, k] of LANS[t.id]) { put(iface(n, d, i), pre(k) + '1'); put(iface(n, d, i), 'fe80::1') }
    const isp = n.dev('isp'), w = isp.ifs[0], wr = iface(n, 'r1', 'Gi0/1/0'); put(w, pre('ff') + '1'); put(w, 'fe80::ffff'); put(isp.ifs[1], NET6); put(wr, pre('ff') + '2'); put(wr, 'fe80::1'); n.dev('r1').routes6 = [{ n: '0'.repeat(32), p: 0, nh: ip6(pre('ff') + '1'), ad: 1 }]; isp.routes6 = [{ n: ip6(`2001:db8:${site}::`), p: 48, nh: ip6(pre('ff') + '2'), ad: 1 }]
    if (t.id === 'branch') { put(iface(n, 'r1', 'Gi0/0/1'), pre('ab') + '1'); put(iface(n, 'r1', 'Gi0/0/1'), 'fe80::1'); put(iface(n, 'r2', 'Gi0/0/1'), pre('ab') + '2'); put(iface(n, 'r2', 'Gi0/0/1'), 'fe80::2'); n.dev('r2').routes6 = [{ n: '0'.repeat(32), p: 0, nh: ip6(pre('ab') + '1'), ad: 1 }]; n.dev('r1').routes6.push({ n: ip6(pre(1)), p: 64, nh: ip6(pre('ab') + '2'), ad: 1 }) }
    for (const d of n.s.devs) if (d.kind === 'router') d.misc.push('ipv6 unicast-routing'); for (const s of [t.server, ...(t.peer ? [t.peer] : [])]) { const d = n.dev(s), i = d.ifs[0]; i.auto6 = false; put(i, pre(LANS[t.id].at(-1)![2]) + (s === t.server ? '10' : '11')); d.routes6 = [{ n: '0'.repeat(32), p: 0, nh: ip6('fe80::1'), dev: i.name, ad: 0 }] }
  },
  /** DNS na serveri s vlastnou zónou, verejné mená preposiela poskytovateľovi. */
  dns: t => { const n = t.net, s = n.dev(t.server), a = str(s.ifs[0].ip[0].a), six = s.ifs[0].ip6.find(x => x.how === 'static'), nm = (h: string) => `${h.toLowerCase()}.${DOMAIN}`; s.svc.filter(x => x.unit === 'named').forEach(x => { x.on = x.boot = true }); s.zone = [{ name: DOMAIN, type: 'NS', value: nm(s.host) }, { name: DOMAIN, type: 'MX', value: '10 ' + nm('mail') }, { name: nm(s.host), type: 'A', value: a }, ...(six ? [{ name: nm(s.host), type: 'AAAA' as const, value: str6(six.a) }] : []), { name: nm('intranet'), type: 'CNAME', value: nm(s.host) }, { name: nm('mail'), type: 'A', value: a }]; s.fwd = ip(t.internet); s.dns = [{ a: s.ifs[0].ip[0].a }]; const i = n.dev('isp'); i.zone = [{ name: 'www.example.com', type: 'A', value: t.internet }, ...(six ? [{ name: 'www.example.com', type: 'AAAA' as const, value: NET6 }] : [])]; for (const u of [...t.users, ...(t.peer ? [t.peer] : [])]) n.dev(u).dns = [{ a: s.ifs[0].ip[0].a }] },
  /** Stanice dostávajú adresy z DHCP poolu na svojom routeri. */
  dhcp: t => { const n = t.net, r = n.dev(t.r), i = iface(n, t.r, 'Gi0/0/0'), a = i.ip[0], N = netOf(a.a, a.p); r.dhcpd = { excl: [{ a: N + 1, b: N + 19 }, { a: N + 200, b: N + 254 }], pools: [{ name: `LAN-${t.dept.normalize('NFD').replace(/[^a-z]/gi, '').slice(0, 8).toUpperCase()}`, n: N, p: 24, gw: a.a, ...(n.dev(t.users[0]).dns[0] ? { dns: n.dev(t.users[0]).dns[0].a as number } : {}) }] }; const st = n.dev(t.server).ifs[0].ip[0].a; if (netOf(st, 24) === N) r.dhcpd.excl.push({ a: st, b: st }); for (const u of t.users) { const d = n.dev(u); d.ifs[0].ip = []; d.ifs[0].dhcp = true; d.routes = []; d.dns = [] } },
  /** Správa routerov cez SSH s miestnym používateľom */
  ssh: t => { for (const id of ['r1', 'r2']) { const d = t.net.s.devs.find(x => x.id === id); if (d) d.misc.push('enable secret 5 $sim$' + hash(LOGIN.enable), `ip domain-name ${DOMAIN}`, 'crypto key rsa 2048', `username ${LOGIN.user} secret 5 ${hash(LOGIN.pw)}`, 'ip ssh version 2', 'line vty 0 4|login local|transport input ssh') } },
  ec: t => { const { a, b, m } = t.v!, n = t.net, c = n.s.cables.find(x => x.a.d === 'sw1' && x.b.d === 'sw2')!; c.a.i = c.b.i = 'FastEthernet0/23'; n.s.cables.push({ id: 'c50', a: { d: 'sw1', i: 'FastEthernet0/24' }, b: { d: 'sw2', i: 'FastEthernet0/24' }, plugged: true, noise: 0 }); for (const s of ['sw1', 'sw2']) conf(n, s, 'interface g0/2', 'no description', 'shutdown', 'interface range fa0/23 - 24', 'switchport mode trunk', `switchport trunk allowed vlan ${a},${b},${m}`, 'channel-group 1 mode active', 'interface port-channel 1', 'description EtherChannel medzi switchmi'); t.notes = t.notes!.map(x => x.replace('Gi0/2 medzi switchmi', 'Po1 (Fa0/23 a Fa0/24, LACP) medzi switchmi')) },
  dual: t => { const { a, b, m } = t.v!, n = t.net; n.s.cables.push({ id: 'c50', a: { d: 'sw1', i: 'FastEthernet0/24' }, b: { d: 'sw2', i: 'FastEthernet0/24' }, plugged: true, noise: 0 }); for (const s of ['sw1', 'sw2']) conf(n, s, 'interface fa0/24', 'description zalozna linka', 'switchport mode trunk', `switchport trunk allowed vlan ${a},${b},${m}`); t.notes = [...t.notes!, 'Medzi switchmi je aj záložný trunk Fa0/24, STP ho má držať blokovaný.'] },
  dhcp6: t => { const n = t.net, g = iface(n, 'r1', 'Gi0/0/0').ip6.find(x => !isLL(x.a))!, p = str6(net6(g.a, 64)); conf(n, 'r1', 'ipv6 dhcp pool LAN', `address prefix ${p}/64`, `dns-server ${str6(srv6(t))}`, 'interface g0/0/0', 'ipv6 nd managed-config-flag', 'ipv6 nd prefix default no-autoconfig', 'ipv6 dhcp server LAN'); for (const u of t.users) n.v6.down(n.dev(u), n.dev(u).ifs[0]); t.notes = [...t.notes!.filter(x => !x.includes('SLAAC')), `IPv6 adresy v lokalite ${t.site} prideľuje DHCPv6 pool LAN na ${n.dev('r1').host}, prefix ${p}/64. SLAAC je vypnuté.`] },
  win: t => { for (const u of t.users) { const d = t.net.dev(u); d.os = 'win'; d.model = 'Workstation Windows'; d.svc = [] } },
}
/** Použije rozšírenia a nechá sieť, aby sa sama nastavila: Router Advertisement, DAD, DHCP. */
export const prepare = (t: Topo, preps: Prep[], r: Rng) => { const n = t.net; for (const p of ['win', 'v6', 'dns', 'dhcp', 'ssh', 'ec', 'dual', 'dhcp6'] as Prep[]) if (preps.includes(p)) P[p](t, r); for (const d of n.s.devs) for (const i of d.ifs) if (n.link(d, i).up) { n.v6.up(d, i); if (i.dhcp) n.svc.start(d, i) } n.refresh(); n.advance(12_000) }
export const notesOf = (preps: Prep[]) => [...(preps.includes('ssh') ? [`Prihlásenie na routery cez SSH: ${LOGIN.user}, heslo ${LOGIN.pw}. Enable secret: ${LOGIN.enable}.`] : []), ...(preps.includes('dns') ? [`Vnútorná doména je ${DOMAIN}, zónu spravuje server cez sudo nsupdate -l.`] : []), ...(preps.includes('dhcp') ? ['Adresy .20 až .199 prideľuje DHCP na routeri, ostatné sú pre pevné adresy.'] : []), ...(preps.includes('v6') ? ['Stanice si IPv6 adresu tvoria cez SLAAC, gateway je fe80::1.'] : [])]

