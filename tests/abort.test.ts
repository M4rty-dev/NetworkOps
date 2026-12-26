import { expect, it } from 'vitest'
import { TOPO } from '../src/content/topologies'
import type { Ran } from '../src/engine/cli'
import { Ios } from '../src/engine/ios'
import { Linux } from '../src/engine/linux'

it('Ctrl+C ukončí ping, zapíše ho do histórie a nechá súhrn', () => {
  const { net } = TOPO.home(2), log: Ran[] = [], sh = new Linux(net, 'u0', r => log.push(r)), g = sh.run('ping 10.10.20.50'); let out = ''
  for (let k = 0; k < 12; k++) { const n = g.next(''); if (typeof n.value === 'string') out += n.value; else if (n.value && 'sim' in n.value) net.until(n.value.sim, n.value.max) }
  g.return(); expect(out).toContain('bytes from 10.10.20.50'); expect(sh.sum).toMatch(/packets transmitted, \d+ received/); expect(log).toMatchObject([{ kind: 'test', ok: true, cmd: 'ping 10.10.20.50' }])
})
it('prerušený ping v IOS sa tiež zaznamená', () => { const { net } = TOPO.home(2), log: Ran[] = [], sh = new Ios(net, 'r1', r => log.push(r)), g = sh.run('ping 10.10.10.99'); for (let k = 0; k < 4; k++) { const n = g.next(''); if (n.value && typeof n.value !== 'string' && 'sim' in n.value) net.until(n.value.sim, n.value.max) } g.return(); expect(log).toMatchObject([{ kind: 'test', ok: false }]) })
