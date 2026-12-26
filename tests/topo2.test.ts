import { expect, it } from 'vitest'
import { checksOf, failing } from '../src/content/incidents'
import { docOf, TOPO, warm, type TopoId } from '../src/content/topologies'
import { cfgOf, sameCfg } from '../src/engine/net'

it.each(['vlan', 'campus', 'static', 'wlan'] as TopoId[])('%s: zdravá sieť funguje, je uložená a nezávisí od semienka', id => {
  for (const seed of [1, 77, 4242, 90210]) { const t = TOPO[id](seed); warm(t); expect(failing(t.net, checksOf(t)).map(c => c.what), `${id} ${seed}`).toEqual([]); for (const d of t.net.s.devs) expect(sameCfg(d.startup, cfgOf(d)), d.host).toBe(true); expect(t.notes!.length).toBeGreaterThan(2); expect(docOf(t.net).devices.length).toBeGreaterThan(4); expect(JSON.stringify(TOPO[id](seed).net.s)).toBe(JSON.stringify(TOPO[id](seed).net.s)) }
})
