import { DEFAULT_MODULES, DEFAULT_SKILLS } from '../content/curriculum'
import type { Profile, Settings } from './types'

export const SETTINGS: Settings = { language: 'sk', theme: 'light', terminalFont: 14, hints: 'full', timeLimitMin: 20, difficulty: 2, repeatWeak: true, sounds: false }
export const newProfile = (): Profile => ({ version: 1, modules: { ...DEFAULT_MODULES }, skills: { ...DEFAULT_SKILLS }, customModules: [], settings: { ...SETTINGS }, tickets: [], active: null, history: [], nextTicket: 1, practiced: [], study: {}, look: 2 })
