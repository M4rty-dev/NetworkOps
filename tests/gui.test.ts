import { expect, it } from 'vitest'
import { wlanTopo } from '../src/content/topologies2'
import type { Ran } from '../src/engine/cli'
import { exec } from '../src/engine/exec'
import { guiText, wifiClients } from '../src/engine/gui'
import { shellFor } from '../src/engine/shells'
import { addDevice, connect, emptyNet, parseNet, placeWifi } from '../src/game/lab'

const X = (n: ReturnType<typeof emptyNet>, d: string, ...l: string[]) => { const s = shellFor(n, d); return l.map(x => exec(n, s, x)).join('') }
it('webová správa WLC: úkony, chyby a záznam slovami', () => {
  const n = wlanTopo(3).net, log: Ran[] = [], sh = shellFor(n, 'wlc', r => log.push(r)), W = n.dev('wlc').wl!, a = n.dev('ap1').host
  expect(exec(n, sh, 'gui wlan add') + exec(n, sh, 'gui wlan 3 ssid Dve slova')).toBe(''); expect(W.wlans[2]).toMatchObject({ id: 3, ssid: 'Dve slova', on: false }); expect(exec(n, sh, 'gui wlan 3 ssid Firma')).toContain('už iná sieť má'); expect(exec(n, sh, 'gui wlan 3 sec wpa2') + exec(n, sh, 'gui wlan 3 on yes')).toContain('zadaj heslo'); expect(exec(n, sh, 'gui wlan 3 key 1234')).toContain('8 až 63'); expect(exec(n, sh, 'gui wlan 3 vlan 5000')).toContain('1 až 4094')
  expect(exec(n, sh, `gui ap ${a} channel 2.4 36`)).toContain('nie je povolený'); expect(exec(n, sh, `gui ap ${a} channel 2.4 11`)).toBe(''); expect(n.dev('ap1').wl!.radios![0].ch).toBe(11); expect(exec(n, sh, 'gui ap cudzie channel 5 36')).toContain('nie je na tento controller'); expect(exec(n, sh, 'gui radius 10.0.0.999 x')).toContain('Neplatná'); expect(X(n, 'ap1', 'gui wlan add')).toContain('spravuje WLC')
  expect(log.filter(l => !l.ok).length).toBe(7); expect(log[0]).toMatchObject({ kind: 'config', cmd: 'gui wlan add', line: 'Web: pridaná nová sieť' }); expect(guiText(['gui', 'ap', 'AP1', 'width', '5', '40'])).toBe('Web: AP1, 5 GHz šírka 40 MHz'); expect(wifiClients(n, n.dev('wlc')).map(c => c.d.id)).toEqual(['u0', 'u1', 'u2'])
})
it('sandbox: L3 switch, AP a notebook tvoria funkčnú sieť, vzdialenosť určuje signál', () => {
  const n = emptyNet(), r = addDevice(n, 'router', 400, 100), l3 = addDevice(n, 'l3', 400, 200), ap = addDevice(n, 'ap', 400, 300), nb = addDevice(n, 'laptop', 400, 400); addDevice(n, 'wlc', 700, 200); expect(n.s.devs.map(d => d.host)).toEqual(['R1', 'D1', 'AP1', 'nb1', 'WLC1']); expect(new Set(n.s.devs.flatMap(d => d.ifs.map(i => i.mac))).size).toBe(n.s.devs.flatMap(d => d.ifs).length)
  expect(connect(n, r.id, 'GigabitEthernet0/0/0', l3.id, 'GigabitEthernet1/0/24')).toBe(true); expect(connect(n, ap.id, 'GigabitEthernet0', l3.id, 'GigabitEthernet1/0/1')).toBe(true); X(n, r.id, 'enable', 'configure terminal', 'interface g0/0/0', 'ip address 192.168.1.1 255.255.255.0', 'no shutdown', 'ip dhcp pool A', 'network 192.168.1.0 255.255.255.0', 'default-router 192.168.1.1'); expect(X(n, ap.id, 'gui wlan add', 'gui wlan 1 ssid Doma', 'gui wlan 1 sec wpa2', 'gui wlan 1 key Tajne-123', 'gui wlan 1 on yes')).toBe(''); n.advance(40_000)
  expect(X(n, nb.id, 'nmcli dev wifi connect Doma password Tajne-123')).toContain('successfully'); n.advance(60_000); expect(n.reach(n.dev(nb.id), n.dev(r.id).ifs[0].ip[0].a)).toBe(true); nb.x = 4000; placeWifi(n, nb.id); expect(nb.ifs[0].wifi!.as).toBeNull(); expect(() => parseNet(JSON.stringify(n.s))).not.toThrow(); const bad = structuredClone(n.s); delete bad.devs.find(d => d.kind === 'ap')!.wl; expect(() => parseNet(JSON.stringify(bad))).toThrow()
})
