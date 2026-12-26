# Zjednodušenia simulácie

Aby bolo jasné, čomu veriť.

| Oblasť | Ako je to tu | V skutočnosti |
|---|---|---|
| Priepustnosť | výpočet zo straty a rýchlosti liniek (Mathisov vzorec) | TCP posiela segmenty a prispôsobuje okno |
| Duplex mismatch | strata rastie s veľkosťou rámca | závisí od zaťaženia oboch smerov |
| STP | nie je, topológie sú bez slučiek | port čaká na forwarding |
| Prvý ping z routera | stratí sa, kým nie je ARP | rovnako |
| Linux adresy a cesty | zmeny cez `ip` platia do reštartu | rovnako, trvalé sú v netplan alebo NetworkManager |
| Smerovacie cesty na Linuxe | vrátia sa po `ip link set up` | jadro ich pri `down` zmaže, vráti ich správca siete |
| NAT | nie je, poskytovateľ má cesty späť do LAN | privátne adresy sa na internet neposielajú |
| Verzie IOS | iba príkazy v `src/engine/ios.ts` | plný IOS a IOS XE |
| `iperf3` | server beží na každom Linuxe | treba ho spustiť cez `iperf3 -s` |
