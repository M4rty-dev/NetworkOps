# networkops

Simulátor na precvičovanie sieťových porúch k CCNA. Sieť sa počíta v prehliadači: každý výstup príkazu vychádza zo skutočného stavu simulovaných zariadení, nie z pripravených textov.

Hotová je etapa 1 a moduly 9 až 17 z CCNA 1. VLAN a pokročilé technológie ešte nie sú. Čo presne je a čo nie je hotové, je v [docs/COVERAGE.md](docs/COVERAGE.md).

## Čo funguje

- 56 druhov incidentov s náhodnými adresami, názvami, portmi a topológiou
- moduly 9 až 17 z CCNA 1: výklad, 18 praktických úloh, 9 praktických skúšok, 110 otázok a prehľad vedomostí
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

Výklad a testy k modulom 1 až 8 a k CCNA 2 a 3, VLAN, STP, EtherChannel, WLAN, ACL, NAT, OSPF, DHCPv6 a DHCP relay. Plán je v [docs/ROADMAP.md](docs/ROADMAP.md).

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
