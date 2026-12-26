import { expect, test, type Page } from '@playwright/test'

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const app: any
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
const errors = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => { const e: string[] = []; errors.set(page, e); page.on('pageerror', x => e.push(x.stack ?? x.message)); page.on('console', m => m.type() === 'error' && e.push(m.text())); await page.goto('/'); await expect(page.locator('nav.low')).toBeVisible() })
test.afterEach(({ page }) => { expect(errors.get(page)).toEqual([]) })
const cmd = async (p: Page, ...L: string[]) => { for (const l of L) { await p.getByLabel('Príkaz', { exact: true }).fill(l); await p.getByRole('button', { name: 'Odoslať príkaz' }).tap(); await p.waitForTimeout(90) } }
const text = (p: Page, dev: string) => p.evaluate(d => app.s.terms.find((t: any) => t.dev === d)?.text() ?? '', dev)
const part = (p: Page, n: string) => p.locator('.phone-tabs').getByRole('button', { name: n }).tap()

test('telefón: celý incident od hlásenia po uzavretie', async ({ page: p }) => {
  await p.evaluate(() => app.start({ id: 'INC-2026-0777', template: 'duplex-server', topo: 'home', seed: 9, priority: 'P3', created: new Date().toISOString() }, 'independent')); await expect(p.getByText('Čo sa vie')).toBeVisible()
  await part(p, 'Terminál'); await cmd(p, 'ping -c 2 10.10.20.50'); await expect.poll(() => text(p, 'u0'), { timeout: 8000 }).toContain('2 packets transmitted')
  await p.getByLabel('Otvoriť zariadenie').selectOption({ label: 'SW2' }); await p.getByRole('button', { name: 'Prihlásiť sa na konzolu' }).tap(); await cmd(p, 'en', 'sh int'); await expect(p.getByRole('button', { name: 'Ďalšia strana' })).toBeVisible(); await p.getByRole('button', { name: 'Ukončiť výpis' }).tap()
  await cmd(p, 'conf t', 'int fa0/1', 'speed auto', 'duplex auto', 'end', 'wr'); await expect.poll(() => text(p, 'sw2')).toContain('[OK]')
  await p.locator('.chips').getByRole('button', { name: 'fedora' }).tap(); await cmd(p, 'iperf3 -c 10.10.20.50 -t 1'); await expect.poll(() => text(p, 'u0'), { timeout: 8000 }).toContain('iperf Done')
  await part(p, 'Ticket'); await p.getByRole('button', { name: 'Uzavrieť incident' }).tap(); const f = p.getByRole('dialog'); await f.getByLabel('Príčina', { exact: true }).selectOption('duplex'); await f.getByLabel('Zariadenie s poruchou').selectOption({ label: 'SW2' }); await f.getByLabel('Čo bolo príčinou').fill('duplex'); await f.getByLabel('Čo si zmenil').fill('auto'); await f.getByLabel('Ako si to overil').fill('iperf3'); await f.getByRole('button', { name: 'Uzavrieť a vyhodnotiť' }).tap(); await expect(p.locator('.score').first()).toBeVisible(); expect(await p.evaluate(() => app.p.history.at(-1).solved)).toBe(true)
})
test('telefón: klávesy terminálu, otáznik, úvodzovky a skryté heslo', async ({ page: p }) => {
  await p.evaluate(() => app.go('terminal')); await part(p, 'Terminál'); await p.locator('.chips').getByRole('button', { name: 'R1' }).tap(); await p.getByRole('button', { name: 'Prihlásiť sa na konzolu' }).tap(); const I = p.getByLabel('Príkaz', { exact: true }), key = (n: string) => p.locator('.keys').getByRole('button', { name: n, exact: true }).tap()
  await cmd(p, 'en'); await I.fill('sh ip ro'); await key('Doplniť príkaz'); await expect(I).toHaveValue('sh ip route '); await I.fill('sh ip ?'); await expect.poll(() => text(p, 'r1')).toContain('interface'); await expect(I).toHaveValue('sh ip ')
  await cmd(p, 'show clock'); await key('Predchádzajúci príkaz'); await expect(I).toHaveValue('show clock'); await key('Prerušiť'); await expect(I).toHaveValue('')
  await cmd(p, 'conf t', 'enable secret Skuska-1', 'end', 'disable', 'en'); await expect(I).toHaveAttribute('type', 'password'); await cmd(p, 'Skuska-1'); await expect.poll(() => text(p, 'r1')).toMatch(/R1#$/); expect(await text(p, 'r1')).not.toMatch(/Password: Skuska/)
  await p.locator('.chips').getByRole('button', { name: 'fedora' }).tap(); await cmd(p, 'echo “ahoj” > a.txt', 'cat a.txt'); await expect.poll(() => text(p, 'u0')).toMatch(/\nahoj\n/); await cmd(p, 'ping 10.10.10.1'); await expect.poll(() => text(p, 'u0'), { timeout: 6000 }).toContain('icmp_seq=2'); await key('Prerušiť'); await expect.poll(() => text(p, 'u0')).toContain('packets transmitted')
})
test('telefón: vysunutá klávesnica skryje lišty a príkazový riadok ostane na obrazovke', async ({ page: p }) => {
  await p.evaluate(() => app.go('terminal')); await part(p, 'Terminál'); await p.setViewportSize({ width: 390, height: 500 }); await expect(p.locator('nav.low')).toBeHidden(); await expect(p.getByLabel('Príkaz', { exact: true })).toBeInViewport(); expect(await p.evaluate(() => document.querySelector('.phone-term .term-box')!.clientHeight)).toBeGreaterThan(200); await p.setViewportSize({ width: 390, height: 844 }); await expect(p.locator('nav.low')).toBeVisible()
})
test('telefón: topológia sa dá posunúť prstom a priblížiť dvomi, ťuknutie otvorí zariadenie', async ({ page: p }) => {
  await p.evaluate(() => { app.labTopo('bank'); app.s.selected = null; app.go('topology') }); await p.waitForTimeout(400); const box = () => p.evaluate(() => document.querySelector('.topo > svg')!.getAttribute('viewBox')!.split(' ').map(Number)), a = await box(), c = await p.context().newCDPSession(p), t = (type: string, P: [number, number][]) => c.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: P.map(([x, y], id) => ({ x, y, id })) })
  await t('touchStart', [[150, 650]]); for (let k = 1; k < 6; k++) await t('touchMove', [[150 - k * 12, 650]]); await t('touchEnd', []); const b = await box(); expect(b[0]).toBeGreaterThan(a[0] + 40); expect(b[2]).toBeCloseTo(a[2], 0)
  await t('touchStart', [[180, 600]]); await t('touchStart', [[180, 600], [220, 600]]); for (let k = 1; k < 8; k++) await t('touchMove', [[180 - k * 10, 600], [220 + k * 10, 600]]); await t('touchEnd', []); expect((await box())[2]).toBeLessThan(b[2] * .6)
  await p.getByRole('button', { name: 'Celá sieť' }).tap(); await p.waitForTimeout(100); expect((await box())[2]).toBeGreaterThan(a[2]); await p.evaluate(() => { app.labTopo('home'); app.s.selected = null; app.emit() }); await p.waitForTimeout(300); await p.locator('.node').filter({ hasText: '' }).nth(1).tap(); await p.getByRole('button', { name: /Otvoriť terminál/ }).tap(); await expect(p.locator('.phone-term')).toBeVisible()
})
test('telefón: úloha k modulu, kontrola a návrat na modul', async ({ page: p }) => {
  await p.locator('nav.low').getByRole('button', { name: 'Štúdium' }).tap(); await p.getByRole('button', { name: 'CCNA 3' }).tap(); await p.getByRole('button', { name: 'ACL Concepts' }).tap(); await p.locator('.tabs').getByRole('button', { name: 'Úlohy' }).tap(); await p.getByRole('row', { name: /Jeden riadok pre osem sietí/ }).getByRole('button').tap(); const y = p.locator('.modal button.main'); if (await y.count()) await y.tap()
  await part(p, 'Terminál'); await p.getByRole('button', { name: 'Prihlásiť sa na konzolu' }).tap(); await cmd(p, 'en', 'conf t', 'access-list 20 permit 10.1.8.0 0.0.7.255', 'end'); await part(p, 'Úloha'); await p.getByRole('button', { name: 'Skontrolovať' }).tap(); await expect(p.getByText('Úloha je splnená.')).toBeVisible({ timeout: 15_000 }); await p.getByRole('button', { name: 'Späť na modul' }).tap(); await expect(p.getByRole('heading', { name: 'ACL Concepts' })).toBeVisible()
})
for (const [w, h] of [[360, 640], [390, 844], [430, 932], [844, 390], [768, 1024], [820, 1180]] as const) test(`žiadna stránka sa nepretáča do strany ${w}x${h}`, async ({ page: p }) => {
  await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(200); const bad: string[] = [], look = async (n: string) => { await p.waitForTimeout(120); const o = await p.evaluate(() => { const L: string[] = []; if (document.documentElement.scrollWidth > innerWidth) L.push('stránka'); for (const e of document.querySelectorAll('main *, .head *')) { const r = e.getBoundingClientRect(); if (!r.width || r.right <= innerWidth + 1) continue; let q = e.parentElement, ok = false; while (q) { if (/auto|scroll|hidden/.test(getComputedStyle(q).overflowX) && q.tagName !== 'MAIN' && q.tagName !== 'BODY') { ok = true; break } q = q.parentElement } if (!ok) L.push(e.tagName + '.' + e.getAttribute('class')) } return L.slice(0, 3) }); if (o.length) bad.push(n + ': ' + o.join(', ')) }
  for (const r of ['ops', 'incidents', 'terminal', 'topology', 'inventory', 'analyzer', 'sandbox', 'academy', 'training', 'stats', 'settings']) { await p.evaluate(x => app.go(x), r); await look(r) }
  for (const t of ['read', 'tasks', 'cmd', 'inc', 'test']) for (const m of ['c1.11', 'c3.8', 'c3.14']) { await p.evaluate(([a, b]) => app.openModule(a, b), [m, t]); await look(m + ' ' + t) }
  expect(bad).toEqual([])
})
