/** Krátke vysvetlenia pojmov. Hľadá v nich Training Mode aj Command Academy. */
export interface Term { id: string; name: string; text: string; skills: string[]; ask?: { q: string; a: string } }
const t = (name: string, text: string, skills: string, q?: string, a?: string): Term => ({ id: name.toLowerCase().replace(/\W+/g, '-'), name, text, skills: skills.split(' '), ask: q ? { q, a: a! } : undefined })
export const TERMS: Term[] = [
  t('MAC address', '48-bitová adresa sieťovej karty. Platí iba v jednej LAN, router ju pri každom preposlaní prepíše.', 'ethernet switching', 'Akú cieľovú MAC má rámec, keď posielaš paket do inej siete?', 'MAC adresu default gateway. IP adresa cieľa zostáva pôvodná.'),
  t('MAC address table', 'Tabuľka switcha: ktorá MAC je za ktorým portom. Plní sa zo zdrojových adries prijatých rámcov, záznam vyprší po 300 sekundách.', 'switching', 'Čo spraví switch s rámcom, ktorého cieľovú MAC nepozná?', 'Pošle ho na všetky porty okrem toho, z ktorého prišiel. Volá sa to unknown unicast flooding.'),
  t('Broadcast', 'Rámec s cieľom ff:ff:ff:ff:ff:ff. Dostane ho každé zariadenie v LAN, router ho ďalej nepustí.', 'ethernet switching'),
  t('ARP', 'Zistí MAC adresu k IPv4 adrese v tej istej sieti. Request ide ako broadcast, Reply sa vracia ako unicast.', 'arp', 'Pýta sa stanica cez ARP na server v inej sieti?', 'Nie. Pýta sa na svoju default gateway, lebo tej posiela rámec.'),
  t('ARP cache', 'Zapamätané dvojice IP a MAC. Zlý alebo statický záznam posiela rámce nesprávnemu zariadeniu, aj keď je IP adresa správna.', 'arp'),
  t('Default gateway', 'Router vo vlastnej sieti, ktorému zariadenie posiela všetko mimo svojej siete.', 'gateway', 'Ako vyzerá porucha bez default gateway?', 'Ping vo vlastnej LAN funguje, do iných sietí nie. Linux hlási Network is unreachable.'),
  t('Subnet mask', 'Hovorí, ktorá časť adresy je sieť. Podľa nej zariadenie rozhodne, či je cieľ lokálny, alebo za gateway.', 'subnet ipv4', 'Prečo zlá maska pokazí iba časť spojení?', 'Lebo mení iba to, ktoré ciele považuje zariadenie za lokálne.'),
  t('TTL', 'Číslo v IPv4 hlavičke, ktoré každý router zníži o 1. Pri nule router paket zahodí a pošle Time Exceeded. Switch ho nemení.', 'icmp', 'Prečo má odpoveď zo servera za jedným routerom ttl=63?', 'Linux začína na 64 a jeden router uberie 1.'),
  t('ICMP Echo', 'Žiadosť a odpoveď, ktoré používa ping. Úspech dokazuje cestu tam aj späť.', 'icmp', 'Ping neprejde. Znamená to, že paket nedorazil?', 'Nie nutne. Môže chýbať iba cesta späť, over to cez tcpdump na cieli.'),
  t('Traceroute', 'Posiela pakety s TTL 1, 2, 3 a podľa odpovedí Time Exceeded zistí routery na ceste.', 'icmp routing'),
  t('Destination Host Unreachable', 'Nikto neodpovedal na ARP pre cieľ. Ak hlásenie posiela vlastná adresa, problém je v tvojej LAN.', 'icmp arp'),
  t('MTU', 'Najväčší IP paket, ktorý rozhranie pošle naraz, zvyčajne 1500 bajtov. Malé pakety prejdú aj pri nesúlade, veľké nie.', 'mtu', 'Ako otestuješ MTU 1500 z Linuxu?', 'ping -M do -s 1472, lebo 1472 + 8 ICMP + 20 IP = 1500.'),
  t('Fragmentation', 'Router rozdelí priveľký paket na časti, ak nemá nastavený bit DF. S DF ho zahodí a pošle Fragmentation Needed.', 'mtu'),
  t('Longest Prefix Match', 'Z viacerých zhodných ciest router vyberie tú s najdlhším prefixom. Cesta /32 preto vyhrá nad /24 aj nad default route.', 'lpm routing', 'Vyhrá statická /28 alebo connected /24?', '/28, lebo dĺžka prefixu sa porovnáva skôr než administrative distance.'),
  t('Administrative distance', 'Dôveryhodnosť zdroja cesty pri rovnakom prefixe. Connected má 0, static 1.', 'routing'),
  t('Static route', 'Ručne zadaná cesta. Druhá strana potrebuje cestu späť, inak sa odpovede stratia.', 'routing', 'Prečo treba cestu na oboch routeroch?', 'Každý smer rozhoduje iný router podľa vlastnej tabuľky.'),
  t('Default route', 'Cesta 0.0.0.0/0. Použije sa, keď nesedí žiadna konkrétnejšia.', 'routing'),
  t('Routing loop', 'Dva routery si paket posielajú navzájom, kým TTL neklesne na nulu. V traceroute sa opakujú tie isté adresy.', 'routing icmp'),
  t('Autonegotiation', 'Strany linky si dohodnú rýchlosť a duplex. Ak má jedna pevné hodnoty, druhá duplex nezistí a pri 10/100 zostane na half.', 'duplex', 'Aké nastavenie je bezpečné?', 'Obe strany auto, alebo obe rovnaké pevné hodnoty.'),
  t('Duplex mismatch', 'Jedna strana full, druhá half. Linka je hore, ping občas prejde, ale prenos je veľmi pomalý. Full strana vidí CRC, half strana late collisions.', 'duplex'),
  t('CRC error', 'Kontrolný súčet rámca nesedí. Pri rovnakom duplexe na oboch stranách ukazuje na kábel alebo rušenie.', 'physical duplex'),
  t('administratively down', 'Rozhranie niekto vypol príkazom shutdown. Pri odpojenom kábli je stav down/down.', 'physical ios'),
  t('running-config a startup-config', 'Running-config platí teraz a je v RAM. Startup-config je v NVRAM a načíta sa po štarte. Bez uloženia zmeny po reštarte zmiznú.', 'ios'),
  t('Gratuitous ARP', 'Zariadenie sa pýta na vlastnú adresu. Oznámi tak svoju MAC ostatným a zistí, či adresu nepoužíva niekto iný.', 'arp'),
]
/** Hľadanie bez diakritiky a veľkosti písmen */
export const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
export const has = (hay: string, q: string) => { const h = fold(hay); return fold(q).split(/\s+/).filter(Boolean).every(w => h.includes(w)) }
