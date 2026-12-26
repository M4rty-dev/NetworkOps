import { type CmdKind, type Gen, type Ran, type Shell } from './cli'
import { bcast, macColon, mask, parseIp, prefixOf, str } from './ip'
import { str6 } from './ip6'
import { Linux } from './linux'
import { text, type Net } from './net'
import { dhcp } from './tools'
import type { Device, Iface } from './types'

/** Tieto príkazy sú na macOS rovnaké ako na Linuxe */
const SAME = ['ping', 'traceroute', 'dig', 'nslookup', 'ssh', 'nc', 'curl', 'hostname', 'whoami', 'history', 'cat', 'ls', 'grep', 'echo', 'tcpdump', 'exit']
const OWN = ['arp', 'help', 'ifconfig', 'ipconfig', 'netstat', 'networksetup', 'route', 'scutil', 'sw_vers']
const FAIL = /^(usage|\*\* Error|Error|arp:|route:|ifconfig:|ipconfig:|zsh:|networksetup:)|not in table/im

/** Simulovaný terminál macOS. Sieťové nástroje vychádzajú z BSD, spoločné príkazy vykoná rovnaký kód ako na Linuxe. */
export class Mac implements Shell {
  history: string[] = []; pageSize = 0; banner = 'macOS (simulated)\n'; private sh: Linux
  constructor(private net: Net, readonly id: string, private ran: (r: Ran) => void = () => {}) { this.sh = new Linux(net, id, ran) }
  private get d(): Device { return this.net.dev(this.id) }
  private get i(): Iface { return this.d.ifs[0] }
  prompt() { return `admin@${this.d.host} ~ % ` }
  help() { return null }
  tab(s: string) { const t = s.replace(/^sudo\s+/, ''), h = [...SAME, ...OWN].filter(c => c.startsWith(t)); return t && !t.includes(' ') && h.length === 1 ? s.slice(0, s.length - t.length) + h[0] + ' ' : null }
  *run(line: string): Gen {
    const s = line.trim(); if (!s) return; this.history.push(s); const w = s.split(/\s+/), sudo = w[0] === 'sudo'; if (sudo) w.shift(); const [c, ...a] = w
    if (SAME.includes(c)) { yield* this.sh.run(s); return }
    const g = ({ ifconfig: () => this.ifconfig(a, sudo), ipconfig: () => this.ipconfig(a, sudo), networksetup: () => this.setup(s, sudo), netstat: () => this.netstat(a), arp: () => this.arp(a, sudo), route: () => this.route(a), scutil: () => this.scutil(a) } as Record<string, () => Gen>)[c]
    let out = '', kind: CmdKind = 'diag'
    if (g) { if ((c === 'networksetup' && /-set/.test(s)) || (c === 'ipconfig' && a[0] === 'set') || (c === 'arp' && a[0] === '-d') || (c === 'ifconfig' && a.length > 1)) kind = 'config'; const it = g(); let v = ''; for (;;) { const n = it.next(v); if (n.done) break; if (typeof n.value === 'string') out += n.value; v = (yield n.value) as string } }
    else { kind = 'other'; out = c === 'sw_vers' ? 'ProductName:\t\tmacOS\nProductVersion:\t\t26.0 (simulated)\n' : c === 'help' ? 'Simulované príkazy: ' + [...SAME, ...OWN].sort().join(', ') + '\n' : `zsh: command not found: ${c}\n`; yield out }
    this.ran({ dev: this.id, host: this.d.host, line: s, cmd: [c, ...a].join(' '), kind, ok: !FAIL.test(out), mode: 'shell' })
  }
  private *ifconfig(a: string[], sudo: boolean): Gen {
    const { i, net } = this; if (a[0] && a[0] !== i.name && a[0] !== '-a') { yield `ifconfig: interface ${a[0]} does not exist\n`; return }
    if (a[1] === 'up' || a[1] === 'down') { if (!sudo) { yield 'ifconfig: down: permission denied\n'; return } i.up = a[1] === 'up'; net.refresh(); return } if (a.length > 1) { yield 'Simulátor podporuje ifconfig, ifconfig en0 a ifconfig en0 up alebo down. Adresu nastav cez networksetup.\n'; return }
    const up = net.link(this.d, i).up; yield `${i.name}: flags=8863<${i.up ? 'UP,' : ''}BROADCAST,SMART,RUNNING,SIMPLEX,MULTICAST> mtu ${i.mtu}\n\tether ${macColon(i.mac)}\n` + i.ip6.map(x => `\tinet6 ${str6(x.a)}${str6(x.a).startsWith('fe80') ? '%' + i.name : ''} prefixlen ${x.p}${x.dup ? ' duplicated' : ''}\n`).join('') + i.ip.map(x => `\tinet ${str(x.a)} netmask 0x${mask(x.p).toString(16).padStart(8, '0')} broadcast ${str(bcast(x.a, x.p))}\n`).join('') + `\tstatus: ${up ? 'active' : 'inactive'}\n`
  }
  private *ipconfig(a: string[], sudo: boolean): Gen {
    const { d, i, net } = this; if (a[0] === 'getifaddr' && a[1] === i.name) { if (i.ip[0]) yield str(i.ip[0].a) + '\n'; return }
    if (a[0] === 'set' && a[1] === i.name && a[2]?.toUpperCase() === 'DHCP') { if (!sudo) { yield 'ipconfig: set: permission denied\n'; return } i.dhcp = true; i.ip = []; d.routes = []; net.refresh(); yield* dhcp(net, d, i.name, () => ''); return }
    if (a[0] === 'getpacket' && a[1] === i.name) { const l = i.ip[0]; if (!i.dhcp || !l) return; yield `op = BOOTREPLY\nyiaddr = ${str(l.a)}\noptions:\ndhcp_message_type (uint8): ACK 0x5\nsubnet_mask (ip): ${str(mask(l.p))}\nrouter (ip_mult): {${d.routes.filter(r => r.p === 0).map(r => str(r.nh!)).join(', ')}}\ndomain_name_server (ip_mult): {${d.dns.map(x => text(x.a)).join(', ')}}\n`; return }
    yield 'usage: ipconfig getifaddr en0 | getpacket en0 | set en0 DHCP\n'
  }
  /** Nastavenie siete z príkazového riadka. Služba sa volá Ethernet. */
  private *setup(s: string, sudo: boolean): Gen {
    const { d, i, net } = this, t = s.replace(/^sudo\s+/, '').replace(/["']/g, '').split(/\s+/).slice(1), [op, sv, ...x] = t, bad = 'networksetup: The parameters were not valid.\n'
    if (op === '-listallhardwareports') { yield `\nHardware Port: Ethernet\nDevice: ${i.name}\nEthernet Address: ${macColon(i.mac)}\n`; return } if (op === '-listallnetworkservices') { yield 'An asterisk (*) denotes that a network service is disabled.\nEthernet\n'; return }
    if (sv && sv.toLowerCase() !== 'ethernet') { yield `${sv} is not a recognized network service.\n** Error: The parameters were not valid.\n`; return }
    if (op === '-getinfo' && sv) { const l = i.ip[0], g = d.routes.find(r => r.p === 0); yield `${i.dhcp ? 'DHCP' : 'Manual'} Configuration\n` + (l ? `IP address: ${str(l.a)}\nSubnet mask: ${str(mask(l.p))}\n` : '') + `Router: ${g?.nh !== undefined ? str(g.nh) : '(null)'}\nEthernet Address: ${macColon(i.mac)}\n`; return }
    if (op === '-getdnsservers' && sv) { yield d.dns.length ? d.dns.map(y => text(y.a) + '\n').join('') : 'There aren\'t any DNS Servers set on Ethernet.\n'; return }
    if (!/^-set(manual|dhcp|dnsservers)$/.test(op ?? '') || !sv) { yield 'usage: networksetup -listallhardwareports | -getinfo Ethernet | -getdnsservers Ethernet\n       sudo networksetup -setmanual Ethernet IP MASKA ROUTER | -setdhcp Ethernet | -setdnsservers Ethernet IP\n'; return } if (!sudo) { yield '** Error: Command requires admin privileges.\n'; return }
    if (op === '-setdnsservers') { const L = x[0]?.toLowerCase() === 'empty' ? [] : x.map(y => net.addrOf(y)); if (!x.length || L.includes(null)) { yield bad; return } d.dns = L.map(y => ({ a: y! })); return }
    if (op === '-setdhcp') { i.dhcp = true; i.ip = []; d.routes = []; net.refresh(); net.svc.start(d, i); return }
    const v = parseIp(x[0] ?? ''), m = parseIp(x[1] ?? ''), p = m === null ? null : prefixOf(m), g = parseIp(x[2] ?? ''); if (v === null || p === null || g === null) { yield bad; return } net.svc.forget(d, i); i.dhcp = false; i.ip = [{ a: v, p }]; d.routes = [{ n: 0, p: 0, nh: g, dev: i.name, ad: 0 }]; d.arp = []; net.announce(d, i); net.refresh()
  }
  private *netstat(a: string[]): Gen {
    const { d, net, i } = this; if (!a.join('').includes('r')) { yield 'Active Internet connections\nProto Local Address          Foreign Address        (state)\n' + d.conns.map(c => `tcp   ${`${text(c.la)}.${c.lp}`.padEnd(23)}${`${text(c.ra)}.${c.rp}`.padEnd(23)}${c.st === 'ESTAB' ? 'ESTABLISHED' : c.st.replace(/-/g, '_')}\n`).join(''); return }
    yield 'Routing tables\n\nInternet:\nDestination        Gateway            Flags               Netif\n' + net.rib(d).map(r => `${(r.p === 0 ? 'default' : `${str(r.n)}/${r.p}`).padEnd(19)}${(r.nh !== undefined ? str(r.nh) : 'link#4').padEnd(19)}${(r.nh !== undefined ? 'UGSc' : 'UCS').padEnd(20)}${i.name}\n`).join('') + (net.v6.rib(d).length ? '\nInternet6:\nDestination                             Gateway                                 Netif\n' + net.v6.rib(d).map(r => `${(r.p === 0 ? 'default' : `${str6(r.n)}/${r.p}`).padEnd(40)}${(r.via ? str6(r.via) : 'link#4').padEnd(40)}${i.name}\n`).join('') : '')
  }
  private *arp(a: string[], sudo: boolean): Gen {
    const { d, i } = this; if (a[0] === '-d') { if (!sudo) { yield 'arp: writing to routing socket: Operation not permitted\n'; return } const t = parseIp(a[1] ?? ''); if (a[1] !== '-a' && t === null) { yield 'usage: arp -d hostname | arp -d -a\n'; return } d.arp = d.arp.filter(x => t !== null && x.ip !== t); d.arpS = d.arpS.filter(x => t !== null && x.ip !== t); return }
    if (a[0] !== '-a' && a[0] !== '-an') { yield 'usage: arp -a | arp -d hostname\n'; return } const l = (m: string) => macColon(m).replace(/\b0(?=[0-9a-f])/g, ''); yield [...d.arpS.map(x => `? (${str(x.ip)}) at ${l(x.mac)} on ${i.name} permanent [ethernet]\n`), ...d.arp.filter(x => !d.arpS.some(y => y.ip === x.ip)).map(x => `? (${str(x.ip)}) at ${x.st === 'ok' ? l(x.mac) : '(incomplete)'} on ${i.name} ifscope [ethernet]\n`)].join('')
  }
  private *route(a: string[]): Gen { const w = a.filter(x => !x.startsWith('-')), t = w[1] === 'default' ? 0 : parseIp(w[1] ?? ''); if (w[0] !== 'get' || t === null) { yield 'usage: route -n get default | route -n get IP\n'; return } const r = this.net.lookup(this.d, t); if (!r) { yield 'route: writing to routing socket: not in table\n'; return } yield `   route to: ${w[1]}\ndestination: ${r.p === 0 ? 'default' : str(r.n)}\n` + (r.via !== undefined ? `    gateway: ${str(r.via)}\n` : '') + `  interface: ${r.out}\n` }
  private *scutil(a: string[]): Gen { if (a[0] !== '--dns') { yield 'usage: scutil --dns\n'; return } yield 'DNS configuration\n\nresolver #1\n' + (this.d.dns.map((x, k) => `  nameserver[${k}] : ${text(x.a)}\n`).join('') || '  no nameservers\n') + '  flags    : Request A records\n' }
}
