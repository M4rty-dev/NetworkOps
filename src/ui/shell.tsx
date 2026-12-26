import type { ReactNode } from 'react'

/** Hlavička stránky: názov sekcie, krátky opis a ovládanie vpravo. Rovnaká na každej stránke. */
export const Top = ({ t, sub, up, children }: { t: string; sub?: ReactNode; up?: { t: string; go: () => void }; children?: ReactNode }) => <header className="top"><div>{up && <button className="link up" onClick={up.go}>{up.t}</button>}<h1>{t}</h1>{sub && <p className="dim">{sub}</p>}</div>{children && <div className="acts">{children}</div>}</header>
/** Ohraničená časť stránky s nadpisom. Tabuľka v nej ide od kraja po kraj. */
export const Box = ({ t, act, pad, cls = '', children }: { t: string; act?: ReactNode; pad?: boolean; cls?: string; children: ReactNode }) => <section className={'box ' + cls}><header><h2>{t}</h2>{act}</header>{pad ? <div className="in">{children}</div> : children}</section>
export const Tabs = <T extends string>({ v, o, on, label }: { v: T; o: readonly (readonly [T, string])[]; on: (x: T) => void; label: string }) => <div className="tabs" role="group" aria-label={label}>{o.map(([k, n]) => <button key={k} aria-pressed={v === k} onClick={() => on(k)}>{n}</button>)}</div>

const D = {
  ops: 'M2 9.5 8 3l6 6.5M4 8.5V14h8V8.5', incidents: 'M8 2 15 14H1ZM8 6.5v3.5M8 11.7v.6', terminal: 'M1.5 3h13v10h-13zM4 6l2.2 2L4 10M8 10.5h4', topology: 'M6 2h4v3.5H6zM1.5 10.5h4V14h-4zM10.5 10.5h4V14h-4zM8 5.5V8M3.5 10.5V8h9v2.5', inventory: 'M1.5 3h13v4h-13zM1.5 9h13v4h-13zM4 5h1M4 11h1M7.5 5h1M7.5 11h1',
  analyzer: 'M1 9h3l2-5.5 3.5 9L11.500 7l1 2H15', sandbox: 'M2 13.500h12M4 13.500 6.500 7V2.500h3V7L12 13.500M5.500 2.500h5', academy: 'M8 4C6.500 3 4 2.700 1.500 3v9.500c2.500-.3 5 0 6.500 1 1.500-1 4-1.300 6.500-1V3C12 2.700 9.500 3 8 4ZM8 4v9.500', training: 'M8 3 15 6.300 8 9.600 1 6.300ZM4 8v3.600c2.200 1.700 5.800 1.700 8 0V8M15 6.300V10', stats: 'M2 14h12M4 14V9M8 14V3M12 14V6.500', more: 'M2 4h12M2 8h12M2 12h12', settings: 'M1.500 4.500h7M12.500 4.500h2M1.500 11.500h2M7.500 11.500h7M8.500 2.700h4v3.600h-4zM3.500 9.700h4v3.600h-4z',
}
export const Icon = ({ n }: { n: keyof typeof D }) => <svg viewBox="0 0 16 16" aria-hidden="true"><path d={D[n]} /></svg>
