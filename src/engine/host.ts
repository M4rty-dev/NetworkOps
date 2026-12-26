import { inNet, parseIp } from './ip'
import { has } from './l2'
import type { Tcp } from './tcp'
import type { Device, Ip } from './types'

/** Pravidlá firewallu servera (ufw). Uložené sú tak, ako ich používateľ zadal: ufw allow 22/tcp */
export interface Rule { act: 'allow' | 'deny'; port?: number; proto?: 'tcp' | 'udp'; from?: { a: number; p: number } }
export const ufwOn = (d: Pick<Device, 'misc'>) => has(d.misc, 'ufw enable')
export const parseRule = (s: string): Rule | null => { const m = /^(allow|deny) (?:from (\S+?)(?:\/(\d+))?(?: to any port (\d+)(?: proto (tcp|udp))?)?|(\d+)(?:\/(tcp|udp))?)$/.exec(s); if (!m) return null; const a = m[2] === undefined || m[2] === 'any' ? undefined : parseIp(m[2]); if (a === null) return null; const port = m[4] ?? m[6], proto = m[5] ?? m[7]; return { act: m[1] as 'allow', ...(port ? { port: +port } : {}), ...(proto ? { proto: proto as 'tcp' } : {}), ...(a !== undefined ? { from: { a, p: +(m[3] ?? 32) } } : {}) } }
export const rules = (d: Pick<Device, 'misc'>) => d.misc.filter(x => /^ufw (allow|deny) /.test(x)).map(x => ({ t: x.slice(4), r: parseRule(x.slice(4))! }))
/** Stavový firewall: odpovede na vlastné spojenia prejdú vždy, nové spojenia iba podľa pravidiel. ICMP je povolené ako v predvolenom nastavení ufw. */
export const allowed = (d: Device, p: Ip, tcp: Tcp): boolean => {
  if (!ufwOn(d) || (!p.tcp && !p.udp)) return true; const dp = (p.tcp ?? p.udp)!.dp, proto = p.tcp ? 'tcp' : 'udp'
  if (p.tcp ? tcp.has(d, p.dst, dp, p.src, p.tcp.sp) : dp >= 32768 || dp === 68) return true
  for (const { r } of rules(d)) if ((r.port === undefined || r.port === dp) && (!r.proto || r.proto === proto) && (!r.from || inNet(p.src, r.from.a, r.from.p))) return r.act === 'allow'; return false
}
