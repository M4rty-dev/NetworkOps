# Úlohy

Stavy: `voľná`, `prebieha`, `PR`, `hotová`, `čaká`. Každý mení iba svoj riadok. Pravidlá pre vetvy sú v [AGENTS.md](AGENTS.md).

## Etapa 1

| Id | Úloha | Kto | Vetva | Závisí od | Stav |
|---|---|---|---|---|---|
| C01 | Engine, IOS a Linux terminál, topológie | Claude | main | | hotová |
| C02 | Incidenty, najmenej 20 šablón | Claude | `claude/c02-incidents` | C01 | voľná |
| C03 | Hodnotenie riešenia | Claude | `claude/c03-evaluate` | C02 | čaká |
| C04 | Kostra rozhrania a dizajn systém | Claude | `claude/c04-shell` | C01 | voľná |
| C05 | Terminal Workspace | Claude | `claude/c05-terminals` | C04 | čaká |
| C06 | Topológia, inventár, Packet Analyzer | Claude | `claude/c06-topology` | C04 | čaká |
| C07 | Obrazovky incidentov, tréningu, štatistík a nastavení | Claude | `claude/c07-screens` | C03, C04, X01 | čaká |
| X01 | Profil a ukladanie | Codex | `codex/x01-store` | C01 | voľná |
| X02 | Knižnica príkazov | Codex | `codex/x02-commands` | C01 | voľná |
| X03 | Kontrola výstupov IOS | Codex | `codex/x03-ios-output` | C01 | voľná |
| X04 | Výber incidentov podľa vedomostí | Codex | `codex/x04-adaptive` | X01 | čaká |
| X05 | Desktopová verzia | Codex | `codex/x05-desktop` | C04 | čaká |

Úlohy C02, C04, X01, X02 a X03 sa dajú robiť naraz, nedotýkajú sa rovnakých súborov.

## Zadania pre Claude

**C02 Incidenty.** `src/content/incidents.ts`, `tests/incidents.test.ts`.
- šablóna: topológia, porucha, text ticketu bez príčiny, potrebné vedomosti, nápovedy, postup opravy
- každá príčina z `causes.ts` má aspoň jednu šablónu
- test postaví každú šablónu z 25 semienok, overí, že porucha niečo naozaj pokazí, a že postup opravy cez terminál sieť vráti do poriadku

**C03 Hodnotenie.** `src/game/evaluate.ts`, výstup je `Result` z `src/game/types.ts`.
- kontrola na `net.clone()`, nie na sieti hráča
- iný správny postup nestráca body, čo dokazuje test s dvoma rôznymi riešeniami

**C04 až C07 Rozhranie.** `src/ui`. Podľa docs/REQUIREMENTS.md. Každá obrazovka skontrolovaná na 1920 × 1080 a 2560 × 1440.

## Zadania pre Codex

**X01 Profil a ukladanie.** `src/game/store.ts`, `src/game/profile.ts`, `tests/store.test.ts`.
- typ `Profile` z `src/game/types.ts`, východiskové hodnoty z `DEFAULT_MODULES` a `DEFAULT_SKILLS`
- ukladanie cez malé rozhranie `{ read, write }`, aby sa dalo nahradiť v testoch; v prehliadači `localStorage` s ošetrenou chybou
- číslo verzie a migrácie, poškodené dáta sa nezahodia, uložia sa bokom
- export a import JSON s kontrolou tvaru, zlý súbor nezmení existujúci profil
- test: rozpracovaný incident vrátane `net` prežije uložiť a načítať

**X02 Knižnica príkazov.** `src/content/commands.ts`, `tests/commands.test.ts`.
- `CommandDoc` pre každý príkaz, ktorý podporujú `ios.ts` a `linux.ts`
- presná syntax, účel, každý argument, režim, vysvetlenie častí výstupu a kedy sa príkaz hodí
- test spustí každý `example` na topológii `home` a overí, že neskončí chybou; ukážkový výstup sa neprepisuje do textu, berie sa zo simulátora

**X03 Kontrola výstupov IOS.** Iba `tests/ios-output.test.ts`.
- porovnanie tvaru výstupov `show` s dokumentáciou Cisco, v komentári odkaz na zdroj
- chyby v engine neopravovať, zapísať do Nálezov

**X04 Výber incidentov.** `src/game/adaptive.ts`, `tests/adaptive.test.ts`.
- čisté funkcie: čo je odomknuté, čo je výukové, čo odporučiť podľa slabých miest z `history`
- vedomosť platí, keď je zvládnutá sama alebo cez niektorý z jej modulov
- moduly CCNA 2 sa dajú označiť bez dokončenia CCNA 1

**X05 Desktop.** `desktop/`.
- Electron, `contextIsolation` a `sandbox` zapnuté, `nodeIntegration` vypnuté, vlastný protokol namiesto `file://`
- preload sprístupní iba `DesktopApi`
- inštalátor pre Windows a AppImage, stav okna, fullscreen, zálohy profilu

## Nálezy

| Dátum | Kto | Súbor | Čo sa deje a ako to zopakovať | Stav |
|---|---|---|---|---|

## Neskôr

Etapy 2 až 4 sú v docs/ROADMAP.md. Rozdelia sa po dokončení etapy 1, lebo väčšina zasahuje do `src/engine/net.ts`, ktorý môže meniť iba jeden agent naraz.
