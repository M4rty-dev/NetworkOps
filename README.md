# networkops

Simulátor na precvičovanie sieťových porúch k CCNA. Sieť sa počíta v prehliadači: každý výstup príkazu vychádza zo skutočného stavu simulovaných zariadení, nie z pripravených textov.

Projekt je rozpracovaný. **Zatiaľ sa nedá spustiť ako aplikácia**, hotové je jadro a testy.

## Čo funguje

- engine: káble, stav rozhraní, rýchlosť a duplex, chybové počítadlá, MAC tabuľka, ARP, IPv4, statické smerovanie, longest prefix match, TTL, ICMP, MTU a fragmentácia
- Cisco IOS CLI: režimy, skratky, pomoc cez `?`, Tab, running-config a startup-config, reload
- Linux shell: `ip`, `ping`, `traceroute`, `ethtool`, `iperf3`, `tcpdump`
- štyri topológie s náhodnými adresami a portmi, vrátane homelabu
- zoznam 18 príčin porúch, moduly CCNA 1 až 3 a prehľad cieľov skúšky

## Čo ešte nie je

- rozhranie, incidenty, hodnotenie, ukladanie progresu, desktopová verzia
- IPv6, DHCP, DNS, VLAN, STP, EtherChannel, ACL, NAT, OSPF

Presný stav je v [TASKS.md](TASKS.md), plán v [docs/ROADMAP.md](docs/ROADMAP.md).

## Spustenie testov

```
npm ci
npm run check
```

`npm ci` nainštaluje presné verzie z package-lock.json. `npm run check` skontroluje typy a spustí testy. Treba Node 22 alebo novší.

## Dokumentácia

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) ako je to postavené
- [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) čo má aplikácia vedieť
- [docs/MODEL.md](docs/MODEL.md) čo je v simulácii zjednodušené
- [AGENTS.md](AGENTS.md) pravidlá pre agentov a vetvy

Projekt nesúvisí so spoločnosťou Cisco.
