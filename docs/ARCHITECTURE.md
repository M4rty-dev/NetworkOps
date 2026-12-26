# Architektúra

TypeScript, React, Vite. Desktop bude Electron nad tým istým kódom.

```
src/engine    simulácia siete a terminály, bez Reactu a bez DOM
src/content   dáta: topológie, príčiny, moduly, neskôr incidenty a príkazy
src/game      hodnotenie, profil, ukladanie, výber incidentov
src/ui        rozhranie (zatiaľ neexistuje)
desktop       Electron (zatiaľ neexistuje)
tests         vitest
```

Závislosti idú jedným smerom: `ui` → `game` → `content` → `engine`. Engine nevie, že existujú incidenty.

## Engine

`Net` v `src/engine/net.ts` drží celý stav v `net.s`. Je to čistý JSON, dá sa uložiť aj naklonovať. Čas je simulovaný, udalosti sú zoradené vo fronte a náhoda ide z uloženého semienka, takže rovnaký začiatok dá vždy rovnaký priebeh.

| Metóda | Na čo je |
|---|---|
| `advance(ms)`, `until(fn, max)` | posun simulovaného času |
| `link(dev, iface)` | stav linky, rýchlosť, duplex, dôvod výpadku |
| `rib(dev)`, `lookup(dev, ip)` | smerovacia tabuľka a longest prefix match |
| `echo`, `reach` | ping bez výpisu |
| `flow` | odhad priepustnosti TCP |
| `refresh()` | zavolať po každej zmene konfigurácie alebo kábla |
| `onCapture`, `onLog`, `onChange` | odber rámcov, hlásení a zmien |
| `clone()` | kópia na kontrolu riešenia bez vplyvu na hráča |

## Terminály

`Ios` a `Linux` majú spoločné rozhranie `Shell` v `src/engine/cli.ts`. `run()` je generátor. Posiela text, stránkovaný výstup, čakanie v simulovanom čase alebo otázku. Rozhranie si čas natiahne na skutočný, testy ho preskočia cez `exec()`.

Každý príkaz ohlási `Ran` s poľom `cmd`, čo je príkaz bez skratiek. Hodnotenie číta iba toto pole.

Príkaz, ktorý simulátor nepozná, to povie. Výstup sa nikdy nevymýšľa.

## Topológie a incidenty

`TOPO[id](seed)` postaví zdravú sieť. Zariadenia majú úlohy (`users`, `server`, `r`, `sw`), poruchy pracujú s úlohami, nie s názvami. Incident bude dvojica šablóna a semienko, takže sa vždy postaví rovnako.

## Spoločné typy

`src/game/types.ts` je dohoda medzi vetvami: profil, ticket, výsledok, položka príkazu a rozhranie desktopu.
