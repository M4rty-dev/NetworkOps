import { expect, it } from 'vitest'
import { checksOf, failing } from '../src/content/incidents'
import { docOf, TOPO, warm, type TopoId } from '../src/content/topologies'
import { cfgOf, sameCfg } from '../src/engine/net'

it.each(['vlan', 'campus', 'static', 'wlan'] as TopoId[])('%s: zdravá sieť funguje, je uložená a nezávisí od semienka', id => {
  for (const seed of [1, 77, 4242, 90210]) { const t = TOPO[id](seed); warm(t); expect(failing(t.net, checksOf(t)).map(c => c.what), `${id} ${seed}`).toEqual([]); for (const d of t.net.s.devs) expect(sameCfg(d.startup, cfgOf(d)), d.host).toBe(true); expect(t.notes!.length).toBeGreaterThan(2); expect(docOf(t.net).devices.length).toBeGreaterThan(4); expect(JSON.stringify(TOPO[id](seed).net.s)).toBe(JSON.stringify(TOPO[id](seed).net.s)) }
})
it.each([['ospf', 8], ['vpn', 8], ['bbranch', 9], ['bank', 24], ['dc', 12], ['school', 11], ['ecampus', 18], ['cloud', 9]] as [TopoId, number][])('%s: podniková sieť funguje, je uložená a prežije reštart všetkých zariadení', (id, least) => {
  for (const seed of [3, 4242]) { const t = TOPO[id](seed); warm(t); expect(t.net.s.devs.length, id).toBeGreaterThanOrEqual(least); expect(failing(t.net, checksOf(t)).map(c => c.what), `${id} ${seed}`).toEqual([]); for (const d of t.net.s.devs) expect(sameCfg(d.startup, cfgOf(d)), d.host).toBe(true); expect(t.notes!.length).toBeGreaterThan(2) }
  const t = TOPO[id](9), n = t.net; for (const d of n.s.devs) if (d.kind === 'router' || d.kind === 'switch') n.reboot(d); n.advance(120_000); warm(t); expect(failing(n, checksOf(t)).map(c => c.what), id + ' po reštarte').toEqual([])
}, 120_000)
