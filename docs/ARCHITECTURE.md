# Architektúra

TypeScript, React, Vite. Desktop je Electron nad tým istým kódom.

```
src/engine    simulácia siete a terminály, bez Reactu a bez DOM
src/content   dáta: topológie, príčiny, incidenty, príkazy, moduly, pojmy
src/game      hodnotenie, profil, ukladanie, výber incidentov
src/ui        rozhranie
desktop       Electron: okno, menu a zálohy
tests         vitest
e2e           testy v prehliadači a v Electrone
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

Protokoly sú v samostatných triedach nad `Net`:

| Súbor | Obsah |
|---|---|
| `ip6.ts`, `v6.ts` (`net.v6`) | IPv6 adresy, Neighbor Discovery, SLAAC, DAD, smerovanie |
| `tcp.ts` (`net.tcp`) | spojenia, handshake, opakovanie, ukončenie |
| `services.ts` (`net.svc`) | DNS, DHCP vrátane relay, HTTP, SSH a Telnet |
| `l2.ts` (`net.l2`) | VLAN, trunky, DTP, EtherChannel, STP, port security, DHCP snooping, DAI |
| `fhrp.ts` (`net.fhrp`) | HSRP, VRRP a sledované objekty |
| `ospf.ts` (`net.ospf`) | OSPFv2 a OSPFv3: susedstvá, DR a BDR, LSDB, SPF |
| `acl.ts` | čítanie, úprava a vyhodnotenie ACL |
| `nat.ts` (`net.nat`) | preklad adries a tabuľka prekladov |
| `vpn.ts` (`net.vpn`) | GRE, IKE a IPsec |
| `qos.ts` (`net.qos`) | triedy, politiky, fronty, police a shape |
| `mgmt.ts` (`net.mgmt`) | hodiny a NTP, Syslog, SNMP, TFTP |
| `aaa.ts`, `rest.ts` | overenie cez RADIUS a TACACS+, RESTCONF |
| `auto.ts`, `files.ts`, `host.ts` | Ansible, súbory na Linuxe, firewall |
| `dhcp6.ts` (`net.dhcp6`) | DHCPv6 server, klient a relay |
| `wlan.ts` (`net.wlan`) | pripojenie klientov, roaming, rušenie, CAPWAP, 802.1X |

Nastavenie nových funkcií je uložené ako riadky v tvare running-config: `Iface.cfg` pre rozhranie a `Device.misc` pre celé zariadenie. `l2.ts`, `fhrp.ts` a `dhcp6.ts` z nich počítajú správanie, preto uloženie, výpis aj porovnanie konfigurácie fungujú bez ďalšieho kódu.

Router spracuje paket v poradí: vstupný ACL, označenie QoS, IPsec a GRE, NAT z outside, smerovanie, NAT do outside, šifrovanie, výstupný ACL, fronta. Vlastné pakety routera výstupný ACL nekontroluje. Zložené bloky, napríklad ACL alebo `router ospf`, sú jeden riadok v `misc` s časťami oddelenými znakom `|`.

`upgrade()` v `net.ts` doplní chýbajúce polia, aby sa načítali aj siete uložené staršou verziou.

## Terminály

Terminál vyberá `shellFor` v `src/engine/shells.ts` podľa zariadenia. `Ios`, `Linux`, `Windows`, `Mac` a `Gui` majú spoločné rozhranie `Shell` v `src/engine/cli.ts`. `run()` je generátor. Posiela text, stránkovaný výstup, čakanie v simulovanom čase alebo otázku. Rozhranie si čas natiahne na skutočný, testy ho preskočia cez `exec()`.

`Gui` (`gui.ts`) je webová správa AP a WLC. Každé tlačidlo v `src/ui/web.tsx` pošle jeden riadok, napríklad `gui wlan 2 key ...`, takže sa zapíše, vyhodnotí a otestuje rovnako ako príkaz.

Každý príkaz ohlási `Ran` s poľom `cmd`, čo je príkaz bez skratiek. Hodnotenie číta iba toto pole.

Príkaz, ktorý simulátor nepozná, to povie. Výstup sa nikdy nevymýšľa.

## Topológie a incidenty

`TOPO[id](seed)` postaví zdravú sieť. Zariadenia majú úlohy (`users`, `server`, `r`, `sw`), poruchy pracujú s úlohami, nie s názvami. Incident je dvojica šablóna a semienko, takže sa vždy postaví rovnako.

`topologies2.ts` obsahuje siete CCNA 2: VLAN, budova s L3 switchmi, tri routery a Wi-Fi. `topologies3.ts` obsahuje podnikové siete CCNA 3: OSPF medzi mestami, VPN, bankovú pobočku, centrálu, dátové centrum, školu, areál a hybridný cloud. `setup.ts` pridáva k hotovej topológii IPv6, DNS, DHCP, SSH alebo Windows stanicu. Pôvodné topológie sa nemenia, preto staré tickety zostávajú rovnaké, čo stráži `tests/compat.test.ts`.

## Moduly

| Súbor | Obsah |
|---|---|
| `lessons.ts`, `lessons1.ts` až `lessons3.ts` | výklad a otázky, prvá možnosť je správna, poradie sa mieša pri zobrazení |
| `labs.ts`, `labs1.ts` až `labs3.ts` | praktické úlohy a skúšky, siete úloh CCNA 3 sú v `labnets.ts`: príprava siete, kontroly stavu a vzorový postup |
| `modules.ts` | ktoré incidenty a príkazy patria k modulu |
| `curriculum.ts` | moduly v7, osnova v8 ako odkazy na moduly v7, ciele skúšok; počty v tabuľke pokrytia ráta `coverOf` z obsahu |
| `drill.ts` | výpočty s náhodnými číslami |
| `src/game/study.ts` | zostavenie testu, hodnotenie, zápis do profilu |

Úloha beží vo vlastnej sieti, incident ani sandbox nemení. Test spustí vzorový postup každej úlohy cez terminál a overí, že na začiatku splnená nie je a na konci je. `lessoncmd.test.ts` spustí každý príkaz z ukážok vo výklade.

## Spoločné typy

`src/game/types.ts` opisuje profil, ticket, výsledok, položka príkazu a rozhranie desktopu.

Nový incident je jeden záznam v `TEMPLATES`: topológie, príčina, náročnosť, potrebné vedomosti, texty, nápovedy a funkcia, ktorá sieť pokazí. K poruche patrí `gone` (je preč?) a `fix` (postup opravy). Test postaví každú šablónu z viacerých semienok, overí, že niečo naozaj prestalo fungovať, a opraví ju iba príkazmi cez terminál.

## Hodnotenie

`evaluate` beží na kópii siete. Rozhoduje, či je porucha preč a či prešli všetky kontroly, nie ktorým príkazom sa to podarilo. Vhodné príkazy sú v `causes.ts` ako `evidence`, stačí ktorýkoľvek z nich.

## Rozhranie

- `Session` (`src/ui/session.ts`) drží živú sieť, terminály, zachytávanie a záznam postupu. Posúva simulovaný čas podľa skutočného, čakajúce príkazy zobudí presne v čase udalosti.
- `Term` (`src/ui/term.ts`) je editor riadku nad xterm.js. Vlastní svoj DOM prvok, preto prežije presun panela aj oddelenie do okna.
- `app` (`src/ui/app.ts`) spája profil, incident a sandbox a každých 5 sekúnd ukladá.
- V režimoch Independent a Assessment topológia neukazuje stav liniek, iba dokumentáciu.

- Telefón: `src/ui/mobile.ts` dá stránke triedu `narrow` do šírky 800 px alebo naležato. Namiesto panelov dockview sa ukáže vždy jedna časť na celú obrazovku a hlavné sekcie sú v lište dole. `PhoneTerm` je ten istý `Term`, iba sa doň píše cez bežné pole a lištu s Tab, otáznikom a šípkami, lebo klávesnice telefónov ich nemajú. Keď sa klávesnica vysunie, lišty sa skryjú.

## Desktop

Rozhranie beží v sandboxe bez prístupu k Node a cez vlastný protokol `app://`. Preload mu dá iba uloženie, zoznam a načítanie zálohy. Hlavný proces overuje pôvod volania aj názov súboru. Simulácia sa hlavného procesu nedotýka.
