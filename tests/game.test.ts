import { expect, it } from 'vitest'
import { build, type Scenario } from '../src/content/incidents'
import { exec } from '../src/engine/exec'
import { Ios } from '../src/engine/ios'
import { Linux } from '../src/engine/linux'
import { isIos, Net } from '../src/engine/net'
import { access, career, fill, pick, proven, skillState, weak } from '../src/game/adaptive'
import { evaluate, toResult } from '../src/game/evaluate'
import { newProfile } from '../src/game/profile'
import { BAD, exportJson, KEY, load, parse, save, type Disk } from '../src/game/store'
import { TEMPLATES } from '../src/content/incidents'
import type { ActiveIncident, Closing, LogItem, Result } from '../src/game/types'

const play = (s: Scenario, steps: [string, string][], closing: Partial<Closing> = {}, o: Partial<ActiveIncident> = {}) => {
  const net = new Net(structuredClone(s.broken)), log: LogItem[] = [], sh = new Map<string, Ios | Linux>()
  for (const [dev, line] of steps) { if (dev === 'plug' || dev === 'new') { if (dev === 'plug') net.plug(line, true); else net.newCable(line); log.push({ at: 0, type: 'physical', dev: '', host: '', line, cmd: line, kind: 'physical', ok: true }); continue } const f = (r: { dev: string; host: string; line: string; cmd: string; kind: LogItem['kind']; ok: boolean }) => log.push({ at: 0, type: 'command', dev: r.dev, host: r.host, line: r.line, cmd: r.cmd, kind: r.kind, ok: r.ok }); if (!sh.has(dev)) sh.set(dev, isIos(net.dev(dev)) ? new Ios(net, dev, f) : new Linux(net, dev, f)); exec(net, sh.get(dev)!, line, ['', '']) }
  const a: ActiveIncident = { ticket: { id: 'INC', template: s.template.id, topo: s.topo.id, seed: s.seed, priority: 'P3', created: '' }, mode: 'independent', startedAt: '', elapsedMs: 0, limitMs: null, net: net.s, log, hints: 0, ...o }, c: Closing = { cause: s.faults[0].cause, device: s.faults[0].device[0], summary: `Na ${s.topo.net.dev(s.faults[0].device[0]).host} bola porucha.`, change: 'Nastavenie som vrátil podľa dokumentácie.', verification: 'Ping na server aj internet prešiel.', ...closing }
  return { e: evaluate(s, a, c), a, c }
}
const srv = (s: Scenario) => s.doc.devices.find(d => d.role === 'Server' || d.role === 'Ubuntu Server')!.ip.split('/')[0]
const part = (e: ReturnType<typeof evaluate>, id: string) => e.parts.find(p => p.id === id)!

it('dobré riešenie dostane plný počet, dve rôzne cesty rovnako', () => {
  const s = build('duplex-server', 'home', 9), test: [string, string][] = [['u0', `iperf3 -c ${srv(s)} -t 1`]]
  const a = play(s, [['u0', `ping -c 2 ${srv(s)}`], ['sw2', 'en'], ['sw2', 'sh int fa0/1'], ['sw2', 'conf t'], ['sw2', 'int fa0/1'], ['sw2', 'speed auto'], ['sw2', 'duplex auto'], ['sw2', 'end'], ['sw2', 'wr'], ...test])
  const b = play(s, [['srv', 'ethtool eth0'], ['u0', `ping -c 2 ${srv(s)}`], ['srv', 'sudo ethtool -s eth0 speed 100 duplex full'], ...test]); expect(a.e.solved && b.e.solved).toBe(true); expect(a.e.score, JSON.stringify(a.e.parts)).toBe(100); expect(b.e.score, JSON.stringify(b.e.parts)).toBe(100)
})
it('hádanie, neuložená konfigurácia a zbytočné zmeny stoja body', () => {
  const s = build('port-shut', 'home', 3), e = play(s, [['sw1', 'en'], ['sw1', 'conf t'], ['sw1', 'int fa0/1'], ['sw1', 'no shut'], ['sw1', 'int fa0/9'], ['sw1', 'shut'], ['r1', 'en'], ['r1', 'conf t'], ['r1', 'ip route 9.9.9.0 255.255.255.0 10.10.20.2']], { cause: 'cable', summary: 'x', change: '', verification: '' }).e
  expect(e.solved).toBe(true); expect(part(e, 'cause').got).toBe(7); expect(part(e, 'diagnostics').got).toBeLessThan(8); expect(part(e, 'verification').got).toBe(0); expect(part(e, 'safety').got).toBeLessThan(6); expect(part(e, 'documentation').got).toBe(0)
})
it('nevyriešený incident nedostane body za opravu a povie, čo nejde', () => { const s = build('gw-missing', 'two', 8), e = play(s, []).e; expect(e.solved).toBe(false); expect(part(e, 'fixed').got).toBe(0); expect(e.left.join()).toContain('na internet') })
it('pri dvoch poruchách oprava jednej nestačí', () => { const s = build('multi-user', 'home', 8), f = s.faults[0].fix[0]; expect('cable' in f).toBe(true); const e = play(s, [['plug', (f as { cable: string }).cable]]).e; expect(e.solved).toBe(false); expect(part(e, 'fixed').notes.join()).toContain('iba časť') })
it('hodnotenie nemení sieť hráča', () => { const s = build('arp-router', 'home', 4), x = play(s, []); const before = JSON.stringify(x.a.net); evaluate(s, x.a, x.c); expect(JSON.stringify(x.a.net)).toBe(before) })

const disk = (o: Record<string, string> = {}): Disk & { o: Record<string, string> } => ({ o, read: k => o[k] ?? null, write: (k, v) => { o[k] = v } })
it('profil a rozpracovaný incident prežijú uloženie, export a import', () => { const s = build('loop', 'branch', 6), p = { ...newProfile(), active: play(s, [['u0', 'ping -c 1 198.51.100.10']]).a }, d = disk(); save(d, p); const q = load(d).profile; expect(q).toEqual(p); expect(parse(exportJson(p))).toEqual(p); const n = new Net(q.active!.net); expect(n.lookup(n.dev('r1'), 0xc633640a)).not.toBeNull() })
it('poškodené dáta sa odložia bokom, cudzí a novší súbor odmietne', () => { const d = disk({ [KEY]: '{zle' }); expect(load(d).damaged).toBe(true); expect(d.o[BAD]).toBe('{zle'); expect(() => parse('[]')).toThrow('nie je profil'); expect(() => parse('{"version":9}')).toThrow('novšej'); const p = parse('{"version":1,"modules":{"c1.1":"practice","c1.2":"hack"},"settings":{"terminalFont":"x","theme":"light"},"tickets":[1]}'); expect(p.modules).toEqual({ 'c1.1': 'practice' }); expect(p.settings.theme).toBe('light'); expect(p.settings.terminalFont).toBe(14); expect(p.tickets).toEqual([]) })

const res = (template: string, o: Partial<Result> = {}): Result => { const t = TEMPLATES.find(x => x.id === template)!; return { ticket: { id: 'x', template, topo: t.topo[0], seed: 1, priority: 'P3', created: '' }, mode: 'independent', finishedAt: '2026-12-26T10:00:00Z', elapsedMs: 6e5, closing: { cause: t.cause, device: '', summary: '', change: '', verification: '' }, actual: { cause: t.cause, device: '' }, parts: [], score: 90, solved: true, hints: 0, commands: [], skills: t.needs, ...o } }
it('odomykanie podľa modulov a vedomostí, CCNA 2 sa dá označiť bez CCNA 1', () => {
  const p = newProfile(), T = (id: string) => TEMPLATES.find(t => t.id === id)!; expect(access(p, T('gw-missing'))).toBe('open'); expect(access(p, T('arp-user'))).toBe('learn'); expect(access(p, T('mask-user'))).toBe('ahead'); expect(access({ ...p, modules: { ...p.modules, 'c1.11': 'theory' } }, T('mask-user'))).toBe('open'); expect(skillState({ modules: { 'c2.14': 'practice' }, skills: {} }, 'routing')).toBe('practice')
})
it('front rešpektuje učivo a neopakuje šablóny', () => { const p = fill(newProfile(), 5, new Date('2026-12-26T10:00:00Z')); expect(p.tickets).toHaveLength(6); expect(new Set(p.tickets.map(t => t.template)).size).toBe(6); expect(p.tickets[0].id).toBe('INC-2026-0001'); for (const t of p.tickets) expect(access(p, TEMPLATES.find(x => x.id === t.template)!)).not.toBe('ahead') })
it('slabé miesta sa vyberajú častejšie', () => { const h = Array.from({ length: 4 }, () => res('arp-user', { score: 20, solved: false })), p = { ...newProfile(), history: h }; expect(weak(h).map(w => w.id)).toContain('arp'); const n = (q: typeof p) => Array.from({ length: 200 }, (_, k) => pick(q, k * 31 + 1).t).filter(t => t.needs.includes('arp')).length; expect(n(p)).toBeGreaterThan(n({ ...p, history: [] }) * 1.3) })
it('praktické zvládnutie a kariéra chcú samostatné riešenia', () => { const ids = ['cable-user', 'port-shut', 'nic-server', 'ip-user', 'gw-missing', 'gw-wrong'], h = ids.map(x => res(x)); expect(proven(h, 'gateway')).toBe(true); expect(proven(h.map(x => ({ ...x, hints: 1 })), 'gateway')).toBe(false); expect(career([]).name).toBe('IT Support Intern'); expect(career(h).name).toBe('Junior Network Technician'); expect(career(h.map(x => ({ ...x, mode: 'training' as const }))).index).toBe(0); expect(career(Array.from({ length: 50 }, () => res('cable-user'))).index).toBe(0) })
it('výsledok má všetko pre štatistiky', () => { const s = build('cable-user', 'home', 2), x = play(s, [['u0', 'ip a']]); expect(toResult(s, x.a, x.c, '2026-12-26T10:00:00Z')).toMatchObject({ actual: { cause: 'cable' }, commands: ['ip addr'], solved: false }) })
