export type State = 'none' | 'study' | 'theory' | 'practice'
export const STATES: [State, string][] = [['none', 'Neprebraté'], ['study', 'Práve študujem'], ['theory', 'Teoreticky zvládnuté'], ['practice', 'Prakticky zvládnuté']]
export interface Module { id: string; course: string; n: number; title: string }
const mk = (c: string, l: string) => l.split('|').map((title, k): Module => ({ id: `${c}.${k + 1}`, course: c, n: k + 1, title }))
export const COURSES = [['c1', 'CCNA 1: Introduction to Networks'], ['c2', 'CCNA 2: Switching, Routing, and Wireless Essentials'], ['c3', 'CCNA 3: Enterprise Networking, Security, and Automation']] as const
export const MODULES: Module[] = [
  ...mk('c1', 'Networking Today|Basic Switch and End Device Configuration|Protocols and Models|Physical Layer|Number Systems|Data Link Layer|Ethernet Switching|Network Layer|Address Resolution|Basic Router Configuration|IPv4 Addressing|IPv6 Addressing|ICMP|Transport Layer|Application Layer|Network Security Fundamentals|Build a Small Network'),
  ...mk('c2', 'Basic Device Configuration|Switching Concepts|VLANs|Inter-VLAN Routing|STP Concepts|EtherChannel|DHCPv4|SLAAC and DHCPv6|FHRP Concepts|LAN Security Concepts|Switch Security Configuration|WLAN Concepts|WLAN Configuration|Routing Concepts|IP Static Routing|Troubleshoot Static and Default Routes'),
  ...mk('c3', 'Single-Area OSPFv2 Concepts|Single-Area OSPFv2 Configuration|Network Security Concepts|ACL Concepts|ACLs for IPv4 Configuration|NAT for IPv4|WAN Concepts|VPN and IPsec Concepts|QoS Concepts|Network Management|Network Design|Network Troubleshooting|Network Virtualization|Network Automation'),
]
/** Samostatné vedomosti. Vedomosť platí aj vtedy, keď je zvládnutý niektorý z jej modulov. */
export interface Skill { id: string; name: string; modules: string[]; sim: boolean }
const sk = (id: string, name: string, modules: string, sim = true): Skill => ({ id, name, modules: modules ? modules.split(' ') : [], sim })
export const SKILLS: Skill[] = [
  sk('physical', 'Fyzická vrstva a káble', 'c1.4'), sk('ethernet', 'Ethernet a MAC adresy', 'c1.6 c1.7'), sk('switching', 'Switching a MAC tabuľka', 'c1.7 c2.2'), sk('duplex', 'Rýchlosť a duplex', 'c1.7'), sk('ipv4', 'IPv4 paket a adresa', 'c1.8 c1.11'), sk('subnet', 'Masky a subnetting', 'c1.11'), sk('arp', 'ARP', 'c1.9'), sk('ndp', 'Neighbor Discovery', 'c1.9 c1.12'), sk('ipv6', 'IPv6 adresácia a SLAAC', 'c1.12'), sk('gateway', 'Default gateway', 'c1.8'), sk('routing', 'Smerovacia tabuľka a statické cesty', 'c1.8 c2.14 c2.15'), sk('lpm', 'Longest Prefix Match', 'c1.8 c2.14'), sk('icmp', 'ICMP, TTL a traceroute', 'c1.8 c1.13'), sk('mtu', 'MTU a fragmentácia', 'c1.8'), sk('ios', 'Cisco IOS CLI', 'c1.2'), sk('router', 'Konfigurácia routera', 'c1.10'), sk('linux', 'Linux networking', ''), sk('wireshark', 'Wireshark a analýza paketov', ''),
  sk('tcp', 'TCP, UDP a porty', 'c1.14'), sk('dns', 'DNS', 'c1.15'), sk('dhcp', 'DHCP', 'c1.15 c2.7'), sk('ssh', 'SSH a vzdialená správa', 'c1.16 c2.1'), sk('security', 'Heslá a zabezpečenie zariadení', 'c1.16'), sk('smallnet', 'Malá sieť a postup pri poruchách', 'c1.17'),
  sk('vlan', 'VLAN a trunking', 'c2.3'), sk('intervlan', 'Inter-VLAN routing', 'c2.4'), sk('stp', 'STP a RSTP', 'c2.5'), sk('ether', 'EtherChannel', 'c2.6'), sk('dhcp6', 'SLAAC a DHCPv6', 'c2.8'), sk('fhrp', 'FHRP a HSRP', 'c2.9'), sk('lansec', 'Hrozby v LAN', 'c2.10'), sk('swsec', 'Zabezpečenie switcha', 'c2.11'), sk('wlan', 'Princípy WLAN', 'c2.12'), sk('wlancfg', 'Konfigurácia WLAN', 'c2.13'), sk('static6', 'Statické cesty IPv6', 'c2.15'), sk('rtts', 'Diagnostika statických ciest', 'c2.16'), sk('nat', 'NAT a PAT', 'c3.6'), sk('acl', 'ACL', 'c3.4 c3.5'), sk('ospf', 'OSPF', 'c3.1 c3.2'), sk('netsec', 'Bezpečnosť siete a AAA', 'c3.3'), sk('wan', 'WAN pripojenia', 'c3.7'), sk('vpn', 'VPN a IPsec', 'c3.8'), sk('qos', 'QoS', 'c3.9'), sk('netmgmt', 'Správa siete: NTP, Syslog, SNMP', 'c3.10'), sk('design', 'Návrh a redundancia siete', 'c3.11'), sk('trouble', 'Diagnostika podnikovej siete', 'c3.12'), sk('virt', 'Virtualizácia a cloud', 'c3.13'), sk('autom', 'Automatizácia a API', 'c3.14'),
]
/** Moduly, z ktorých sú potrebné vedomosti, napríklad CCNA 1: 4, 7 */
export const modulesOf = (needs: string[]) => { const m = [...new Set(needs.flatMap(n => SKILLS.find(s => s.id === n)?.modules.slice(0, 1) ?? []))].map(x => x.split('.')), c = [...new Set(m.map(x => x[0]))].sort(); return c.map(k => `CCNA ${k[1]}, modul ${m.filter(x => x[0] === k).map(x => +x[1]).sort((a, b) => a - b).join(', ')}`).join('; ') }
/** Východiskový stav podľa zadania: CCNA 1 moduly 1 až 8 prebraté, modul 9 prebieha. */
export const DEFAULT_MODULES: Record<string, State> = { ...Object.fromEntries(Array.from({ length: 8 }, (_, k) => [`c1.${k + 1}`, 'theory' as State])), 'c1.9': 'study' }
export const DEFAULT_SKILLS: Record<string, State> = { duplex: 'practice', ios: 'practice', linux: 'practice', wireshark: 'theory', ssh: 'practice', routing: 'theory', lpm: 'theory', mtu: 'theory', icmp: 'theory', arp: 'study', ipv6: 'theory', dhcp: 'study', nat: 'study', acl: 'study' }

/** Pokrytie cieľov certifikácie. Stav hovorí, čo dnes naozaj funguje v simulácii. */
export type Cover = 'sim' | 'part' | 'plan'
export interface Topic { id: string; title: string; cover: Cover; note: string }
const tp = (l: string): Topic[] => l.trim().split('\n').map(x => { const [id, title, cover, note = ''] = x.split('|'); return { id, title, cover: cover as Cover, note } })
export const EXAMS: { id: string; name: string; when: string; topics: Topic[] }[] = [
  { id: 'v2', name: 'CCNA 200-301 v2.0', when: 'skúša sa od 3. 2. 2027', topics: tp(`
1.1|Poruchy rozhraní a káblov|part|metalické káble, bez optiky
1.2|Hypervisory, VM a kontajnery|plan|etapa 4
1.3|IPv4 adresácia a subnetting|sim|výpočty, VLSM úlohy a incidenty
1.4|IPv6 adresácia|sim|GUA, LLA, SLAAC, EUI-64, DHCPv6
1.5|Wireless princípy|sim|pásma, kanály, signál, zabezpečenie, CAPWAP
1.6|Konektivita klientov|sim|Linux a Windows, kábel aj Wi-Fi
1.7|DHCPv4|sim|server, klient a relay
2.1|Prepojenia switchov a routerov|sim|trunky, L2 EtherChannel, routed porty; bez L3 EtherChannel
2.2|Pripojenie koncových zariadení|part|access a voice VLAN, bez PoE
2.3|CDP a LLDP|sim|zoznam susedov, vypnutie na porte
2.4|Diagnostika cez show, ping, traceroute a zachytávanie|sim|
2.5|Rapid PVST+|sim|root bridge, úlohy portov, PortFast, BPDU a Root Guard
3.1|Čítanie smerovacej tabuľky|sim|connected, local, static, IPv4 aj IPv6
3.2|Statické cesty|sim|default, floating a host route, IPv4 aj IPv6
3.3|OSPFv2 a OSPFv3|plan|etapa 4
3.4|HSRP a VRRP|part|HSRP v1 a v2, VRRP iba vo výklade
4.1|Lokálni používatelia a AAA|part|lokálni používatelia, RADIUS iba pre Wi-Fi
4.2|SFTP a SCP|plan|zatiaľ nezaradené
4.3|NAT a PAT|plan|etapa 4
4.4|DNS záznamy|sim|A, AAAA, CNAME
4.5|IPsec VPN|plan|etapa 4
4.6|IPv4 ACL|plan|etapa 4
4.7|L2 bezpečnosť|sim|port security, DHCP snooping, DAI, BPDU Guard
5.1|Agentic AI v prevádzke siete|plan|etapa 4
5.2|Prompty pre generatívnu AI|plan|etapa 4
5.3|Spôsoby správy siete|plan|etapa 4
5.4|SNMP|plan|etapa 4
5.5|Ansible|plan|etapa 4
5.6|Syslog|part|show logging a hlásenia na konzole`) },
  { id: 'v11', name: 'CCNA 200-301 v1.1', when: 'posledný termín 2. 2. 2027', topics: tp(`
1.1|Úlohy sieťových zariadení|part|router, switch, server
1.2|Sieťové architektúry|plan|etapa 4
1.3|Rozhrania a káble|part|iba metalické
1.4|Chyby rozhraní, duplex a rýchlosť|sim|
1.5|TCP a UDP|sim|
1.6|IPv4 adresácia|sim|vrátane výpočtov
1.7|Privátne adresy|part|v topológiách
1.8 až 1.9|IPv6|sim|bez anycast
1.10|IP nastavenia klientov|part|Linux a Windows, bez macOS
1.11|Wireless princípy|sim|pásma, kanály, signál, šifrovanie
1.12|Virtualizácia|plan|etapa 4
1.13|Princípy switchingu|sim|
2.1 až 2.2|VLAN a trunky|sim|access, voice, 802.1Q, native, DTP, inter-VLAN
2.3|CDP a LLDP|sim|
2.4 až 2.5|EtherChannel a STP|part|LACP, PAgP, Rapid PVST+; bez L3 EtherChannel
2.6 až 2.9|WLAN a správa zariadení|sim|samostatné AP, WLC, RADIUS, webová správa
3.1|Smerovacia tabuľka|sim|
3.2|Rozhodovanie routera|sim|longest match a administrative distance
3.3|Statické smerovanie|sim|IPv4 a IPv6 vrátane floating
3.4 až 3.5|OSPFv2 a FHRP|part|iba FHRP, OSPF v etape 4
4.1 až 4.9|IP služby|part|DHCP, DNS a SSH, zvyšok v etape 4
5.1 až 5.10|Bezpečnosť|part|heslá, prístup, L2 ochrany a WPA2, bez ACL a VPN
6.1 až 6.7|Automatizácia|plan|etapa 4`) },
]
