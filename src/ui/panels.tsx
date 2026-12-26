import { useEffect, useRef, useState } from 'react'
import { COMMANDS, docFor } from '../content/commands'
import { CAUSES, type CauseId } from '../content/causes'
import { has, TERMS } from '../content/glossary'
import { access } from '../game/adaptive'
import { docOf } from '../content/topologies'
import type { CommandDoc } from '../game/types'
import { isIos, shortIf } from '../engine/net'
import type { Device } from '../engine/types'
import { str } from '../engine/ip'
import { app, MODE, useApp } from './app'
import { isPc, ledOf, PH, Plate, PW } from './faceplate'
import { clock, useSession, type Session } from './session'
import { useNarrow } from './mobile'
import { PhoneTerm } from './phoneterm'
import type { Term } from './term'

export const TermView = (p: { t: Term; focus?: boolean }) => useNarrow() ? <PhoneTerm t={p.t} /> : <DeskTerm {...p} />
const DeskTerm = ({ t, focus }: { t: Term; focus?: boolean }) => { const r = useRef<HTMLDivElement>(null); useEffect(() => { const el = r.current!; t.mount(el); const o = new ResizeObserver(() => t.fit()); o.observe(el); if (focus) t.focus(); return () => o.disconnect() }, [t]); return <div className="term-box" ref={r} onMouseDown={() => setTimeout(() => t.focus())} /> }

export const osOf = (d: Device) => isIos(d) ? 'ios' as const : d.os === 'win' ? 'win' as const : d.os === 'mac' ? 'mac' as const : 'linux' as const
const LINK: Record<string, string> = { ok: 'linka funguje', admin: 'port je vypnutý v konfigurácii', nocable: 'bez signálu', peer: 'druhá strana je vypnutá', speed: 'rozdielna rýchlosť', off: 'zariadenie je vypnuté', err: 'port vypla ochrana (err-disabled)', radio: 'karta nie je pripojená k žiadnej sieti' }
/** Úloha portu switcha na vrstve 2, v režimoch so živým stavom */
const l2text = (s: Session, d: Device, i: Device['ifs'][number]) => { if (d.kind !== 'switch' || i.l3) return ''; const w = s.net.l2.sw(d), p = s.net.l2.port(d, i); if (!p?.up) return ''; const V = [...w.vl].filter(v => s.net.l2.carries(w, p, v)).sort((a, b) => a - b), b = V.filter(v => s.net.l2.fwd(w, p, v) !== 'FWD'); return (p.trunk ? `, trunk, VLAN ${V.join(', ') || 'žiadna'}` : `, access VLAN ${p.acc}`) + (b.length ? `, STP blokuje VLAN ${b.join(', ')}` : '') }
const wtext = (s: Session, d: Device) => { const w = d.ifs[0]?.wifi, a = w?.as; return !w ? '' : a ? `Pripojené k sieti ${a.ssid} cez ${s.net.dev(a.ap).host}, ${a.band} GHz.` : w.ssid ? `Sieť ${w.ssid}: ${w.why ?? 'nepripojené'}.` : 'Nepripojené k žiadnej sieti.' }
/** Podrobnosti vybraného zariadenia alebo kábla a fyzické zásahy */
export function Inspector({ s, open, edit }: { s: Session; open: (dev: string) => void; edit?: { remove: () => void } }) {
  useSession(s); const [port, setPort] = useState<string | null>(null), sel = s.selected, { net } = s; useEffect(() => setPort(null), [sel?.id]); useEffect(() => { if (sel?.type === 'cable' && s.kind === 'incident') s.inspect(sel.id) }, [sel?.id])
  if (!sel) return null; const shut = () => { s.selected = null; s.emit() }
  if (sel.type === 'cable') { const c = net.s.cables.find(x => x.id === sel.id); if (!c) return null; const ends = [c.a, c.b].map(e => ({ d: net.dev(e.d), i: net.ifc(net.dev(e.d), e.i)! }))
    return <aside className="insp"><header><h3>Kábel</h3><button className="x" onClick={shut} aria-label="Zavrieť">×</button></header><table><tbody>{ends.map((e, k) => <tr key={k}><td>{e.d.host}</td><td className="mono">{shortIf(e.i.name)}</td><td>{ledOf(net, e.d, e.i) === 'off' || ledOf(net, e.d, e.i) === 'bad' ? 'kontrolka nesvieti' : 'kontrolka svieti'}</td></tr>)}</tbody></table>
      <p>{c.plugged ? 'Konektory sú na oboch stranách zasunuté.' : 'Konektor nie je zasunutý.'}{c.plugged && ' Kvalitu kábla očami nezistíš, pozri počítadlá chýb.'}</p>
      <div className="row">{c.plugged ? <button onClick={() => s.cable(c.id, 'unplug')}>Odpojiť</button> : <button className="main" onClick={() => s.cable(c.id, 'plug')}>Zapojiť</button>}<button onClick={() => s.cable(c.id, 'new')}>Vymeniť kábel</button>{s.kind === 'lab' && <button onClick={() => s.cable(c.id, 'damage')} disabled={c.noise > 0}>Poškodiť kábel</button>}{edit && <button className="danger" onClick={edit.remove}>Odstrániť</button>}</div></aside> }
  const d = net.dev(sel.id); if (!d) return null; const i = port ? net.ifc(d, port) : null, l = i && net.link(d, i), cab = i && net.cableAt(d, i), doc = s.scenario?.doc ?? null
  return <aside className="insp wide"><header><h3>{d.host}</h3><span>{d.model}</span><button className="x" onClick={shut} aria-label="Zavrieť">×</button></header><svg viewBox={isPc(d) ? `100 -140 240 200` : `-4 -4 ${PW + 8} ${PH + 8}`} className="plate-big"><Plate d={d} net={net} busy={s.busy} port={port} onPort={setPort} /></svg>
    {i && l ? <p><b className="mono">{shortIf(i.name)}</b> {s.live ? LINK[l.why] + l2text(s, d, i) : l.up ? 'kontrolka svieti' : 'kontrolka nesvieti'}{i.wifi ? '' : cab ? `, kábel ${s.cableText(cab.id)}` : ', nič nie je pripojené'}{i.desc ? `, popis „${i.desc}“` : ''}. {cab && <button className="link" onClick={() => { s.selected = { type: 'cable', id: cab.id }; s.emit() }}>Ukázať kábel</button>}</p> : d.ifs.some(x => !x.virt) && d.kind !== 'linux' && <p className="dim">Klikni na port, ukáže sa, kam vedie.</p>}
    {s.live && d.ifs[0]?.wifi && <p>{wtext(s, d)}</p>}{doc && <p className="dim">Podľa dokumentácie: {doc.devices.filter(x => x.host === d.host).map(x => `${x.ifn} ${[x.ip, x.ip6].filter(Boolean).join(', ')}`).join('; ') || 'bez adresy'}.</p>}
    <div className="row">{d.kind !== 'cloud' && <button className="main" onClick={() => open(d.id)}>{d.wl ? 'Otvoriť webovú správu' : 'Otvoriť terminál'}</button>}{d.kind === 'cloud' && <span className="dim">Zariadenie poskytovateľa, nemáš naň prístup.</span>}{edit && <button className="danger" onClick={edit.remove}>Odstrániť</button>}</div></aside>
}

export const Ticket = ({ s }: { s: Session }) => { useSession(s); const t = s.ticket!, sc = s.scenario!; return <div className="ticket scroll"><div className="tk-head"><span className={'prio ' + t.priority}>{t.priority}</span><b className="mono">{t.id}</b><span>V riešení</span></div><h2>{sc.template.title}</h2><p className="body">{sc.text}</p>
  <dl><dt>Nahlásené</dt><dd>{new Date(t.created).toLocaleString('sk-SK', { dateStyle: 'medium', timeStyle: 'short' })}</dd><dt>Oddelenie</dt><dd>{sc.topo.dept}, {sc.topo.site}</dd><dt>Nahlásil</dt><dd>používateľ stanice {sc.reporter}</dd><dt>Dopad</dt><dd>{sc.template.impact}</dd><dt>Režim</dt><dd>{MODE[s.mode!][0]}</dd></dl><h4>Čo sa vie</h4><ul>{sc.template.info.map(x => <li key={x}>{x}</li>)}</ul><Hints s={s} /></div> }

/** Nápovedy po krokoch. Riešenie je až posledné. */
export function Hints({ s }: { s: Session }) {
  const sc = s.scenario, how = app.p.settings.hints; if (!sc || !s.live || s.kind !== 'incident') return null; if (how === 'none') return <p className="dim">Nápovedy sú v nastaveniach vypnuté.</p>
  const all = [...sc.template.hints, ...(how === 'full' ? [sc.faults.map(f => f.detail).join(' ') + ' Oprava: ' + sc.faults.flatMap(f => f.fix).map(f => 'cable' in f ? (f.op === 'plug' ? 'zapojiť kábel ' : 'vymeniť kábel ') + s.cableText(f.cable) : 'gui' in f ? `${s.net.dev(f.gui).host}: ${f.text}` : `${s.net.dev(f.dev).host}: ${[...f.lines, ...(f.answers ?? [])].join(' ; ')}`).join('. ')] : [])], n = Math.min(s.hints, all.length)
  return <div className="hints"><h4>Nápoveda</h4>{all.slice(0, n).map((h, k) => <p key={k}>{h}</p>)}{n < all.length && <button onClick={() => s.hint(all[n])}>{n === 0 ? 'Naznačiť oblasť' : n === 1 ? 'Odporučiť príkaz' : 'Ukázať riešenie'}</button>}<p className="dim">Každá nápoveda zníži body za diagnostiku o 3.</p></div>
}

export function Docs({ s }: { s: Session }) { useSession(s); const d = s.scenario?.doc ?? docOf(s.net); const T = s.kind === 'task'; return <div className="scroll pad">{!T && <><h4>Adresy</h4><table className="tbl"><tbody>{d.devices.map((x, k) => <tr key={k}><td className="mono">{x.host} {x.ifn}</td><td className="mono">{x.ip}{x.ip6 && <div>{x.ip6}</div>}{x.gw && <div className="dim">gateway {x.gw}</div>}</td></tr>)}</tbody></table>{d.notes?.map(x => <p key={x}>{x}</p>)}</>}
  <h4>Káble</h4><table className="tbl"><tbody>{d.cables.map((x, k) => <tr key={k}><td className="mono">{x.a}</td><td className="mono">{x.b}</td></tr>)}</tbody></table>{!T && d.routes.length > 0 && <><h4>Statické cesty</h4><table className="tbl"><tbody>{d.routes.map((x, k) => <tr key={k}><td className="mono">{x.host}</td><td className="mono">{x.to}</td><td className="mono">cez {x.via}</td></tr>)}</tbody></table></>}<p className="dim">{s.scenario ? 'Dokumentácia opisuje sieť pred poruchou. Skutočný stav sa od nej môže líšiť.' : T ? 'Požadované adresy sú v zadaní, skutočné zisti na zariadeniach.' : 'Vypísané z aktuálnej konfigurácie sandboxu.'}</p></div> }

export const DocBody = ({ d }: { d: CommandDoc }) => <><p>{d.purpose}</p><p className="dim">Režim: {d.mode}</p>{d.args.length > 0 && <table className="defs"><tbody>{d.args.map(a => <tr key={a.name}><th className="mono">{a.name}</th><td>{a.text}</td></tr>)}</tbody></table>}<h4>Čo čítať vo výstupe</h4><table className="defs"><tbody>{d.output.map(a => <tr key={a.part}><th className="mono">{a.part}</th><td>{a.text}</td></tr>)}</tbody></table><h4>Kedy ho použiť</h4>{d.when.map(w => <p key={w}>{w}</p>)}</>

/** Training Mode: vysvetlí posledný príkaz a odpovie na doplňujúce otázky z vlastnej knižnice. */
export function Explain({ s }: { s: Session }) {
  useSession(s); const [q, setQ] = useState(''), [open, setOpen] = useState(''), r = s.lastCmd, d = r && s.net.dev(r.dev) ? docFor(osOf(s.net.dev(r.dev)), r.cmd, r.line) : undefined, find = q.trim().length > 1, rel = d ? TERMS.filter(t => t.skills.some(k => d.skills.includes(k) && !['ios', 'linux'].includes(k))).slice(0, 5) : [], T = find ? TERMS.filter(t => has(t.name + ' ' + t.text, q)).slice(0, 8) : rel, C = find ? COMMANDS.filter(c => has(c.syntax + ' ' + c.purpose, q)).slice(0, 6) : []
  return <div className="scroll pad explain"><input type="search" placeholder="Spýtaj sa na príkaz alebo pojem, napríklad TTL" value={q} onChange={e => setQ(e.target.value)} aria-label="Hľadať vysvetlenie" />
    {!find && (d ? <><h3 className="mono">{d.syntax}</h3>{!r!.ok && <p className="warn-t">Príkaz neprešiel alebo cieľ neodpovedal. Prečítaj si hlásenie v termináli.</p>}<DocBody d={d} /></> : <p>{r ? `Pre „${r.line}“ nie je vysvetlenie. Skús ho vyhľadať.` : 'Spusti príkaz v termináli. Tu sa ukáže, čo robí a na čo sa vo výstupe pozrieť.'}</p>)}
    {find && C.map(c => <details key={c.id}><summary className="mono">{c.syntax}</summary><DocBody d={c} /></details>)}{T.length > 0 && <><h4>{find ? 'Pojmy' : 'Súvisiace pojmy'}</h4>{T.map(t => <div key={t.id} className="term-def"><b>{t.name}</b><p>{t.text}</p>{t.ask && <><p><i>{t.ask.q}</i></p>{open === t.id ? <p>{t.ask.a}</p> : <button className="link" onClick={() => setOpen(t.id)}>Ukázať odpoveď</button>}</>}</div>)}</>}{find && !T.length && !C.length && <p>Nič sa nenašlo. Skús kratšie slovo.</p>}</div>
}

/** Uzavretie incidentu: príčina, zariadenie a záznam o oprave */
export function CloseForm({ s, back }: { s: Session; back: () => void }) {
  const [c, set] = useState<{ cause: CauseId | ''; device: string; summary: string; change: string; verification: string }>({ cause: '', device: '', summary: '', change: '', verification: '' }), layers = [...new Set(CAUSES.map(x => x.layer))], ready = c.cause && c.device, F: [keyof typeof c, string, string][] = [['summary', 'Čo bolo príčinou', 'Na ktorom zariadení a čo presne bolo zle'], ['change', 'Čo si zmenil', 'Vykonané kroky v poradí'], ['verification', 'Ako si to overil', 'Príkaz a výsledok']]
  return <div className="modal" role="dialog" aria-modal="true" aria-label="Uzavretie incidentu" onKeyDown={e => e.key === 'Escape' && back()}><form className="sheet" onSubmit={e => { e.preventDefault(); if (ready) app.close({ ...c, cause: c.cause as CauseId }) }}><h2>Uzavrieť {s.ticket!.id}</h2>
    <div className="two"><label>Príčina<select aria-label="Príčina" autoFocus value={c.cause} onChange={e => set({ ...c, cause: e.target.value as CauseId })}><option value="">Vyber príčinu</option>{layers.map(l => <optgroup key={l} label={l}>{CAUSES.filter(x => x.layer === l).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}</select></label><label>Zariadenie s poruchou<select aria-label="Zariadenie s poruchou" value={c.device} onChange={e => set({ ...c, device: e.target.value })}><option value="">Vyber zariadenie</option>{s.net.s.devs.filter(d => d.kind !== 'cloud').map(d => <option key={d.id} value={d.id}>{d.host}</option>)}</select></label></div>
    {F.map(([k, l, ph]) => <label key={k}>{l}<textarea rows={2} placeholder={ph} value={c[k]} onChange={e => set({ ...c, [k]: e.target.value })} /></label>)}<div className="row end"><button type="button" onClick={back}>Späť k riešeniu</button><button className="main" disabled={!ready}>Uzavrieť a vyhodnotiť</button></div></form></div>
}

export function Confirm({ title, text, yes, onYes, onNo, danger }: { title: string; text: string; yes: string; onYes: () => void; onNo: () => void; danger?: boolean }) { return <div className="modal" role="dialog" aria-modal="true" aria-label={title} onKeyDown={e => e.key === 'Escape' && onNo()}><div className="sheet small"><h2>{title}</h2><p>{text}</p><div className="row end"><button autoFocus onClick={onNo}>Späť</button><button className={danger ? 'danger' : 'main'} onClick={onYes}>{yes}</button></div></div></div> }

export const Timeline = ({ log }: { log: { at: number; type: string; host: string; line: string; ok: boolean }[] }) => <table className="tbl log"><tbody>{log.map((l, k) => <tr key={k} className={l.type + (l.ok ? '' : ' bad')}><td className="num">{clock(l.at)}</td><td className="mono">{l.host}</td><td className={l.type === 'command' ? 'mono' : ''}>{l.line}</td><td>{l.type === 'command' ? (l.ok ? '' : 'bez úspechu') : l.type === 'hint' ? 'nápoveda' : l.type === 'physical' ? 'zásah' : ''}</td></tr>)}</tbody></table>
export const LogPanel = ({ s }: { s: Session }) => { useSession(s); return <div className="scroll pad">{s.log.length ? <Timeline log={s.log} /> : <p className="dim">Tu sa zapisuje každý príkaz a zásah.</p>}</div> }
export const accessText = { open: 'zvládnuté učivo', learn: 'práve študuješ', ahead: 'ešte neprebraté' }
export { access, str, useApp }
