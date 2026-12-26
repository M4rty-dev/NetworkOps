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
| VTP, MST, Loop Guard | nie sú; jednosmerná porucha linky sa nesimuluje | |
| HSRP a VRRP | verzie 1 a 2, VRRPv2, sledovanie rozhrania a cesty; bez overenia heslom | aj overenie a VRRPv3 |
| DHCP snooping, DAI, IP Source Guard | trust, limit, tabuľka z DHCP; bez option 82 a ARP ACL | |
| Wi-Fi signál | iba vzdialenosť a pásmo, v sandboxe podľa polohy na ploche | steny, odrazy, výkon a antény |
| Wi-Fi rušenie | prekrytie kanálov zníži rýchlosť a pridá stratu | závisí od vyťaženia oboch AP |
| Roaming | klient prejde na silnejšie AP hneď, 802.1X sa neopakuje | klient rozhoduje sám a overuje sa znova |
| WLC a AP | webová správa je vlastná a zjednodušená, HTTPS spojenie na ňu sa nesimuluje; adresa WLC sa zadáva ručne | rozhranie Cisco, DHCP option 43, DNS |
| CAPWAP | rámec klienta je v tuneli, réžia sa do veľkosti nepočíta, DTLS nie je | |
| RADIUS | meno a heslo v jednej výmene, zlý kľúč server zahodí | EAP má viac krokov a certifikáty |
| Prvý ping z routera | stratí sa, kým nie je ARP | rovnako |
| Linux adresy a cesty | zmeny cez `ip` platia do reštartu | rovnako, trvalé sú v netplan alebo NetworkManager |
| Smerovacie cesty na Linuxe | vrátia sa po `ip link set up` | jadro ich pri `down` zmaže, vráti ich správca siete |
| Domáca a staršie siete | poskytovateľ má v topológiách z CCNA 1 a 2 cesty späť do LAN, NAT v nich nie je | privátne adresy sa na internet neposielajú |
| Verzie IOS | iba príkazy v `ios.ts`, `ios2.ts` a `ios3.ts`; obraz systému mení iba číslo verzie | plný IOS a IOS XE |
| `iperf3` | server beží na každom Linuxe | treba ho spustiť cez `iperf3 -s` |
| IPv6 Interface ID | vždy EUI-64 | Linux a Windows bežne používajú náhodnú adresu |
| Neighbor cache | zjednodušené časovače | stavy sa menia podľa RFC 4861 |
| Fragmentácia v IPv6 | veľký paket dostane Packet Too Big, odosielateľ ho nerozdelí | odosielateľ vie paket rozdeliť |
| TCP | handshake, dáta, opakovanie a ukončenie, okno sa nemení; zahltenie počíta iba výpočet priepustnosti | okno a riadenie zahltenia |
| HTTP a DNS | iba potrebné časti, bez HTTPS a DNSSEC | plné protokoly |
| DHCP | bez kontroly konfliktu pingom | IOS adresu pred pridelením vyskúša |
| `exec-timeout` | dá sa nastaviť a vypísať, reláciu neukončí | po čase ju odhlási |
| SSH | overí meno, heslo, kľúč a verziu, obsah sa nešifruje, analyzátor ukáže iba dĺžku | šifrované spojenie |
| Windows | iba sieťové príkazy z `src/engine/windows.ts` | celý systém |

## Technológie z CCNA 3

| Oblasť | Ako je to tu | V skutočnosti |
|---|---|---|
| OSPF | jeden proces a jedna oblasť na router, susedstvá, DR a BDR, LSDB a SPF sú z paketov; bez overovania susedov, virtual link a sumarizácie | viac oblastí a typov LSA |
| OSPF, starnutie LSA | LSA sa neobnovujú každých 30 minút, zrušená sa pamätá minútu | MaxAge a obnovovanie |
| OSPFv3 | prefixy sú priamo v Router LSA, výpis databázy preto nemá Link a Intra-Area Prefix LSA | samostatné LSA typu 8 a 9 |
| Equal-cost cesty | paket vyberie cestu podľa zdroja a cieľa | rovnako pri CEF, výpočet je iný |
| ACL | standard, extended a IPv6, číslované aj pomenované; bez časových rozsahov, object-group a reflexive ACL | |
| NAT | statický, dynamický, PAT a presmerovanie portu pre IPv4; bez NAT64 a bez úprav obsahu protokolov | ALG pre FTP, SIP a ďalšie |
| GRE | bez keepalive, tunel je hore, kým existuje zdroj a cesta | keepalive sa dá zapnúť |
| IPsec | IKEv1 so spoločným kľúčom, crypto map alebo tunnel protection; pakety sa označia ako ESP a analyzátor obsah neukáže, šifra sa však nepočíta | skutočné šifrovanie, IKEv2, certifikáty |
| Životnosť SA | nevyprší, tunel zostáva dohodnutý, kým sa nezmení konfigurácia alebo nevypadne | obnova pred koncom životnosti |
| QoS | fronty bežia iba na rozhraní s politikou alebo na linke 10 Mb/s; `fair-queue` dáva prednosť toku, ktorý odoslal najmenej; WRED nie je | hardvérové fronty na každom rozhraní |
| Hlas | meranie cez `iperf3 -u` so značkou EF, hovor sa neprehráva | RTP a signalizácia SIP |
| NTP | hodiny sa posunú naraz po prvej odpovedi | postupné dolaďovanie |
| Syslog a SNMP | server ukladá správy do súboru, MIB má iba základné hodnoty systému a rozhraní | úplná MIB |
| SNMPv3 | meno a heslá sa overia, šifrovanie sa iba označí | SHA a AES |
| TFTP, SCP, SFTP | súbor ide v jednej správe, veľkosť obrazu sa neprejaví na čase | bloky po 512 bajtoch, kopírovanie trvá minúty |
| AAA | prihlásenie a pridelenie úrovne; bez accounting a povoľovania jednotlivých príkazov | |
| HTTPS a RESTCONF | spojenie je na porte 443, obsah sa nešifruje, analyzátor ho skryje; modely ietf-interfaces a časť Cisco native | TLS a všetky YANG modely |
| Ansible | vlastný interpret časti YAML; moduly `ios_config`, `ios_command`, `ios_facts`, `ping`, `debug`, `assert`; bez rolí, šablón Jinja2 a Vault | celý Ansible |
| Linux súbory | domovský priečinok, `/srv/tftp` a niekoľko záznamov; `grep`, `sed`, `jq` a `diff` vedia iba bežné voľby | celý systém súborov |
| Firewall na Linuxe | iba `ufw` s pravidlami podľa zdroja a portu | nftables |
| Kontajnery a VM | kontajner obsadí port a odpovedá ako webový server, virtuálny switch je samostatné zariadenie | izolované siete a obrazy |
| VRF | oddelené smerovacie tabuľky pre IPv4 a statické cesty; bez OSPF vo VRF | VRF-aware protokoly |
| PoE | L3 switch napája AP a má celkový výkon 390 W; telefóny a kamery výkon neodoberajú | trieda podľa zariadenia |
| WAN | linka je Ethernet s obmedzenou rýchlosťou; MPLS, SD-WAN a LTE sú iba vo výklade | |
| SDN, Terraform, AI | iba výklad, otázky a kontrola chybného návrhu; v aplikácii nebeží controller ani jazykový model | |
| macOS | iba sieťové príkazy z `src/engine/mac.ts`, karta `en0` | celý systém |
