import { cause } from '../content/causes'
import { cleared, failing, type Scenario } from '../content/incidents'
import { str } from '../engine/ip'
import { cfgOf, isIos, Net, sameCfg, shortIf } from '../engine/net'
import type { Device, NetState } from '../engine/types'
import type { ActiveIncident, Closing, LogItem, Result, ScorePart } from './types'

export interface Diff { dev: string; host: string; what: string }
const facts = (d: Device): Map<string, string> => {
  const m = new Map<string, string>(), c = cfgOf(d); m.set('hostname', c.host)
  for (const i of c.ifs) { const n = shortIf(i.name); m.set(`${n} IP`, i.ip.map(x => `${str(x.a)}/${x.p}`).sort().join(', ') || 'žiadna'); m.set(`${n} stav`, i.up ? 'zapnuté' : 'vypnuté'); m.set(`${n} speed`, String(i.speed)); m.set(`${n} duplex`, i.duplex); m.set(`${n} MTU`, String(i.mtu)) }
  m.set('cesty', c.routes.map(r => `${str(r.n)}/${r.p} cez ${r.nh !== undefined ? str(r.nh) : r.dev}`).sort().join(', ') || 'žiadne'); if (d.kind === 'switch') m.set('default gateway', c.gw === null ? 'žiadna' : str(c.gw)); m.set('statické ARP', c.arpS.map(a => str(a.ip)).sort().join(', ') || 'žiadne'); return m
}
/** Rozdiely konfigurácie medzi dvoma stavmi siete */
export const diff = (a: NetState, b: NetState): Diff[] => a.devs.flatMap(d => { const x = facts(d), y = facts(b.devs.find(e => e.id === d.id)!); return [...x].filter(([k, v]) => y.get(k) !== v).map(([k, v]) => ({ dev: d.id, host: d.host, what: `${k}: ${v} → ${y.get(k)}` })) })
  .concat(a.cables.flatMap(c => { const e = b.cables.find(x => x.id === c.id)!, h = a.devs.find(d => d.id === c.a.d)!; return c.plugged !== e.plugged ? [{ dev: h.id, host: h.host, what: `kábel ${shortIf(c.a.i)}: ${c.plugged ? 'zapojený' : 'odpojený'} → ${e.plugged ? 'zapojený' : 'odpojený'}` }] : [] }))

const changes = (l: LogItem) => (l.type === 'command' && l.kind === 'config' && l.ok) || l.type === 'physical'
export interface Evaluation { parts: ScorePart[]; score: number; solved: boolean; left: string[]; fixed: Diff[]; extra: Diff[] }

/** Hodnotí výsledok, nie jeden predpísaný postup. Kontrola beží na kópii siete. */
export const evaluate = (s: Scenario, a: Pick<ActiveIncident, 'net' | 'log' | 'hints' | 'mode'>, c: Closing): Evaluation => {
  const net = new Net(structuredClone(a.net)), left = failing(net, s.checks).map(x => x.what), gone = cleared(net, s), solved = gone && !left.length, F = s.faults
  const okCause = F.find(f => f.cause === c.cause || f.accept?.includes(c.cause)), okDev = F.some(f => f.device.includes(c.device)), P: ScorePart[] = [], add = (id: ScorePart['id'], max: number, got: number, notes: string[]) => P.push({ id, max, got: Math.max(0, Math.min(max, got)), notes })
  add('cause', 25, (okCause ? 18 : 0) + (okDev ? 7 : 0), [okCause ? 'Príčina je určená správne.' : `Skutočná príčina: ${F.map(f => cause(f.cause).name.toLowerCase()).join(' a ')}.`, okDev ? 'Zariadenie je určené správne.' : `Porucha bola na: ${[...new Set(F.map(f => s.topo.net.dev(f.device[0]).host))].join(', ')}.`])
  add('fixed', 25, solved ? 25 : gone ? 15 : left.length ? 0 : 8, solved ? ['Porucha je odstránená a všetky kontroly prešli.'] : [...(gone ? [] : F.filter(f => !f.gone(net)).length < F.length ? ['Odstránená je iba časť porúch.'] : ['Pôvodná porucha v sieti zostala.']), ...(left.length ? [`Stále nefunguje: ${left.slice(0, 4).join(', ')}${left.length > 4 ? ` a ďalšie (${left.length - 4})` : ''}.`] : [])])
  const cmds = a.log.filter(l => l.type === 'command'), first = a.log.findIndex(changes), before = (first < 0 ? a.log : a.log.slice(0, first)).filter(l => l.type === 'command' && l.ok), hit = (l: LogItem) => F.some(f => cause(f.cause).evidence.some(e => new RegExp(e).test(l.cmd))), seen = before.some(hit), near = new Set(F.flatMap(f => f.device)), onDev = before.some(l => hit(l) && near.has(l.dev)), tested = a.log.some(l => l.type === 'command' && l.kind === 'test' && (first < 0 || a.log.indexOf(l) < first))
  add('diagnostics', 15, (seen ? 7 : 0) + (onDev ? 4 : 0) + (tested || before.length >= 3 ? 4 : 0) - Math.min(9, a.hints * 3), [seen ? 'Pred zásahom si použil príkaz, ktorý príčinu ukazuje.' : 'Pred prvou zmenou chýba príkaz, ktorý by príčinu ukázal.', ...(onDev ? [] : ['Zariadenie s poruchou si pred zmenou nepreveril.']), ...(tested || before.length >= 3 ? [] : ['Najprv over rozsah problému, napríklad pingom.']), ...(a.hints ? [`Použité nápovedy: ${a.hints}.`] : [])])
  const last = a.log.findLastIndex(changes), after = a.log.slice(last + 1).filter(l => l.type === 'command'), good = last >= 0 && after.some(l => l.kind === 'test' && l.ok), look = last >= 0 && after.some(l => l.kind === 'diag' && l.ok)
  add('verification', 10, good ? 10 : look ? 5 : 0, [good ? 'Po poslednej zmene si overil spojenie.' : look ? 'Stav si skontroloval, chýba však úspešný test spojenia.' : 'Po poslednej zmene chýba overenie, napríklad ping na server.'])
  const orig = new Set(diff(s.healthy, s.broken).map(d => d.dev + d.what.split(':')[0])), now = diff(s.healthy, a.net), extra = now.filter(d => !orig.has(d.dev + d.what.split(':')[0]) && !near.has(d.dev)), touched = new Set(a.log.filter(l => l.type === 'command' && l.kind === 'config' && l.ok).map(l => l.dev)), unsaved = a.net.devs.filter(d => isIos(d) && touched.has(d.id) && !sameCfg(d.startup, cfgOf(d))), risky = cmds.filter(l => /^(reload|erase|reboot)/.test(l.cmd) && l.ok), odd = a.log.filter(l => l.type === 'physical' && !l.ok)
  add('safety', 15, 15 - extra.length * 4 - unsaved.length * 5 - risky.length * 4 - odd.length * 3, [...(extra.length ? [`Zostali zmeny, ktoré s poruchou nesúvisia: ${extra.slice(0, 3).map(d => `${d.host} ${d.what}`).join('; ')}.`] : []), ...unsaved.map(d => `${d.host}: konfigurácia nie je uložená, reštart ju zmaže.`), ...(risky.length ? ['Reštart alebo mazanie konfigurácie bolo počas prevádzky riskantné.'] : []), ...(odd.length ? ['Zásah do kábla, ktorý bol v poriadku.'] : []), ...(!extra.length && !unsaved.length && !risky.length && !odd.length ? ['Zmenil si iba to, čo bolo treba.'] : [])])
  const txt = [c.summary, c.change, c.verification].map(x => x.trim()), full = txt.filter(x => x.length >= 15).length, names = s.topo.net.s.devs.some(d => txt.join(' ').toLowerCase().includes(d.host.toLowerCase()))
  add('documentation', 10, full * 3 + (names ? 1 : 0), [full === 3 ? 'Záznam má príčinu, zmenu aj overenie.' : 'Doplň príčinu, vykonanú zmenu aj spôsob overenia, každé aspoň jednou vetou.', ...(names ? [] : ['Uveď názov zariadenia, ktorého sa zmena týka.']), 'Kontroluje sa úplnosť záznamu, nie štýl.'])
  return { parts: P, score: P.reduce((x, p) => x + p.got, 0), solved, left, fixed: diff(s.broken, a.net), extra }
}
export const toResult = (s: Scenario, a: ActiveIncident, c: Closing, finishedAt: string): Result => { const e = evaluate(s, a, c); return { ticket: a.ticket, mode: a.mode, finishedAt, elapsedMs: a.elapsedMs, closing: c, actual: { cause: s.faults[0].cause, device: s.faults[0].device[0] }, parts: e.parts, score: e.score, solved: e.solved, hints: a.hints, commands: a.log.filter(l => l.type === 'command').map(l => l.cmd), skills: s.template.needs, log: a.log, changes: e.fixed.map(d => ({ host: d.host, what: d.what })), left: e.left } }
