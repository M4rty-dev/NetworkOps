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

/** Osnova NetAcad v8. Je zostavená z predbežných informácií, názvy a poradie sa môžu zmeniť. `from` sú moduly v7, v ktorých je obsah. */
export interface Outline { course: string; n: number; title: string; from: string[]; note?: string }
const ol = (course: string, l: string): Outline[] => l.trim().split('\n').map((x, k) => { const [title, from, note] = x.split('|'); return { course, n: k + 1, title, from: from.split(' ').filter(Boolean), note } })
export const COURSES8 = [['c1', 'ITN: Introduction to Networks'], ['c2', 'IEN: Implementing Enterprise Networks'], ['c3', 'CEN: Connecting Enterprise Networks']] as const
export const OUTLINE8: Outline[] = [
  ...ol('c1', `
Introducing the Network|c1.1
Networks, Protocols, and Models|c1.3
Physical Layer|c1.4
Number Systems|c1.5
The Data Link Layer|c1.6
Ethernet, WiFi, and Ethernet LANs|c1.7 c2.12
Basic Switch and End Device Configuration|c1.2|aj stanica s macOS
Address Resolution|c1.9
Network Layer Addressing|c1.8
IPv4 Addressing|c1.11
IPv6 Addressing|c1.12
Routing and Router Configuration|c1.10 c2.14
ICMP|c1.13
Transport Layer|c1.14
Application Layer|c1.15
Network Security Fundamentals|c1.16
Implement and Troubleshoot a Small Network|c1.17`),
  ...ol('c2', `
Basic Switch and Router Configuration|c2.1 c2.2
Network Documentation and Troubleshooting|c3.12
VLANs|c2.3
Inter-VLAN Routing|c2.4
WLAN Concepts|c2.12 c2.13
STP|c2.5
EtherChannel|c2.6
DHCPv4|c2.7
SLAAC and DHCPv6 Concepts|c2.8
First Hop Redundancy Protocols|c2.9
Network Security|c2.10 c2.11
Enterprise Network Design|c3.11
Automation in the Network|c3.14
AI in the Network|c3.14|výklad, otázky a úloha s overením návrhu, v aplikácii nebeží žiadna AI
Implement and Troubleshoot a Resilient Enterprise Network|c3.11 c3.12`),
  ...ol('c3', `
Routing Concepts|c2.14
IP Static Routing|c2.15 c2.16
Single-Area OSPF|c3.1
Single-Area OSPF Configuration Options|c3.2
Enterprise Network Security|c3.3
ACL Concepts|c3.4
ACLs for IPv4 Configuration|c3.5
NAT for IPv4|c3.6
The Enterprise Edge, WANs, and the Internet|c3.7
VPN and IPsec Concepts|c3.8
Network Management|c3.10
Virtualization|c3.13
Agentic AI in Networks|c3.14|výklad, otázky a úloha s overením návrhu, v aplikácii nebeží žiadna AI`),
]

/** Pokrytie cieľov certifikácie. Stav hovorí, čo dnes naozaj funguje v simulácii. `mods` a `skills` určujú, odkiaľ sa rátajú výklad, úlohy, incidenty a príkazy. */
export type Cover = 'sim' | 'part' | 'plan'
export interface Topic { id: string; title: string; cover: Cover; note: string; mods: string[]; skills: string[] }
const tp = (l: string): Topic[] => l.trim().split('\n').map(x => { const [id, title, cover, note = '', mods = '', skills = ''] = x.split('|'); return { id, title, cover: cover as Cover, note, mods: mods.split(' ').filter(Boolean), skills: skills.split(' ').filter(Boolean) } })
export const EXAMS: { id: string; name: string; when: string; topics: Topic[] }[] = [
  { id: 'v2', name: 'CCNA 200-301 v2.0', when: 'skúša sa od 3. 2. 2027', topics: tp(`
1.1|Poruchy rozhraní a káblov|part|metalické káble v simulácii, optika iba vo výklade|c1.4 c1.7|physical duplex
1.2|Hypervízory, VM a kontajnery|sim|správa cez virsh a docker, vo VM beží simulovaný Linux|c3.13|virt
1.3|IPv4 adresácia a subnetting|sim|výpočty, VLSM úlohy a incidenty|c1.11|ipv4 subnet
1.4|IPv6 adresácia|sim|GUA, LLA, SLAAC, EUI-64, DHCPv6|c1.12 c2.8|ipv6 dhcp6
1.5|Wireless princípy|sim|pásma, kanály, signál, zabezpečenie, CAPWAP|c2.12 c2.13|wlan wlancfg
1.6|Konektivita klientov Windows, macOS a Linux|sim|Wi-Fi iba na Linuxe a Windows|c1.2 c1.17|gateway ipv4 linux
1.7|DHCPv4 klient, server a relay|sim|aj rezervácie|c2.7 c1.15|dhcp
2.1|Prepojenia switchov a routerov|sim|trunky, SVI, L2 aj L3 EtherChannel s LACP|c2.3 c2.4 c2.6 c3.11|vlan intervlan ether
2.2|Pripojenie koncových zariadení|sim|access a voice VLAN, PoE na L3 switchoch|c2.3 c2.5|vlan stp
2.3|CDP a LLDP|sim|zoznam susedov, vypnutie na porte|c1.17 c3.10|smallnet netmgmt
2.4|Diagnostické nástroje|sim|show, rozšírený ping, traceroute, zachytávanie paketov|c1.13 c3.12|trouble icmp wireshark
2.5|Rapid PVST+|part|root bridge, PortFast, BPDU a Root Guard; Loop Guard iba vo výklade|c2.5|stp
3.1|Čítanie smerovacej tabuľky|sim|connected, local, static a OSPF, IPv4 aj IPv6|c2.14 c1.8|routing lpm
3.2|Statické cesty|sim|default, floating a host route, IPv4 aj IPv6|c2.15 c2.16|routing static6 rtts
3.3|OSPFv2 a OSPFv3 v jednej oblasti|sim|DR a BDR, cena, passive, default route; bez overovania susedov|c3.1 c3.2|ospf
3.4|HSRP a VRRP|sim|aj sledovanie rozhrania|c2.9 c3.11|fhrp design
4.1|Lokálni používatelia a AAA|sim|TACACS+ a RADIUS, accounting nie|c3.3|netsec security
4.2|SFTP a SCP|sim|kopírovanie konfigurácie a obrazu|c3.10|netmgmt
4.3|NAT a PAT|sim|statický, dynamický, PAT, presmerovanie portu|c3.6|nat
4.4|DNS záznamy|sim|A, AAAA, CNAME, MX, NS, PTR|c1.15|dns
4.5|IPsec VPN|part|site-to-site cez crypto map a GRE; remote access iba vo výklade; šifrovanie sa iba označí|c3.8|vpn
4.6|IPv4 ACL|sim|standard, extended, VTY; navyše IPv6|c3.4 c3.5|acl
4.7|L2 bezpečnosť|sim|DHCP snooping, DAI, storm control, RA Guard, port security|c2.10 c2.11|lansec swsec
5.1|Agentic AI v prevádzke siete|part|výklad, otázky a úloha; v aplikácii nebeží žiadna AI|c3.14|autom
5.2|Prompty pre generatívnu AI|part|výklad, otázky a kontrola chybného návrhu|c3.14|autom
5.3|Spôsoby správy siete|part|zariadenie, WLC, REST a Ansible v simulácii; SDN controller a Terraform vo výklade|c3.13 c3.14|autom virt
5.4|SNMP|sim|v2c aj v3, trapy, čítanie a zápis|c3.10|netmgmt
5.5|Ansible|sim|inventár, ios_config, ios_command, --check, --diff|c3.14|autom
5.6|Syslog|sim|úrovne, facility, server|c3.10|netmgmt`) },
  { id: 'v11', name: 'CCNA 200-301 v1.1', when: 'posledný termín 2. 2. 2027', topics: tp(`
1.1|Úlohy sieťových zariadení|part|router, L2 a L3 switch, AP, WLC, server; firewall iba na serveri a vo výklade|c1.1 c3.3|smallnet
1.2|Sieťové architektúry|sim|dve a tri vrstvy, leaf-spine, WAN, kancelária, cloud|c3.11 c3.7|design wan
1.3|Rozhrania a káble|part|metalické v simulácii, optika vo výklade|c1.4|physical
1.4|Chyby rozhraní, duplex a rýchlosť|sim||c1.7 c2.2|duplex
1.5|TCP a UDP|sim||c1.14|tcp
1.6|IPv4 adresácia|sim|vrátane výpočtov|c1.11|ipv4 subnet
1.7|Privátne adresy|sim|spolu s NAT|c1.11 c3.6|ipv4 nat
1.8 až 1.9|IPv6|sim|anycast iba vo výklade|c1.12|ipv6
1.10|IP nastavenia klientov|sim|Linux, Windows a macOS|c1.2|gateway linux
1.11|Wireless princípy|sim|pásma, kanály, signál, šifrovanie|c2.12|wlan
1.12|Virtualizácia|sim|VM, kontajnery a VRF|c3.13|virt
1.13|Princípy switchingu|sim||c1.7 c2.2|switching
2.1 až 2.2|VLAN a trunky|sim|access, voice, 802.1Q, native, DTP, inter-VLAN|c2.3 c2.4|vlan intervlan
2.3|CDP a LLDP|sim||c1.17 c3.10|smallnet netmgmt
2.4 až 2.5|EtherChannel a STP|sim|LACP, PAgP, L2 aj L3; Loop Guard iba vo výklade|c2.5 c2.6 c3.11|ether stp
2.6 až 2.9|WLAN a správa zariadení|sim|samostatné AP, WLC, RADIUS, TACACS+, webová správa|c2.12 c2.13|wlan wlancfg
3.1|Smerovacia tabuľka|sim||c2.14|routing
3.2|Rozhodovanie routera|sim|longest match, administrative distance a metrika|c2.14|lpm
3.3|Statické smerovanie|sim|IPv4 a IPv6 vrátane floating|c2.15 c2.16|static6 rtts
3.4 až 3.5|OSPFv2 a FHRP|sim|jedna oblasť, DR a BDR, HSRP a VRRP|c3.1 c3.2 c2.9|ospf fhrp
4.1 až 4.9|IP služby|sim|NAT, NTP, DHCP, DNS, SNMP, Syslog, QoS, SSH, TFTP a SFTP|c3.6 c3.9 c3.10 c2.7|nat netmgmt qos dhcp dns ssh
5.1 až 5.10|Bezpečnosť|part|AAA, ACL, L2 ochrany, WPA2 a site-to-site VPN; remote access VPN vo výklade|c3.3 c3.4 c3.5 c3.8 c2.11|netsec acl vpn swsec
6.1 až 6.7|Automatizácia|part|REST, JSON, Ansible v simulácii; controller, Terraform a AI vo výklade|c3.13 c3.14|autom`) },
]
/** Moduly, v ktorých časť učiva ostáva iba vo výklade */
export const THEORY: Record<string, string> = { 'c1.4': 'optika iba vo výklade', 'c3.3': 'šifrovanie a IPS iba vo výklade', 'c3.7': 'technológie poskytovateľa iba vo výklade', 'c3.8': 'remote access VPN iba vo výklade, šifrovanie sa iba označí', 'c3.13': 'SDN controller iba vo výklade', 'c3.14': 'Terraform a AI iba vo výklade' }
