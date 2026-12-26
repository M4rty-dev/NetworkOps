import type { Step } from './cli'
import { parseIp } from './ip'
import { has, val } from './l2'
import type { Net } from './net'
import { hash, vty } from './services'
import type { Device, RadiusMsg } from './types'

const users = (d: Device) => d.misc.filter(x => x.startsWith('username ')).map(x => x.split(' '))
/** Lokálny účet: úroveň oprávnenia, alebo null pri zlom mene či hesle */
export const local = (d: Device, u: string, pw: string): number | null => { const x = users(d).find(y => y[1] === u); return x && x.at(-1) === hash(pw) ? +(x[x.indexOf('privilege') + 1] ?? 1) || 1 : null }
export const aaaOn = (d: Device) => has(d.misc, 'aaa new-model')
/** Metódy prihlásenia v poradí, v akom ich zariadenie skúša */
export const methods = (d: Device): string[] => { const n = val(vty(d), 'login authentication') ?? 'default', x = val(d.misc, `aaa authentication login ${n}`) ?? (n === 'default' ? 'local' : ''); return x.replace(/group (\S+)/g, 'group:$1').split(' ').filter(Boolean) }
export const aaaServers = (d: Device, kind: 'radius' | 'tacacs') => d.misc.filter(x => x.startsWith(kind + ' server ')).map(x => { const [h, ...L] = x.split('|'); return { name: h.split(' ')[2], ip: parseIp(val(L, 'address ipv4')?.split(' ')[0] ?? ''), key: val(L, 'key') ?? '' } })
export interface Login { ok: boolean; priv: number; how: string }

/** Overenie správcu. Ďalšia metóda sa použije iba vtedy, keď server neodpovedal. Zamietnutie je konečné. */
export function* verify(net: Net, d: Device, u: string, pw: string): Generator<Step, Login, string> {
  if (!aaaOn(d)) { const p = local(d, u, pw); return { ok: p !== null, priv: p ?? 1, how: 'local' } }
  const author = d.misc.some(x => x.startsWith('aaa authorization exec default'))
  for (const m of methods(d)) {
    if (m === 'local' || m === 'local-case') { const p = local(d, u, pw); return { ok: p !== null, priv: p ?? 1, how: 'local' } }
    if (m === 'none') return { ok: true, priv: 1, how: 'none' }
    if (m === 'enable') { const e = d.misc.find(x => x.startsWith('enable secret'))?.split(' ').at(-1)?.replace('$sim$', ''); return { ok: e === hash(pw), priv: 1, how: 'enable' } }
    if (m === 'group:radius') for (const s of aaaServers(d, 'radius')) {
      if (s.ip === null) continue
      const b: { r?: RadiusMsg | null } = {}; net.wlan.ask(d, s.ip, s.key, u, pw, x => { b.r = x })
      yield { sim: () => b.r !== undefined, max: 12_000 }
      if (b.r) return { ok: b.r.op === 'Access-Accept', priv: author ? b.r.p ?? 1 : 1, how: 'radius' }
      net.log(d, `%RADIUS-4-RADIUS_DEAD: RADIUS server ${s.name} is not responding.`)
    }
    if (m === 'group:tacacs+') for (const s of aaaServers(d, 'tacacs')) {
      if (s.ip === null) continue
      const b: { r?: string | null } = {}, k = net.tcp.open(d, s.ip, 49, { open: q => net.tcp.send(q, `AUTH ${u} ${hash(pw)} ${s.key}`), data: (_, t) => { b.r = t }, fail: () => { b.r = null }, close: () => { b.r ??= null } })
      yield { sim: () => b.r !== undefined, max: 12_000 }
      if (b.r === undefined && k) net.tcp.abort(k)
      if (b.r && b.r !== 'ERROR') return { ok: b.r.startsWith('PASS'), priv: author ? +(b.r.split(' ')[1] ?? 1) : 1, how: 'tacacs+' }
      net.log(d, `%TAC+-3-SERVER: ${s.name} ${b.r === 'ERROR' ? 'returned an error, check the shared key' : 'is not responding'}`)
    }
  }
  return { ok: false, priv: 1, how: 'none' }
}
