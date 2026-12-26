import { useEffect, useRef, useState } from 'react'
import { Ios } from '../engine/ios'
import { plain } from './mobile'
import type { Term } from './term'

const KEYS: [string, string, string][] = [['Tab', '\t', 'Doplniť príkaz'], ['?', '?', 'Pomoc'], ['↑', '\x1b[A', 'Predchádzajúci príkaz'], ['↓', '\x1b[B', 'Ďalší príkaz'], ['Ctrl+C', '\x03', 'Prerušiť'], ['Ctrl+Z', '\x1a', 'Koniec konfigurácie']], CHARS = ['/', '-', '.', ':', '|', '"', '_', '>']
/**
 * Terminál na dotykovej obrazovke. Píše sa do bežného poľa, aby fungovala každá klávesnica telefónu,
 * a lišta pod ním pridáva klávesy, ktoré telefón nemá. Šírka je 80 znakov ako na skutočnej konzole, výpis sa dá posunúť do strán.
 */
export function PhoneTerm({ t }: { t: Term }) {
  const box = useRef<HTMLDivElement>(null), inp = useRef<HTMLInputElement>(null), /** text napísaný, kým príkaz ešte beží */ pend = useRef(''), [v, setV] = useState(t.line), [, bump] = useState(0), st = t.state, ios = t.sh instanceof Ios
  useEffect(() => {
    const el = box.current!; t.mount(el, true); t.onEdit = () => { if (pend.current && t.state !== 'run' && t.state !== 'page') { const x = pend.current; pend.current = ''; t.setLine(x) } setV(t.state === 'run' ? pend.current : t.line); bump(n => n + 1); el.scrollLeft = 0 }; const o = new ResizeObserver(() => { t.fit(); t.x.scrollToBottom() }); o.observe(el)
    let y = 0, acc = 0, id = -1; const down = (e: PointerEvent) => { if (e.pointerType === 'mouse') return; id = e.pointerId; y = e.clientY; acc = 0 }, move = (e: PointerEvent) => { if (e.pointerId !== id) return; acc += y - e.clientY; y = e.clientY; const h = el.clientHeight / t.x.rows, n = Math.trunc(acc / h); if (n) { t.x.scrollLines(n); acc -= n * h } }, up = () => { id = -1 }
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    return () => { o.disconnect(); t.onEdit = null; el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up) }
  }, [t])
  const press = (k: string) => { t.x.scrollToBottom(); t.press(k); setV(t.line) }
  const type = (s: string) => { const x = plain(s); if (t.state === 'run') { pend.current = x; setV(x); return } if (ios && x.endsWith('?') && t.state === 'edit') { t.setLine(x.slice(0, -1)); press('?'); return } t.setLine(x); setV(t.line) }
  const send = () => { if (t.state === 'run') { const x = pend.current; pend.current = ''; t.press(x + '\r'); setV('') } else press('\r') }
  return <div className="phone-term"><div className="term-box" ref={box} onClick={() => { if (st === 'idle') press('\r') }} />
    {st === 'page' ? <div className="keys more"><button className="main" onClick={() => press(' ')}>Ďalšia strana</button><button onClick={() => press('q')}>Ukončiť výpis</button></div> : st === 'idle' ? <div className="keys more"><button className="main" onClick={() => press('\r')}>Prihlásiť sa na konzolu</button></div> : <>
      <form className="cmd" onSubmit={e => { e.preventDefault(); send(); inp.current?.focus() }}><input ref={inp} aria-label="Príkaz" className="mono" type={t.secret ? 'password' : 'text'} value={v} onChange={e => type(e.target.value)} onKeyDown={e => { const k = { ArrowUp: '\x1b[A', ArrowDown: '\x1b[B', Tab: '\t' }[e.key]; if (k) { e.preventDefault(); press(k) } else if (e.ctrlKey && e.key === 'c') press('\x03') }} placeholder={st === 'run' ? 'Príkaz beží, prerušíš ho cez Ctrl+C' : st === 'ask' ? 'Odpoveď' : 'Napíš príkaz'} autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="send" /><button className="main" aria-label="Odoslať príkaz">Enter</button></form>
      <div className="keys" onPointerDown={e => e.preventDefault()}>{KEYS.filter(k => ios || (k[0] !== '?' && k[0] !== 'Ctrl+Z')).map(([n, k, l]) => <button key={n} aria-label={l} onClick={() => press(k)}>{n}</button>)}{CHARS.map(c => <button key={c} className="mono" onClick={() => type(v + c)}>{c}</button>)}</div></>}</div>
}
