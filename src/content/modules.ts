import { COMMANDS } from './commands'
import { SKILLS } from './curriculum'
import type { Topic } from './curriculum'
import { TEMPLATES } from './incidents'

/** Moduly bez vlastnej vedomosti alebo s vedomosťou, ktorá je takmer v každom incidente, majú výber určený priamo. */
const INC: Record<string, string> = {
  'c3.1': 'ospf-timers ospf-area ospf-exstart ospf-passive', 'c3.3': 'acl-open acl-vty telnet-only ssh-user', 'c3.7': 'wan-shape tunnel-dst bank-branch', 'c3.12': 'gw-backup bank-branch bank-morning bank-dc bbranch-multi vpn-multi cloud-multi dc-multi school-multi ospf-multi',
  'c1.1': 'cable-user gw-missing router-shut nic-server', 'c1.2': 'port-shut switch-gw ip-user unsaved', 'c1.3': 'web-down gw-missing nic-server port-shut dns-client', 'c1.5': 'mask-user server-mask router-mask', 'c1.6': 'speed-user duplex-server duplex-uplink crc-server', 'c2.2': 'dup-gateway duplex-uplink duplex-server speed-user crc-server',
}
/** Tieto incidenty používajú vedomosť zo skoršieho modulu, ale nastavenie až z druhého kurzu. */
const LATE = /^(relay|static|hsrp|trunk|vlan|subif|wifi)-/
const CMD: Record<string, string> = {
  'c3.7': 'linux:ping|linux:traceroute|linux:iperf3 -c|ios:show interfaces|ios:ip route|ios:traceroute',
  'c3.11': 'ios:channel-group|ios:interface port-channel|ios:show etherchannel|ios:no switchport|ios:standby|ios:show spanning-tree|ios:spanning-tree vlan',
  'c3.12': 'ios:ping|ios:traceroute|ios:show ip interface brief|ios:show interfaces|ios:show ip route|ios:show logging|ios:show cdp neighbors|linux:ping|linux:traceroute|linux:dig|linux:curl|linux:tcpdump',
  'c1.17': 'ios:show running-config|ios:show ip interface brief|ios:show interfaces|ios:show ip route|ios:show ip arp|ios:show cdp neighbors|ios:show version|ios:copy running-config startup-config|ios:show logging|linux:ping|linux:traceroute|linux:ip addr|linux:ip route|linux:dig|win:ipconfig|win:tracert',
  'c2.1': 'ios:show boot|ios:hostname|ios:interface|ios:ip address|ios:no shutdown|ios:ip default-gateway|ios:speed|ios:duplex|ios:ipv6 unicast-routing|ios:ipv6 address|ios:show ip interface brief|ios:show ipv6 interface brief|ios:show interfaces status|ios:show ip route|ios:show running-config',
  'c2.2': 'ios:show interfaces|ios:show interfaces status|ios:show interfaces counters errors|ios:show cdp neighbors|linux:ip neigh|linux:ethtool',
  'c2.10': 'ios:show cdp neighbors|ios:show mac address-table|ios:shutdown|ios:switchport nonegotiate|ios:show dtp interface|linux:ip neigh|linux:ip route|linux:dhclient|linux:tcpdump',
  'c2.13': 'linux:nmcli dev wifi list|linux:iw dev|win:netsh wlan show interfaces|linux:dhclient|linux:systemctl|ios:switchport trunk allowed vlan|ios:show interfaces trunk',
  'c2.16': 'ios:ping|ios:traceroute|ios:show ip route|ios:show ipv6 route|ios:ip route|ios:no ip route|ios:ipv6 route|ios:show ip interface brief|ios:show cdp neighbors|linux:ping|linux:traceroute|linux:ip route get|win:tracert|win:route print',
  'c1.1': 'linux:ip addr|linux:ip link|linux:ping|linux:traceroute|win:ipconfig|win:ping|win:tracert|ios:show ip interface brief|ios:show cdp neighbors', 'c1.3': 'linux:tcpdump|linux:ip neigh|linux:ip route get|linux:ping|linux:curl|linux:ss|win:arp -a|win:netstat|ios:show ip arp', 'c1.5': 'linux:ip addr|linux:ip link|linux:ip neigh|win:ipconfig|win:arp -a|ios:show interfaces|ios:show ip arp|ios:show mac address-table', 'c1.6': 'linux:ip link|linux:ethtool|linux:tcpdump|ios:show interfaces|ios:show interfaces status|ios:show interfaces counters errors|ios:speed|ios:duplex|ios:show mac address-table',
}
const rank = (m: string) => { const [c, n] = m.split('.'); return +c[1] * 100 + +n }
const own = (id: string) => SKILLS.filter(s => s.sim && s.modules.includes(id)).map(s => s.id)
/** Šablóny k modulu. Vynechá tie, ktoré potrebujú učivo z neskoršieho modulu. */
export const incidentsOf = (id: string): string[] => { if (INC[id]) return INC[id].split(' '); const S = own(id); return TEMPLATES.filter(t => !(id.startsWith('c1') && LATE.test(t.id)) && t.needs.some(n => S.includes(n)) && t.needs.every(n => { const m = SKILLS.find(s => s.id === n)!.modules[0]; return !m || rank(m) <= rank(id) })).map(t => t.id) }
export const commandsOf = (id: string) => { const S = own(id), L = CMD[id]?.split('|') ?? []; return COMMANDS.filter(c => L.includes(c.id) || c.skills.some(n => S.includes(n))) }
export const skillsOf = own
/** Čo k cieľu skúšky v aplikácii naozaj je. Ráta sa z obsahu, nie ručne. */
export const coverOf = (t: Pick<Topic, 'mods' | 'skills'>, labs: { module: string }[]) => ({ theory: t.mods.length, labs: labs.filter(l => t.mods.includes(l.module)).length, incidents: TEMPLATES.filter(x => x.needs.some(n => t.skills.includes(n))).length, commands: COMMANDS.filter(c => c.skills.some(n => t.skills.includes(n))).length })
