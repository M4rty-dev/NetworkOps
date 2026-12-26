import { expect, it } from 'vitest'
import { exec } from '../src/engine/exec'
import { Ios } from '../src/engine/ios'
import { Linux } from '../src/engine/linux'
import { ip } from '../src/engine/ip'
import { addDevice, connect, emptyNet, freePorts, parseNet, removeCable, removeDevice } from '../src/game/lab'
import { TOPO } from '../src/content/topologies'

it('vlastná sieť od nuly: dve LAN cez router sa dajú nastaviť terminálom', () => {
  const n = emptyNet(), r = addDevice(n, 'router', 0, 0), s = addDevice(n, 'switch', 0, 0), a = addDevice(n, 'linux', 0, 0), b = addDevice(n, 'server', 0, 0)
  expect(new Set(n.s.devs.flatMap(d => d.ifs.map(i => i.mac))).size).toBe(n.s.devs.flatMap(d => d.ifs).length)
  expect(connect(n, a.id, 'eth0', s.id, 'FastEthernet0/3')).toBe(true); expect(connect(n, s.id, 'GigabitEthernet0/1', r.id, 'GigabitEthernet0/0/0')).toBe(true); expect(connect(n, b.id, 'eth0', r.id, 'GigabitEthernet0/0/1')).toBe(true); expect(connect(n, b.id, 'eth0', s.id, 'FastEthernet0/4')).toBe(false); expect(freePorts(n, s.id)).not.toContain('FastEthernet0/3')
  const x = new Ios(n, r.id); for (const l of ['en', 'conf t', 'int g0/0/0', 'ip add 10.0.1.1 255.255.255.0', 'no shut', 'int g0/0/1', 'ip add 10.0.2.1 255.255.255.0', 'no shut', 'end', 'wr', '']) exec(n, x, l)
  const u = new Linux(n, a.id), v = new Linux(n, b.id); for (const l of ['sudo ip addr add 10.0.1.10/24 dev eth0', 'sudo ip route add default via 10.0.1.1']) exec(n, u, l); for (const l of ['sudo ip addr add 10.0.2.10/24 dev eth0', 'sudo ip route add default via 10.0.2.1']) exec(n, v, l)
  expect(exec(n, u, 'ping -c 3 10.0.2.10')).toContain('ttl=63'); expect(n.reach(n.dev(b.id), ip('10.0.1.10'))).toBe(true)
  removeCable(n, n.s.cables[1].id); expect(n.reach(n.dev(a.id), ip('10.0.2.10'))).toBe(false); removeDevice(n, s.id); expect(n.s.cables).toHaveLength(1)
})
it('uložená topológia sa načíta, poškodenú odmietne', () => { const s = TOPO.branch(4).net.s; expect(parseNet(JSON.stringify({ name: 'x', net: s }))).toEqual(s); expect(() => parseNet('x')).toThrow('JSON'); expect(() => parseNet('{}')).toThrow('topológiu'); const z = structuredClone(s); z.cables[0].a.i = 'nic'; expect(() => parseNet(JSON.stringify(z))).toThrow('topológiu') })
