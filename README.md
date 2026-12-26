# networkops

Simulátor na precvičovanie sieťových porúch k CCNA. Sieť sa počíta v prehliadači: každý výstup príkazu vychádza zo skutočného stavu simulovaných zariadení, nie z pripravených textov.

Hotové sú všetky moduly CCNA 1 a CCNA 2. CCNA 3 ešte nie. Čo presne je a čo nie je hotové, je v [docs/COVERAGE.md](docs/COVERAGE.md).

## Čo funguje

- 96 druhov incidentov s náhodnými adresami, názvami, portmi a topológiou
- 33 modulov CCNA 1 a CCNA 2: výklad, 66 praktických úloh, 33 praktických skúšok, 422 otázok a prehľad vedomostí
- switching: VLAN, trunky, DTP, inter-VLAN routing, PVST+ a Rapid PVST+, EtherChannel
- DHCP relay, SLAAC a DHCPv6, HSRP, statické cesty IPv4 a IPv6 so zálohou
- port security, DHCP snooping, Dynamic ARP Inspection, BPDU Guard
- Wi-Fi: samostatné AP, WLC s webovou správou, roaming, kanály, WPA2 a RADIUS
- IPv4 aj IPv6, ARP a Neighbor Discovery, TCP, DHCP, DNS, SSH a Telnet
- výpočty: podsiete, masky, IPv6 zápis, číselné sústavy
- Cisco IOS, Linux a Windows terminály, viac naraz, v paneloch alebo samostatných oknách
- topológia, čelné panely zariadení, výmena a prepájanie káblov
- Packet Analyzer nad skutočnými rámcami simulácie
- hodnotenie postupu, správa po vyriešení, štatistiky a kariéra
- sandbox s vlastnými sieťami a poruchami, vrátane homelabu
- knižnica príkazov s krátkymi úlohami, moduly CCNA 1 až 3
- ukladanie, export a import, zálohy v desktopovej verzii

## Čo ešte nie je

Obsah k CCNA 3, ACL, NAT, OSPF, VPN, QoS a automatizácia. Plán je v [docs/ROADMAP.md](docs/ROADMAP.md).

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
