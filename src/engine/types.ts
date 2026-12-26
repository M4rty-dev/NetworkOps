export type Kind = 'router' | 'switch' | 'linux' | 'cloud'
export interface Counters { inP: number; inB: number; outP: number; outB: number; bc: number; crc: number; runts: number; giants: number; inErr: number; coll: number; late: number; outErr: number }
export type Speed = 'auto' | 10 | 100 | 1000
export type Duplex = 'auto' | 'full' | 'half'
export interface Iface {
  name: string; mac: string; up: boolean
  /** l3: rozhranie s vlastným IP stackom; virt: SVI alebo loopback bez kábla */
  l3: boolean; virt?: boolean
  ip: { a: number; p: number }[]; speed: Speed; duplex: Duplex; max: 10 | 100 | 1000; mtu: number; desc: string; proxyArp: boolean; c: Counters
}
export interface Route { n: number; p: number; nh?: number; dev?: string; ad: number }
export interface RibRoute extends Route { src: 'C' | 'L' | 'S'; out: string; via?: number }
export interface ArpEntry { ip: number; mac: string; ifn: string; t: number; st: 'ok' | 'wait' | 'fail' }
export interface MacEntry { mac: string; port: string; t: number }
export interface DevCfg { host: string; ifs: Pick<Iface, 'name' | 'up' | 'ip' | 'speed' | 'duplex' | 'mtu' | 'desc' | 'proxyArp'>[]; routes: Route[]; gw: number | null; arpS: { ip: number; mac: string }[]; misc: string[] }
export interface Device {
  id: string; kind: Kind; model: string; host: string; label: string; x: number; y: number
  ifs: Iface[]; routes: Route[]; gw: number | null; arpS: { ip: number; mac: string }[]; misc: string[]
  startup: DevCfg | null; arp: ArpEntry[]; macs: MacEntry[]; on: boolean; boot: number; log: { t: number; m: string }[]
}
export interface End { d: string; i: string }
export interface Cable { id: string; a: End; b: End; plugged: boolean; /** pravdepodobnosť poškodenia rámca s 1518 bajtmi */ noise: number }
export interface NetState { devs: Device[]; cables: Cable[]; t: number; epoch: number; rng: number; seq: number }

export interface Arp { op: 1 | 2; smac: string; sip: number; tmac: string; tip: number }
export interface Icmp { type: number; code: number; id: number; seq: number; len: number; mtu?: number; inner?: Ip }
export interface Udp { sp: number; dp: number; len: number }
export interface Ip { src: number; dst: number; ttl: number; proto: 1 | 6 | 17; id: number; df: boolean; mf: boolean; off: number; len: number; icmp?: Icmp; udp?: Udp; /** cesta paketu, iba pre výpočet priepustnosti */ path?: Hop[] }
export interface Hop { cable: string; d: string; i: string }
export interface Frame { src: string; dst: string; type: 0x0806 | 0x0800; len: number; arp?: Arp; ip?: Ip }
export interface Captured { n: number; t: number; d: string; i: string; dir: 'in' | 'out'; f: Frame }
export interface LinkInfo { up: boolean; speed: 10 | 100 | 1000; dup: 'full' | 'half'; mismatch: boolean; why: 'ok' | 'admin' | 'nocable' | 'peer' | 'speed' | 'off' }
