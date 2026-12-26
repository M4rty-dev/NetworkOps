import { useSyncExternalStore } from 'react'

/** Telefón: úzka obrazovka, alebo nízka obrazovka ovládaná dotykom (telefón naležato). Štýly sa riadia triedou `narrow`. */
const q = matchMedia('(max-width:800px), (max-height:500px) and (pointer:coarse)'), root = document.documentElement
export const narrow = () => q.matches
export const useNarrow = () => useSyncExternalStore(f => { q.addEventListener('change', f); return () => q.removeEventListener('change', f) }, () => q.matches)

/** Keď sa vysunie klávesnica, stránka sa zmenší na viditeľnú časť a skryje lišty, aby ostalo miesto na terminál. */
export const watchScreen = () => {
  const v = window.visualViewport; let full = 0, w = 0
  const f = () => { root.classList.toggle('narrow', q.matches); if (!v) return; if (w !== v.width) { w = v.width; full = 0 } full = Math.max(full, v.height); const kb = q.matches && v.scale < 1.05 && full - v.height > 130; root.classList.toggle('kb', kb); if (q.matches && v.scale < 1.05) { root.style.setProperty('--vh', v.height + 'px'); root.style.setProperty('--vt', v.offsetTop + 'px') } else { root.style.removeProperty('--vh'); root.style.removeProperty('--vt') } }
  f(); q.addEventListener('change', f); v?.addEventListener('resize', f); v?.addEventListener('scroll', f); addEventListener('orientationchange', () => { full = 0; setTimeout(f, 200) })
}
/** Pracovná plocha na telefóne: vždy jedna časť na celú obrazovku */
export const phone = { view: 'main' as 'main' | 'net' | 'term' | 'help', term: '', web: '', /** sieť, ku ktorej zobrazenie patrí */ key: '', help: 'docs' as 'docs' | 'explain' | 'log' | 'analyzer' }
/** Klávesnica telefónu mení úvodzovky a pomlčky, príkaz by potom neprešiel. */
export const plain = (s: string) => s.replace(/[“”„]/g, '"').replace(/[‘’‚]/g, "'").replace(/—/g, '--').replace(/–/g, '-').replace(/\u00a0/g, ' ').replace(/…/g, '...')
