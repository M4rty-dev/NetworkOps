import type { Addr } from './ip6'
export type { Addr }
/** ap: access point, wlc: wireless LAN controller */
export type Kind = 'router' | 'switch' | 'linux' | 'cloud' | 'ap' | 'wlc'
export interface Counters { inP: number; inB: number; outP: number; outB: number; bc: number; crc: number; runts: number; giants: number; inErr: number; coll: number; late: number; outErr: number }
export type Speed = 'auto' | 10 | 100 | 1000
export type Duplex = 'auto' | 'full' | 'half'
export interface Iface {
  name: string; mac: string; up: boolean
  /** l3: rozhranie s vlastným IP stackom; virt: SVI alebo loopback bez kábla */
  l3: boolean; virt?: boolean
  ip: { a: number; p: number; dhcp?: true }[]; speed: Speed; duplex: Duplex; max: 10 | 100 | 1000; mtu: number; desc: string; proxyArp: boolean; c: Counters
  /** v6: IPv6 zapnuté aj bez globálnej adresy; auto6: prijíma Router Advertisement; dhcp: adresu žiada cez DHCP */
  ip6: Addr6[]; v6: boolean; auto6: boolean; dhcp: boolean
  /** ďalšie nastavenia rozhrania ako riadky running-config, napríklad switchport mode trunk; význam im dáva l2.ts, fhrp.ts a services.ts */
  cfg: string[]
  /** err: dôvod err-disabled; dhcp6: klient DHCPv6 */
  err?: 'bpduguard' | 'psecure-violation' | 'channel-misconfig' | 'dhcp-rate-limit' | 'storm-control'; dhcp6?: true
  /** naučené MAC adresy pri port security a počet porušení */
  sec?: { macs: { mac: string; vlan: number }[]; viol: number; last?: string }
  /** stav HSRP skupín, kľúč je číslo skupiny */
  hs?: Record<string, Hs>
  /** stav VRRP skupín */
  vr?: Record<string, Vr>
  /** bezdrôtová karta: profil siete a aktuálne pripojenie */
  wifi?: WifiClient
}
/** how: odkiaľ adresa je; dup: DAD zistilo, že ju už niekto používa */
export interface Addr6 { a: string; p: number; how: 'static' | 'eui' | 'slaac' | 'll' | 'll-static' | 'dhcp'; dup?: true }
export interface Route6 { n: string; p: number; nh?: string; dev?: string; ad: number; /** cesta z Router Advertisement a čas, keď prišla */ ra?: number }
export interface RibRoute6 extends Route6 { src: 'C' | 'L' | 'S' | 'ND' | 'O'; out: string; via?: string; metric?: number; ext?: true; alt?: { out: string; via?: string }[] }
export interface NdEntry { ip: string; mac: string; ifn: string; t: number; st: 'ok' | 'wait' | 'probe' | 'fail'; router?: boolean }
export interface Service { name: string; unit: string; port: number; proto: 'tcp' | 'udp'; on: boolean; boot: boolean; bind?: 'lo' }
export type RecType = 'A' | 'AAAA' | 'CNAME' | 'MX' | 'NS' | 'PTR'
export interface Rec { name: string; type: RecType; value: string }
export interface Conn { la: Addr; lp: number; ra: Addr; rp: number; st: 'SYN-SENT' | 'SYN-RECV' | 'ESTAB' | 'FIN-WAIT-1' | 'FIN-WAIT-2' | 'CLOSE-WAIT' | 'LAST-ACK' | 'TIME-WAIT' }
export interface Pool { /** rezervácia jednej adresy pre MAC */ host?: number; hp?: number; hw?: string; name: string; n: number; p: number; gw?: number; dns?: number; domain?: string; lease?: number }
export interface Dhcpd { pools: Pool[]; excl: { a: number; b: number }[] }
export interface Lease { ip: number; mac: string; t: number; pool: string }
export interface Route { n: number; p: number; nh?: number; dev?: string; ad: number; dhcp?: true; /** smerovacia tabuľka VRF */ vrf?: string }
export interface RibRoute extends Route { src: 'C' | 'L' | 'S' | 'O'; out: string; via?: number; /** OSPF: metrika a druh, E2 je externá cesta */ metric?: number; ext?: true; /** ďalšie rovnocenné cesty */ alt?: { out: string; via?: number }[]; t?: number }
export interface ArpEntry { ip: number; mac: string; ifn: string; t: number; st: 'ok' | 'wait' | 'fail' }
export interface MacEntry { mac: string; port: string; t: number; vlan?: number }
export interface Hs { st: 'Init' | 'Listen' | 'Speak' | 'Standby' | 'Active'; t: number; n: number; act?: { ip: number; prio: number; t: number }; sby?: { ip: number; prio: number; t: number } }
export interface Vr { st: 'Init' | 'Backup' | 'Master'; t: number; seen: number; n: number; m?: { ip: number; prio: number } }
// ---- OSPF ----
/** Adresa suseda je pri OSPFv2 číslo, pri OSPFv3 link-local adresa */
export interface OsNbr { rid: number; ip: Addr; ifn: string; st: 'INIT' | '2WAY' | 'EXSTART' | 'EXCHANGE' | 'LOADING' | 'FULL'; pri: number; dr: number; bdr: number; t: number; /** kedy sa naposledy opakoval nepotvrdený paket */ rt: number; /** LSA, ktoré ešte chýbajú, a LSA bez potvrdenia */ need: string[]; un: string[]; dead: number }
export interface OsIf { st: 'DOWN' | 'WAIT' | 'P2P' | 'DROTHER' | 'BDR' | 'DR' | 'LOOP'; dr: number; bdr: number; t: number; hi: number; /** nastavenie, s ktorým rozhranie beží */ k: string }
/** R: router, N: sieť s DR, E: externá cesta. x: LSA je zrušená */
export interface Lsa { k: 'R' | 'N' | 'E'; id: number; adv: number; seq: number; t: number; x?: true; asbr?: true; links?: { t: 'p' | 't' | 's'; id: number; d: number; m: number; /** prefix pri stub sieti */ n?: Addr; p?: number }[]; rt?: number[]; n?: Addr; p?: number; m?: number }
export interface OsRt { n: Addr; p: number; cost: number; nh: { ifn: string; via?: Addr }[]; ext?: true; t: number; from: number }
export interface OspfSt { pid: number; rid: number; ifs: Record<string, OsIf>; nb: OsNbr[]; db: Lsa[]; rt: OsRt[] }
export interface OspfMsg { v: 2 | 3; ty: 'hello' | 'dbd' | 'lsr' | 'lsu' | 'ack'; rid: number; area: number; hello?: number; dead?: number; mask?: number; pri?: number; dr?: number; bdr?: number; nbrs?: number[]; ifid?: number; mtu?: number; init?: true; h?: [string, number][]; keys?: string[]; lsa?: Lsa[] }
/** Preklad adresy. pro '---' je preklad bez portov (statický alebo dynamický NAT) */
export interface NatEntry { pro: 'tcp' | 'udp' | 'icmp' | '---'; ig: number; il: number; igp?: number; ilp?: number; ol?: number; olp?: number; t: number; st?: true; /** PAT alebo dynamický preklad z tohto pravidla */ rule?: string }
/** Dohodnutý tunel IPsec s druhou stranou */
export interface Sa { peer: number; /** SPI druhej strany, s ním sa pakety posielajú */ rspi?: number; st: 'MM_NO_STATE' | 'MM_KEY_EXCH' | 'QM_IDLE'; ts?: string; map: string; spi: number; out: number; in: number; t: number; why?: string }
export interface IkeMsg { ph: 1 | 2; re?: true; ok?: boolean; id: number; pol?: string[]; key?: string; ts?: string; tsn?: string; sel?: string; spi?: number }
export type Sec = 'open' | 'wep' | 'wpa2' | 'wpa3' | 'ent'
export interface WifiClient { ssid: string; sec: Sec; key: string; user?: string; /** vzdialenosť od prístupových bodov v metroch */ dist: Record<string, number>; bands: ('2.4' | '5')[]; as?: { ap: string; ssid: string; band: '2.4' | '5'; vlan: number; wlc?: string } | null; why?: string; eap?: { k: string; ok: boolean } }
export interface Wlan { id: number; ssid: string; vlan: number; sec: Sec; key: string; on: boolean; hidden?: boolean }
export interface Radio { band: '2.4' | '5'; ch: number; on: boolean; width: 20 | 40 | 80 }
export interface Radius { ip: number; key: string }
/** Nastavenie AP alebo WLC. ctl: adresa WLC, na ktorú sa AP hlási; bez nej pracuje samostatne */
export interface Wl { wlans: Wlan[]; radios?: Radio[]; ctl?: number | null; joined?: string | null; radius?: Radius | null }
/** Záznam DHCP snooping */
export interface Snoop { mac: string; ip: number; vlan: number; port: string; t: number }
export interface DevCfg { host: string; ifs: Pick<Iface, 'name' | 'up' | 'ip' | 'speed' | 'duplex' | 'mtu' | 'desc' | 'proxyArp' | 'ip6' | 'v6' | 'auto6' | 'dhcp' | 'cfg'>[]; routes: Route[]; gw: number | null; arpS: { ip: number; mac: string }[]; misc: string[]; routes6: Route6[]; dns: Addr[]; dhcpd: Dhcpd }
export interface Device {
  id: string; kind: Kind; model: string; host: string; label: string; x: number; y: number
  ifs: Iface[]; routes: Route[]; gw: number | null; arpS: { ip: number; mac: string }[]; misc: string[]
  startup: DevCfg | null; arp: ArpEntry[]; macs: MacEntry[]; on: boolean; boot: number; log: { t: number; m: string; o?: number }[]
  os?: 'win' | 'mac'; nd: NdEntry[]; routes6: Route6[]; svc: Service[]; conns: Conn[]; leases: Lease[]; dhcpd: Dhcpd
  /** DNS servery, ktorých sa zariadenie pýta, a záznamy, ktoré samo spravuje */
  dns: { a: Addr; dhcp?: true }[]; zone: Rec[]; fwd: Addr | null
  /** VLAN databáza switcha (vlan.dat), reštart ani erase ju nemaže */
  vlans?: { id: number; name: string }[]; /** vlan.dat je zmazaný, po reštarte zostane iba VLAN 1 */ novlan?: true
  /** beh STP: kľúč vlan|port, r je rola, t čas, od ktorého port prechádza do forwarding */
  stp?: Record<string, { r: 'R' | 'D' | 'A' | 'B'; t: number }>; snoop?: Snoop[]; leases6?: { ip: string; duid: string; t: number; pool: string }[]
  ospf?: { v2?: OspfSt; v3?: OspfSt }; nat?: NatEntry[]; /** koľkokrát riadok ACL sedel, kľúč je názov|číslo */ hits?: Record<string, number>; sa?: Sa[]; /** počítadlá tried QoS, kľúč je rozhranie|smer|trieda */ qos?: Record<string, { p: number; b: number; drop: number }>
  /** hodiny: posun oproti skutočnému času v ms, zdroj a stratum */ clk?: { off: number; src?: number; st?: number; ok?: number; t?: number }
  /** súbory: na Linuxe domovský priečinok a /srv, na Cisco zariadení flash: */ files?: Record<string, string>
  /** verzia systému, s ktorou zariadenie nabehlo */ ver?: string
  /** kontajnery a virtuálne stroje na serveri */ ctr?: Ctr[]; vms?: { name: string; dev: string; auto?: true; cpu: number; mem: number }[]
  wl?: Wl; /** používatelia a klienti servera RADIUS */ rad?: { users: { u: string; k: string; p?: number }[]; clients: { ip: number; key: string }[] }
}
export interface Ctr { host?: string; name: string; image: string; port: number; in: number; on: boolean; id: string }
export interface End { d: string; i: string }
export interface Cable { id: string; a: End; b: End; plugged: boolean; /** pravdepodobnosť poškodenia rámca s 1518 bajtmi */ noise: number }
export interface NetState { devs: Device[]; cables: Cable[]; t: number; epoch: number; rng: number; seq: number }

export interface Arp { op: 1 | 2; smac: string; sip: number; tmac: string; tip: number }
export interface Icmp { type: number; code: number; id: number; seq: number; len: number; mtu?: number; inner?: Ip }
export interface Dns { id: number; q: string; type: RecType; reply: boolean; rcode?: 'NOERROR' | 'NXDOMAIN' | 'SERVFAIL' | 'REFUSED'; ans?: Rec[]; aa?: boolean }
export interface DhcpMsg { op: 'DISCOVER' | 'OFFER' | 'REQUEST' | 'ACK' | 'NAK' | 'RELEASE'; xid: number; mac: string; yi: number; srv: number; pool?: Pool; /** giaddr: adresa relay agenta */ gi?: number }
export interface Dhcp6Msg { op: 'SOLICIT' | 'ADVERTISE' | 'REQUEST' | 'REPLY' | 'INFORMATION-REQUEST'; xid: number; duid: string; ip?: string; dns?: string; domain?: string; /** link-address relay agenta a adresa klienta */ link?: string; peer?: string; srv?: string }
export interface VrrpMsg { g: number; prio: number; vip: number }
/** Obsah správ manažmentu: NTP, SNMP, Syslog a TFTP */
export interface NtpMsg { mode: 3 | 4; st: number; off: number; ref?: number }
export interface SnmpMsg { op: 'get' | 'next' | 'set' | 'resp' | 'trap'; id: number; v: string; com: string; oid: string; val?: string; err?: string }
export interface TftpMsg { op: 'rrq' | 'wrq' | 'data' | 'ack' | 'err'; f: string; id: number; data?: string }
export interface HsrpMsg { g: number; ver: 1 | 2; st: Hs['st']; prio: number; vip: number; op: 'hello' | 'coup' | 'resign' }
export interface RadiusMsg { id: number; op: 'Access-Request' | 'Access-Accept' | 'Access-Reject'; user: string; k: string; sec: string; /** úroveň oprávnenia, ktorú server pridelil */ p?: number }
export interface Udp { sp: number; dp: number; len: number; dns?: Dns; dhcp?: DhcpMsg; dhcp6?: Dhcp6Msg; hsrp?: HsrpMsg; radius?: RadiusMsg; ntp?: NtpMsg; snmp?: SnmpMsg; syslog?: string; tftp?: TftpMsg; ike?: IkeMsg; /** záťaž z iperf3 -u: číslo toku a poradie */ load?: { id: number; n: number; t: number }; /** CAPWAP: rámec klienta v tuneli medzi AP a WLC */ capwap?: { f?: Frame; vlan: number; cl: string; ctl?: 'join' | 'ok' } }
/** f: príznaky, napríklad S, SA, A, PA, FA, R */
export interface Tcp { sp: number; dp: number; seq: number; ack: number; f: string; win: number; len: number; data?: string }
export interface Prefix6 { n: string; p: number; auto: boolean }
export interface Icmp6 { type: number; code: number; id: number; seq: number; len: number; mtu?: number; inner?: Ip6; target?: string; lladdr?: string; router?: boolean; solicited?: boolean; prefixes?: Prefix6[]; life?: number; /** M a O príznak v Router Advertisement */ m?: boolean; o?: boolean }
/** len je Payload Length, bez 40 bajtov hlavičky */
export interface Ip6 { src: string; dst: string; hl: number; nh: 6 | 17 | 58 | 89; len: number; ospf?: OspfMsg; dscp?: number; icmp?: Icmp6; udp?: Udp; tcp?: Tcp; /** poradové číslo paketu iba pre analyzátor, v hlavičke IPv6 nie je */ n: number }
export interface Ip { src: number; dst: number; ttl: number; proto: 1 | 6 | 17 | 47 | 50 | 89 | 112; dscp?: number; ospf?: OspfMsg; vrrp?: VrrpMsg; /** paket zabalený v GRE alebo v ESP (IPsec) */ gre?: Ip; esp?: { spi: number; seq: number; ip: Ip }; id: number; df: boolean; mf: boolean; off: number; len: number; icmp?: Icmp; udp?: Udp; tcp?: Tcp; /** cesta paketu, iba pre výpočet priepustnosti */ path?: Hop[] }
export interface Hop { cable: string; d: string; i: string }
export interface Bpdu { ver: 0 | 2; vlan: number; root: { p: number; mac: string }; cost: number; br: { p: number; mac: string }; port: number; role: string }
/** vlan: značka 802.1Q, h: koľkými switchmi rámec prešiel (iba pre ochranu simulácie) */
export interface Frame { src: string; dst: string; type: 0x0806 | 0x0800 | 0x86dd | 0; len: number; arp?: Arp; ip?: Ip; ip6?: Ip6; bpdu?: Bpdu; vlan?: number; h?: number }
export interface Captured { n: number; t: number; d: string; i: string; dir: 'in' | 'out'; f: Frame }
export interface LinkInfo { up: boolean; speed: 10 | 100 | 1000; dup: 'full' | 'half'; mismatch: boolean; why: 'ok' | 'admin' | 'nocable' | 'peer' | 'speed' | 'off' | 'err' | 'radio' }
