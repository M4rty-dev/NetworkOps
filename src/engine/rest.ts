import { inNet, isUnicast, mask, parseIp, prefixOf, str } from './ip'
import { has } from './l2'
import type { Net } from './net'
import type { Device, Iface } from './types'
import { local } from './aaa'

/** Základné prihlásenie sa v simulátore prenáša ako čitateľný text, v skutočnosti ho chráni TLS. */
export const basic = (u: string, p: string) => `Basic ${u}:${p}`
type J = Record<string, unknown>
const type = (n: string) => 'iana-if-type:' + (n.startsWith('Loopback') ? 'softwareLoopback' : n.startsWith('Tunnel') ? 'tunnel' : n.startsWith('Vlan') ? 'l3ipvlan' : 'ethernetCsmacd')
const show = (i: Iface): J => ({ name: i.name, ...(i.desc ? { description: i.desc } : {}), type: type(i.name), enabled: i.up, 'ietf-ip:ipv4': i.ip[0] ? { address: i.ip.map(a => ({ ip: str(a.a), netmask: str(mask(a.p)) })) } : {} })
const err = (tag: string, msg: string) => ({ 'ietf-restconf:errors': { error: [{ 'error-type': 'application', 'error-tag': tag, 'error-message': msg }] } })
const CODE: Record<number, string> = { 200: 'OK', 201: 'Created', 204: 'No Content', 400: 'Bad Request', 401: 'Unauthorized', 404: 'Not Found', 405: 'Method Not Allowed', 409: 'Conflict' }

/** Zapíše rozhranie z JSON. Vráti text chyby alebo null. */
const write = (net: Net, d: Device, i: Iface, b: J, replace: boolean): string | null => {
  if (b.enabled !== undefined && typeof b.enabled !== 'boolean') return 'invalid value for: enabled'; const v4 = b['ietf-ip:ipv4'] as { address?: { ip?: string; netmask?: string; 'prefix-length'?: number }[] } | undefined, A = v4?.address?.map(x => { const a = parseIp(x.ip ?? ''), p = x['prefix-length'] ?? prefixOf(parseIp(x.netmask ?? '') ?? 1); return a !== null && isUnicast(a) && p !== null && p !== undefined ? { a, p } : null }); if (A?.some(x => !x)) return 'invalid value for: address'
  const clash = A?.[0] && d.ifs.find(y => y !== i && y.ip.some(q => inNet(A[0]!.a, q.a, Math.min(q.p, A[0]!.p)))); if (clash) return `${str(A![0]!.a)} overlaps with ${clash.name}`
  if (typeof b.description === 'string') i.desc = b.description; else if (replace) i.desc = ''; if (typeof b.enabled === 'boolean') i.up = b.enabled; else if (replace) i.up = true; if (A) i.ip = A as { a: number; p: number }[]; else if (replace) i.ip = []; net.at(0, () => net.refresh()); return null
}
/**
 * RESTCONF na zariadení Cisco. Zdroje: ietf-interfaces, hostname, statické cesty a verzia.
 * Odpoveď je text HTTP, takže ju vidí aj analyzátor.
 */
export const rest = (net: Net, d: Device, raw: string): string => {
  const [h, body = ''] = raw.split('\r\n\r\n'), [first, ...H] = h.split('\r\n'), [m, path] = first.split(' '), hd = (k: string) => H.find(x => x.toLowerCase().startsWith(k + ':'))?.slice(k.length + 1).trim() ?? ''
  const out = (code: number, j?: unknown) => { const t = j === undefined ? '' : JSON.stringify(j, null, 2) + '\n'; return `HTTP/1.1 ${code} ${CODE[code]}\r\nServer: openresty\r\nContent-Type: application/yang-data+json\r\nContent-Length: ${t.length}\r\n\r\n${t}` }
  if (!has(d.misc, 'restconf') || !path?.startsWith('/restconf')) return out(404); const [u, p] = hd('authorization').replace('Basic ', '').split(':'), lv = local(d, u ?? '', p ?? ''); if (lv === null || lv < 15) return out(401, err('access-denied', 'access denied')); if (path === '/restconf' || path === '/restconf/') return out(200, { 'ietf-restconf:restconf': { data: {}, operations: {}, 'yang-library-version': '2016-06-21' } })
  let j: J = {}; if (m === 'PUT' || m === 'POST' || m === 'PATCH') { try { j = JSON.parse(body) as J } catch { return out(400, err('malformed-message', 'JSON parse error')) } }
  const r = decodeURIComponent(path.replace(/^\/restconf\/data\/?/, '').replace(/\/$/, '')), one = /^ietf-interfaces:interfaces\/interface=(.+)$/.exec(r)
  if (r === 'ietf-interfaces:interfaces') { if (m === 'GET') return out(200, { 'ietf-interfaces:interfaces': { interface: d.ifs.map(show) } }); if (m !== 'POST') return out(405, err('operation-not-supported', 'unsupported method')); const b = j['ietf-interfaces:interface'] as J | undefined, n = String(b?.name ?? ''); if (!b || !/^Loopback\d+$/.test(n)) return out(400, err('invalid-value', 'only Loopback interfaces can be created')); if (net.ifc(d, n)) return out(409, err('data-exists', 'object already exists: ' + n)); const i = net.virtual(d, n), e = write(net, d, i, b, true); if (e) { net.remove(d, n); return out(400, err('invalid-value', e)) } return out(201) }
  if (one) {
    const n = one[1], i = net.ifc(d, n); if (m === 'GET') return i ? out(200, { 'ietf-interfaces:interface': show(i) }) : out(404, err('invalid-value', 'uri keypath not found')); if (m === 'DELETE') { if (!i) return out(404, err('data-missing', 'instance does not exist')); if (!i.virt || i.name === 'Vlan1') return out(400, err('operation-failed', 'physical interface can not be deleted')); net.remove(d, n); net.at(0, () => net.refresh()); return out(204) }
    if (m !== 'PUT' && m !== 'PATCH') return out(405, err('operation-not-supported', 'unsupported method')); const b = j['ietf-interfaces:interface'] as J | undefined; if (!b) return out(400, err('malformed-message', 'missing element: ietf-interfaces:interface')); if (!i && (m === 'PATCH' || !/^Loopback\d+$/.test(n))) return out(404, err('invalid-value', 'uri keypath not found')); const x = i ?? net.virtual(d, n), e = write(net, d, x, b, m === 'PUT'); if (e) { if (!i) net.remove(d, n); return out(400, err('invalid-value', e)) } return out(i ? 204 : 201)
  }
  if (r === 'Cisco-IOS-XE-native:native/hostname') { if (m === 'GET') return out(200, { 'Cisco-IOS-XE-native:hostname': d.host }); const n = j['Cisco-IOS-XE-native:hostname']; if ((m !== 'PUT' && m !== 'PATCH') || typeof n !== 'string' || !/^[A-Za-z][\w-]{0,62}$/.test(n)) return out(400, err('invalid-value', 'invalid value for: hostname')); d.host = n; net.touched(); return out(204) }
  if (r === 'Cisco-IOS-XE-native:native/version' && m === 'GET') return out(200, { 'Cisco-IOS-XE-native:version': d.ver ?? '16.9' })
  if (r === 'ietf-routing:routing' && m === 'GET') return out(200, { 'ietf-routing:routing': { 'routing-instance': [{ name: 'default', 'static-routes': { ipv4: { route: d.routes.map(x => ({ 'destination-prefix': `${str(x.n)}/${x.p}`, 'next-hop': { 'next-hop-address': x.nh !== undefined ? str(x.nh) : x.dev } })) } } }] } })
  if (r === 'ietf-interfaces:interfaces-state' && m === 'GET') return out(200, { 'ietf-interfaces:interfaces-state': { interface: d.ifs.map(i => ({ name: i.name, 'admin-status': i.up ? 'up' : 'down', 'oper-status': net.link(d, i).up ? 'up' : 'down', 'phys-address': i.mac.match(/../g)!.join(':'), statistics: { 'in-octets': String(i.c.inB), 'out-octets': String(i.c.outB), 'in-errors': i.c.inErr } })) } }); return out(404, err('invalid-value', 'uri keypath not found'))
}
