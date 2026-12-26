export interface Section { h: string; p: string[]; table?: { head: string[]; rows: string[][] }; pre?: string }
/** Prvá možnosť je správna, poradie sa mieša až pri zobrazení. */
export interface Question { id: string; q: string; a: string[]; why: string; topic: string }
export interface Lesson { module: string; goal: string; sections: Section[]; quiz: Question[] }
export const s = (h: string, ...p: string[]): Section => ({ h, p })
export const tab = (h: string, p: string, head: string, ...rows: string[]): Section => ({ h, p: p ? [p] : [], table: { head: head.split('|'), rows: rows.map(r => r.split('|')) } })
export const code = (h: string, p: string, pre: string): Section => ({ h, p: [p], pre })
export const quiz = (m: string, t: string): Question[] => t.trim().split('\n').map((l, k) => { const x = l.split('|').map(y => y.trim()), topic = x.shift()!, why = x.pop()!; return { id: `${m}-${k + 1}`, topic, q: x[0], a: x.slice(1), why } })
