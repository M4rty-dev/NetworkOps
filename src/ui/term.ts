import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import type { Gen, Shell } from '../engine/cli'
import { Ios } from '../engine/ios'
import type { Linux } from '../engine/linux'
import { isIos } from '../engine/net'
import { narrow } from './mobile'
import type { Session } from './session'

let size = 14; const all = new Set<Term>()
/** Na telefóne je písmo o dva body menšie, aby sa zmestil celý riadok konzoly. */
const font = () => narrow() ? Math.max(9, size - 2) : size
export const setTermFont = (n: number) => { size = n; all.forEach(t => { t.x.options.fontSize = font(); t.fit() }) }
const THEME = { background: '#0b1016', foreground: '#cfd8e3', cursor: '#cfd8e3', cursorAccent: '#0b1016', selectionBackground: '#2f4a63', black: '#0b1016', brightBlack: '#6b7c8f', white: '#cfd8e3', brightWhite: '#ffffff', green: '#6cc08b', red: '#e8776d', yellow: '#dcaa55', blue: '#8ab4d8', cyan: '#7fc4c4', magenta: '#b9a3d6' }
const nl = (s: string) => s.replace(/\r?\n/g, '\r\n')

/** Jeden terminál: editor riadku, história, stránkovanie a beh príkazu. Vlastní svoj DOM prvok, preto prežije presun panela aj zmenu stránky. */
export class Term {
  readonly el = document.createElement('div'); readonly x: Terminal; readonly sh: Shell; private fa = new FitAddon(); private opened = false
  private st: 'idle' | 'edit' | 'run' | 'page' | 'ask' = 'edit'; private buf = ''; private cur = 0; private hist = -1; private keep = ''; private row = 0
  private gen: Gen | null = null; private cancel: (() => void) | null = null; private pages: string[] = []; private ask = ''; private ahead: string[] = []; private hide = false; private rem: Shell | null = null
  constructor(private s: Session, readonly dev: string, readonly id: string) {
    this.el.className = 'term'; this.x = new Terminal({ fontFamily: "'IBM Plex Mono', monospace", fontSize: font(), lineHeight: 1.18, cursorBlink: true, scrollback: 5000, theme: THEME, convertEol: false, allowProposedApi: true }); this.x.loadAddon(this.fa); all.add(this); this.sh = s.shell(dev)
    this.x.onData(d => this.data(d)); this.x.attachCustomKeyEventHandler(e => !(e.altKey && !e.ctrlKey && /^[a-z0-9]$/i.test(e.key)) && e.key !== 'F11' && !((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') && !((e.ctrlKey || e.metaKey) && e.key === 'c' && this.x.hasSelection()))
    const d = s.net.dev(dev); if (isIos(d)) { this.st = 'idle'; this.x.write(`\r\n\r\n${d.host} con0 is now available\r\n\r\n\r\nPress RETURN to get started.\r\n\r\n`) } else { this.x.write(nl(this.sh.banner)); this.draw() }
  }
  get title() { return this.s.net.dev(this.dev)?.host ?? this.dev }
  mount(box: HTMLElement, touch = false) { box.appendChild(this.el); if (!this.opened) { this.opened = true; this.x.open(this.el) } this.x.options.fontSize = font(); if (this.x.textarea) this.x.textarea.readOnly = touch; this.fit() }
  /** Ovládanie z poľa a lišty na telefóne. onEdit sa zavolá po každej zmene riadku alebo stavu. */
  onEdit: (() => void) | null = null
  get state() { return this.st }
  get line() { return this.st === 'edit' || this.st === 'ask' ? this.buf : '' }
  get secret() { return this.st === 'ask' && this.hide }
  setLine(v: string) { if (this.st !== 'edit' && this.st !== 'ask') return; this.buf = v; this.cur = v.length; this.hist = -1; this.draw() }
  press(k: string) { this.data(k) }
  fit() { if (this.opened && this.el.isConnected && this.el.clientWidth > 40 && this.el.clientHeight > 30) try { this.fa.fit() } catch { /* panel je skrytý */ } }
  focus() { this.x.focus() }
  dispose() { all.delete(this); this.cancel?.(); this.gen?.return(); this.x.dispose(); this.el.remove() }
  /** Text viditeľný na obrazovke, používajú ho testy */
  text() { const b = this.x.buffer.active, o: string[] = []; for (let k = 0; k < b.length; k++) o.push(b.getLine(k)?.translateToString(true) ?? ''); return o.join('\n').trimEnd() }

  /** Pri SSH patrí história, Tab a pomoc vzdialenému zariadeniu. */
  private get act(): Shell { return this.st === 'ask' && this.rem ? this.rem : this.sh }
  private pre() { return this.st === 'ask' ? this.ask : this.sh.prompt() }
  /** Prekreslí upravovaný riadok aj vtedy, keď sa zalomil na viac riadkov terminálu. */
  private draw() { const p = this.pre(), w = this.x.cols, b = this.hide && this.st === 'ask' ? '' : this.buf, t = p + b, at = p.length + (b ? this.cur : 0), end = t.length; let o = (this.row ? `\x1b[${this.row}A` : '') + '\r\x1b[J' + t; if (end && end % w === 0) o += '\r\n'; const er = Math.floor(end / w), cr = Math.floor(at / w), cc = at % w; if (er > cr) o += `\x1b[${er - cr}A`; o += '\r' + (cc ? `\x1b[${cc}C` : ''); this.row = cr; this.x.write(o) }
  private fresh() { this.buf = ''; this.cur = 0; this.hist = -1; this.row = 0; this.st = 'edit'; if (this.gen) this.gen = null; this.rem = null; this.draw(); this.replay(); this.onEdit?.() }
  private endLine() { this.cur = this.buf.length; this.draw(); this.x.write('\r\n'); this.row = 0 }
  syslog(dev: string, m: string) { if (dev !== this.dev || !(this.sh instanceof Ios) || this.st === 'idle') return; const l = '\r\n' + this.sh.stamp(this.s.net.s.t) + m; if (this.st === 'edit') { this.x.write(l + '\r\n'); this.row = 0; this.draw() } else this.x.write(l + (this.st === 'run' ? '\r\n' : '')) }

  /** Vložený text sa spracuje po znakoch. Čo príde počas behu príkazu, počká a doplní sa potom. */
  private data(d: string) { if (d.startsWith('\x1b')) this.key(d); else for (const c of d.replace(/\r?\n/g, '\r')) this.key(c); this.onEdit?.() }
  private replay() { while (this.ahead.length && this.st !== 'run') this.key(this.ahead.shift()!) }
  private put(t: string) { this.buf = this.buf.slice(0, this.cur) + t + this.buf.slice(this.cur); this.cur += t.length; this.draw() }
  private key(k: string) {
    if (this.st === 'idle') { if (k === '\r') { this.x.write('\r\n'); this.fresh() } return }
    if (this.st === 'page') { this.x.write('\r\x1b[K'); if (k === ' ') this.page(this.x.rows - 1); else if (k === '\r') this.page(1); else if (/^[qQ\x03\x1b]$/.test(k)) { this.pages = []; this.st = 'run'; this.pump('') } else this.x.write(' --More-- '); return }
    if (this.st === 'run') { if (k === '\x03' || k === '\x1e') this.abort(); else this.ahead.push(k); return }
    switch (k) {
      case '\r': return this.enter()
      case '\x7f': case '\b': if (this.cur) { this.buf = this.buf.slice(0, this.cur - 1) + this.buf.slice(this.cur); this.cur--; this.draw() } return
      case '\x1b[3~': case '\x04': this.buf = this.buf.slice(0, this.cur) + this.buf.slice(this.cur + 1); return this.draw()
      case '\x1b[D': case '\x02': if (this.cur) { this.cur--; this.draw() } return
      case '\x1b[C': case '\x06': if (this.cur < this.buf.length) { this.cur++; this.draw() } return
      case '\x1b[H': case '\x1bOH': case '\x01': this.cur = 0; return this.draw()
      case '\x1b[F': case '\x1bOF': case '\x05': this.cur = this.buf.length; return this.draw()
      case '\x15': this.buf = this.buf.slice(this.cur); this.cur = 0; return this.draw()
      case '\x0b': this.buf = this.buf.slice(0, this.cur); return this.draw()
      case '\x17': { const a = this.buf.slice(0, this.cur).replace(/\S+\s*$/, ''); this.buf = a + this.buf.slice(this.cur); this.cur = a.length; return this.draw() }
      case '\x0c': this.x.write('\x1b[2J\x1b[H'); this.row = 0; return this.draw()
      case '\x03': this.x.write((this.act instanceof Ios ? '' : '^C') + '\r\n'); if (this.st === 'ask' && !this.rem) { this.stop(); return this.fresh() } if (this.rem) { const r = this.rem; if (r instanceof Ios && !['user', 'priv'].includes(r.mode)) { this.buf = 'end'; return this.enter(false) } this.buf = ''; this.cur = 0; this.row = 0; return this.draw() } if (this.sh instanceof Ios && this.sh.mode !== 'user' && this.sh.mode !== 'priv') { this.buf = 'end'; this.cur = 3; return this.enter(false) } return this.fresh()
      case '\x1a': if (this.act instanceof Ios && this.act.mode !== 'user' && this.act.mode !== 'priv') { this.x.write('^Z'); this.buf = 'end'; this.cur = 3; return this.enter(false) } return
    }
    if (this.st === 'ask' && !this.rem) { if (k >= ' ' && !k.startsWith('\x1b')) this.put(k); return }
    if (k === '\x1b[A' || k === '\x10' || k === '\x1b[B' || k === '\x0e') { const H = this.act.history, up = k === '\x1b[A' || k === '\x10'; if (up) { if (this.hist + 1 >= H.length) return; if (this.hist < 0) this.keep = this.buf; this.hist++ } else { if (this.hist < 0) return; this.hist-- } this.buf = this.hist < 0 ? this.keep : H[H.length - 1 - this.hist]; this.cur = this.buf.length; return this.draw() }
    if (k === '\t') { const r = this.act.tab(this.buf); if (r) { this.buf = r; this.cur = r.length; if (this.act instanceof Ios) { this.x.write('\r\n'); this.row = 0 } this.draw() } return }
    if (k === '?' && this.act instanceof Ios) { const h = this.act.help(this.buf); this.x.write('?\r\n' + nl(h ?? '') + '\r\n'); this.row = 0; return this.draw() }
    if (k >= ' ' && !k.startsWith('\x1b')) this.put(k)
  }
  private enter(show = true) { if (show) this.endLine(); else { this.x.write('\r\n'); this.row = 0 } const l = this.buf; this.buf = ''; this.cur = 0; if (this.st === 'ask') { if (this.rem) this.rem.pageSize = this.x.rows; this.hist = -1; this.st = 'run'; return this.pump(l) } if (!(this.sh instanceof Ios) && /^(clear|cls)$/.test(l.trim())) { this.sh.history.push(l.trim()); this.x.write('\x1b[2J\x1b[3J\x1b[H'); return this.fresh() } this.sh.pageSize = this.x.rows; this.st = 'run'; this.gen = this.sh.run(l); this.pump('') }
  /** Spracuje kroky príkazu, kým nemusí čakať na sieť alebo na používateľa. */
  private pump(v: string) {
    this.cancel = null; const g = this.gen; if (!g) return this.fresh()
    for (;;) {
      const n = g.next(v); v = ''; if (n.done) { this.gen = null; return this.x.write('', () => { if (this.x.buffer.active.cursorX) this.x.write('\r\n'); this.fresh() }) }
      const s = n.value; if (typeof s === 'string') { this.x.write(nl(s)); continue }
      if ('page' in s) { this.pages = s.page.replace(/\n$/, '').split('\n'); return this.page(this.x.rows - 1) }
      if ('ask' in s) { this.hide = !!s.hide; this.rem = s.sh ?? null; this.ask = s.ask.replace(/^\n+/, ''); if (s.ask.startsWith('\n')) this.x.write('\r\n'); this.st = 'ask'; this.buf = ''; this.cur = 0; this.row = 0; this.draw(); this.replay(); this.onEdit?.(); return }
      this.st = 'run'; if (s.sim()) continue; this.cancel = this.s.wait(s.sim, s.max, () => this.pump('')); return
    }
  }
  private page(n: number) { const L = this.pages.splice(0, n); this.x.write(nl(L.join('\n')) + '\r\n'); if (this.pages.length) { this.st = 'page'; this.x.write(' --More-- '); this.replay(); this.onEdit?.() } else { this.st = 'run'; this.pump('') } }
  private stop() { this.rem = null; this.cancel?.(); this.cancel = null; this.gen?.return(); this.gen = null; this.ahead = [] }
  private abort() { this.stop(); if (!(this.sh instanceof Ios)) { this.x.write('^C' + nl((this.sh as Linux).sum || '\n')) } else this.x.write('\r\n'); this.fresh() }
}
