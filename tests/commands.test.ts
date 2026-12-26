import { expect, it } from 'vitest'
import { COMMANDS, docFor } from '../src/content/commands'
import { SKILLS } from '../src/content/curriculum'
import { TOPO, warm } from '../src/content/topologies'
import { exec } from '../src/engine/exec'
import { Ios } from '../src/engine/ios'
import { Linux } from '../src/engine/linux'

it.each(COMMANDS.map(c => [c.id, c] as const))('%s: ukážka naozaj beží', (_, c) => { const t = TOPO.home(3); warm(t); if (/tcpdump/.test(c.id)) t.net.s.t += 0; const sh = c.os === 'ios' ? new Ios(t.net, c.example.dev) : new Linux(t.net, c.example.dev); if (c.id === 'linux:tcpdump') { const src = t.net.dev('u0'); t.net.sendIp(src, { src: src.ifs[0].ip[0].a, dst: t.net.dev('srv').ifs[0].ip[0].a, ttl: 64, proto: 1, df: true, len: 84, icmp: { type: 8, code: 0, id: 9, seq: 1, len: 56 } }) } for (const l of c.example.lines) expect(exec(t.net, sh, l, ['', '']), l).not.toMatch(/^%(?!SYS|CLEAR)|Invalid input|Incomplete|Error:|not found|nepodporuje|RTNETLINK/m) })
it('položky sú úplné a jedinečné', () => { expect(new Set(COMMANDS.map(c => c.id)).size).toBe(COMMANDS.length); for (const c of COMMANDS) { expect(c.purpose && c.output.length && c.when.length && c.output.every(o => o.part && o.text) && c.args.every(a => a.name && a.text), c.id).toBeTruthy(); for (const s of c.skills) expect(SKILLS.some(x => x.id === s), s).toBe(true) } })
it('príkaz sa priradí k správnej položke', () => { expect(docFor('ios', 'show ip interface brief')!.id).toBe('ios:show ip interface brief'); expect(docFor('ios', 'show interfaces FastEthernet0/1')!.id).toBe('ios:show interfaces'); expect(docFor('linux', 'ip route get 1.1.1.1')!.id).toBe('linux:ip route get'); expect(docFor('ios', 'write memory')!.id).toContain('copy running'); expect(docFor('linux', 'xyz')).toBeUndefined() })
it('každý show a test príkaz IOS má svoju položku', () => { const t = TOPO.home(1), miss: string[] = []; for (const id of ['r1', 'sw1']) { const x = new Ios(t.net, id) as unknown as { cmds: Record<string, { p: string[]; kind: string }[]> }; for (const m of Object.values(x.cmds)) for (const c of m) { const s = c.p.join(' '); if ((c.kind === 'diag' || c.kind === 'test') && !docFor('ios', s) && !/clock|history|show ip interface( IF)?$|show cdp$/.test(s)) miss.push(s) } } expect(miss).toEqual([]) })
