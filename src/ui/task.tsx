import { useState } from 'react'
import { MODULES } from '../content/curriculum'
import { guiText } from '../engine/gui'
import { useApp } from './app'
import { useSession, type Session } from './session'

/** Zadanie praktickej úlohy vedľa terminálov. Kontroluje sa stav siete, nie znenie príkazov. */
export function TaskPane({ s }: { s: Session }) {
  const a = useApp(), l = s.lab!, m = MODULES.find(x => x.id === l.module)!, [res, setRes] = useState<boolean[] | null>(null), [ans, setAns] = useState(''), [askOk, setAskOk] = useState<boolean | null>(null), [help, setHelp] = useState(0); useSession(s)
  const done = !!res && res.every(Boolean) && (!l.ask || askOk === true), check = () => { const r = a.checkTask(), q = l.ask ? l.ask.ok(ans, s.net) : null; setRes(r); setAskOk(q); if (r.every(Boolean) && q !== false) a.finishTask() }
  return <div className="ticket scroll"><p className="dim">Modul {m.n}: {m.title}{l.exam ? ', praktická skúška' : ''}</p><h2>{l.title}</h2><p className="body">{l.goal}</p><h4>Zadanie</h4><ul>{l.given.map(x => <li key={x}>{x}</li>)}</ul>
    <h4>Čo sa kontroluje</h4><ul className="checks">{l.checks.map((c, k) => <li key={k} className={res ? res[k] ? 'ok' : 'bad' : ''}><i className={'dot ' + (res ? res[k] ? 'ok' : 'bad' : 'none')} /><span>{c.what}{res && <b>{res[k] ? ' splnené' : ' chýba'}</b>}</span></li>)}</ul>
    {l.ask && <form className="ask" onSubmit={e => { e.preventDefault(); check() }}><label>{l.ask.q}<input value={ans} onChange={e => { setAns(e.target.value); setAskOk(null) }} className={askOk === false ? 'bad mono' : 'mono'} autoComplete="off" spellCheck={false} /></label>{askOk === false && <p className="warn-t">Odpoveď nesedí. Pozri sa na výstup ešte raz.</p>}</form>}
    {done ? <div className="done"><p><b>Úloha je splnená.</b> {l.exam ? 'Praktická časť testu modulu je uznaná.' : 'Zapísala sa k modulu.'}</p><button className="main" onClick={() => a.leaveTask()}>Späť na modul</button></div> : <button className="main" onClick={check}>Skontrolovať</button>}
    {!l.exam && !done && <div className="hints"><h4>Pomoc</h4>{help > 0 && <p>{l.hint}</p>}{help > 1 && l.solve(s.net).map(([d, L, A], k) => d.startsWith('cable:') ? <p key={k}>V topológii {L[0] === 'new' ? 'vymeň' : 'zapoj'} kábel {s.cableText(d.slice(6))}.</p> : <div key={k}><p className="dim">{s.net.dev(d).host}{s.net.dev(d).wl && ', webová správa'}</p>{s.net.dev(d).wl ? <ul>{L.map(x => <li key={x}>{guiText(x.split(' ')).replace(/^Web: /, '')}</li>)}</ul> : <pre>{[...L, ...(A ?? [])].join('\n')}</pre>}</div>)}{help < 2 && <button onClick={() => setHelp(help + 1)}>{help ? 'Ukázať postup' : 'Napovedať'}</button>}</div>}</div>
}
