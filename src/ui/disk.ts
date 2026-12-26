import { browserDisk } from '../game/store'
import type { DesktopApi } from '../game/types'
export let diskFull = false
export const disk = browserDisk(() => { diskFull = true })
export const desktop = (window as unknown as { networkops?: DesktopApi }).networkops
export const download = (name: string, text: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000) }
export const pickFile = () => new Promise<string>(ok => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => { const f = i.files?.[0]; if (f) ok(await f.text()) }; i.click() })
let ac: AudioContext | null = null
/** Krátky tón, iba keď sú zvuky zapnuté v nastaveniach */
export const beep = (on: boolean, hz = 660) => { if (!on) return; try { ac ??= new AudioContext(); const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = hz; g.gain.setValueAtTime(.06, ac.currentTime); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + .25); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + .25) } catch { /* bez zvuku */ } }
