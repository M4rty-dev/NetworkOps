import { _electron, expect, test } from '@playwright/test'
import { existsSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Spúšťa sa po "npm run build", napríklad: npx vite build && xvfb-run npx playwright test desktop
test.skip(!existsSync('dist/index.html') || (process.platform === 'linux' && !process.env.DISPLAY), 'potrebuje zostavenú aplikáciu a obrazovku')
test('desktop: spustenie, terminál, oddelené okno, záloha a izolácia', async () => {
  const home = mkdtempSync(join(tmpdir(), 'nops-')), run = () => _electron.launch({ args: ['.', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), `--user-data-dir=${home}`] })
  let a = await run(), w = await a.firstWindow(); const err: string[] = []; w.on('pageerror', e => err.push(e.message)); w.on('console', m => m.type() === 'error' && !m.text().includes('404') && err.push(m.text()))
  await expect(w.getByRole('button', { name: 'Operations Center' })).toBeVisible(); expect(w.url()).toBe('app://networkops/index.html')
  expect(await w.evaluate(() => [typeof (window as any).require, typeof (window as any).process, Object.keys((window as any).networkops).sort().join()])).toEqual(['undefined', 'undefined', 'listBackups,platform,readBackup,saveBackup'])
  expect(await w.evaluate(() => fetch('app://networkops/..%2fpackage.json').then(r => r.status, () => 404))).toBe(404); expect(await w.evaluate(() => (window as any).networkops.readBackup('../window.json').then(() => 'ok', (e: Error) => e.message))).toContain('Neplatný názov')
  await w.locator('nav').getByRole('button', { name: 'Terminal Workspace' }).click(); await w.waitForTimeout(500); await w.locator('.dv-tab', { hasText: 'fedora' }).click(); await w.waitForTimeout(300); const pop = a.waitForEvent('window'); await w.getByRole('button', { name: 'Oddeliť okno' }).click(); const p = await pop; await p.waitForTimeout(600); await p.locator('.xterm').click(); await p.keyboard.type('ip -br -4 addr'); await p.keyboard.press('Enter'); await expect(p.locator('.xterm-rows')).toContainText('10.10.10.50/24')
  await w.locator('nav').getByRole('button', { name: 'Settings' }).click(); await w.getByRole('button', { name: 'Svetlá' }).click(); await w.getByRole('button', { name: 'Zálohovať teraz' }).click(); await expect(w.getByRole('button', { name: 'Obnoviť' })).toBeVisible(); expect(readdirSync(join(home, 'backups'))).toHaveLength(1); expect(err).toEqual([]); await a.close()
  a = await run(); w = await a.firstWindow(); await expect(w.locator('html')).toHaveAttribute('data-theme', 'light'); await a.close()
})
