import { browserDisk } from '../game/store'
import type { DesktopApi } from '../game/types'
export let diskFull = false
export const disk = browserDisk(() => { diskFull = true })
export const desktop = (window as unknown as { networkops?: DesktopApi }).networkops
type Saver = { save(r: { filename: string; data: string }): Promise<unknown> }
const host = (window as unknown as { claude?: { use(n: string): Promise<Saver | null> } }).claude
/** Webová verzia vložená do Claude smie ukladať súbory iba cez jeho rozhranie, inde stačí bežné stiahnutie. */
const saver = host?.use('downloads').catch(() => null)
export const failed = { say: (_: string) => {} }
export const download = async (name: string, text: string) => {
  if (saver) { try { const s = await saver; if (!s) throw 0; await s.save({ filename: name, data: text }) } catch (e) { if ((e as { code?: string })?.code !== 'declined') failed.say('Súbor sa tu nedá uložiť. Otvor aplikáciu v prehliadači na počítači.') } return }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export const pickFile = () => new Promise<string>(ok => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => { const f = i.files?.[0]; if (f) ok(await f.text()) }; i.click() })
let ac: AudioContext | null = null
/** Krátky tón, iba keď sú zvuky zapnuté v nastaveniach */
export const beep = (on: boolean, hz = 660) => { if (!on) return; try { ac ??= new AudioContext(); const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = hz; g.gain.setValueAtTime(.06, ac.currentTime); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + .25); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + .25) } catch { /* bez zvuku */ } }
