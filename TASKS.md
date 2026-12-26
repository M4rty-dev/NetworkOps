# Úlohy

Stavy: `voľná`, `prebieha`, `PR`, `hotová`, `čaká`. Pravidlá pre vetvy sú v [AGENTS.md](AGENTS.md).

## Etapa 1

Vlastník repozitára rozhodol, že celú etapu 1 robí Claude, aj úlohy pôvodne určené pre Codex.

| Id | Úloha | Súbory | Stav |
|---|---|---|---|
| C01 | Engine, IOS a Linux terminál, topológie | `src/engine`, `src/content/topologies.ts` | hotová |
| C02 | Incidenty | `src/content/incidents.ts` | PR |
| C03 | Hodnotenie riešenia | `src/game/evaluate.ts` | PR |
| C04 až C07 | Rozhranie | `src/ui` | PR |
| X01 | Profil a ukladanie | `src/game/store.ts`, `src/game/profile.ts` | PR |
| X02 | Knižnica príkazov | `src/content/commands.ts` | PR |
| X04 | Výber incidentov, kariéra | `src/game/adaptive.ts` | PR |
| X05 | Desktopová verzia | `desktop` | PR |
| X03 | Kontrola výstupov IOS podľa dokumentácie Cisco | `tests/ios-output.test.ts` | voľná |

## Etapa 2

Engine môže naraz meniť iba jeden agent, preto idú úlohy okolo `src/engine/net.ts` za sebou.

| Id | Úloha | Závisí od | Stav |
|---|---|---|---|
| E01 | TCP a porty: handshake, sockety, `ss` | C01 | PR |
| E02 | DHCP a DNS, `dig`, `nslookup` | E01 | PR |
| E03 | IPv6 a NDP, SLAAC | C01 | PR |
| E04 | Windows stanica a jej terminál | E02 | PR |
| E05 | Subnetting a číselné sústavy: úlohy s výpočtom | | PR |
| E06 | Moduly 9 až 17: výklad, úlohy, incidenty, záverečný test | E01 až E05 | PR |
| E08 | SSH, Telnet, heslá a používatelia | E01 | PR |
| E09 | Firemný vzhľad a jednoduchšie rozloženie | | PR |
| E10 | Moduly 1 až 8: výklad, úlohy a záverečný test | | voľná |
| E07 | Osnova NetAcad v8 a podrobné pokrytie cieľov | | voľná |

## Nálezy

| Dátum | Kto | Súbor | Čo sa deje a ako to zopakovať | Stav |
|---|---|---|---|---|
| 2026-12-26 | Claude | `src/engine/net.ts` | `flow` počíta iba dátové pakety, potvrdenia TCP sa v počítadlách opačného smeru neobjavia | otvorené, týka sa iba `iperf3` |
