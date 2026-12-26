# Pravidlá pre agentov

Na projekte pracujú naraz dvaja agenti: **Claude** a **Codex**. Vlastník repozitára rozhoduje o zlučovaní. Tento súbor platí pre oboch.

Pred prácou si prečítaj TASKS.md, docs/ARCHITECTURE.md a docs/REQUIREMENTS.md.

## Príkazy

```
npm ci            presné závislosti z package-lock.json
npm run check     typy a testy, musí prejsť pred každým push
npm run test:watch
```

## Kto čo vlastní

| Cesta | Vlastník |
|---|---|
| `src/engine/**`, `src/content/topologies.ts`, `src/content/causes.ts`, `src/content/incidents*.ts` | Claude |
| `src/game/evaluate.ts`, `src/ui/**`, `index.html`, `vite.config.ts` | Claude |
| `src/game/store.ts`, `src/game/profile.ts`, `src/game/adaptive.ts` | Codex |
| `src/content/commands*.ts`, `desktop/**`, `tests/ios-output.test.ts` | Codex |
| `src/content/curriculum.ts` | Codex, stav pokrytia mení aj Claude spolu s funkciou |
| `src/game/types.ts`, `package.json`, `package-lock.json`, `tsconfig.json`, `.github/**`, `AGENTS.md` | spoločné |

- Cudzí súbor nemeň. Keď v ňom nájdeš chybu, zapíš ju do TASKS.md do časti Nálezy s postupom, ako ju zopakovať.
- Spoločný súbor meň v samostatnom malom PR, ktoré nerobí nič iné. Druhý agent si ho potom stiahne z `main`.
- Nový test patrí tomu, kto vlastní testovaný súbor, a volá sa podľa neho.

## Vetvy

- `main` musí vždy prejsť cez `npm run check`. Nikto doň nepushuje priamo, iba cez PR.
- Jedna úloha z TASKS.md je jedna vetva a jedno PR.
- Názov: `claude/<id>-<krátky-názov>` alebo `codex/<id>-<krátky-názov>`, napríklad `codex/x01-store`.
- Do vetvy druhého agenta nepushuj.

Začiatok úlohy:

```
git fetch origin
git switch -c codex/x01-store origin/main
```

Pred PR:

```
git fetch origin
git rebase origin/main
npm run check
git push -u origin codex/x01-store
```

- Po rebase už pushnutej vetvy použi `git push --force-with-lease`, iba na vlastnej vetve. Na `main` sa force push nepoužíva nikdy.
- Konflikt v cudzom súbore vyrieš v prospech verzie z `main`.
- Konflikt v `package-lock.json` nerieš ručne: vezmi verziu z `main` a spusti `npm install`.
- PR zlučuje vlastník repozitára. Agent si vlastné PR nezlučuje.

Keď obaja pracujú na jednom počítači, každý má vlastný priečinok:

```
git worktree add ../networkops-codex -b codex/x01-store origin/main
```

## Commity

Krátko, po anglicky, malými písmenami, čo sa zmenilo: `add profile migrations`. Jeden commit je jedna ucelená zmena.

## Pravidlá kódu

- `src/engine` nesmie importovať React, DOM ani nič z `game`, `content` a `ui`.
- Engine je deterministický: žiadne `Math.random()`, `Date.now()` ani `setTimeout`. Náhoda ide cez `net.rnd()` alebo `Rng`.
- Po zmene konfigurácie zavolaj `net.refresh()`.
- Výstup príkazu sa počíta zo stavu. Neznámy príkaz to povie, nevymýšľa.
- Ukladá sa iba čistý JSON.
- Texty pre hráča sú po slovensky, príkazy a výstupy po anglicky. Bez emoji.
- Novú závislosť pridaj iba vtedy, keď to bez nej naozaj nejde.
- Novú funkciu sprevádza test, ktorý bez nej padne.
- Terminál ani desktop nesmú spustiť príkaz na skutočnom systéme.
- Repozitár je verejný. Nepatria sem heslá, tokeny ani osobné údaje.

## Kedy je úloha hotová

1. Splnené kritériá v TASKS.md.
2. `npm run check` prešiel.
3. README a dokumentácia hovoria pravdu o tom, čo funguje.
4. PR popisuje, čo sa zmenilo, ako sa to overilo a čo overené nie je.
5. V tom istom PR je v TASKS.md zmenený stav, iba vo vlastnom riadku.
