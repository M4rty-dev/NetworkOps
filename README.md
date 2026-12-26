# networkops

Simulátor na precvičovanie sieťových porúch k CCNA. Sieť sa počíta v prehliadači: každý výstup príkazu vychádza zo skutočného stavu simulovaných zariadení, nie z pripravených textov.

Obsah majú všetky moduly CCNA 1, 2 a 3 podľa NetAcad CCNAv7. Čo presne je a čo nie je hotové, je v [docs/COVERAGE.md](docs/COVERAGE.md).

## Čo funguje

- 148 druhov incidentov s náhodnými adresami, názvami, portmi a topológiou, aj s viacerými poruchami naraz
- 47 modulov: výklad, 97 praktických úloh, 47 praktických skúšok, 605 otázok a prehľad vedomostí
- pokrytie cieľov CCNA 200-301 v1.1 a v2.0, osnovy NetAcad v7 a v8
- switching: VLAN, trunky, DTP, inter-VLAN routing, PVST+ a Rapid PVST+, L2 aj L3 EtherChannel
- OSPFv2 a OSPFv3, ACL, NAT a PAT, GRE a IPsec, QoS, VRF
- NTP, Syslog, SNMP, TFTP, SCP, RADIUS a TACACS+
- RESTCONF, Ansible, kontajnery a virtuálne stroje
- banková pobočka, centrála, dátové centrum, škola, areál a hybridný cloud
- DHCP relay, SLAAC a DHCPv6, HSRP a VRRP, statické cesty IPv4 a IPv6 so zálohou
- port security, DHCP snooping, Dynamic ARP Inspection, BPDU Guard
- Wi-Fi: samostatné AP, WLC s webovou správou, roaming, kanály, WPA2 a RADIUS
- IPv4 aj IPv6, ARP a Neighbor Discovery, TCP, DHCP, DNS, SSH a Telnet
- výpočty: podsiete, masky, IPv6 zápis, číselné sústavy
- Cisco IOS, Linux, Windows a macOS terminály, viac naraz, v paneloch alebo samostatných oknách
- rozhranie pre telefón s vlastnou lištou kláves pre terminál
- topológia, čelné panely zariadení, výmena a prepájanie káblov
- Packet Analyzer nad skutočnými rámcami simulácie
- hodnotenie postupu, správa po vyriešení, štatistiky a kariéra
- sandbox s vlastnými sieťami a poruchami, vrátane homelabu
- knižnica 333 príkazov s krátkymi úlohami
- ukladanie, export a import, zálohy v desktopovej verzii

## Čo ešte nie je

Loop Guard, remote access VPN, viac oblastí OSPF, FTP, e-mail a optické linky sú iba vo výklade alebo chýbajú. SDN controller, Terraform a AI sa iba vysvetľujú. Šifrovanie sa označuje, nepočíta. Všetky zjednodušenia sú v [docs/MODEL.md](docs/MODEL.md), plán v [docs/ROADMAP.md](docs/ROADMAP.md).

## Spustenie

Treba Node 22 alebo novší.

```
npm ci              nainštaluje presné verzie z package-lock.json
npm run dev         vývojový server v prehliadači
npm run desktop     zostaví aplikáciu a otvorí ju v Electrone
npm run dist        inštalátor alebo AppImage pre aktuálny systém, výsledok je v release/
npm run build:single  jeden HTML súbor, ktorý beží aj bez servera
```

Hotové balíky pre Windows a Linux zostavuje workflow `desktop`, sú pri jeho behu v časti Artifacts. Inštalátor nie je podpísaný, Windows preto pri spustení zobrazí upozornenie.

## Testy

```
npm run check       typy a testy engine, incidentov a hodnotenia
npm run e2e         testy v prehliadači, najprv npx playwright install chromium
```

## Dokumentácia

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) ako je to postavené
- [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) čo má aplikácia vedieť
- [docs/COVERAGE.md](docs/COVERAGE.md) čo zo zadania je hotové
- [docs/MODEL.md](docs/MODEL.md) čo je v simulácii zjednodušené
- [AGENTS.md](AGENTS.md) pravidlá pre agentov a vetvy

Projekt nesúvisí so spoločnosťou Cisco.
