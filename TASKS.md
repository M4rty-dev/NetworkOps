# Úlohy

Stavy: `voľná`, `prebieha`, `PR`, `hotová`, `čaká`. Pravidlá pre vetvy sú v [AGENTS.md](AGENTS.md).

## Etapa 1

Vlastník repozitára rozhodol, že celú etapu 1 robí Claude, aj úlohy pôvodne určené pre Codex.

| Id | Úloha | Súbory | Stav |
|---|---|---|---|
| C01 | Engine, IOS a Linux terminál, topológie | `src/engine`, `src/content/topologies.ts` | hotová |
| C02 | Incidenty | `src/content/incidents.ts` | hotová |
| C03 | Hodnotenie riešenia | `src/game/evaluate.ts` | hotová |
| C04 až C07 | Rozhranie | `src/ui` | hotová |
| X01 | Profil a ukladanie | `src/game/store.ts`, `src/game/profile.ts` | hotová |
| X02 | Knižnica príkazov | `src/content/commands.ts` | hotová |
| X04 | Výber incidentov, kariéra | `src/game/adaptive.ts` | hotová |
| X05 | Desktopová verzia | `desktop` | hotová |
| X03 | Kontrola výstupov IOS podľa dokumentácie Cisco | `tests/ios-output.test.ts` | voľná |

## Etapa 2

Engine môže naraz meniť iba jeden agent, preto idú úlohy okolo `src/engine/net.ts` za sebou.

| Id | Úloha | Závisí od | Stav |
|---|---|---|---|
| E01 | TCP a porty: handshake, sockety, `ss` | C01 | hotová |
| E02 | DHCP a DNS, `dig`, `nslookup` | E01 | hotová |
| E03 | IPv6 a NDP, SLAAC | C01 | hotová |
| E04 | Windows stanica a jej terminál | E02 | hotová |
| E05 | Subnetting a číselné sústavy: úlohy s výpočtom | | hotová |
| E06 | Moduly 9 až 17: výklad, úlohy, incidenty, záverečný test | E01 až E05 | hotová |
| E08 | SSH, Telnet, heslá a používatelia | E01 | hotová |
| E09 | Firemný vzhľad a jednoduchšie rozloženie | | hotová |
| E10 | Moduly 1 až 8: výklad, úlohy a záverečný test | | PR |
| E07 | Osnova NetAcad v8 a podrobné pokrytie cieľov | | voľná |

## Etapa 3

| Id | Úloha | Súbory | Stav |
|---|---|---|---|
| F01 | VLAN, trunky, DTP, inter-VLAN routing, L3 switch | `src/engine/l2.ts`, `ios2.ts` | PR |
| F02 | STP, Rapid PVST+, EtherChannel, ochrany portov | `src/engine/l2.ts` | PR |
| F03 | DHCP relay, DHCPv6, HSRP | `services.ts`, `dhcp6.ts`, `fhrp.ts` | PR |
| F04 | WLAN: AP, WLC, RADIUS, webová správa | `wlan.ts`, `wifi.ts`, `gui.ts`, `src/ui/web.tsx` | PR |
| F05 | CCNA 2, moduly 1 až 16: výklad, úlohy, incidenty, príkazy, testy | `src/content` | PR |

## Nálezy

| Dátum | Kto | Súbor | Čo sa deje a ako to zopakovať | Stav |
|---|---|---|---|---|
| 2026-12-26 | Claude | `src/engine/net.ts` | `flow` počíta iba dátové pakety, potvrdenia TCP sa v počítadlách opačného smeru neobjavia | otvorené, týka sa iba `iperf3` |
