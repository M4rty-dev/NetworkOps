import { pad, type Gen, type Shell, type Step } from './cli'
import { macColon, str } from './ip'
import { isLL, str6 } from './ip6'
import { text, type Net } from './net'
import { aaaOn, verify } from './aaa'
import { hash, vty, type Answer } from './services'
import { curlRest } from './tools2'
import type { Fail, Sock } from './tcp'
import type { Addr, Device, DhcpMsg, Ip6, RecType } from './types'

/** Nástroje spoločné pre Linux a Windows. Každý čaká na skutočné pakety simulácie. */
type G<T> = Generator<Step, T, string>
const wait = function* <T>(ok: () => T | null | undefined, max: number): G<T | null> { let v = ok(); if (v == null) { yield { sim: () => (v = ok()) != null, max } } return v ?? null }
const global6 = (net: Net, d: Device) => d.ifs.some(i => net.link(d, i).up && i.ip6.some(a => !isLL(a.a) && !a.dup))

/** Meno na adresu. Číselná adresa sa vráti hneď, inak sa opýta DNS. */
export function* named(net: Net, d: Device, name: string, fam?: 4 | 6): G<{ a: Addr } | { err: 'nxdomain' | 'temp' }> {
  const lit = net.addrOf(name.replace(/%.*$/, '')); if (lit !== null) return { a: lit }; if (!/^[a-z0-9]([\w.-]*[a-z0-9])?\.?$/i.test(name)) return { err: 'nxdomain' }; if (name === 'localhost') return { a: net.addrOf(fam === 6 ? '::1' : '127.0.0.1')! }
  for (const t of (fam === 4 ? ['A'] : fam === 6 ? ['AAAA'] : global6(net, d) ? ['AAAA', 'A'] : ['A']) as ('A' | 'AAAA')[]) { let r: Answer | null = null; net.svc.resolve(d, name, t, x => { r = x }); yield { sim: () => r !== null, max: 30_000 }; const x = r as Answer | null; if (!x || 'fail' in x || x.rcode === 'SERVFAIL' || x.rcode === 'REFUSED') return { err: 'temp' }; const v = x.ans.find(y => y.type === t); if (v) return { a: net.addrOf(v.value)! } }
  return { err: 'nxdomain' }
}
export const nameErr = (e: 'nxdomain' | 'temp') => e === 'temp' ? 'Temporary failure in name resolution' : 'Name or service not known'

/** Jedna požiadavka ping cez IPv6 a odpoveď na ňu */
export function* echo6(net: Net, d: Device, dst: string, o: { src: string; seq: number; id: number; len: number; hl: number; max: number; ifn?: string }): G<{ p: Ip6; ms: number } | 'big' | 'noroute' | null> {
  let r: { p: Ip6; ms: number } | null = null; const t0 = net.s.t, un = net.v6.on(d.id, (p, t) => { const c = p.icmp; if (c && ((c.type === 129 && c.id === o.id && c.seq === o.seq) || (c.inner?.icmp?.id === o.id && c.inner.icmp.seq === o.seq))) r ??= { p, ms: t - t0 } })
  try { const s = net.v6.send(d, { src: o.src, dst, hl: o.hl, nh: 58, len: o.len + 8, icmp: { type: 128, code: 0, id: o.id, seq: o.seq, len: o.len } }, o.ifn); if (s !== 'ok') return s; yield { sim: () => r !== null, max: o.max }; return r } finally { un() }
}
/** Sonda traceroute cez UDP, funguje pre obe rodiny adries */
export function* hop(net: Net, d: Device, src: Addr, dst: Addr, ttl: number, dp: number, max = 3000): G<{ from: Addr; end: boolean; ms: number; code: number } | null> {
  let r: { from: Addr; end: boolean; ms: number; code: number } | null = null; const t0 = net.s.t
  if (typeof dst === 'number') { const un = net.onIcmp(d.id, p => { const c = p.icmp!; if (c.inner?.udp?.dp === dp) r ??= { from: p.src, end: c.type === 3, ms: net.s.t - t0, code: c.code } }); try { net.sendIp(d, { src: src as number, dst, ttl, proto: 17, df: false, len: 60, udp: { sp: 40000 + ttl, dp, len: 40 } }); yield { sim: () => r !== null, max } } finally { un() } return r }
  const un = net.v6.on(d.id, p => { const c = p.icmp; if (c?.inner?.udp?.dp === dp) r ??= { from: p.src, end: c.type === 1, ms: net.s.t - t0, code: c.code } }); try { net.v6.send(d, { src: src as string, dst, hl: ttl, nh: 17, len: 40, udp: { sp: 40000 + ttl, dp, len: 40 } }); yield { sim: () => r !== null, max } } finally { un() } return r
}

// ---- TCP nástroje ----
export function* connect(net: Net, d: Device, dst: Addr, port: number, onData?: (t: string) => void, max = 130_000): G<{ s: Sock } | { fail: Fail }> {
  let r: { s: Sock } | { fail: Fail } | null = null; const s = net.tcp.open(d, dst, port, { open: s => { r = { s } }, data: (_, t) => onData?.(t), fail: w => { r = { fail: w } }, close: () => {} }); try { yield { sim: () => r !== null, max } } finally { if (!r && s) net.tcp.abort(s) } return r ?? { fail: 'timeout' }
}
export function* nc(net: Net, d: Device, a: string[]): Gen {
  const o = a.filter(x => x.startsWith('-')), [host, port] = a.filter((x, k) => !x.startsWith('-') && a[k - 1] !== '-w'); if (o.some(x => !/^-([zvn46]+|w)$/.test(x)) || !o.some(x => x.includes('z')) || !host || !/^\d+$/.test(port ?? '')) { yield 'usage: nc -zv [-w sekundy] host port\nSimulátor podporuje iba skúšku TCP portu (-z).\n'; return }
  const w = a.includes('-w') ? +a[a.indexOf('-w') + 1] * 1000 || 5000 : 130_000, n = yield* named(net, d, host); if ('err' in n) { yield `nc: getaddrinfo for host "${host}" port ${port}: ${nameErr(n.err)}\n`; return }
  const r = yield* connect(net, d, n.a, +port, undefined, w), name = ({ 22: 'ssh', 23: 'telnet', 53: 'domain', 80: 'http', 443: 'https', 5201: '*' } as Record<string, string>)[port] ?? '*'; if ('s' in r) { yield `Connection to ${host} (${text(n.a)}) ${port} port [tcp/${name}] succeeded!\n`; net.tcp.close(r.s) } else yield `nc: connect to ${host} (${text(n.a)}) port ${port} (tcp) ${r.fail === 'refused' ? 'failed: Connection refused' : r.fail === 'unreachable' ? 'failed: No route to host' : 'timed out: Operation now in progress'}\n`
}
export function* curl(net: Net, d: Device, a: string[]): Gen {
  if (a.some(x => /^['"]?https:/.test(x))) { yield* curlRest(net, d, a); return }
  const o = a.filter(x => x.startsWith('-')), url = a.find(x => !x.startsWith('-')); if (!url) { yield "curl: try 'curl --help' for more information\n"; return } if (o.some(x => !['-I', '-v', '-4', '-6', '-s'].includes(x))) { yield `curl: simulátor podporuje iba -I, -v, -4 a -6\n`; return }
  const m = /^(?:(https?):\/\/)?(\[[^\]]+\]|[^/:]+)(?::(\d+))?(\/.*)?$/.exec(url); if (!m) { yield `curl: (3) URL rejected: Malformed input to a URL function\n`; return } 
  const host = m[2].replace(/^\[|\]$/g, ''), port = +(m[3] ?? 80), v = o.includes('-v'), n = yield* named(net, d, host, o.includes('-4') ? 4 : o.includes('-6') ? 6 : undefined); if ('err' in n) { yield `curl: (6) Could not resolve host: ${host}\n`; return } if (v) yield `*   Trying ${text(n.a)}:${port}...\n`
  let got = ''; const t0 = net.s.t, r = yield* connect(net, d, n.a, port, t => { got += t }); if (!('s' in r)) { yield r.fail === 'refused' ? `curl: (7) Failed to connect to ${host} port ${port} after ${Math.round(net.s.t - t0)} ms: Couldn't connect to server\n` : r.fail === 'unreachable' ? `curl: (7) Failed to connect to ${host} port ${port}: No route to host\n` : `curl: (28) Failed to connect to ${host} port ${port} after ${Math.round(net.s.t - t0)} ms: Connection timed out\n`; return }
  if (v) yield `* Connected to ${host} (${text(n.a)}) port ${port}\n> ${o.includes('-I') ? 'HEAD' : 'GET'} ${m[4] ?? '/'} HTTP/1.1\n> Host: ${host}\n>\n`; net.tcp.send(r.s, `${o.includes('-I') ? 'HEAD' : 'GET'} ${m[4] ?? '/'} HTTP/1.1\r\nHost: ${host}\r\nUser-Agent: curl/8.5.0\r\n\r\n`); yield* wait(() => got.includes('\r\n\r\n') || null, 20_000)
  if (!got) { yield `curl: (52) Empty reply from server\n`; return } const [h, b] = got.split('\r\n\r\n'), head = h.replace(/\r/g, ''); yield o.includes('-I') ? head + '\n\n' : (v ? head.split('\n').map(x => '< ' + x).join('\n') + '\n<\n' : '') + (b ?? '')
}
/** ss: počúvajúce porty a spojenia zariadenia */
export const sockets = (net: Net, d: Device, o: string): string => {
  const any = !/[tu]/.test(o), T = any || o.includes('t'), U = any || o.includes('u'), L = o.includes('l') || o.includes('a'), E = !o.includes('l') || o.includes('a'), n = o.includes('n'), nm = (p: number) => n ? String(p) : ({ 22: 'ssh', 23: 'telnet', 53: 'domain', 80: 'http' } as Record<number, string>)[p] ?? String(p), ad = (a: Addr) => typeof a === 'string' ? `[${str6(a)}]` : str(a)
  const R: string[][] = []; if (L) for (const s of net.svc.ports(d)) if (s.proto === 'tcp' ? T : U) { const st = s.proto === 'tcp' ? 'LISTEN' : 'UNCONN', q = s.proto === 'tcp' ? '511' : '0', pr = o.includes('p') ? `users:(("${s.unit}",pid=${800 + s.port % 97},fd=3))` : ''; if (s.bind === 'lo') R.push([s.proto, st, '0', q, `127.0.0.1:${nm(s.port)}`, '0.0.0.0:*', pr]); else { R.push([s.proto, st, '0', q, `0.0.0.0:${nm(s.port)}`, '0.0.0.0:*', pr], [s.proto, st, '0', q, `[::]:${nm(s.port)}`, '[::]:*', pr]) } }
  if (E && T) for (const c of d.conns) if (c.st !== 'SYN-RECV') R.push(['tcp', c.st, '0', '0', `${ad(c.la)}:${nm(c.lp)}`, `${ad(c.ra)}:${nm(c.rp)}`, ''])
  const w = [6, 12, 7, 7, 34, 34]; return ['Netid|State|Recv-Q|Send-Q|Local Address:Port|Peer Address:Port|Process'.split('|'), ...R].map(r => r.map((x, k) => k < 6 ? pad(x, w[k]) : x).join('').trimEnd()).join('\n') + '\n'
}
export function* ssh(net: Net, d: Device, a: string[], me: string, mk: (id: string) => Shell, how: 'ssh' | 'telnet' = 'ssh'): Gen {
  const t = a.find(x => !x.startsWith('-')), [u, host] = t?.includes('@') ? t.split('@') : [me, t]; if (!host || a.some(x => x.startsWith('-') && x !== '-4' && x !== '-6')) { yield `usage: ${how} ${how === 'ssh' ? '[user@]' : ''}host\n`; return } const n = yield* named(net, d, host); if ('err' in n) { yield how === 'ssh' ? `ssh: Could not resolve hostname ${host}: ${nameErr(n.err)}\n` : `telnet: could not resolve ${host}\n`; return }
  const port = how === 'ssh' ? 22 : 23; if (how === 'telnet') yield `Trying ${text(n.a)}...\n`; const r = yield* connect(net, d, n.a, port, undefined, 30_000); if (!('s' in r)) { const w = r.fail === 'refused' ? 'Connection refused' : r.fail === 'unreachable' ? 'No route to host' : 'Connection timed out'; yield how === 'ssh' ? `ssh: connect to host ${host} port 22: ${w}\n` : `telnet: Unable to connect to remote host: ${w}\n`; return }
  const far = net.s.devs.find(x => typeof n.a === 'number' ? net.own(x, n.a) : net.v6.own(x, n.a)); try {
    if (!far) return; const ios = far.kind !== 'linux'; if (how === 'telnet') yield `Connected to ${host}.\nEscape character is '^]'.\n`; const b = far.misc.find(x => x.startsWith('banner motd ')); if (b) yield b.slice(12).replace(/^\^?(.)(.*)\1$/, '$2') + '\n'
    const local = !ios || vty(far).includes('login local'), users = far.misc.filter(x => x.startsWith('username ')).map(x => x.split(' ')), pw = vty(far).find(x => x.startsWith('password '))?.split(' ').at(-1); let ok = ios && how === 'telnet' && vty(far).includes('no login'); if (how === 'telnet') yield '\n\nUser Access Verification\n\n'
    let priv = 1; if (ios && how === 'telnet' && !ok && !local && !pw && !aaaOn(far)) { yield 'Password required, but none set\n[Connection to host closed by foreign host]\n'; return }
    for (let k = 0; k < 3 && !ok; k++) { const name = how === 'telnet' && (local || aaaOn(far)) ? yield { ask: 'Username: ' } : u; const p = yield { ask: how === 'ssh' ? ios ? 'Password: ' : `${name}@${host}'s password: ` : 'Password: ', hide: true }; if (ios && (local || aaaOn(far))) { const v = yield* verify(net, far, name, p); ok = v.ok; priv = v.priv } else ok = !ios ? !!p : local ? users.some(x => x[1] === name && x.at(-1) === hash(p)) : how === 'telnet' && (pw === hash(p) || pw === p || pw === '<hidden>'); if (!ok) yield how === 'ssh' ? 'Permission denied, please try again.\n' : local ? '% Login invalid\n\n' : '% Bad passwords\n' }
    if (!ok) { yield how === 'ssh' ? `${u}@${host}: Permission denied (publickey,password).\n` : '% Bad secrets\n'; return }
    const sh = mk(far.id) as Shell & { closed?: boolean; mode?: string }; if (priv >= 15) sh.mode = 'priv'; if (!ios) yield sh.banner; for (;;) { if (sh.closed || !far.on || r.s.c.st !== 'ESTAB') { yield `Connection to ${host} closed.\n`; return } const l = yield { ask: sh.prompt(), sh }; const t = l.trim(); if (t === 'exit' && (!ios || /[>#]$/.test(sh.prompt()) && !/\(config/.test(sh.prompt()))) { yield `Connection to ${host} closed${ios ? ' by remote host' : ''}.\n`; return } yield* sh.run(l) }
  } finally { if (net.s.devs.includes(d)) net.tcp.close(r.s) }
}

// ---- DNS ----
const TYPES: RecType[] = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'PTR'], dot = (s: string) => s.endsWith('.') ? s : s + '.', val = (r: { type: RecType; value: string }) => r.type === 'A' || r.type === 'AAAA' ? r.value : r.type === 'MX' ? r.value.replace(/(\S+)$/, x => dot(x)) : dot(r.value)
export const reverse = (a: Addr) => typeof a === 'number' ? str(a).split('.').reverse().join('.') + '.in-addr.arpa' : [...a].reverse().join('.') + '.ip6.arpa'
function* ask(net: Net, d: Device, srv: Addr | undefined, q: string, t: RecType): G<Answer> { let r: Answer | null = null; if (srv !== undefined) net.svc.query(d, srv, q, t, x => { r = x }); else net.svc.resolve(d, q, t, x => { r = x }); yield { sim: () => r !== null, max: 40_000 }; return r ?? { fail: 'timeout' } }
export function* dig(net: Net, d: Device, a: string[]): Gen {
  const at = a.find(x => x.startsWith('@')), short = a.includes('+short'), x = a.indexOf('-x'), w = a.filter((y, k) => !/^[@+-]/.test(y) && !(x >= 0 && k === x + 1)), t = (w.find(y => TYPES.includes(y.toUpperCase() as 'A')) ?? 'A').toUpperCase() as RecType, name = w.find(y => !TYPES.includes(y.toUpperCase() as 'A')), rv = x >= 0 ? net.addrOf(a[x + 1] ?? '') : null, bad = a.find(y => (y.startsWith('+') && y !== '+short') || (y.startsWith('-') && y !== '-x')); if (bad) { yield `dig: simulátor nepodporuje ${bad}\n`; return }
  const q = rv !== null ? reverse(rv) : name; if (!q) { yield 'Použitie: dig [@server] meno [A|AAAA|CNAME|MX|NS|PTR] [+short], dig -x adresa\n'; return } const ty: RecType = rv !== null ? 'PTR' : t; let srv: Addr | undefined; if (at) { const n = yield* named(net, d, at.slice(1)); if ('err' in n) { yield `dig: couldn't get address for '${at.slice(1)}': not found\n`; return } srv = n.a }
  const r = yield* ask(net, d, srv, q.replace(/\.$/, '').toLowerCase(), ty), head = `\n; <<>> DiG 9.18 <<>> ${a.join(' ')}\n`; if ('fail' in r) { const s = r.server !== undefined ? text(r.server) : ''; yield r.fail === 'noserver' ? `${head};; no servers could be reached\n` : `;; communications error to ${s}#53: ${r.fail === 'timeout' ? 'timed out' : r.fail === 'refused' ? 'connection refused' : 'network unreachable'}\n${head};; no servers could be reached\n`; return }
  if (short) { yield r.ans.map(y => val(y) + '\n').join(''); return }
  yield `${head};; global options: +cmd\n;; Got answer:\n;; ->>HEADER<<- opcode: QUERY, status: ${r.rcode}, id: ${10000 + net.s.seq % 50000}\n;; flags: qr${r.aa ? ' aa' : ''} rd ra; QUERY: 1, ANSWER: ${r.ans.length}, AUTHORITY: 0, ADDITIONAL: 0\n\n;; QUESTION SECTION:\n;${pad(dot(q), 31)}IN\t${ty}\n` + (r.ans.length ? `\n;; ANSWER SECTION:\n` + r.ans.map(y => `${pad(dot(y.name), 24)}3600\tIN\t${y.type}\t${val(y)}\n`).join('') : '') + `\n;; Query time: ${Math.max(1, Math.round(r.ms))} msec\n;; SERVER: ${text(r.server)}#53(${text(r.server)}) (UDP)\n`
}
export function* nslookup(net: Net, d: Device, a: string[], win = false): Gen {
  const o = a.find(x => /^-(type|query|q)=/i.test(x)), t = (o?.split('=')[1].toUpperCase() ?? '') as RecType | '', [name, s] = a.filter(x => !x.startsWith('-')); if (!name || (t && !TYPES.includes(t))) { yield 'Použitie: nslookup [-type=A|AAAA|CNAME|MX|NS] meno [server]\n'; return } let srv: Addr | undefined; if (s) { const n = yield* named(net, d, s); if ('err' in n) { yield `nslookup: couldn't get address for '${s}': not found\n`; return } srv = n.a }
  const lit = net.addrOf(name), q = lit !== null ? reverse(lit) : name.toLowerCase().replace(/\.$/, ''), L: RecType[] = lit !== null ? ['PTR'] : t ? [t] : ['A', 'AAAA']; let head = false, any = false
  for (const ty of L) { const r = yield* ask(net, d, srv, q, ty); if ('fail' in r) { yield win ? `DNS request timed out.\n    timeout was 2 seconds.\n*** Request to ${r.server !== undefined ? text(r.server) : 'UnKnown'} timed-out\n` : `;; ${r.fail === 'noserver' || r.server === undefined ? 'no servers could be reached' : `communications error to ${text(r.server)}#53: ${r.fail === 'timeout' ? 'timed out' : 'connection refused'}\n;; no servers could be reached`}\n`; return }
    if (!head) { head = true; yield win ? `Server:  UnKnown\nAddress:  ${text(r.server)}\n\n` : `Server:\t\t${text(r.server)}\nAddress:\t${text(r.server)}#53\n\n` } if (r.rcode !== 'NOERROR') { yield win ? `*** UnKnown can't find ${name}: ${r.rcode === 'NXDOMAIN' ? 'Non-existent domain' : r.rcode === 'REFUSED' ? 'Query refused' : 'Server failed'}\n` : `** server can't find ${name}: ${r.rcode}\n`; return }
    if (r.ans.length && !any) { any = true; if (!r.aa) yield 'Non-authoritative answer:\n' } for (const y of r.ans) yield y.type === 'CNAME' ? `${dot(y.name).slice(0, -1)}\tcanonical name = ${dot(y.value)}\n` : y.type === 'MX' ? `${y.name}\tmail exchanger = ${val(y)}\n` : y.type === 'NS' ? `${y.name}\tnameserver = ${val(y)}\n` : y.type === 'PTR' ? `${dot(y.name)}\tname = ${val(y)}\n` : `Name:\t${y.name}\nAddress: ${y.value}\n` }
  if (!any) yield `*** Can't find ${name}: No answer\n`; yield '\n'
}

// ---- DHCP klient ----
export function* dhcp(net: Net, d: Device, ifn: string, fmt: (m: DhcpMsg) => string): G<boolean> { const i = d.ifs.find(x => x.name === ifn)!; i.dhcp = true; let r: boolean | null = null; const q: string[] = []; net.svc.forget(d, i); net.svc.start(d, i, ok => { r = ok }, m => { if (m.op !== 'NAK') q.push(fmt(m)) }); while (r === null) { yield { sim: () => q.length > 0 || r !== null, max: 40_000 }; while (q.length) yield q.shift()!; if (r === null && !net.link(d, i).up) return false } return r }

export const macDash = (m: string) => macColon(m).replace(/:/g, '-').toUpperCase()


/** Úprava DNS zóny na serveri, na ktorom beží named. Zmeny platia až po príkaze send. */
export function* nsupdate(d: Device, a: string[], sudo: boolean): Gen {
  if (a[0] !== '-l' || !sudo) { yield 'nsupdate: simulátor podporuje úpravu miestneho servera: sudo nsupdate -l\n'; return } if (!d.svc.some(s => s.unit === 'named' && s.on)) { yield 'nsupdate: could not connect to server: connection refused\n'; return } let z = [...d.zone]; const own = z.filter(r => r.type === 'NS').map(r => r.name), nm = (s: string) => s.toLowerCase().replace(/\.$/, '')
  for (;;) { const l = (yield { ask: '> ' }).trim(), w = l.split(/\s+/); if (l === 'quit' || l === 'exit') return; if (!l) continue; if (l === 'send') { d.zone = z; z = [...z]; continue } if (l === 'show') { yield z.map(r => `${pad(dot(r.name), 28)}3600 IN ${pad(r.type, 6)}${val(r)}\n`).join(''); continue }
    const add = /^update add /.test(l), del = /^update del(ete)? /.test(l), n = nm(w[2] ?? ''); if ((!add && !del) || !own.some(o => n === o || n.endsWith('.' + o))) { yield add || del ? 'update failed: NOTZONE\n' : 'incorrect section name: ' + w[0] + '\nPríkazy: update add MENO TTL TYP HODNOTA, update delete MENO [TYP], show, send, quit\n'; continue }
    if (del) { const t = w[3]?.toUpperCase(); z = z.filter(r => !(r.name === n && (!t || r.type === t))); continue } const k = w.findIndex((x, i) => i > 2 && TYPES.includes(x.toUpperCase() as 'A')), t = w[k]?.toUpperCase() as RecType, v = w.slice(k + 1).join(' '); if (k < 0 || !/^\d+$/.test(w[3]) || !v || ((t === 'A' || t === 'AAAA') && (/:/.test(v) !== (t === 'AAAA') || !/^[0-9a-f:.]+$/i.test(v)))) { yield 'syntax error\n'; continue } z.push({ name: n, type: t, value: t === 'A' || t === 'AAAA' ? v.toLowerCase() : nm(v) })
  }
}

/** Prenos súboru cez SSH (SCP alebo SFTP) na Linux server: prihlásenie, potom čítanie alebo zápis v domovskom priečinku */
export function* scpFile(net: Net, d: Device, to: number, u: string, pw: string, f: string, data?: string): G<{ data: string } | { err: string }> {
  const r = yield* connect(net, d, to, 22, undefined, 30_000); if (!('s' in r)) return { err: r.fail === 'refused' ? 'Connection refused' : r.fail === 'unreachable' ? 'No route to host' : 'Timed out' }
  const far = net.s.devs.find(x => net.own(x, to)); try { if (!far || far.kind !== 'linux') return { err: 'Undefined error' }; yield { sim: () => false, max: 300 }; if (!u || !pw) return { err: 'Permission denied' }; const F = (far.files ??= {}), p = f.startsWith('/') ? f : '~/' + f; if (data !== undefined) { F[p] = data; return { data } } return F[p] === undefined ? { err: 'No such file or directory' } : { data: F[p] } } finally { net.tcp.close(r.s) }
}
