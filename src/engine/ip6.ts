/** IPv6 adresa je v engine vždy 32 hexadecimálnych číslic bez dvojbodiek, takže sa dá porovnávať aj uložiť ako obyčajný text. */
export const parse6 = (s: string): string | null => {
  const x = s.toLowerCase(); if (!/^[0-9a-f:]+$/.test(x) || !x.includes(':') || /:::/.test(x) || x.split('::').length > 2) return null
  const g = (t: string) => t ? t.split(':') : [], [a, b] = x.split('::'), h = g(a), t = b === undefined ? [] : g(b), n = 8 - h.length - t.length
  if (b === undefined ? n !== 0 : n < 1) return null; const all = [...h, ...Array<string>(b === undefined ? 0 : n).fill('0'), ...t]; return all.every(q => /^[0-9a-f]{1,4}$/.test(q)) ? all.map(q => q.padStart(4, '0')).join('') : null
}
export const ip6 = (s: string): string => { const a = parse6(s); if (!a) throw new Error('bad ipv6 ' + s); return a }
/** Skrátený zápis podľa RFC 5952: bez úvodných núl a najdlhší rad nulových hextetov ako :: */
export const str6 = (a: string): string => {
  const g = a.match(/.{4}/g)!.map(x => x.replace(/^0{1,3}/, '')); let at = -1, len = 1; for (let i = 0; i < 8; i++) { let j = i; while (j < 8 && g[j] === '0') j++; if (j - i > len) { at = i; len = j - i } }
  return at < 0 ? g.join(':') : g.slice(0, at).join(':') + '::' + g.slice(at + len).join(':')
}
/** Úplný zápis všetkých ôsmich hextetov */
export const full6 = (a: string) => a.match(/.{4}/g)!.join(':')
const bits = (a: string) => a.replace(/./g, c => parseInt(c, 16).toString(2).padStart(4, '0'))
export const net6 = (a: string, p: number): string => { const k = p >> 2, r = p & 3; return a.slice(0, k) + (r ? ((parseInt(a[k], 16) >> (4 - r)) << (4 - r)).toString(16) + '0'.repeat(31 - k) : '0'.repeat(32 - k)) }
export const in6 = (a: string, n: string, p: number) => net6(a, p) === net6(n, p)
export const cidr6 = (s: string): { a: string; p: number } | null => { const [x, y] = s.split('/'), a = parse6(x), p = y === undefined ? 128 : /^\d{1,3}$/.test(y) ? +y : -1; return a === null || p < 0 || p > 128 ? null : { a, p } }
/** EUI-64: do MAC sa vloží fffe a otočí sa siedmy bit */
export const eui64 = (mac: string) => (parseInt(mac.slice(0, 2), 16) ^ 2).toString(16).padStart(2, '0') + mac.slice(2, 6) + 'fffe' + mac.slice(6)
export const lla = (mac: string) => 'fe80' + '0'.repeat(12) + eui64(mac)
export const isLL = (a: string) => /^fe[89ab]/.test(a)
export const isMC = (a: string) => a.startsWith('ff')
export const ANY6 = '0'.repeat(32), NODES = ip6('ff02::1'), ROUTERS = ip6('ff02::2')
/** Solicited-node multicast: posledných 24 bitov adresy, na ktorú sa Neighbor Solicitation pýta */
export const solicited = (a: string) => 'ff0200000000000000000001ff' + a.slice(26)
export const mcMac = (a: string) => '3333' + a.slice(24)
/** Druh adresy, tak ako ho treba vedieť rozoznať pri konfigurácii */
export const kind6 = (a: string): 'unspecified' | 'loopback' | 'link-local' | 'unique local' | 'multicast' | 'global' | 'other' => a === ANY6 ? 'unspecified' : a === ANY6.slice(1) + '1' ? 'loopback' : isLL(a) ? 'link-local' : /^f[cd]/.test(a) ? 'unique local' : isMC(a) ? 'multicast' : /^[23]/.test(a) ? 'global' : 'other'
export { bits as bits6 }

/** Adresa ktorejkoľvek rodiny: IPv4 ako číslo, IPv6 ako text */
export type Addr = number | string
