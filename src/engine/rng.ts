/** Generátor so semienkom: rovnaké semienko dá vždy rovnaký incident. */
export class Rng {
  private s: number
  constructor(seed: number) { this.s = seed >>> 0 }
  next() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  int(a: number, b: number) { return a + Math.floor(this.next() * (b - a + 1)) }
  pick<T>(l: readonly T[]): T { return l[this.int(0, l.length - 1)] }
  some<T>(l: readonly T[], n: number): T[] { const x = [...l], o: T[] = []; while (o.length < n && x.length) o.push(x.splice(this.int(0, x.length - 1), 1)[0]); return o }
}
