import type { CauseId } from '../content/causes'
import type { State } from '../content/curriculum'
import type { TopoId } from '../content/topologies'
import type { CmdKind } from '../engine/cli'
import type { NetState } from '../engine/types'

/** Typy hry. Všetko, čo sa ukladá, musí byť čistý JSON: žiadne triedy, Map, Set ani Date. */
export type PlayMode = 'training' | 'guided' | 'independent' | 'assessment'
export type Priority = 'P1' | 'P2' | 'P3' | 'P4'

/** Ticket vo fronte. Celý incident sa z `template` a `seed` kedykoľvek postaví znova. */
export interface Ticket { id: string; template: string; topo: TopoId; seed: number; priority: Priority; created: string }

/** Jeden riadok časovej osi. `at` je čas v ms od otvorenia incidentu. */
export interface LogItem { at: number; type: 'command' | 'physical' | 'hint' | 'note'; dev: string; host: string; line: string; cmd: string; kind: CmdKind | 'physical'; ok: boolean }

/** Rozpracovaný incident vrátane stavu siete, aby sa dal po zatvorení aplikácie obnoviť. */
export interface ActiveIncident { ticket: Ticket; mode: PlayMode; startedAt: string; elapsedMs: number; limitMs: number | null; net: NetState; log: LogItem[]; hints: number }

/** Uzatvárací formulár, ktorý vyplní hráč */
export interface Closing { cause: CauseId; device: string; summary: string; change: string; verification: string }
export interface ScorePart { id: 'cause' | 'fixed' | 'diagnostics' | 'verification' | 'safety' | 'documentation'; got: number; max: number; notes: string[] }
export interface Result { ticket: Ticket; mode: PlayMode; finishedAt: string; elapsedMs: number; closing: Closing; actual: { cause: CauseId; device: string }; parts: ScorePart[]; score: number; solved: boolean; hints: number; commands: string[]; skills: string[]; /** podrobnosti pre správu, pri starších výsledkoch sa kvôli miestu mažú */ log?: LogItem[]; changes?: { host: string; what: string }[]; left?: string[] }

export interface Settings { language: 'sk'; theme: 'dark' | 'light'; terminalFont: number; hints: 'full' | 'brief' | 'none'; timeLimitMin: number | null; difficulty: 1 | 2 | 3; repeatWeak: boolean; sounds: boolean }
export interface Profile { version: 1; modules: Record<string, State>; skills: Record<string, State>; customModules: { id: string; course: string; n: number; title: string }[]; settings: Settings; tickets: Ticket[]; active: ActiveIncident | null; history: Result[]; nextTicket: number; /** položky Command Academy, ktoré si hráč vyskúšal */ practiced: string[]; /** výsledky štúdia podľa modulu */ study: Record<string, ModuleStudy>; /** verzia vzhľadu, ktorú už profil dostal */ look?: number }
/** topics: posledný výsledok témy v teste, labs: splnené praktické úlohy */
export interface ModuleStudy { best: number; tries: number; at: string; exam: boolean; labs: string[]; topics: Record<string, boolean> }

/** Položka knižnice príkazov. `example` musí v simulátore naozaj bežať, kontroluje to test. */
export interface CommandDoc { id: string; os: 'ios' | 'linux' | 'win' | 'mac'; syntax: string; mode: string; purpose: string; args: { name: string; text: string }[]; example: { dev: 'r1' | 'sw1' | 'u0' | 'srv' | /** Windows stanica */ 'w0' | /** notebooky na Wi-Fi: Linux a Windows */ 'n0' | 'n1' | /** server správy s Ansible, server s kontajnermi, hypervízor a L3 switch */ 'm0' | 'd0' | 'k0' | 'd1' | /** stanica macOS */ 'a0'; lines: string[] }; output: { part: string; text: string }[]; when: string[]; skills: string[] }

/** Jediné, čo desktopová verzia smie sprístupniť rozhraniu. Simulácia nikdy nevolá systém. */
export interface DesktopApi { platform: string; saveBackup(json: string): Promise<string>; listBackups(): Promise<{ name: string; at: string }[]>; readBackup(name: string): Promise<string> }
