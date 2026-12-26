import type { ReactNode } from 'react'
import { shortIf, type Net } from '../engine/net'
import type { Device, Iface } from '../engine/types'

/** Čelný panel v mierke racku, súradnice 440 × 48. Polohy portov používa aj topológia, kábel tak vedie do skutočného portu. */
export const PW = 440, PH = 48
/** Zariadenie kreslené samostatne, nie ako panel v racku: stanica alebo prístupový bod */
export const isPc = (d: Device) => d.kind === 'ap' || (d.kind === 'linux' && !d.model.startsWith('Server'))
export const portAt = (d: Device, name: string): { x: number; y: number } => {
  const s = shortIf(name), n = +(s.split('/').pop() ?? 1)
  if (d.kind === 'switch') return s.startsWith('Fa') || s.startsWith('Gi1/0/') ? { x: 110 + Math.floor((n - 1) / 2) * 20.5 + (n > 12 ? 7 : 0), y: n % 2 ? 15 : 33 } : { x: n === 1 ? 382 : 406, y: 24 }
  if (d.kind === 'router') return { x: s === 'Gi0/0/0' ? 150 : s === 'Gi0/0/1' ? 178 : 268, y: 24 }
  if (d.kind === 'cloud') return { x: 220, y: 24 }
  if (d.kind === 'wlc') return { x: 268, y: 24 }
  return isPc(d) ? { x: 220, y: 6 } : { x: 398, y: 24 }
}
export type Led = 'off' | 'up' | 'half' | 'bad' | 'blk'
/** Port má linku, ale STP cez neho v žiadnej VLAN neprenáša */
export const blocked = (net: Net, d: Device, i: Iface) => { if (d.kind !== 'switch' || i.l3) return false; const s = net.l2.sw(d), p = net.l2.port(d, i); if (!p?.up) return false; const V = [...s.vl].filter(v => net.l2.carries(s, p, v)); return V.length > 0 && V.every(v => net.l2.fwd(s, p, v) === 'BLK') }
export const ledOf = (net: Net, d: Device, i: Iface): Led => { const l = net.link(d, i); return l.up ? (blocked(net, d, i) ? 'blk' : l.dup === 'half' ? 'half' : 'up') : l.why === 'speed' ? 'bad' : l.why === 'err' ? 'blk' : 'off' }

const Port = ({ x, y, name, led, busy, on, pick, w = 16, h = 13 }: { x: number; y: number; name: string; led: Led; busy: boolean; on: boolean; pick?: () => void; w?: number; h?: number }) =>
  <g className={'port' + (on ? ' on' : '') + (pick ? ' hit' : '')} onClick={pick && (e => { e.stopPropagation(); pick() })}><title>{name}</title><rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx="1" className="jack" /><path d={`M${x - w / 2 + 3} ${y + h / 2 - 1}v-5h${w - 6}v5z`} className="hole" /><rect x={x - w / 2} y={y - h / 2 - 2.6} width="5" height="2.6" className={'led ' + led + (busy ? ' busy' : '')} /></g>

export function Plate({ d, net, busy, leds = true, port, onPort }: { d: Device; net: Net; busy?: Set<string>; leds?: boolean; port?: string | null; onPort?: (name: string) => void }) {
  const P = d.ifs.filter(i => !i.virt).map(i => { const p = portAt(d, i.name), big = d.kind !== 'switch' || /^GigabitEthernet(0|1\/1)\//.test(i.name); return <Port key={i.name} {...p} w={big ? 19 : 16} h={big ? 15 : 13} name={shortIf(i.name)} led={leds ? ledOf(net, d, i) : 'off'} busy={!!busy?.has(d.id + '|' + i.name)} on={port === i.name} pick={onPort && (() => onPort(i.name))} /> })
  const vent = (x: number, n: number, y = 14, h = 20) => Array.from({ length: n }, (_, k) => <rect key={x + k * 4} x={x + k * 4} y={y} width="1.6" height={h} className="vent" />)
  if (d.kind === 'ap') return <g className="plate"><circle cx="220" cy="-60" r="62" className="chassis" /><circle cx="220" cy="-60" r="47" className="edge" /><path d="M196 -66a34 34 0 0 1 48 0M206 -55a20 20 0 0 1 28 0" className="waves" /><circle cx="220" cy="-45" r="4.5" className={'led ' + (d.on && leds && d.wl!.radios!.some(r => r.on) && net.wlan.wlans(d).length ? 'up' : d.on && leds ? 'blk' : 'off')} /></g>
  if (isPc(d)) return <g className="plate"><path d="M209 -46h22v46h-22zM180 -3h80v6h-80z" className="ear" /><rect x="150" y="-128" width="140" height="84" rx="3" className="chassis" /><rect x="156" y="-122" width="128" height="70" className="screen" /><rect x="120" y="6" width="200" height="42" rx="2" className="chassis" /><path d="M120 9h200" className="edge" /><rect x="134" y="20" width="62" height="5" className="vent" />{vent(230, 14, 18, 18)}<circle cx="306" cy="27" r="3.4" className={'led ' + (d.on ? 'up' : 'off')} /></g>
  const ear = <><rect x="0" y="0" width="14" height="48" className="ear" /><rect x="426" y="0" width="14" height="48" className="ear" /><circle cx="7" cy="12" r="2.4" className="screw" /><circle cx="7" cy="36" r="2.4" className="screw" /><circle cx="433" cy="12" r="2.4" className="screw" /><circle cx="433" cy="36" r="2.4" className="screw" /></>
  const body: ReactNode = d.kind === 'switch' ? <><text x="24" y="19" className="model">{d.model.startsWith('WS-C3') ? 'LAYER 3 24 PORT GE' : '24 PORT 10/100'}</text><circle cx="28" cy="32" r="2" className={'led ' + (d.on ? 'up' : 'off')} /><text x="34" y="34.5" className="tiny">SYST</text><path d="M96 6v36M364 6v36" className="seam" /></>
    : d.kind === 'router' ? <><text x="24" y="19" className="model">INTEGRATED ROUTER</text><circle cx="28" cy="32" r="2" className={'led ' + (d.on ? 'up' : 'off')} /><text x="34" y="34.5" className="tiny">STAT</text><rect x="132" y="7" width="66" height="34" className="bay" /><rect x="210" y="7" width="92" height="34" className="bay" /><rect x="312" y="7" width="104" height="34" className="bay" />{vent(322, 22, 13, 22)}<text x="216" y="40" className="tiny">NIM 1</text></>
      : d.kind === 'wlc' ? <><text x="24" y="19" className="model">WIRELESS CONTROLLER</text><circle cx="28" cy="32" r="2" className={'led ' + (d.on ? 'up' : 'off')} /><text x="34" y="34.5" className="tiny">SYS</text>{vent(140, 24, 13, 22)}<rect x="250" y="7" width="36" height="34" className="bay" />{vent(300, 28, 13, 22)}</>
      : d.kind === 'cloud' ? <><text x="24" y="19" className="model">PROVIDER EDGE</text><circle cx="28" cy="32" r="2" className="led up" />{vent(104, 20)}<rect x="196" y="9" width="48" height="30" className="bay" />{vent(262, 38)}</>
        : <>{[0, 1, 2, 3].map(k => <g key={k}><rect x={24 + k * 62} y="8" width="58" height="32" className="bay" /><rect x={28 + k * 62} y="13" width="40" height="22" className="vent" /><circle cx={76 + k * 62} cy="16" r="1.8" className={'led ' + (d.on ? 'up' : 'off')} /></g>)}{vent(282, 23, 12, 24)}</>
  return <g className="plate"><rect x="0" y="0" width={PW} height={PH} rx="1.5" className="chassis" /><path d="M14 1.2h412" className="edge" />{ear}{body}{P}</g>
}
