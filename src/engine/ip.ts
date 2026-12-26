/** IPv4 adresa je v engine vždy 32-bitové číslo bez znamienka. */
export const ip = (s: string): number => { const n = parseIp(s); if (n === null) throw new Error('bad ip ' + s); return n }
export const parseIp = (s: string): number | null => { const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s); if (!m) return null; const o = m.slice(1).map(Number); return o.some(x => x > 255) ? null : ((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]) >>> 0 }
export const str = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
export const mask = (p: number) => p === 0 ? 0 : (0xffffffff << (32 - p)) >>> 0
export const netOf = (a: number, p: number) => (a & mask(p)) >>> 0
export const bcast = (a: number, p: number) => (netOf(a, p) | ~mask(p)) >>> 0
export const inNet = (a: number, n: number, p: number) => netOf(a, p) === netOf(n, p)
/** Dĺžka prefixu z masky, null ak maska nie je súvislá */
export const prefixOf = (m: number): number | null => { for (let p = 0; p <= 32; p++) if (mask(p) === m) return p; return null }
export const cidr = (s: string): { a: number; p: number } | null => { const [x, y] = s.split('/'), a = parseIp(x), p = y === undefined ? 32 : /^\d+$/.test(y) ? +y : -1; return a === null || p < 0 || p > 32 ? null : { a, p } }
export const isUnicast = (a: number) => { const f = a >>> 24; return f > 0 && f < 224 && f !== 127 }

export const macDot = (m: string) => `${m.slice(0, 4)}.${m.slice(4, 8)}.${m.slice(8)}`
export const macColon = (m: string) => m.match(/../g)!.join(':')
export const parseMac = (s: string) => { const h = s.toLowerCase().replace(/[:.-]/g, ''); return /^[0-9a-f]{12}$/.test(h) ? h : null }
export const BCAST = 'ffffffffffff'
