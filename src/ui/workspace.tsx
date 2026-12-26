import { DockviewReact, type IDockviewPanelHeaderProps, type DockviewApi, type DockviewReadyEvent, type IDockviewPanelProps, type SerializedDockview } from 'dockview-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { isIos } from '../engine/net'
import { Analyzer } from './analyzer'
import { app, MODE, useApp } from './app'
import { disk } from './disk'
import { narrow, phone, useNarrow } from './mobile'
import { CloseForm, Confirm, Docs, Explain, Inspector, LogPanel, TermView, Ticket } from './panels'
import { clock, useSession, type Session } from './session'
import { TaskPane } from './task'
import { Topology } from './topology'
import { WebAdmin } from './web'

const KEY = 'networkops-layout-2', single = import.meta.env.MODE === 'single'
let api: DockviewApi | null = null
const cfg = (s: Session) => s.kind + (s.ticket?.id ?? s.lab?.id ?? '')
/** AP a WLC nemajú terminál, spravujú sa cez web. Každé zariadenie má jednu kartu. */
const addWeb = (a: DockviewApi, dev: string, quiet = false) => { const ref = a.panels.find(p => /^(term|web):/.test(p.id)) ?? a.getPanel('topo'); a.addPanel({ id: 'web:' + dev, component: 'web', title: app.s.net.dev(dev).host, params: { dev }, inactive: quiet, position: ref ? { referencePanel: ref.id, direction: 'within' } : undefined }) }
const openWeb = (dev: string) => { const p = api!.getPanel('web:' + dev); if (p) p.api.setActive(); else addWeb(api!, dev) }
/** Otvorí terminál vedľa ostatných terminálov, alebo si pre ne vytvorí miesto vedľa topológie. */
export const openTerm = (dev: string) => { app.go('terminal'); if (narrow()) { const S = app.s; phone.view = 'term'; phone.key = cfg(S); if (S.net.dev(dev)?.wl) phone.web = dev; else { phone.web = ''; phone.term = (S.terms.find(t => t.dev === dev) ?? S.open(dev)).id } app.emit(); return } setTimeout(() => { if (!api) return; if (app.s.net.dev(dev)?.wl) return openWeb(dev); const t = app.s.open(dev), ref = api.panels.find(p => p.id.startsWith('term:')); api.addPanel({ id: 'term:' + t.id, component: 'term', title: t.title, params: { id: t.id, dev }, position: ref ? { referencePanel: ref.id, direction: 'within' } : api.getPanel('topo') ? { referencePanel: 'topo', direction: 'within' } : undefined }); setTimeout(() => t.focus(), 60) }) }
const NAME: Record<string, string> = { ticket: 'Ticket', task: 'Úloha', topo: 'Topológia', docs: 'Dokumentácia', explain: 'Vysvetlenie', analyzer: 'Packet Analyzer', log: 'Postup' }
export const showPanel = (id: string) => { if (!api) return; const p = api.getPanel(id); if (p) return p.api.setActive(); const side = api.getPanel('ticket') ?? api.getPanel('task') ?? api.getPanel('docs') ?? api.getPanel('explain'), wide = id === 'analyzer' || id === 'topo', ref = wide ? api.panels.find(x => /^(term|web):/.test(x.id)) ?? api.getPanel('topo') : side; api.addPanel({ id, component: id, title: NAME[id], tabComponent: 'fixed', position: ref ? { referencePanel: ref.id, direction: 'within' } : { direction: 'left' } }) }

const P = ({ children }: { children: React.ReactNode }) => <div className="pane">{children}</div>
/** Zavrieť sa dá iba terminál, pomôcky zostávajú na mieste. */
const tabs = { fixed: (p: IDockviewPanelHeaderProps) => <div className="tab-fixed">{p.api.title}</div> }
const parts = {
  task: () => <P>{app.s.lab && <TaskPane s={app.s} />}</P>,
  ticket: () => <P>{app.s.ticket && <Ticket s={app.s} />}</P>, docs: () => <P><Docs s={app.s} /></P>, explain: () => <P><Explain s={app.s} /></P>, analyzer: () => <P><Analyzer s={app.s} /></P>, log: () => <P><LogPanel s={app.s} /></P>,
  topo: () => <P><Topology s={app.s} live={app.s.live} onOpen={openTerm}><Inspector s={app.s} open={openTerm} /></Topology></P>,
  web: (p: IDockviewPanelProps<{ dev: string }>) => <P>{app.s.net.dev(p.params.dev)?.wl ? <WebAdmin s={app.s} dev={p.params.dev} /> : <p className="empty">Zariadenie už v sieti nie je.</p>}</P>,
  term: (p: IDockviewPanelProps<{ id: string; dev: string }>) => { const t = app.s.term(p.params.id, p.params.dev); useEffect(() => { const d = p.api.onDidActiveChange(e => { if (e.isActive) setTimeout(() => t?.focus(), 30) }); return () => d.dispose() }, [t]); return t ? <TermView t={t} /> : <P><p className="empty">Zariadenie už v sieti nie je.</p></P> },
}
/** Dve časti: vľavo zadanie a pomôcky, vpravo topológia a terminály ako karty. Ďalšie rozdelenie si robí používateľ sám. */
const base = (a: DockviewApi, s: Session) => {
  const L = s.ticket ? 'ticket' : s.lab ? 'task' : 'docs', side = [L, ...(L === 'docs' ? [] : ['docs']), 'explain', 'log'], open = initial(s), small = a.width < 760, learn = s.mode === 'training' && !small
  a.addPanel({ id: 'topo', component: 'topo', title: NAME.topo, tabComponent: 'fixed' }); for (const dev of open) { if (s.net.dev(dev)?.wl) { addWeb(a, dev, true); continue } const t = s.open(dev); a.addPanel({ id: 'term:' + t.id, component: 'term', title: t.title, params: { id: t.id, dev }, position: { referencePanel: 'topo', direction: 'within' }, inactive: true }) }
  for (const i of side) a.addPanel({ id: i, component: i, title: NAME[i], tabComponent: 'fixed', position: i === L ? { referencePanel: 'topo', direction: small ? 'above' : 'left' } : i === 'explain' && learn ? { referencePanel: L, direction: 'below' } : { referencePanel: L, direction: 'within' }, inactive: i !== L, ...(i === L && !small ? { initialWidth: Math.round(Math.max(340, Math.min(440, a.width * .27))) } : {}) }); (s.lab ? a.panels.find(p => /^(term|web):/.test(p.id)) : a.getPanel('topo'))?.api.setActive()
}
/** Aktívny terminál presunie vedľa ostatných, druhé stlačenie všetko spojí. */
const split = () => { if (!api) return; const T = api.panels.filter(p => p.id.startsWith('term:')), G = [...new Set(T.map(t => t.group))]; if (G.length > 1) { const to = api.getPanel('topo')?.group ?? G[0]; T.forEach(t => t.group !== to && t.api.moveTo({ group: to })); return } const t = T.find(x => x === api!.activePanel) ?? T.at(-1); if (!t) return; if (t.group.panels.length < 2) return; t.api.moveTo({ group: t.group, position: 'right' }); T.find(x => x !== t)?.api.setActive(); t.api.setActive() }
/** Zariadenia, ktoré sa otvoria hneď: stanica, z ktorej prišlo hlásenie, a router. V úlohe tie zo zadania. */
const initial = (s: Session) => { const D = s.net.s.devs, u = s.scenario ? s.net.dev(s.scenario.topo.users[0]) : D.find(d => d.kind === 'linux'), r = s.scenario ? s.net.dev(s.scenario.topo.r) : D.find(isIos); return s.lab?.open ?? [u?.id, r?.id].filter(x => x !== undefined) }
/** Telefón: zadanie, sieť, terminál a pomôcky, vždy jedno na celú obrazovku */
function Phone({ s, act }: { s: Session; act: ReactNode }) {
  useSession(s); useEffect(() => { if (phone.key !== cfg(s)) { phone.key = cfg(s); phone.view = 'main'; phone.web = '' } if (!s.terms.length) for (const d of initial(s)) if (!s.net.dev(d)?.wl) s.open(d); phone.term = s.terms.some(t => t.id === phone.term) ? phone.term : s.terms[0]?.id ?? ''; if (!s.net.dev(phone.web)?.wl) phone.web = ''; if (!s.ticket && !s.lab && phone.view === 'main') phone.view = 'net'; app.emit() }, [s])
  const go = (v: typeof phone.view) => { phone.view = v; app.emit() }, t = s.terms.find(x => x.id === phone.term) ?? s.terms[0], D = s.net.s.devs.filter(d => d.kind !== 'cloud'), main = s.ticket ? 'Ticket' : s.lab ? 'Úloha' : '', V = phone.view
  return <><div className="tabs phone-tabs" role="group" aria-label="Časť pracovnej plochy">{([...(main ? [['main', main]] : []), ['net', 'Sieť'], ['term', 'Terminál'], ['help', 'Pomôcky']] as [typeof V, string][]).map(([k, n]) => <button key={k} aria-pressed={V === k} onClick={() => go(k)}>{n}</button>)}</div>
    <div className="phone-body">{V === 'main' && main ? <div className="scroll">{s.ticket ? <Ticket s={s} /> : <TaskPane s={s} />}{act && <div className="row pad">{act}</div>}</div>
      : V === 'net' ? <Topology s={s} live={s.live} onOpen={openTerm}><Inspector s={s} open={openTerm} /></Topology>
      : V === 'help' ? <><div className="chips">{(['docs', 'explain', 'log', 'analyzer'] as const).map(k => <button key={k} aria-pressed={phone.help === k} onClick={() => { phone.help = k; app.emit() }}>{NAME[k]}</button>)}</div><div className="phone-body">{phone.help === 'docs' ? <Docs s={s} /> : phone.help === 'explain' ? <Explain s={s} /> : phone.help === 'log' ? <LogPanel s={s} /> : <Analyzer s={s} />}</div></>
      : <><div className="chips"><select aria-label="Otvoriť zariadenie" value="" onChange={e => e.target.value && openTerm(e.target.value)}><option value="">Zariadenie</option>{D.map(d => <option key={d.id} value={d.id}>{d.host}</option>)}</select>{s.terms.map(x => <button key={x.id} className="mono" aria-pressed={!phone.web && x === t} onClick={() => { phone.web = ''; phone.term = x.id; app.emit() }}>{x.title}</button>)}{phone.web && s.net.dev(phone.web) && <button className="mono" aria-pressed>{s.net.dev(phone.web).host}</button>}</div>
        <div className="phone-body">{phone.web && s.net.dev(phone.web)?.wl ? <WebAdmin s={s} dev={phone.web} /> : t ? <TermView key={t.id} t={t} /> : <p className="empty">Vyber zariadenie zo zoznamu.</p>}</div></>}</div></>
}
export function Workspace() {
  const slim = useNarrow(), a = useApp(), s = useSession(a.s)!, [ask, setAsk] = useState<'' | 'close' | 'release' | 'reset' | 'leave'>(''), tm = useRef(0), k = a.layout + cfg(s)
  const save = (x: DockviewApi) => { clearTimeout(tm.current); tm.current = window.setTimeout(() => { if (api === x) try { disk.write(KEY, JSON.stringify({ k: cfg(app.s), l: x.toJSON() })) } catch { /* rozloženie sa neuloží */ } }, 400) }
  const ready = (e: DockviewReadyEvent) => { api = e.api; const S = app.s; let ok = false; try { const j = JSON.parse(disk.read(KEY) ?? 'null') as { k: string; l: SerializedDockview } | null; if (j?.k === cfg(S) && Object.values(j.l.panels).every(p => (p.contentComponent !== 'term' && p.contentComponent !== 'web') || S.net.dev((p.params as { dev: string }).dev))) { e.api.fromJSON(j.l); ok = e.api.panels.length > 0 } } catch { e.api.clear() } if (!ok) base(e.api, S); e.api.onDidRemovePanel(p => { if (p.id.startsWith('term:')) setTimeout(() => { if (api === e.api && !e.api.getPanel(p.id)) S.close(p.id.slice(5)) }) }); e.api.onDidLayoutChange(() => save(e.api)) }
  useEffect(() => () => { api = null }, [])
  const left = s.limitMs !== null ? s.limitMs - s.elapsed : null, D = s.net.s.devs.filter(d => d.kind !== 'cloud'), act = () => api?.activePanel
  const act2 = <>{s.ticket && <><button onClick={() => setAsk('release')}>Vrátiť do frontu</button><button className="main" onClick={() => setAsk('close')}>Uzavrieť incident</button></>}{s.lab && <button onClick={() => setAsk('leave')}>Ukončiť úlohu</button>}</>
  return <div className="work"><div className="bar work-bar"><h1>{s.ticket ? s.scenario!.template.title : s.lab ? s.lab.title : 'Sandbox'}</h1>{s.ticket && <span className="dim">{MODE[s.mode!][0]}</span>}{s.lab && <span className="dim">{s.lab.exam ? 'Praktická skúška' : 'Praktická úloha'}</span>}{left !== null && <span className={'num' + (left < 120_000 ? ' warn-t' : '')}>zostáva {clock(left)}</span>}{!slim && <><span className="grow" />
      <select aria-label="Otvoriť terminál" value="" onChange={e => e.target.value && openTerm(e.target.value)}><option value="">Otvoriť zariadenie</option>{D.map(d => <option key={d.id} value={d.id}>{d.host}</option>)}</select><select aria-label="Zobraziť panel" value="" onChange={e => e.target.value === 'reset' ? setAsk('reset') : e.target.value && showPanel(e.target.value)}><option value="">Zobraziť panel</option>{Object.entries(NAME).filter(([i]) => (i !== 'ticket' || s.ticket) && (i !== 'task' || s.lab)).map(([i, n]) => <option key={i} value={i}>{n}</option>)}<option value="reset">Predvolené rozloženie</option></select><button className="wide-only" onClick={split} title="Aktívny terminál sa presunie vedľa ostatných, druhým stlačením sa spoja">Vedľa seba</button>
      {!single && <button className="wide-only" onClick={() => { const p = act(); if (p) void api!.addPopoutGroup(p, { popoutUrl: new URL('popout.html', location.href).href }).then(o => { if (!o) app.say('Okno sa nepodarilo otvoriť. Povoľ vyskakovacie okná.') }) }} title="Presunie aktívny panel do samostatného okna, napríklad na druhý monitor">Oddeliť okno</button>}
      {act2}</>}</div>
    {slim ? <Phone key={'p' + k} s={s} act={s.ticket || s.lab ? act2 : null} /> : <DockviewReact key={k} className="dock dockview-theme-abyss" components={parts} tabComponents={tabs} onReady={ready} />}
    {ask === 'close' && s.ticket && <CloseForm s={s} back={() => setAsk('')} />}{ask === 'release' && <Confirm title="Vrátiť incident do frontu?" text="Zmeny v sieti a záznam postupu sa zahodia. Ticket zostane otvorený od začiatku." yes="Vrátiť do frontu" danger onNo={() => setAsk('')} onYes={() => a.release()} />}
    {ask === 'leave' && <Confirm title="Ukončiť úlohu?" text="Rozrobená sieť sa zahodí. Už splnená úloha zostane zapísaná." yes="Ukončiť" danger onNo={() => setAsk('')} onYes={() => a.leaveTask()} />}
    {ask === 'reset' && <Confirm title="Obnoviť rozloženie?" text="Panely sa vrátia na pôvodné miesta a otvoria sa nové terminály. Stav siete sa nezmení." yes="Obnoviť" onNo={() => setAsk('')} onYes={() => { disk.write(KEY, 'null'); s.terms.slice().forEach(t => s.close(t.id)); a.layout++; setAsk(''); a.emit() }} />}</div>
}
