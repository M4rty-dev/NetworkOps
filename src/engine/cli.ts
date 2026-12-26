/** Čo príkaz pošle do terminálu. `sim` posunie čas siete, `ask` čaká na odpoveď používateľa. */
export type Step = string | { page: string } | { sim: () => boolean; max: number } | { ask: string; /** heslo sa pri písaní neukazuje */ hide?: true; /** vzdialené zariadenie, ktorého pomoc a históriu má terminál použiť */ sh?: Shell }
export type Gen = Generator<Step, void, string>
export type CmdKind = 'diag' | 'test' | 'config' | 'save' | 'other'
export interface Ran { dev: string; host: string; line: string; /** celý príkaz bez skratiek, podľa neho sa hodnotí postup */ cmd: string; kind: CmdKind; ok: boolean; mode: string }
export interface Shell {
  prompt(): string
  run(line: string): Gen
  /** Doplnenie pri Tab: nový riadok alebo null */
  tab(line: string): string | null
  /** Pomoc pri ?, null keď ju shell nemá */
  help(line: string): string | null
  history: string[]; banner: string; pageSize: number
}
export const pad = (s: string | number, n: number) => String(s).padEnd(n)
export const lpad = (s: string | number, n: number) => String(s).padStart(n)
