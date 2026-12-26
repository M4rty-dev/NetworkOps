import { expect, it } from 'vitest'
import { LESSONS } from '../src/content/lessons'
import { exec } from '../src/engine/exec'
import { Builder } from '../src/engine/net'
import { shellFor } from '../src/engine/shells'

/** Každý príkaz z ukážok vo výklade musí simulátor poznať, inak by výklad učil niečo, čo sa nedá vyskúšať. */
const lab = () => { const b = new Builder(3); b.router('r', 'R1', { 'Gi0/0/0': { ip: '10.0.1.1/24' }, 'Gi0/0/1': { ip: '10.0.12.1/30' }, 'Gi0/1/0': { ip: '10.0.13.1/30' } }); b.switch('s', 'SW1', null); b.l3('d', 'D1'); b.host('u', 'fedora', '10.0.1.9/24', '10.0.1.1'); b.host('w', 'nb', undefined, null, { nic: 'wlan0' }); b.s.devs.at(-1)!.ifs[0].wifi = { ssid: '', sec: 'open', key: '', dist: {}, bands: ['2.4'] }; b.cable('r:Gi0/0/0', 's:Gi0/1'); b.cable('u:eth0', 's:Fa0/1'); b.s.devs.find(x => x.id === 'u')!.files = { '~/inventory.ini': '[routery]\nR1 ansible_host=10.0.1.1 ansible_user=x ansible_password=y\n' }; return b.done() }
const RE = /^([A-Za-z][\w-]*)(\([\w-]+\))?([#>]) (.+)$/, IFM: Record<string, string> = { s: 'interface fa0/5', d: 'interface g1/0/5', r: 'interface g0/0/1' }
it.each(LESSONS.map(l => [l.module, l] as const))('%s: príkazy z výkladu simulátor pozná', (_, l) => {
  const bad: string[] = []
  for (const x of l.sections) if (x.pre) {
    const n = lab(), sh = new Map<string, ReturnType<typeof shellFor>>(), run = (id: string, c: string) => { if (!sh.has(id)) sh.set(id, shellFor(n, id)); return exec(n, sh.get(id)!, c, ['', 'yes', 'x', 'x']) }
    for (const raw of x.pre.split('\n')) {
      const m = RE.exec(raw), u = /^\w+@([\w-]+):~\$ (.+?)(?: {3,}.*)?$/.exec(raw); if (u) { if (u[2].includes('<<')) continue; const o = run(u[1].startsWith('nb') ? 'w' : 'u', u[2].replace(/^sudo tcpdump/, 'sudo tcpdump -c 0')); if (/command not found|Usage:|nepodporuje|simulátor pozná/.test(o)) bad.push(raw + ' => ' + o.trim()); continue } if (!m) continue
      const id = /^(SW|Switch)/.test(m[1]) ? 's' : m[1].startsWith('D') ? 'd' : 'r', mode = m[2] ?? '', cur = () => /\(([\w-]+)\)#$/.exec(sh.get(id)?.prompt() ?? '')?.[0] ?? '', line = m[4].replace(/s0\/1\/0/, 'g0/1/0')
      if (m[3] === '#' && !/#$/.test(sh.get(id)?.prompt() ?? '')) run(id, 'enable'); if (mode && !cur()) run(id, 'configure terminal'); if (!mode && cur()) run(id, 'end')
      if (mode.startsWith('(config-if') && !cur().startsWith('(config-if')) run(id, IFM[id]); const o = run(id, line); if (/Invalid input|Incomplete command|Ambiguous|Unknown command|% Bad/.test(o)) bad.push(raw + ' => ' + o.trim())
    }
  }
  expect(bad).toEqual([])
})
