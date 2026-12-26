import { STATES } from '../content/curriculum'
import { newProfile, SETTINGS } from './profile'
import type { Profile } from './types'

export interface Disk { read(k: string): string | null; write(k: string, v: string): void }
export const KEY = 'networkops', BAD = 'networkops-damaged'
/** localStorage môže chýbať alebo byť plné. Aplikácia vtedy beží ďalej, iba si nič nezapamätá. */
export const browserDisk = (onError: () => void = () => {}): Disk => { const mem = new Map<string, string>(); return { read: k => { try { return localStorage.getItem(k) ?? mem.get(k) ?? null } catch { return mem.get(k) ?? null } }, write: (k, v) => { mem.set(k, v); try { localStorage.setItem(k, v) } catch { onError() } } } }

const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
const states = new Set(STATES.map(s => s[0] as string)), pickStates = (x: unknown) => Object.fromEntries(Object.entries(obj(x) ? x : {}).filter(([, v]) => states.has(v as string)))
/** Prechod zo starších verzií profilu. Každý krok posunie verziu o jednu. */
const MIGRATE: Record<number, (p: Record<string, unknown>) => Record<string, unknown>> = {}
/** Skontroluje tvar a doplní chýbajúce časti. Pri nezmyselnom vstupe vyhodí zrozumiteľnú chybu. */
export const parse = (text: string): Profile => {
  let raw: unknown; try { raw = JSON.parse(text) } catch { throw new Error('Súbor nie je platný JSON.') } if (!obj(raw) || typeof raw.version !== 'number') throw new Error('Toto nie je profil NetworkOps.'); let x: Record<string, unknown> = raw; while (x.version !== 1) { const f = MIGRATE[x.version as number]; if (!f) throw new Error(`Profil je z novšej verzie aplikácie (${String(x.version)}).`); x = f(x) }
  const d = newProfile(), arr = <T>(v: unknown, ok: (o: Record<string, unknown>) => boolean) => (Array.isArray(v) ? v.filter(o => obj(o) && ok(o)) : []) as T[], s = obj(x.settings) ? x.settings : {}
  const tk = (o: Record<string, unknown>) => typeof o.id === 'string' && typeof o.template === 'string' && typeof o.seed === 'number', a = obj(x.active) && obj(x.active.ticket) && tk(x.active.ticket) && obj(x.active.net) && Array.isArray(x.active.net.devs) && Array.isArray(x.active.log) ? x.active as unknown as Profile['active'] : null
  return { ...d, modules: pickStates(x.modules) as Profile['modules'], skills: pickStates(x.skills) as Profile['skills'], customModules: arr(x.customModules, o => typeof o.id === 'string' && typeof o.title === 'string'), settings: { ...SETTINGS, ...Object.fromEntries(Object.entries(s).filter(([k, v]) => k in SETTINGS && (typeof v === typeof SETTINGS[k as 'theme'] || (k === 'timeLimitMin' && v === null)))) } as Profile['settings'], tickets: arr(x.tickets, tk), active: a, history: arr(x.history, o => obj(o.ticket) && Array.isArray(o.parts) && typeof o.score === 'number'), nextTicket: typeof x.nextTicket === 'number' ? x.nextTicket : 1, practiced: Array.isArray(x.practiced) ? x.practiced.filter(v => typeof v === 'string') : [], study: Object.fromEntries(Object.entries(obj(x.study) ? x.study : {}).flatMap(([k, v]) => obj(v) && typeof v.best === 'number' ? [[k, { best: v.best, tries: typeof v.tries === 'number' ? v.tries : 0, at: typeof v.at === 'string' ? v.at : '', exam: v.exam === true, labs: Array.isArray(v.labs) ? v.labs.filter(y => typeof y === 'string') : [], topics: Object.fromEntries(Object.entries(obj(v.topics) ? v.topics : {}).filter(([, y]) => typeof y === 'boolean')) as Record<string, boolean> }]] : [])), look: typeof x.look === 'number' ? x.look : undefined }
}
export const load = (d: Disk): { profile: Profile; damaged: boolean } => { const t = d.read(KEY); if (!t) return { profile: newProfile(), damaged: false }; try { return { profile: parse(t), damaged: false } } catch { d.write(BAD, t); return { profile: newProfile(), damaged: true } } }
/** Podrobný záznam zostáva pri posledných 60 výsledkoch, inak by sa miesto v prehliadači časom minulo. */
const KEEP = 60
export const save = (d: Disk, p: Profile) => d.write(KEY, JSON.stringify({ ...p, history: p.history.map((h, k) => k < p.history.length - KEEP ? { ...h, log: undefined, changes: undefined } : h) }))
export const exportJson = (p: Profile) => JSON.stringify(p, null, 1)
