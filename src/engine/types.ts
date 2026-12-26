import type { Addr } from './ip6'
export type { Addr }
export type Kind = 'router' | 'switch' | 'linux' | 'cloud'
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
}
/** how: odkiaľ adresa je; dup: DAD zistilo, že ju už niekto používa */
export interface Addr6 { a: string; p: number; how: 'static' | 'eui' | 'slaac' | 'll' | 'll-static'; dup?: true }
export interface Route6 { n: string; p: number; nh?: string; dev?: string; ad: number; /** cesta z Router Advertisement a čas, keď prišla */ ra?: number }
export interface RibRoute6 extends Route6 { src: 'C' | 'L' | 'S' | 'ND'; out: string; via?: string }
export interface NdEntry { ip: string; mac: string; ifn: string; t: number; st: 'ok' | 'wait' | 'probe' | 'fail'; router?: boolean }
export interface Service { name: string; unit: string; port: number; proto: 'tcp' | 'udp'; on: boolean; boot: boolean; bind?: 'lo' }
export type RecType = 'A' | 'AAAA' | 'CNAME' | 'MX' | 'NS' | 'PTR'
export interface Rec { name: string; type: RecType; value: string }
export interface Conn { la: Addr; lp: number; ra: Addr; rp: number; st: 'SYN-SENT' | 'SYN-RECV' | 'ESTAB' | 'FIN-WAIT-1' | 'FIN-WAIT-2' | 'CLOSE-WAIT' | 'LAST-ACK' | 'TIME-WAIT' }
export interface Pool { name: string; n: number; p: number; gw?: number; dns?: number; domain?: string; lease?: number }
export interface Dhcpd { pools: Pool[]; excl: { a: number; b: number }[] }
export interface Lease { ip: number; mac: string; t: number; pool: string }
export interface Route { n: number; p: number; nh?: number; dev?: string; ad: number; dhcp?: true }
export interface RibRoute extends Route { src: 'C' | 'L' | 'S'; out: string; via?: number }
export interface ArpEntry { ip: number; mac: string; ifn: string; t: number; st: 'ok' | 'wait' | 'fail' }
export interface MacEntry { mac: string; port: string; t: number }
export interface DevCfg { host: string; ifs: Pick<Iface, 'name' | 'up' | 'ip' | 'speed' | 'duplex' | 'mtu' | 'desc' | 'proxyArp' | 'ip6' | 'v6' | 'auto6' | 'dhcp'>[]; routes: Route[]; gw: number | null; arpS: { ip: number; mac: string }[]; misc: string[]; routes6: Route6[]; dns: Addr[]; dhcpd: Dhcpd }
export interface Device {
  id: string; kind: Kind; model: string; host: string; label: string; x: number; y: number
  ifs: Iface[]; routes: Route[]; gw: number | null; arpS: { ip: number; mac: string }[]; misc: string[]
  startup: DevCfg | null; arp: ArpEntry[]; macs: MacEntry[]; on: boolean; boot: number; log: { t: number; m: string }[]
  os?: 'win'; nd: NdEntry[]; routes6: Route6[]; svc: Service[]; conns: Conn[]; leases: Lease[]; dhcpd: Dhcpd
  /** DNS servery, ktorých sa zariadenie pýta, a záznamy, ktoré samo spravuje */
  dns: { a: Addr; dhcp?: true }[]; zone: Rec[]; fwd: Addr | null
}
export interface End { d: string; i: string }
export interface Cable { id: string; a: End; b: End; plugged: boolean; /** pravdepodobnosť poškodenia rámca s 1518 bajtmi */ noise: number }
export interface NetState { devs: Device[]; cables: Cable[]; t: number; epoch: number; rng: number; seq: number }

export interface Arp { op: 1 | 2; smac: string; sip: number; tmac: string; tip: number }
export interface Icmp { type: number; code: number; id: number; seq: number; len: number; mtu?: number; inner?: Ip }
export interface Dns { id: number; q: string; type: RecType; reply: boolean; rcode?: 'NOERROR' | 'NXDOMAIN' | 'SERVFAIL' | 'REFUSED'; ans?: Rec[]; aa?: boolean }
export interface DhcpMsg { op: 'DISCOVER' | 'OFFER' | 'REQUEST' | 'ACK' | 'NAK' | 'RELEASE'; xid: number; mac: string; yi: number; srv: number; pool?: Pool }
export interface Udp { sp: number; dp: number; len: number; dns?: Dns; dhcp?: DhcpMsg }
/** f: príznaky, napríklad S, SA, A, PA, FA, R */
export interface Tcp { sp: number; dp: number; seq: number; ack: number; f: string; win: number; len: number; data?: string }
export interface Prefix6 { n: string; p: number; auto: boolean }
export interface Icmp6 { type: number; code: number; id: number; seq: number; len: number; mtu?: number; inner?: Ip6; target?: string; lladdr?: string; router?: boolean; solicited?: boolean; prefixes?: Prefix6[]; life?: number }
/** len je Payload Length, bez 40 bajtov hlavičky */
export interface Ip6 { src: string; dst: string; hl: number; nh: 6 | 17 | 58; len: number; icmp?: Icmp6; udp?: Udp; tcp?: Tcp; /** poradové číslo paketu iba pre analyzátor, v hlavičke IPv6 nie je */ n: number }
export interface Ip { src: number; dst: number; ttl: number; proto: 1 | 6 | 17; id: number; df: boolean; mf: boolean; off: number; len: number; icmp?: Icmp; udp?: Udp; tcp?: Tcp; /** cesta paketu, iba pre výpočet priepustnosti */ path?: Hop[] }
export interface Hop { cable: string; d: string; i: string }
export interface Frame { src: string; dst: string; type: 0x0806 | 0x0800 | 0x86dd; len: number; arp?: Arp; ip?: Ip; ip6?: Ip6 }
export interface Captured { n: number; t: number; d: string; i: string; dir: 'in' | 'out'; f: Frame }
export interface LinkInfo { up: boolean; speed: 10 | 100 | 1000; dup: 'full' | 'half'; mismatch: boolean; why: 'ok' | 'admin' | 'nocable' | 'peer' | 'speed' | 'off' }
