import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/latin-ext-400.css'
import '@fontsource/ibm-plex-mono/500.css'
import '@fontsource/ibm-plex-sans-condensed/400.css'
import '@fontsource/ibm-plex-sans-condensed/500.css'
import '@fontsource/ibm-plex-sans-condensed/600.css'
import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/500.css'
import '@fontsource/ibm-plex-sans/600.css'
import '@xterm/xterm/css/xterm.css'
import 'dockview-react/dist/styles/dockview.css'
import './style.css'
import { Component, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { MODULES } from '../content/curriculum'
import { career } from '../game/adaptive'
import { useApp, type Route } from './app'
import { disk, download } from './disk'
import { Academy, AnalyzerPage, Incidents, Inventory, Ops, Report, Sandbox, TopologyPage } from './pages'
import { useNarrow, watchScreen } from './mobile'
import { clock, useSession } from './session'
import { Icon } from './shell'
import { SettingsPage, Stats, Training } from './study'
import { openTerm, Workspace } from './workspace'

const NAV: [string, [Route, string][]][] = [['Prevádzka', [['ops', 'Operations Center'], ['incidents', 'Incident Management']]], ['Sieť', [['terminal', 'Terminal Workspace'], ['topology', 'Network Topology'], ['inventory', 'Device Inventory'], ['analyzer', 'Packet Analyzer'], ['sandbox', 'Network Sandbox']]], ['Štúdium', [['academy', 'Command Academy'], ['training', 'Training & Certifications'], ['stats', 'Statistics']]], ['Aplikácia', [['settings', 'Settings']]]], ALL = NAV.flatMap(g => g[1])
const PAGE: Record<Route, () => ReactNode> = { ops: Ops, incidents: Incidents, terminal: Workspace, topology: TopologyPage, inventory: Inventory, analyzer: AnalyzerPage, sandbox: Sandbox, academy: Academy, training: Training, stats: Stats, settings: SettingsPage, report: Report }
class Guard extends Component<{ children: ReactNode }, { e: Error | null }> { state = { e: null as Error | null }; static getDerivedStateFromError(e: Error) { return { e } } render() { return this.state.e ? <div className="page"><h1>Táto stránka sa nedá zobraziť</h1><p>{this.state.e.message}</p><div className="row"><button className="main" onClick={() => location.reload()}>Načítať znova</button><button onClick={() => download('networkops-profil.json', disk.read('networkops') ?? '')}>Exportovať postup</button></div></div> : this.props.children } }

const Clock = () => { const s = useSession(useApp().inc); return s ? <span className="num">{s.limitMs !== null ? clock(s.limitMs - s.elapsed) : clock(s.elapsed)}</span> : null }
/** Lišta na telefóne: štyri najpoužívanejšie sekcie dole pod palcom, ostatné pod Viac */
const LOW: [Route, string][] = [['ops', 'Prehľad'], ['incidents', 'Incidenty'], ['terminal', 'Terminál'], ['training', 'Štúdium']]
function PhoneNav() {
  const a = useApp(), [open, setOpen] = useState(false), go = (r: Route) => { setOpen(false); a.go(r) }, cur = (r: Route) => a.route === r || (r === 'incidents' && a.route === 'report'), rest = ALL.filter(([r]) => !LOW.some(l => l[0] === r))
  return <><nav className="low">{LOW.map(([r, n]) => <button key={r} aria-current={cur(r) ? 'page' : undefined} onClick={() => go(r)}><Icon n={r as Exclude<Route, 'report'>} /><span>{n}</span></button>)}<button aria-expanded={open} aria-current={rest.some(([r]) => cur(r)) ? 'page' : undefined} onClick={() => setOpen(!open)}><Icon n="more" /><span>Viac</span></button></nav>
    {open && <div className="modal bottom" role="dialog" aria-label="Ďalšie sekcie" onClick={() => setOpen(false)}><div className="sheet more-nav" onClick={e => e.stopPropagation()}>{rest.map(([r, n]) => <button key={r} aria-current={cur(r) ? 'page' : undefined} onClick={() => go(r)}><Icon n={r as Exclude<Route, 'report'>} /><span>{n}</span></button>)}<button className="main" onClick={() => setOpen(false)}>Zavrieť</button></div></div>}</>
}
function Root() {
  const slim = useNarrow(), a = useApp(), Pg = PAGE[a.route], m = a.task?.lab && MODULES.find(x => x.id === a.task!.lab!.module)
  useEffect(() => { const f = (e: KeyboardEvent) => { if (!e.altKey || e.ctrlKey || e.metaKey) return; if (/^[0-9]$/.test(e.key)) { const n = ALL[(+e.key + 9) % 10]; if (n) { e.preventDefault(); a.go(n[0]) } } else if (e.key.toLowerCase() === 't') { e.preventDefault(); const s = a.s, d = s.selected?.type === 'dev' ? s.net.dev(s.selected.id) : s.net.s.devs.find(x => x.kind !== 'cloud'); if (d && d.kind !== 'cloud') openTerm(d.id) } }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [])
  return <div className="app"><header className="head"><div className="brand"><svg viewBox="0 0 26 18" aria-hidden="true"><rect x=".5" y=".5" width="25" height="7" rx="1" /><rect x=".5" y="10.5" width="25" height="7" rx="1" /><path d="M5 4h2M9 4h2M5 14h2M9 14h2M20 4v10" /></svg>NetworkOps</div>
      {(a.inc || a.task) && <div className="nets" role="group" aria-label="Pracovná sieť">{a.inc && <button aria-pressed={a.cur === 'inc'} title="Pracovať v sieti incidentu" onClick={() => a.use('inc')}><b className="mono">{a.inc.ticket!.id}</b><Clock /></button>}{a.task && <button aria-pressed={a.cur === 'task'} title={a.task.lab!.title} onClick={() => a.use('task')}>Úloha k modulu {m!.n}</button>}<button aria-pressed={a.cur === 'lab'} title="Pracovať v sandboxe, ostatné siete čakajú" onClick={() => a.use('lab')}>Sandbox</button></div>}<span className="grow" /><div className="who">{career(a.p.history).name}</div></header>
    {!slim && <nav>{NAV.map(([g, L]) => <div key={g} className="grp"><h2>{g}</h2>{L.map(([r, n]) => <button key={r} aria-label={n} aria-current={a.route === r || (r === 'incidents' && a.route === 'report') ? 'page' : undefined} onClick={() => a.go(r)}><Icon n={r as Exclude<Route, 'report'>} /><span>{n}</span>{r === 'incidents' && a.p.tickets.length > 0 && <i className="num">{a.p.tickets.length + (a.inc ? 1 : 0)}</i>}</button>)}</div>)}</nav>}
    <main>{a.damaged && <div className="ctx warn-t">Uložený postup bol poškodený. Pôvodné dáta sú odložené a začína sa s novým profilom. <button className="link" onClick={() => download('networkops-poskodene.json', disk.read('networkops-damaged') ?? '')}>Stiahnuť ich</button><button className="link" onClick={() => { a.damaged = false; a.emit() }}>Skryť</button></div>}<Guard key={a.route}><Pg /></Guard></main>{slim && <PhoneNav />}{a.toast && <div className="toast" role="status">{a.toast}</div>}</div>
}
watchScreen()
void Promise.all([document.fonts.load("14px 'IBM Plex Mono'"), document.fonts.load("500 14px 'IBM Plex Mono'")]).catch(() => {}).then(() => createRoot(document.getElementById('root')!).render(<Root />))
