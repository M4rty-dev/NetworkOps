import { DockviewReact, type DockviewApi, type DockviewReadyEvent, type IDockviewPanelProps, type SerializedDockview } from 'dockview-react'
import { useEffect, useRef, useState } from 'react'
import { isIos } from '../engine/net'
import { Analyzer } from './analyzer'
import { app, MODE, useApp } from './app'
import { disk } from './disk'
import { CloseForm, Confirm, Docs, Explain, Inspector, LogPanel, TermView, Ticket } from './panels'
import { clock, useSession, type Session } from './session'
import { Topology } from './topology'

const KEY = 'networkops-layout', single = import.meta.env.MODE === 'single'
let api: DockviewApi | null = null
const cfg = (s: Session) => s.kind + (s.ticket?.id ?? '')
/** Otvorí terminál vedľa ostatných terminálov, alebo si pre ne vytvorí miesto pod topológiou. */
export const openTerm = (dev: string) => { app.go('terminal'); setTimeout(() => { if (!api) return; const t = app.s.open(dev), ref = api.panels.find(p => p.id.startsWith('term:')); api.addPanel({ id: 'term:' + t.id, component: 'term', title: t.title, params: { id: t.id, dev }, position: ref ? { referencePanel: ref.id, direction: 'within' } : api.getPanel('topo') ? { referencePanel: 'topo', direction: 'below' } : undefined }); setTimeout(() => t.focus(), 60) }) }
const NAME: Record<string, string> = { ticket: 'Ticket', topo: 'Topológia', docs: 'Dokumentácia', explain: 'Vysvetlenie', analyzer: 'Packet Analyzer', log: 'Postup' }
export const showPanel = (id: string) => { if (!api) return; const p = api.getPanel(id); if (p) return p.api.setActive(); const side = api.getPanel('ticket') ?? api.getPanel('docs') ?? api.getPanel('explain'), wide = id === 'analyzer' || id === 'topo', ref = wide ? api.panels.find(x => x.id.startsWith('term:')) ?? api.getPanel('topo') : side; api.addPanel({ id, component: id, title: NAME[id], position: ref ? { referencePanel: ref.id, direction: 'within' } : { direction: 'left' } }) }

const P = ({ children }: { children: React.ReactNode }) => <div className="pane">{children}</div>
const parts = {
  ticket: () => <P>{app.s.ticket && <Ticket s={app.s} />}</P>, docs: () => <P><Docs s={app.s} /></P>, explain: () => <P><Explain s={app.s} /></P>, analyzer: () => <P><Analyzer s={app.s} /></P>, log: () => <P><LogPanel s={app.s} /></P>,
  topo: () => <P><Topology s={app.s} live={app.s.live} onOpen={openTerm}><Inspector s={app.s} open={openTerm} /></Topology></P>,
  term: (p: IDockviewPanelProps<{ id: string; dev: string }>) => { const t = app.s.term(p.params.id, p.params.dev); useEffect(() => { const d = p.api.onDidActiveChange(e => { if (e.isActive) setTimeout(() => t?.focus(), 30) }); return () => d.dispose() }, [t]); return t ? <TermView t={t} /> : <P><p className="empty">Zariadenie už v sieti nie je.</p></P> },
}
const base = (a: DockviewApi, s: Session) => {
  const add = (dev: string, ref: string, direction: 'within' | 'right' | 'below') => { const t = s.open(dev), id = 'term:' + t.id; a.addPanel({ id, component: 'term', title: t.title, params: { id: t.id, dev }, position: { referencePanel: ref, direction } }); return id }
  a.addPanel({ id: 'topo', component: 'topo', title: NAME.topo }); const L = s.ticket ? 'ticket' : 'docs'
  // na telefóne sú iba dve skupiny pod sebou: informácie a terminály
  if (a.width < 760) { for (const i of [L, ...(s.ticket ? ['docs'] : []), 'explain', 'log']) a.addPanel({ id: i, component: i, title: NAME[i], position: { referencePanel: 'topo', direction: 'within' }, inactive: true }) } else { a.addPanel({ id: L, component: L, title: NAME[L], position: { referencePanel: 'topo', direction: 'left' }, initialWidth: 340 }); if (s.ticket) a.addPanel({ id: 'docs', component: 'docs', title: NAME.docs, position: { referencePanel: L, direction: 'within' }, inactive: true }); a.addPanel({ id: 'explain', component: 'explain', title: NAME.explain, position: s.mode === 'training' ? { referencePanel: 'topo', direction: 'right' } : { referencePanel: L, direction: 'within' }, inactive: true, ...(s.mode === 'training' ? { initialWidth: 340 } : {}) }); a.addPanel({ id: 'log', component: 'log', title: NAME.log, position: { referencePanel: L, direction: 'within' }, inactive: true })
  }
  const D = s.net.s.devs, u = s.scenario ? s.net.dev(s.scenario.topo.users[0]) : D.find(d => d.kind === 'linux'), r = s.scenario ? s.net.dev(s.scenario.topo.r) : D.find(isIos), one = u ?? r; if (one) { const id = add(one.id, 'topo', 'below'); if (r && u) { add(r.id, id, (a.width - (s.mode === 'training' ? 680 : 340)) / 2 >= 660 ? 'right' : 'within'); a.getPanel(id)?.api.setActive() } } a.getPanel(a.width < 760 ? L : 'topo')?.api.setActive()
}
export function Workspace() {
  const a = useApp(), s = useSession(a.s)!, [ask, setAsk] = useState<'' | 'close' | 'release' | 'reset'>(''), tm = useRef(0), k = a.layout + cfg(s)
  const save = (x: DockviewApi) => { clearTimeout(tm.current); tm.current = window.setTimeout(() => { if (api === x) try { disk.write(KEY, JSON.stringify({ k: cfg(app.s), l: x.toJSON() })) } catch { /* rozloženie sa neuloží */ } }, 400) }
  const ready = (e: DockviewReadyEvent) => { api = e.api; const S = app.s; let ok = false; try { const j = JSON.parse(disk.read(KEY) ?? 'null') as { k: string; l: SerializedDockview } | null; if (j?.k === cfg(S) && Object.values(j.l.panels).every(p => p.contentComponent !== 'term' || S.net.dev((p.params as { dev: string }).dev))) { e.api.fromJSON(j.l); ok = e.api.panels.length > 0 } } catch { e.api.clear() } if (!ok) base(e.api, S); e.api.onDidRemovePanel(p => { if (p.id.startsWith('term:')) setTimeout(() => { if (api === e.api && !e.api.getPanel(p.id)) S.close(p.id.slice(5)) }) }); e.api.onDidLayoutChange(() => save(e.api)) }
  useEffect(() => () => { api = null }, [])
  const left = s.limitMs !== null ? s.limitMs - s.elapsed : null, D = s.net.s.devs.filter(d => d.kind !== 'cloud'), act = () => api?.activePanel
  return <div className="work"><div className="bar work-bar">{s.ticket ? <><b>{MODE[s.mode!][0]}</b>{left !== null && <span className={'num' + (left < 120_000 ? ' warn-t' : '')}>zostáva {clock(left)}</span>}</> : <b>Sandbox</b>}<span className="grow" />
      <label className="inline">Terminál<select value="" onChange={e => e.target.value && openTerm(e.target.value)}><option value="">Otvoriť na…</option>{D.map(d => <option key={d.id} value={d.id}>{d.host}</option>)}</select></label><label className="inline">Panel<select value="" onChange={e => e.target.value && showPanel(e.target.value)}><option value="">Zobraziť…</option>{Object.entries(NAME).filter(([i]) => i !== 'ticket' || s.ticket).map(([i, n]) => <option key={i} value={i}>{n}</option>)}</select></label>
      {!single && <button className="wide-only" onClick={() => { const p = act(); if (p) void api!.addPopoutGroup(p, { popoutUrl: new URL('popout.html', location.href).href }).then(o => { if (!o) app.say('Okno sa nepodarilo otvoriť. Povoľ vyskakovacie okná.') }) }} title="Presunie aktívny panel do samostatného okna, napríklad na druhý monitor">Oddeliť okno</button>}<button onClick={() => setAsk('reset')}>Predvolené rozloženie</button>
      {s.ticket && <><button onClick={() => setAsk('release')}>Vrátiť do frontu</button><button className="main" onClick={() => setAsk('close')}>Uzavrieť incident</button></>}</div>
    <DockviewReact key={k} className="dock dockview-theme-abyss" components={parts} onReady={ready} />
    {ask === 'close' && s.ticket && <CloseForm s={s} back={() => setAsk('')} />}{ask === 'release' && <Confirm title="Vrátiť incident do frontu?" text="Zmeny v sieti a záznam postupu sa zahodia. Ticket zostane otvorený od začiatku." yes="Vrátiť do frontu" danger onNo={() => setAsk('')} onYes={() => a.release()} />}
    {ask === 'reset' && <Confirm title="Obnoviť rozloženie?" text="Panely sa vrátia na pôvodné miesta a otvoria sa nové terminály. Stav siete sa nezmení." yes="Obnoviť" onNo={() => setAsk('')} onYes={() => { disk.write(KEY, 'null'); s.terms.slice().forEach(t => s.close(t.id)); a.layout++; setAsk(''); a.emit() }} />}</div>
}
