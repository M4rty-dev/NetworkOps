import { expect, it } from 'vitest'
import { build } from '../src/content/incidents'
import type { TopoId } from '../src/content/topologies'
import { exec } from '../src/engine/exec'
import { Ios } from '../src/engine/ios'
import { cfgOf, Net, sameCfg } from '../src/engine/net'
import { evaluate } from '../src/game/evaluate'
import { exportJson, load, parse } from '../src/game/store'
import GOLD from './golden-stage1.json?raw'
import OLD from './profile-0.1.0.json?raw'

const sha = async (t: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(t)))].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 12)
it('staré tickety sa postavia presne ako vo verzii 0.1.0', async () => { const G = JSON.parse(GOLD) as Record<string, string>; for (const [k, v] of Object.entries(G)) { const [t, topo, seed] = k.split('|'), s = build(t, topo as TopoId, +seed); const h = await sha(JSON.stringify([s.doc, s.text, s.reporter, s.faults.map(f => [f.cause, f.device, f.detail, f.fix]), s.checks, s.healthy.devs.map(d => [d.id, d.host, d.ifs.map(i => [i.name, i.mac, i.ip])])])); expect(h, k).toBe(v) } })
it('profil z verzie 0.1.0 sa načíta bez straty', () => { const o = JSON.parse(OLD), p = load({ read: () => OLD, write: () => {} }); expect(p.damaged).toBe(false); expect(p.profile.modules).toEqual(o.modules); expect(p.profile.tickets).toEqual(o.tickets); expect(p.profile.nextTicket).toBe(8); expect(p.profile.settings.theme).toBe('light'); expect(p.profile.active!.log).toEqual(o.active.log); expect(p.profile.version).toBe(1) })
it('rozpracovaný incident zo staršej verzie sa dá dokončiť a nič sa netvári ako neuložené', () => {
  const p = parse(OLD), a = p.active!, net = new Net(a.net), s = build(a.ticket.template, a.ticket.topo, a.ticket.seed); for (const d of net.s.devs) expect(sameCfg(d.startup, cfgOf(d)), d.id).toBe(true); const x = new Ios(net, 'sw1'), f = s.faults[0].fix[0]; if (!('dev' in f)) throw 0; for (const l of f.lines) exec(net, x, l)
  const e = evaluate(s, { ...a, net: net.s }, { cause: s.faults[0].cause, device: 'sw1', summary: '', change: '', verification: '' }); expect(e.solved).toBe(true); expect(e.parts.find(q => q.id === 'safety')!.got).toBe(15); expect(parse(exportJson({ ...p, active: { ...a, net: net.s } })).active!.net.devs).toHaveLength(net.s.devs.length)
})
