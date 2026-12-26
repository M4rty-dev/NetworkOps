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
import { Component, useEffect, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { career } from '../game/adaptive'
import { useApp, type Route } from './app'
import { disk, download } from './disk'
import { Academy, AnalyzerPage, Incidents, Inventory, Ops, Report, Sandbox, TopologyPage } from './pages'
import { clock, useSession } from './session'
import { SettingsPage, Stats, Training } from './study'
import { openTerm, Workspace } from './workspace'

const NAV: [Route, string][] = [['ops', 'Operations Center'], ['incidents', 'Incident Management'], ['terminal', 'Terminal Workspace'], ['topology', 'Network Topology'], ['inventory', 'Device Inventory'], ['analyzer', 'Packet Analyzer'], ['sandbox', 'Network Sandbox'], ['academy', 'Command Academy'], ['training', 'Training & Certifications'], ['stats', 'Statistics'], ['settings', 'Settings']]
const PAGE: Record<Route, () => ReactNode> = { ops: Ops, incidents: Incidents, terminal: Workspace, topology: TopologyPage, inventory: Inventory, analyzer: AnalyzerPage, sandbox: Sandbox, academy: Academy, training: Training, stats: Stats, settings: SettingsPage, report: Report }
class Guard extends Component<{ children: ReactNode }, { e: Error | null }> { state = { e: null as Error | null }; static getDerivedStateFromError(e: Error) { return { e } } render() { return this.state.e ? <div className="page"><h1>Táto stránka sa nedá zobraziť</h1><p>{this.state.e.message}</p><div className="row"><button className="main" onClick={() => location.reload()}>Načítať znova</button><button onClick={() => download('networkops-profil.json', disk.read('networkops') ?? '')}>Exportovať postup</button></div></div> : this.props.children } }

const Clock = () => { const s = useSession(useApp().inc); return s ? <span className="num">{s.limitMs !== null ? clock(s.limitMs - s.elapsed) : clock(s.elapsed)}</span> : null }
function Root() {
  const a = useApp(), Pg = PAGE[a.route], other = a.inc && !['ops', 'incidents', 'academy', 'training', 'stats', 'settings', 'report', 'sandbox'].includes(a.route)
  useEffect(() => { const f = (e: KeyboardEvent) => { if (!e.altKey || e.ctrlKey || e.metaKey) return; if (/^[0-9]$/.test(e.key)) { const n = NAV[(+e.key + 9) % 10]; if (n) { e.preventDefault(); a.go(n[0]) } } else if (e.key.toLowerCase() === 't') { e.preventDefault(); const s = a.s, d = s.selected?.type === 'dev' ? s.net.dev(s.selected.id) : s.net.s.devs.find(x => x.kind !== 'cloud'); if (d && d.kind !== 'cloud') openTerm(d.id) } }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [])
  return <div className="app"><nav><div className="brand"><svg viewBox="0 0 26 18" aria-hidden="true"><rect x=".5" y=".5" width="25" height="7" rx="1" /><rect x=".5" y="10.5" width="25" height="7" rx="1" /><path d="M5 4h2M9 4h2M5 14h2M9 14h2M20 4v10" /></svg>NetworkOps</div>{NAV.map(([r, n]) => <button key={r} aria-current={a.route === r || (r === 'incidents' && a.route === 'report') ? 'page' : undefined} onClick={() => a.go(r)}>{n}{r === 'incidents' && a.p.tickets.length > 0 && <span className="num">{a.p.tickets.length + (a.inc ? 1 : 0)}</span>}</button>)}<div className="who">{career(a.p.history).name}</div></nav>
    <main>{(a.inc || other) && a.route !== 'report' && <div className="ctx">{a.inc && <button aria-pressed={a.cur === 'inc'} onClick={() => a.use('inc')}><b className="mono">{a.inc.ticket!.id}</b><Clock /></button>}<button aria-pressed={a.cur === 'lab'} onClick={() => a.use('lab')}>Sandbox</button><span className="dim">{a.cur === 'inc' ? 'Pracuješ v sieti incidentu.' : 'Pracuješ v sandboxe, incident je pozastavený.'}</span></div>}{a.damaged && <div className="ctx warn-t">Uložený postup bol poškodený. Pôvodné dáta sú odložené a začína sa s novým profilom. <button className="link" onClick={() => download('networkops-poskodene.json', disk.read('networkops-damaged') ?? '')}>Stiahnuť ich</button><button className="link" onClick={() => { a.damaged = false; a.emit() }}>Skryť</button></div>}<Guard key={a.route}><Pg /></Guard></main>{a.toast && <div className="toast" role="status">{a.toast}</div>}</div>
}
void Promise.all([document.fonts.load("14px 'IBM Plex Mono'"), document.fonts.load("500 14px 'IBM Plex Mono'")]).catch(() => {}).then(() => createRoot(document.getElementById('root')!).render(<Root />))
