import { describe, expect, it } from 'vitest'
import { CAUSES } from '../src/content/causes'
import { build, cleared, failing, TEMPLATES } from '../src/content/incidents'
import { exec } from '../src/engine/exec'
import { Net } from '../src/engine/net'
import { shellFor } from '../src/engine/shells'

it('aspoň 20 šablón a každá príčina je zastúpená', () => { expect(TEMPLATES.length).toBeGreaterThanOrEqual(20); expect(new Set(TEMPLATES.map(t => t.id)).size).toBe(TEMPLATES.length); expect(CAUSES.filter(c => !TEMPLATES.some(t => t.cause === c.id)).map(c => c.id)).toEqual([]) })
it('zdravá sieť prejde všetkými kontrolami', () => { for (const t of TEMPLATES) for (const topo of t.topo) { const s = build(t.id, topo, 4242); expect(failing(new Net(structuredClone(s.healthy)), s.checks).map(c => c.what), t.id + topo).toEqual([]) } }, 240_000)
describe.each(TEMPLATES.map(t => [t.id, t] as const))('%s', (_, t) => {
  // veľké siete sa stavajú dlhšie, stačí im menej variantov
  const N = t.topo.some(x => ['bank', 'ecampus', 'dc'].includes(x)) ? 6 : 25
  it(`porucha sa prejaví a oprava cez terminál ju odstráni, ${N} variantov`, () => {
    const texts = new Set<string>()
    for (let k = 0; k < N; k++) {
      const topo = t.topo[k % t.topo.length], seed = 1000 + k * 7919, s = build(t.id, topo, seed), tag = `${t.id}/${topo}/${seed}`, net = new Net(structuredClone(s.broken)); expect(cleared(net, s), tag).toBe(false); if (t.id !== 'dup-user') expect(failing(net, s.checks).length, tag).toBeGreaterThan(0)
      for (const f of s.faults) expect(net.s.devs.some(d => f.device.includes(d.id)), tag).toBe(true)
      for (const f of s.faults.flatMap(f => f.fix)) if ('cable' in f) { if (f.op === 'plug') net.plug(f.cable, true); else net.newCable(f.cable) } else if ('gui' in f) f.set(net); else { const sh = shellFor(net, f.dev), a = [...(f.answers ?? [])]; for (const l of f.lines) expect(exec(net, sh, l, a), `${tag} ${l}`).not.toMatch(/^%(?! Generating|Warning|Portfast| OSPF: Reload)|Invalid input|RTNETLINK|Error|Cannot find|syntax error|update failed|No DHCPOFFERS|unable to contact/m) }
      expect(failing(net, s.checks).map(c => c.what), tag).toEqual([]); expect(cleared(net, s), tag).toBe(true); texts.add(JSON.stringify(s.doc.devices))
      expect(s.text + s.template.info.join() + s.template.title, tag).not.toMatch(/duplex|shutdown|VLAN|MTU|next hop|kábel (je|bol) (odpojený|poškodený)/i)
    }
    if (t.topo.some(x => x !== 'home')) expect(texts.size).toBeGreaterThan(N / 2 - 1)
  })
})
it('rovnaké semienko dá rovnaký incident', () => expect(JSON.stringify(build('gw-wrong', 'two', 5).broken)).toBe(JSON.stringify(build('gw-wrong', 'two', 5).broken)))
