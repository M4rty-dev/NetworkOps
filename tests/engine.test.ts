import { expect, it } from 'vitest'
import { addrOf, TOPO, warm } from '../src/content/topologies'
import { exec } from '../src/engine/exec'
import { Ios } from '../src/engine/ios'
import { ip, macColon, str } from '../src/engine/ip'
import { Linux } from '../src/engine/linux'
import { Net, shortIf } from '../src/engine/net'
import type { Captured, Device } from '../src/engine/types'

const lab = () => { const t = TOPO.home(1), net = t.net, f = net.dev('u0'), s = net.dev('srv'), r = net.dev('r1'); return { t, net, f, s, r, I: (d: Device, n: string) => d.ifs.find(i => shortIf(i.name) === n)! } }
const ios = (net: Net, id: string, ...l: string[]) => { const x = new Ios(net, id); let o = ''; for (const y of l) o = exec(net, x, y); return o }
const sh = (net: Net, id: string, l: string) => exec(net, new Linux(net, id), l)
const SRV = ip('10.10.20.50')

it('lokálny ping funguje bez routera', () => { const { net, r, f } = lab(); r.on = false; net.refresh(); expect(net.reach(f, ip('10.10.10.2'))).toBe(true); expect(net.reach(f, SRV, 1)).toBe(false) })
it('dve LAN komunikujú cez router, TTL klesá iba na routeri', () => {
  const { net, f, s } = lab(), cap: Captured[] = []; net.reach(f, SRV); net.onCapture(c => cap.push(c)); const e = net.echo(f, SRV)!; expect(e.p.icmp!.type).toBe(0); expect(e.p.ttl).toBe(63)
  const at = (d: string, i: string, dir: string) => cap.find(c => c.d === d && shortIf(c.i) === i && c.dir === dir && c.f.ip?.icmp?.type === 8)!.f
  expect(at('u0', 'eth0', 'out').ip!.ttl).toBe(64); expect(at('sw1', 'Gi0/1', 'out').ip!.ttl).toBe(64); expect(at('sw2', 'Gi0/1', 'in').ip!.ttl).toBe(63); expect(at('srv', 'eth0', 'in').ip!.ttl).toBe(63)
  // Ethernet rámec sa na routeri vymení, IP adresy zostanú
  const r = net.dev('r1'); expect(at('u0', 'eth0', 'out').dst).toBe(r.ifs[0].mac); expect(at('srv', 'eth0', 'in').src).toBe(r.ifs[1].mac); expect(at('srv', 'eth0', 'in').dst).toBe(s.ifs[0].mac); expect(at('srv', 'eth0', 'in').ip!.src).toBe(ip('10.10.10.50'))
})
it('ARP sa pýta na next hop, nie na vzdialený cieľ', () => { const { net, f } = lab(), who: string[] = []; net.onCapture(c => { if (c.d === 'u0' && c.dir === 'out' && c.f.arp?.op === 1) who.push(str(c.f.arp.tip)) }); net.reach(f, SRV); expect(new Set(who)).toEqual(new Set(['10.10.10.1'])); expect(f.arp.some(a => a.ip === SRV)).toBe(false) })
it('chybná gateway: vlastná LAN ide, vzdialená nie', () => { const { net, f } = lab(); f.routes[0].nh = ip('10.10.10.9'); expect(net.reach(f, ip('10.10.10.2'))).toBe(true); expect(sh(net, 'u0', 'ping -c 2 10.10.20.50')).toMatch(/From 10\.10\.10\.50 icmp_seq=1 Destination Host Unreachable/) })
it('shutdown preruší, no shutdown obnoví', () => {
  const { net, f } = lab(); expect(ios(net, 'r1', 'en', 'conf t', 'int g0/0/1', 'shut', 'end', 'sh ip int br')).toMatch(/GigabitEthernet0\/0\/1\s+10\.10\.20\.1\s+YES NVRAM\s+administratively down\s+down/); expect(net.reach(f, SRV, 2)).toBe(false); expect(sh(net, 'u0', 'ping -c 1 10.10.20.50')).toMatch(/From 10\.10\.10\.1 icmp_seq=1 Destination Host Unreachable|100% packet loss/)
  ios(net, 'r1', 'en', 'conf t', 'int g0/0/1', 'no shut'); expect(net.reach(f, SRV)).toBe(true)
})
it('chýbajúca cesta späť: žiadosť dorazí, odpoveď nie', () => { const { net, f, s } = lab(); s.routes = []; let seen = 0; net.onCapture(c => { if (c.d === 'srv' && c.dir === 'in' && c.f.ip?.icmp?.type === 8) seen++ }); expect(net.echo(f, SRV)).toBeNull(); expect(net.echo(f, SRV)).toBeNull(); expect(seen).toBeGreaterThan(0) })
it('longest prefix match a administrative distance', () => {
  const { net, r } = lab(); r.routes.push({ n: ip('10.10.20.0'), p: 25, nh: ip('10.10.10.2'), ad: 1 }, { n: ip('172.16.0.0'), p: 16, nh: ip('10.10.10.2'), ad: 200 }, { n: ip('172.16.0.0'), p: 16, nh: ip('10.10.20.2'), ad: 5 })
  expect(net.lookup(r, SRV)!.p).toBe(25); expect(str(net.lookup(r, ip('172.16.9.9'))!.nh!)).toBe('10.10.20.2'); expect(net.lookup(r, ip('8.8.8.8'))!.p).toBe(0); expect(ios(net, 'r1', 'sh ip ro')).toContain('S        10.10.20.0/25 [1/0] via 10.10.10.2')
})
it('TTL: traceroute a slučka', () => {
  const { net, r } = lab(); expect(sh(net, 'u0', 'traceroute -n 10.10.20.50')).toMatch(/ 1 .*10\.10\.10\.1.*\n 2 .*10\.10\.20\.50/s); expect(sh(net, 'u0', 'ping -c 1 -t 1 10.10.20.50')).toMatch(/From 10\.10\.10\.1 icmp_seq=1 Time to live exceeded/)
  net.dev('isp').routes.push({ n: ip('172.20.0.0'), p: 16, nh: ip('192.168.100.10'), ad: 1 }); expect(r.routes.length).toBe(1); expect(sh(net, 'u0', 'ping -c 2 172.20.1.1')).toContain('Time to live exceeded')
})
it('MTU: DF vráti frag needed, bez DF sa paket rozdelí a poskladá', () => { const { net, r, f } = lab(); r.ifs[1].mtu = 1400; expect(sh(net, 'u0', 'ping -c 1 -M do -s 1450 10.10.20.50')).toContain('Frag needed and DF set (mtu = 1400)'); expect(net.reach(f, SRV)).toBe(true); expect(net.echo(f, SRV, { len: 1450 })!.p.icmp!.type).toBe(0); expect(sh(net, 'u0', 'ping -c 1 -M do -s 1473 10.10.20.50')).toContain('local error: message too long, mtu=1500') })
it('duplex mismatch: počítadlá na správnych stranách a pomalý prenos', () => {
  const { net, f, I } = lab(), sw = net.dev('sw1'), good = net.flow(f, SRV).mbps; I(sw, 'Fa0/1').speed = 100; I(sw, 'Fa0/1').duplex = 'full'; net.refresh(); const a = net.link(f, f.ifs[0]), b = net.link(sw, I(sw, 'Fa0/1')); expect([a.dup, b.dup, a.mismatch]).toEqual(['half', 'full', true])
  const slow = net.flow(f, SRV).mbps; expect(good).toBeGreaterThan(80); expect(slow).toBeLessThan(good / 5); expect(f.ifs[0].c.late).toBeGreaterThan(0); expect(I(sw, 'Fa0/1').c.crc).toBeGreaterThan(0); expect(net.reach(f, SRV)).toBe(true); expect(ios(net, 'sw1', 'sh int status')).toMatch(/Fa0\/1 .*connected\s+1\s+full\s+100/)
})
it('odlišná rýchlosť zhodí linku, jumbo rámce cez MTU 1500 neprejdú', () => { const { net, f, s, I } = lab(), sw = net.dev('sw1'); I(sw, 'Fa0/1').speed = 10; f.ifs[0].speed = 100; net.refresh(); expect(net.link(f, f.ifs[0]).why).toBe('speed'); const l = lab(); l.f.ifs[0].mtu = l.s.ifs[0].mtu = 9000; l.r.ifs.forEach(i => { i.mtu = 9000 }); expect(l.net.reach(l.f, SRV)).toBe(true); expect(l.net.flow(l.f, SRV).why).toBe('blackhole'); expect(s.ifs[0].mtu).toBe(1500) })
it('switch sa učí MAC adresy a neznámy cieľ rozošle', () => { const { net, f } = lab(); net.reach(f, ip('10.10.10.1')); expect(net.dev('sw1').macs.find(m => m.mac === f.ifs[0].mac)!.port).toBe('FastEthernet0/1'); expect(ios(net, 'sw1', 'sh mac add')).toMatch(/DYNAMIC\s+Fa0\/1/) })
it('Cisco stratí prvý ping, kým nepozná MAC', () => { const { net } = lab(); expect(ios(net, 'r1', 'ping 10.10.20.50')).toContain('.!!!!\nSuccess rate is 80 percent (4/5)'); expect(ios(net, 'r1', 'ping 10.10.20.50')).toContain('!!!!!\nSuccess rate is 100 percent (5/5)') })
it('duplicitná IP: router to zaloguje', () => { const { net, f } = lab(); f.ifs[0].ip[0].a = ip('10.10.10.1'); net.announce(f, f.ifs[0]); net.advance(100); expect(net.dev('r1').log.at(-1)!.m).toMatch(/%IP-4-DUPADDR: Duplicate address 10\.10\.10\.1 on GigabitEthernet0\/0\/0/) })
it('stav prežije uloženie a determinizmus platí', () => { const a = TOPO.two(77), b = TOPO.two(77); warm(a); warm(b); expect(JSON.stringify(a.net.s)).toBe(JSON.stringify(b.net.s)); const c = new Net(JSON.parse(JSON.stringify(a.net.s))); expect(c.reach(c.dev('u0'), addrOf(c, 'srv'))).toBe(true) })
it('IOS: skratky, pomoc, Tab a chyby', () => {
  const { net } = lab(), x = new Ios(net, 'r1'), run = (l: string) => exec(net, x, l); expect(run('conf t')).toContain('% Invalid input'); run('en'); expect(x.prompt()).toBe('R1#'); expect(run('sh')).toContain('% Incomplete'); expect(run('c')).toContain('% Ambiguous command:  "c"'); expect(x.tab('sh ip ro')).toBe('sh ip route '); expect(x.help('sh ip ')).toContain('interface'); expect(x.help('sh?'.slice(0, 2))).toBe('show\n'); expect(run('show ip rute')).toMatch(/^ {11}\^/); expect(run('show vtp status')).toContain('zatiaľ nepodporuje')
  run('conf t'); expect(x.prompt()).toBe('R1(config)#'); run('int gi0/0/0'); expect(x.prompt()).toBe('R1(config-if)#'); expect(run('do sh ip int br')).toContain('GigabitEthernet0/0/0'); expect(run('ip address 10.10.20.9 255.255.255.0')).toContain('overlaps with GigabitEthernet0/0/1'); expect(run('ip address 10.10.10.0 255.255.255.0')).toContain('Bad mask /24'); run('hostname X'); expect(x.prompt()).toBe('X(config)#'.replace('(config)', '(config-if)')); run('end'); expect(run('sh run | include hostname')).toBe('hostname X\n'); expect(run('sh start | i hostname')).toBe('hostname R1\n')
})
it('reload zahodí neuloženú konfiguráciu, po uložení ju zachová', () => { const { net } = lab(), x = new Ios(net, 'r1'); for (const l of ['en', 'conf t', 'hostname A', 'end']) exec(net, x, l); exec(net, x, 'reload', ['no', '']); expect(net.dev('r1').host).toBe('R1'); for (const l of ['en', 'conf t', 'hostname B', 'end']) exec(net, x, l); exec(net, x, 'copy run start', ['']); exec(net, x, 'reload', ['']); expect(net.dev('r1').host).toBe('B'); net.advance(100); expect(net.reach(net.dev('u0'), SRV)).toBe(true) })
it('Linux: zmeny iba cez sudo a skutočné chyby', () => { const { net, f } = lab(), x = new Linux(net, 'u0'), run = (l: string) => exec(net, x, l); expect(run('ip addr add 10.10.10.60/24 dev eth0')).toContain('Operation not permitted'); run('sudo ip addr del 10.10.10.50/24 dev eth0'); expect(run('ping -c 1 10.10.20.50')).toContain('Network is unreachable'); run('sudo ip addr add 10.10.10.60/24 dev eth0'); expect(run('sudo ip route add default via 10.10.99.1')).toContain('invalid gateway'); run('sudo ip route add default via 10.10.10.1'); expect(run('ip route get 10.10.20.50')).toContain('via 10.10.10.1 dev eth0 src 10.10.10.60'); expect(net.reach(f, SRV)).toBe(true); expect(run('ip neigh')).toContain(macColon(net.dev('r1').ifs[0].mac)); expect(run('mkfs x')).toBe('mkfs: command not found\n'); expect(run('ls ; cat x')).toContain('nepodporuje'); expect(run('mount')).toContain('command not found') })
it('proxy ARP zakryje zlú masku, bez neho sa prejaví', () => { const { net, f, r } = lab(); f.ifs[0].ip[0].p = 16; expect(net.reach(f, SRV)).toBe(false); r.ifs[0].proxyArp = true; f.arp = []; expect(net.reach(f, SRV)).toBe(true) })
