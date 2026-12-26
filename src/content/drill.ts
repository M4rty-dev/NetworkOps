import { bcast, mask, netOf, parseIp, str } from '../engine/ip'
import { eui64, full6, ip6, net6, parse6, str6 } from '../engine/ip6'
import { Rng } from '../engine/rng'

/** Výpočtové úlohy s náhodnými číslami. Odpoveď sa počíta tým istým kódom, na ktorom beží simulácia. */
export type DrillKind = 'network' | 'broadcast' | 'range' | 'hosts' | 'fit' | 'mask' | 'next' | 'short6' | 'full6' | 'net6' | 'eui' | 'bin' | 'hex'
export interface Drill { kind: DrillKind; q: string; answer: string; how: string; /** porovná zápis, nie znaky */ ok: (s: string) => boolean }
export const DRILLS: { module: string; name: string; kinds: DrillKind[] }[] = [
  { module: 'c1.5', name: 'Číselné sústavy', kinds: ['bin', 'hex'] }, { module: 'c1.11', name: 'IPv4 podsiete', kinds: ['network', 'broadcast', 'range', 'hosts', 'fit', 'mask', 'next'] }, { module: 'c1.12', name: 'IPv6 adresy', kinds: ['short6', 'full6', 'net6', 'eui'] },
]
const V4 = (a: string) => (s: string) => parseIp(s.trim().replace(/\/\d+$/, '')) === parseIp(a), NUM = (n: number) => (s: string) => Number(s.trim().replace(/[\s/]/g, '')) === n
export const drill = (kind: DrillKind, seed: number): Drill => {
  const r = new Rng(seed), a = parseIp(r.pick([() => `10.${r.int(0, 255)}.${r.int(0, 255)}.${r.int(1, 254)}`, () => `172.${r.int(16, 31)}.${r.int(0, 255)}.${r.int(1, 254)}`, () => `192.168.${r.int(0, 255)}.${r.int(1, 254)}`])())!, p = r.pick([20, 21, 22, 23, 25, 26, 27, 28, 29]), n = netOf(a, p), b = bcast(a, p), oct = p > 24 ? 4 : 3, block = 2 ** (oct * 8 - p), step = `Prefix /${p} má masku ${str(mask(p))}. V ${oct}. oktete sú bloky po ${block}.`
  const mk = (q: string, answer: string, how: string, ok: (s: string) => boolean): Drill => ({ kind, q, answer, how, ok })
  switch (kind) {
    case 'network': return mk(`Aká je sieťová adresa pre ${str(a)}/${p}?`, str(n), `${step} Najbližší začiatok bloku je ${str(n)}.`, V4(str(n)))
    case 'broadcast': return mk(`Aká je broadcast adresa siete, v ktorej je ${str(a)}/${p}?`, str(b), `${step} Sieť je ${str(n)}, posledná adresa bloku je ${str(b)}.`, V4(str(b)))
    case 'range': { const last = r.next() < .5, x = last ? b - 1 : n + 1; return mk(`Aká je ${last ? 'posledná' : 'prvá'} použiteľná adresa v sieti s ${str(a)}/${p}?`, str(x), `Sieť je ${str(n)} a broadcast ${str(b)}. ${last ? 'O jedna menej než broadcast' : 'O jedna viac než sieť'} je ${str(x)}.`, V4(str(x))) }
    case 'hosts': { const h = 2 ** (32 - p) - 2; return mk(`Koľko zariadení sa zmestí do siete /${p}?`, String(h), `Hostiteľských bitov je 32 - ${p} = ${32 - p}. 2 na ${32 - p} je ${h + 2}, mínus sieť a broadcast.`, NUM(h)) }
    case 'fit': { const h = r.pick([5, 10, 14, 25, 30, 45, 62, 90, 120, 200, 400, 900]), bits = Math.ceil(Math.log2(h + 2)); return mk(`Aký najdlhší prefix stačí pre ${h} zariadení?`, '/' + (32 - bits), `Potrebuješ aspoň ${h} + 2 adries. 2 na ${bits} je ${2 ** bits}, zostáva 32 - ${bits} = ${32 - bits} bitov siete.`, NUM(32 - bits)) }
    case 'mask': return mk(`Aká maska zodpovedá prefixu /${p}?`, str(mask(p)), `${Math.floor(p / 8)} oktety po 255, v ďalšom je ${p % 8} jednotkových bitov zľava, to je ${(mask(p) >>> (8 * (3 - Math.floor(p / 8)))) & 255}.`, V4(str(mask(p))))
    case 'next': { const q = r.int(p > 24 ? 25 : p, 30); return mk(`Sieť ${str(n)}/${p} je obsadená. Kde začína ďalšia podsieť /${Math.max(p, q)}?`, str((b + 1) >>> 0), `${step} Obsadená sieť končí na ${str(b)}, ďalšia začína hneď za ňou.`, V4(str((b + 1) >>> 0))) }
    case 'bin': { const v = r.int(1, 255), to = r.next() < .5; return to ? mk(`Zapíš číslo ${v} v dvojkovej sústave na 8 bitov.`, v.toString(2).padStart(8, '0'), `Rozlož ho na mocniny: ${[128, 64, 32, 16, 8, 4, 2, 1].filter(x => v & x).join(' + ')}.`, s => parseInt(s.replace(/\s/g, ''), 2) === v && /^[01\s]+$/.test(s.trim())) : mk(`Koľko je ${v.toString(2).padStart(8, '0')} v desiatkovej sústave?`, String(v), `Sčítaj hodnoty bitov s jednotkou: ${[128, 64, 32, 16, 8, 4, 2, 1].filter(x => v & x).join(' + ')}.`, NUM(v)) }
    case 'hex': { const v = r.int(10, 255), h = v.toString(16), to = r.next() < .5, how = `${v} = ${v >> 4} × 16 + ${v & 15}, číslice sú ${(v >> 4).toString(16)} a ${(v & 15).toString(16)}.`; return to ? mk(`Zapíš číslo ${v} v šestnástkovej sústave.`, h, how, s => /^(0x)?[0-9a-f]+$/i.test(s.trim()) && parseInt(s.trim(), 16) === v) : mk(`Koľko je 0x${h.padStart(2, '0')} v desiatkovej sústave?`, String(v), how, NUM(v)) }
  }
  const z = (k: number) => r.next() < k ? '0000' : r.int(1, r.pick([15, 255, 65535])).toString(16).padStart(4, '0'), x = '20010db8' + z(.2) + z(.4) + z(.7) + z(.7) + z(.7) + z(.1), site = `2001:db8:${r.int(1, 0xffff).toString(16)}:${r.int(1, 0xffff).toString(16)}`
  if (kind === 'short6') return mk(`Skráť adresu ${full6(x)}.`, str6(x), 'Vynechaj úvodné nuly v každom hextete a najdlhší rad nulových hextetov nahraď ::.', s => s.trim().toLowerCase() === str6(x))
  if (kind === 'full6') return mk(`Zapíš ${str6(x)} v úplnom tvare, osem hextetov po štyri číslice.`, full6(x), `Hextety spolu musia byť osem, :: nahrádza toľko nulových, koľko chýba.`, s => s.trim().toLowerCase() === full6(x))
  if (kind === 'net6') { const h = ip6(`${site}:${r.int(1, 0xffff).toString(16)}::${r.int(1, 0xfff).toString(16)}`), q = r.pick([48, 64, 64, 64, 56]); return mk(`Do akého prefixu /${q} patrí ${str6(h)}?`, `${str6(net6(h, q))}/${q}`, `/${q} je prvých ${q / 4} hexadecimálnych číslic, zvyšok sú nuly.`, s => parse6(s.trim().replace(/\/\d+$/, '')) === net6(h, q)) }
  const m = r.pick(['3cecef', '0050b6', 'fc9947', 'a4bb6d']) + r.int(0, 0xffffff).toString(16).padStart(6, '0'), e = eui64(m), colon = m.match(/../g)!.join(':'); return mk(`Aké Interface ID vznikne cez EUI-64 z MAC adresy ${colon}?`, e.match(/.{4}/g)!.join(':'), `Do stredu vlož ff:fe a v prvom bajte otoč siedmy bit: ${m.slice(0, 2)} sa zmení na ${e.slice(0, 2)}.`, s => { const t = s.trim().toLowerCase().replace(/^::/, ''), g = t.split(':'); return g.length === 4 && g.every(y => /^[0-9a-f]{1,4}$/.test(y)) && g.map(y => y.padStart(4, '0')).join('') === e })
}
export const drillFor = (module: string, seed: number): Drill | null => { const d = DRILLS.find(x => x.module === module); return d ? drill(new Rng(seed ^ 0x5bd1).pick(d.kinds), seed) : null }
