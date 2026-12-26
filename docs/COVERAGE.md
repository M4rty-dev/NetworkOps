# Zhoda so zadaním

Stav vo verzii 0.4.0. `hotové` znamená, že to beží a je na to test alebo kontrola v prehliadači. `časť` má poznámku, čo chýba. `plán` sa v aplikácii neponúka alebo je označené ako pripravované.

| Zadanie | Stav | Poznámka |
|---|---|---|
| 1 Cieľ projektu | hotové | simulátor, nie kvíz |
| 2 Vzhľad | hotové | overené na 1366, 1920 a 2560 px, na telefóne 360 až 430 px, naležato a na tablete; svetlá aj tmavá téma; predvolený je na želanie vlastníka svetlý firemný vzhľad namiesto tmavého zo zadania |
| 3 Hlavná obrazovka a 11 sekcií | hotové | každá sekcia má skutočnú funkciu |
| 4 Progres CCNA | hotové | 47 modulov, 48 vedomostí, vlastné moduly, predvolený profil |
| 5 Tickety | hotové | všetky polia zo zadania, príčina sa neprezradí |
| 6 Engine | hotové | k predošlým protokolom pribudli OSPFv2 a OSPFv3, ECMP, ACL, NAT a PAT, GRE, IPsec, QoS, VRRP, VRF, NTP, SNMP, Syslog, TFTP, SCP, AAA, RESTCONF; zjednodušenia sú v MODEL.md |
| 7 Cisco IOS | hotové | všetky základné príkazy zo zadania, viac terminálov naraz |
| 8 Linux a Windows | hotové | navyše stanica s macOS; na Windows a macOS iba sieťové príkazy |
| 9 Packet Analyzer | hotové | navyše OSPF, VRRP, GRE, ESP, ISAKMP, NTP, SNMP, Syslog, TFTP, TACACS+ a DSCP |
| 10 Incidenty | hotové | 148 šablón, 75 príčin v troch náročnostiach, aj s viacerými nezávislými poruchami |
| 11 Režimy | hotové | Training, Guided, Independent, Assessment, Career, Sandbox |
| 12 Adaptívne učenie a Command Academy | hotové | 333 príkazov s krátkou úlohou, 109 pojmov |
| 13 Hodnotenie | hotové | šesť častí, správa, opakovanie s novými adresami; dokumentácia sa hodnotí iba podľa úplnosti |
| 14 Homelab | hotové | vlastná topológia, access point, notebook aj NAT sa dajú nastaviť v sandboxe |
| 15 Nastavenia a štatistiky | hotové | jazyk je zatiaľ iba slovenčina |
| 16 Architektúra | hotové | vrstvy sú oddelené, incidenty sú dáta |
| 17 Etapa 1 | hotové | |
| 18 Kontrola kvality | hotové | všetkých 10 situácií má test |
| 19 Desktop | časť | Electron, AppImage, inštalátor pre Windows, okná, zálohy; macOS nie, inštalátor nie je podpísaný |
| 20 Obsah ku každému modulu | hotové | všetkých 47 modulov má výklad, úlohy, príkazy, incidenty, teoretický aj praktický test a prehľad vedomostí |
| 21 Pokročilé technológie | časť | chýba Loop Guard, FTP, e-mailové protokoly, riadenie okna TCP a kapacita Wi-Fi podľa počtu klientov; SDN controller, Terraform, MPLS, SD-WAN a AI diagnostika sú iba vo výklade |
| 22 Certifikačné profily | hotové | v1.1, v2.0, CCNAv7, CCNAv8 a vlastná osnova; počty v tabuľke sa rátajú z obsahu. Osnova v8 vychádza z predbežných informácií |
| 23 Podnikové incidenty | hotové | každá situácia zo zadania má aspoň jednu šablónu |
| 24 Veľká firma | hotové | banková pobočka, centrála banky (26 zariadení), dátové centrum, škola, areál s tromi vrstvami, hybridný cloud, OSPF medzi mestami a dve lokality cez internet; najväčšia sieť má dve pobočky, nie desiatky |
| 25 Dlhodobý rozsah | časť | nový incident je jeden záznam v `src/content/incidents.ts` |

## Pokrytie cieľov skúšky

Čísla sa rátajú z obsahu rovnako ako v aplikácii (Training & Certifications, Certifikácia). Teória sú moduly podľa CCNAv7. Každú úlohu, incident a ukážku príkazu spúšťa automatizovaný test. `časť` hovorí v poznámke, čo ostáva iba vo výklade.

### CCNA 200-301 v2.0

| Cieľ | Téma | Teória (moduly) | Úlohy | Incidenty | Príkazy | Testy | Stav | Poznámka |
|---|---|---|---|---|---|---|---|---|
| 1.1 | Poruchy rozhraní a káblov | 1.4, 1.7 | 6 | 9 | 17 | áno | časť | metalické káble v simulácii, optika iba vo výklade |
| 1.2 | Hypervízory, VM a kontajnery | 3.13 | 3 | 5 | 5 | áno | simulácia | správa cez virsh a docker, vo VM beží simulovaný Linux |
| 1.3 | IPv4 adresácia a subnetting | 1.11 | 3 | 8 | 9 | áno | simulácia | výpočty, VLSM úlohy a incidenty |
| 1.4 | IPv6 adresácia | 1.12, 2.8 | 6 | 13 | 19 | áno | simulácia | GUA, LLA, SLAAC, EUI-64, DHCPv6 |
| 1.5 | Wireless princípy | 2.12, 2.13 | 6 | 9 | 9 | áno | simulácia | pásma, kanály, signál, zabezpečenie, CAPWAP |
| 1.6 | Konektivita klientov Windows, macOS a Linux | 1.2, 1.17 | 7 | 28 | 40 | áno | simulácia | Wi-Fi iba na Linuxe a Windows |
| 1.7 | DHCPv4 klient, server a relay | 2.7, 1.15 | 6 | 11 | 13 | áno | simulácia | aj rezervácie |
| 2.1 | Prepojenia switchov a routerov | 2.3, 2.4, 2.6, 3.11 | 12 | 21 | 21 | áno | simulácia | trunky, SVI, L2 aj L3 EtherChannel s LACP |
| 2.2 | Pripojenie koncových zariadení | 2.3, 2.5 | 6 | 20 | 22 | áno | simulácia | access a voice VLAN, PoE na L3 switchoch |
| 2.3 | CDP a LLDP | 1.17, 3.10 | 7 | 5 | 38 | áno | simulácia | zoznam susedov, vypnutie na porte |
| 2.4 | Diagnostické nástroje | 1.13, 3.12 | 6 | 15 | 15 | áno | simulácia | show, rozšírený ping, traceroute, zachytávanie paketov |
| 2.5 | Rapid PVST+ | 2.5 | 3 | 4 | 10 | áno | časť | root bridge, PortFast, BPDU a Root Guard; Loop Guard iba vo výklade |
| 3.1 | Čítanie smerovacej tabuľky | 2.14, 1.8 | 6 | 13 | 13 | áno | simulácia | connected, local, static a OSPF, IPv4 aj IPv6 |
| 3.2 | Statické cesty | 2.15, 2.16 | 6 | 16 | 13 | áno | simulácia | default, floating a host route, IPv4 aj IPv6 |
| 3.3 | OSPFv2 a OSPFv3 v jednej oblasti | 3.1, 3.2 | 6 | 15 | 24 | áno | simulácia | DR a BDR, cena, passive, default route; bez overovania susedov |
| 3.4 | HSRP a VRRP | 2.9, 3.11 | 6 | 7 | 7 | áno | simulácia | aj sledovanie rozhrania |
| 4.1 | Lokálni používatelia a AAA | 3.3 | 3 | 4 | 23 | áno | simulácia | TACACS+ a RADIUS, accounting nie |
| 4.2 | SFTP a SCP | 3.10 | 4 | 3 | 38 | áno | simulácia | kopírovanie konfigurácie a obrazu |
| 4.3 | NAT a PAT | 3.6 | 3 | 8 | 10 | áno | simulácia | statický, dynamický, PAT, presmerovanie portu |
| 4.4 | DNS záznamy | 1.15 | 3 | 6 | 7 | áno | simulácia | A, AAAA, CNAME, MX, NS, PTR |
| 4.5 | IPsec VPN | 3.8 | 3 | 10 | 23 | áno | časť | site-to-site cez crypto map a GRE; remote access iba vo výklade; šifrovanie sa iba označí |
| 4.6 | IPv4 ACL | 3.4, 3.5 | 6 | 14 | 17 | áno | simulácia | standard, extended, VTY; navyše IPv6 |
| 4.7 | L2 bezpečnosť | 2.10, 2.11 | 6 | 6 | 28 | áno | simulácia | DHCP snooping, DAI, storm control, RA Guard, port security |
| 5.1 | Agentic AI v prevádzke siete | 3.14 | 4 | 2 | 8 | áno | časť | výklad, otázky a úloha; v aplikácii nebeží žiadna AI |
| 5.2 | Prompty pre generatívnu AI | 3.14 | 4 | 2 | 8 | áno | časť | výklad, otázky a kontrola chybného návrhu |
| 5.3 | Spôsoby správy siete | 3.13, 3.14 | 7 | 7 | 13 | áno | časť | zariadenie, WLC, REST a Ansible v simulácii; SDN controller a Terraform vo výklade |
| 5.4 | SNMP | 3.10 | 4 | 3 | 38 | áno | simulácia | v2c aj v3, trapy, čítanie a zápis |
| 5.5 | Ansible | 3.14 | 4 | 2 | 8 | áno | simulácia | inventár, ios_config, ios_command, --check, --diff |
| 5.6 | Syslog | 3.10 | 4 | 3 | 38 | áno | simulácia | úrovne, facility, server |

### CCNA 200-301 v1.1

| Cieľ | Téma | Teória (moduly) | Úlohy | Incidenty | Príkazy | Testy | Stav | Poznámka |
|---|---|---|---|---|---|---|---|---|
| 1.1 | Úlohy sieťových zariadení | 1.1, 3.3 | 6 | 2 | 0 | áno | časť | router, L2 a L3 switch, AP, WLC, server; firewall iba na serveri a vo výklade |
| 1.2 | Sieťové architektúry | 3.11, 3.7 | 6 | 7 | 6 | áno | simulácia | dve a tri vrstvy, leaf-spine, WAN, kancelária, cloud |
| 1.3 | Rozhrania a káble | 1.4 | 3 | 6 | 12 | áno | časť | metalické v simulácii, optika vo výklade |
| 1.4 | Chyby rozhraní, duplex a rýchlosť | 1.7, 2.2 | 6 | 4 | 8 | áno | simulácia |  |
| 1.5 | TCP a UDP | 1.14 | 3 | 4 | 6 | áno | simulácia |  |
| 1.6 | IPv4 adresácia | 1.11 | 3 | 8 | 9 | áno | simulácia | vrátane výpočtov |
| 1.7 | Privátne adresy | 1.11, 3.6 | 6 | 12 | 19 | áno | simulácia | spolu s NAT |
| 1.8 až 1.9 | IPv6 | 1.12 | 3 | 11 | 11 | áno | simulácia | anycast iba vo výklade |
| 1.10 | IP nastavenia klientov | 1.2 | 4 | 26 | 34 | áno | simulácia | Linux, Windows a macOS |
| 1.11 | Wireless princípy | 2.12 | 3 | 5 | 8 | áno | simulácia | pásma, kanály, signál, šifrovanie |
| 1.12 | Virtualizácia | 3.13 | 3 | 5 | 5 | áno | simulácia | VM, kontajnery a VRF |
| 1.13 | Princípy switchingu | 1.7, 2.2 | 6 | 2 | 3 | áno | simulácia |  |
| 2.1 až 2.2 | VLAN a trunky | 2.3, 2.4 | 6 | 19 | 16 | áno | simulácia | access, voice, 802.1Q, native, DTP, inter-VLAN |
| 2.3 | CDP a LLDP | 1.17, 3.10 | 7 | 5 | 38 | áno | simulácia |  |
| 2.4 až 2.5 | EtherChannel a STP | 2.5, 2.6, 3.11 | 9 | 7 | 15 | áno | simulácia | LACP, PAgP, L2 aj L3; Loop Guard iba vo výklade |
| 2.6 až 2.9 | WLAN a správa zariadení | 2.12, 2.13 | 6 | 9 | 9 | áno | simulácia | samostatné AP, WLC, RADIUS, TACACS+, webová správa |
| 3.1 | Smerovacia tabuľka | 2.14 | 3 | 12 | 13 | áno | simulácia |  |
| 3.2 | Rozhodovanie routera | 2.14 | 3 | 3 | 3 | áno | simulácia | longest match, administrative distance a metrika |
| 3.3 | Statické smerovanie | 2.15, 2.16 | 6 | 6 | 1 | áno | simulácia | IPv4 a IPv6 vrátane floating |
| 3.4 až 3.5 | OSPFv2 a FHRP | 3.1, 3.2, 2.9 | 9 | 19 | 31 | áno | simulácia | jedna oblasť, DR a BDR, HSRP a VRRP |
| 4.1 až 4.9 | IP služby | 3.6, 3.9, 3.10, 2.7 | 13 | 35 | 92 | áno | simulácia | NAT, NTP, DHCP, DNS, SNMP, Syslog, QoS, SSH, TFTP a SFTP |
| 5.1 až 5.10 | Bezpečnosť | 3.3, 3.4, 3.5, 3.8, 2.11 | 15 | 26 | 78 | áno | časť | AAA, ACL, L2 ochrany, WPA2 a site-to-site VPN; remote access VPN vo výklade |
| 6.1 až 6.7 | Automatizácia | 3.13, 3.14 | 7 | 2 | 8 | áno | časť | REST, JSON, Ansible v simulácii; controller, Terraform a AI vo výklade |
