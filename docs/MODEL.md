# Zjednodušenia simulácie

Aby bolo jasné, čomu veriť.

| Oblasť | Ako je to tu | V skutočnosti |
|---|---|---|
| Priepustnosť | výpočet zo straty a rýchlosti liniek (Mathisov vzorec) | TCP posiela segmenty a prispôsobuje okno |
| Duplex mismatch | strata rastie s veľkosťou rámca | závisí od zaťaženia oboch smerov |
| STP | výsledný strom sa počíta z celej siete, časy prechodov sú podľa verzie; BPDU sú viditeľné v analyzátore, ale strom nevytvárajú | switche si ho dohodnú výmenou BPDU |
| Zmena topológie STP | MAC tabuľky sa vymažú naraz | postupne podľa TC správ |
| Slučka bez STP | broadcast storm zahodí väčšinu prevádzky a hlási MAC flapping, rámce sa donekonečna nemnožia | linky a CPU sú úplne zahltené |
| Rozdielna native VLAN | dotknuté VLAN sa na trunku zablokujú | rovnako pri PVST+, bez neho prevádzka prejde do inej VLAN |
| VTP, MST, L3 EtherChannel | nie sú | |
| HSRP | verzia 1 a 2, bez sledovania rozhrania (track) a bez overenia heslom | `standby track` zníži prioritu pri výpadku uplinku |
| DHCP snooping a DAI | trust, limit, tabuľka z DHCP; bez option 82, ARP ACL a IP Source Guard | |
| Wi-Fi signál | iba vzdialenosť a pásmo, v sandboxe podľa polohy na ploche | steny, odrazy, výkon a antény |
| Wi-Fi rušenie | prekrytie kanálov zníži rýchlosť a pridá stratu | závisí od vyťaženia oboch AP |
| Roaming | klient prejde na silnejšie AP hneď, 802.1X sa neopakuje | klient rozhoduje sám a overuje sa znova |
| WLC a AP | webová správa je vlastná a zjednodušená, HTTPS spojenie na ňu sa nesimuluje; adresa WLC sa zadáva ručne | rozhranie Cisco, DHCP option 43, DNS |
| CAPWAP | rámec klienta je v tuneli, réžia sa do veľkosti nepočíta, DTLS nie je | |
| RADIUS | meno a heslo v jednej výmene, zlý kľúč server zahodí | EAP má viac krokov a certifikáty |
| Prvý ping z routera | stratí sa, kým nie je ARP | rovnako |
| Linux adresy a cesty | zmeny cez `ip` platia do reštartu | rovnako, trvalé sú v netplan alebo NetworkManager |
| Smerovacie cesty na Linuxe | vrátia sa po `ip link set up` | jadro ich pri `down` zmaže, vráti ich správca siete |
| NAT | nie je, poskytovateľ má cesty späť do LAN | privátne adresy sa na internet neposielajú |
| Verzie IOS | iba príkazy v `src/engine/ios.ts` a `ios2.ts` | plný IOS a IOS XE |
| `iperf3` | server beží na každom Linuxe | treba ho spustiť cez `iperf3 -s` |
| IPv6 Interface ID | vždy EUI-64 | Linux a Windows bežne používajú náhodnú adresu |
| Neighbor cache | zjednodušené časovače | stavy sa menia podľa RFC 4861 |
| Fragmentácia v IPv6 | veľký paket dostane Packet Too Big, odosielateľ ho nerozdelí | odosielateľ vie paket rozdeliť |
| TCP | handshake, dáta, opakovanie a ukončenie, okno sa nemení | okno a riadenie zahltenia |
| HTTP a DNS | iba potrebné časti, bez HTTPS a DNSSEC | plné protokoly |
| DHCP | bez kontroly konfliktu pingom | IOS adresu pred pridelením vyskúša |
| `exec-timeout` | dá sa nastaviť a vypísať, reláciu neukončí | po čase ju odhlási |
| SSH | overí meno, heslo, kľúč a verziu, obsah sa nešifruje, analyzátor ukáže iba dĺžku | šifrované spojenie |
| Windows | iba sieťové príkazy z `src/engine/windows.ts` | celý systém |
