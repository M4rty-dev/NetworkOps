import { expect, it } from 'vitest'
import { COURSES8, EXAMS, MODULES, OUTLINE8, SKILLS, THEORY } from '../src/content/curriculum'
import { LABS } from '../src/content/labs'
import { coverOf } from '../src/content/modules'
import { macNet } from '../src/content/labnets'
import { exec } from '../src/engine/exec'
import { ip } from '../src/engine/ip'
import { filterOf, line } from '../src/engine/linux'
import { Mac } from '../src/engine/mac'
import { bankTopo, vpnTopo } from '../src/content/topologies3'
import type { Frame } from '../src/engine/types'

it('osnova v8 má 45 modulov a každý ukazuje na existujúci obsah', () => {
  expect(COURSES8.map(c => OUTLINE8.filter(o => o.course === c[0]).length)).toEqual([17, 15, 13])
  for (const o of OUTLINE8) { expect(o.from.length, o.title).toBeGreaterThan(0); for (const m of o.from) expect(MODULES.some(x => x.id === m), o.title).toBe(true) }
  expect(MODULES.filter(m => !OUTLINE8.some(o => o.from.includes(m.id))).map(m => m.id)).toEqual(['c3.9'])
})
it('pokrytie: nič nie je označené ako simulované bez úloh, incidentov a príkazov', () => {
  for (const e of EXAMS) for (const t of e.topics) { for (const m of t.mods) expect(MODULES.some(x => x.id === m), t.id).toBe(true); for (const s of t.skills) expect(SKILLS.some(x => x.id === s), t.id + s).toBe(true); const c = coverOf(t, LABS); expect(c.theory, t.id).toBeGreaterThan(0); if (t.cover === 'sim') expect(c.labs && c.commands, `${e.id} ${t.id}`).toBeTruthy(); if (t.cover === 'part') expect(t.note.length, t.id).toBeGreaterThan(5) }
  for (const m of Object.keys(THEORY)) expect(MODULES.some(x => x.id === m)).toBe(true)
})
it('macOS: nastavenie siete, brána a príkazy, ktoré tam nie sú', () => {
  const n = macNet(5), m = new Mac(n, 'mac'), run = (l: string) => exec(n, m, l)
  expect(m.prompt()).toBe('admin@mac-dizajn ~ % '); expect(run('ip addr')).toBe('zsh: command not found: ip\n'); expect(run('ifconfig en0')).toContain('inet 10.4.0.20 netmask 0xffffff00 broadcast 10.4.0.255'); expect(run('networksetup -getinfo Ethernet')).toContain('Router: 10.4.0.1')
  expect(run('networksetup -setmanual Ethernet 10.4.0.30 255.255.255.0 10.4.0.1')).toContain('admin privileges'); run('sudo networksetup -setmanual Ethernet 10.4.0.30 255.255.255.0 10.4.0.254'); expect(n.reach(n.dev('mac'), ip('10.5.0.10'), 2)).toBe(false); expect(run('netstat -rn')).toContain('10.4.0.254'); run('sudo networksetup -setmanual Ethernet 10.4.0.30 255.255.255.0 10.4.0.1'); expect(n.reach(n.dev('mac'), ip('10.5.0.10'))).toBe(true); expect(run('ping -c 1 10.5.0.10')).toContain('1 received'); expect(run('route -n get 10.5.0.10')).toContain('gateway: 10.4.0.1')
})
it('tcpdump a filter poznajú protokoly CCNA 3', () => {
  const seen = new Map<string, string>(), P = ['ospf', 'vrrp', 'esp', 'isakmp', 'ntp', 'syslog'], F = P.map(p => [p, filterOf(p)!] as const), look = (f: Frame) => { for (const [p, g] of F) if (!seen.has(p) && g(f)) seen.set(p, line(f)) }
  const v = vpnTopo(3).net; for (const d of ['r1', 'r2']) v.dev(d).sa = []; v.onCapture(c => look(c.f)); v.reach(v.dev('u0'), v.dev('srv').ifs[0].ip[0].a, 8); const b = bankTopo(3).net; b.onCapture(c => look(c.f)); b.advance(140_000); for (const d of b.s.devs) if (d.misc.some(x => x.startsWith('logging host'))) { b.log(d, '%SYS-5-CONFIG_I: test'); break } b.advance(500)
  expect(seen.get('ospf')).toMatch(/OSPFv2, \S+.*Router-ID/); expect(seen.get('esp')).toMatch(/ESP\(spi=0x[0-9a-f]{8},seq=0x/); expect(seen.get('isakmp')).toContain('isakmp: phase'); expect(seen.get('ntp')).toContain('NTPv4'); expect(seen.get('syslog')).toContain('SYSLOG local7.notice')
})
