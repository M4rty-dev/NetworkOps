// Hlavný proces. Rozhranie beží v sandboxe a dostane iba zálohy, simulácia sa systému nedotýka.
const { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, screen, session, shell } = require('electron')
const fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url')

const ROOT = path.join(__dirname, '..', 'dist'), HOME = 'app://networkops/', KEEP = 30
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }])
app.commandLine.appendSwitch('disable-component-update')
if (!app.requestSingleInstanceLock()) app.quit()

const dir = () => path.join(app.getPath('userData'), 'backups'), stateFile = () => path.join(app.getPath('userData'), 'window.json')
const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return null } }
/** Najprv dočasný súbor, potom premenovanie: pri výpadku nezostane polovičná záloha. */
const write = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', t); fs.renameSync(f + '.tmp', f) }
const NAME = /^networkops-\d{8}-\d{6}\.json$/
const list = () => { try { return fs.readdirSync(dir()).filter(n => NAME.test(n)).sort().reverse() } catch { return [] } }
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
const ours = e => { if (!e.senderFrame || !e.senderFrame.url.startsWith(HOME)) throw new Error('Nepovolený pôvod.') }

ipcMain.handle('backup:save', (e, json) => { ours(e); if (typeof json !== 'string' || json.length > 20e6) throw new Error('Neplatná záloha.'); JSON.parse(json); const n = `networkops-${stamp()}.json`; write(path.join(dir(), n), json); for (const old of list().slice(KEEP)) fs.rmSync(path.join(dir(), old)); return n })
ipcMain.handle('backup:list', e => { ours(e); return list().map(name => ({ name, at: fs.statSync(path.join(dir(), name)).mtime.toISOString() })) })
ipcMain.handle('backup:read', (e, name) => { ours(e); if (!NAME.test(name)) throw new Error('Neplatný názov zálohy.'); return fs.readFileSync(path.join(dir(), name), 'utf8') })

const prefs = { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false }
let win = null
const open = () => {
  const s = read(stateFile()) ?? {}, seen = s.x !== undefined && screen.getAllDisplays().some(d => s.x < d.bounds.x + d.bounds.width - 80 && s.x + s.width > d.bounds.x + 80 && s.y >= d.bounds.y - 10 && s.y < d.bounds.y + d.bounds.height - 80)
  win = new BrowserWindow({ width: s.width ?? 1500, height: s.height ?? 940, ...(seen ? { x: s.x, y: s.y } : {}), minWidth: 960, minHeight: 620, backgroundColor: '#0f151c', icon: path.join(__dirname, '..', 'build', 'icon.png'), title: 'NetworkOps', show: false, webPreferences: prefs })
  if (s.max) win.maximize(); win.once('ready-to-show', () => win.show()); win.loadURL(HOME + 'index.html')
  const keep = () => { try { write(stateFile(), JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized() })) } catch { /* poloha okna nie je dôležitá */ } }; win.on('close', keep); win.on('closed', () => { win = null; app.quit() })
  win.webContents.setWindowOpenHandler(({ url }) => url === HOME + 'popout.html' ? { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#0f151c', minWidth: 420, minHeight: 260, webPreferences: { ...prefs, preload: undefined } } } : (/^https:/.test(url) && shell.openExternal(url), { action: 'deny' }))
}
app.on('web-contents-created', (_, c) => { c.on('will-navigate', (e, url) => { if (!url.startsWith(HOME)) e.preventDefault() }); c.on('will-attach-webview', e => e.preventDefault()) })
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
app.on('window-all-closed', () => app.quit())
app.whenReady().then(() => {
  protocol.handle('app', async r => {
    const u = new URL(r.url), f = path.normalize(path.join(ROOT, decodeURIComponent(u.pathname))); if (u.host !== 'networkops' || !f.startsWith(ROOT + path.sep)) return new Response('', { status: 404 })
    const x = await net.fetch(pathToFileURL(f).href).catch(() => null); if (!x) return new Response('', { status: 404 }); const h = new Headers(x.headers); h.set('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'"); return new Response(x.body, { status: x.status, headers: h })
  })
  session.defaultSession.setPermissionRequestHandler((_, __, done) => done(false))
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Súbor', submenu: [{ label: 'Otvoriť priečinok záloh', click: () => { fs.mkdirSync(dir(), { recursive: true }); shell.openPath(dir()) } }, { type: 'separator' }, { role: 'quit', label: 'Ukončiť' }] },
    { label: 'Úpravy', submenu: [{ role: 'copy', label: 'Kopírovať', accelerator: 'CmdOrCtrl+Shift+C' }, { role: 'paste', label: 'Vložiť', accelerator: 'CmdOrCtrl+Shift+V' }] },
    { label: 'Zobraziť', submenu: [{ role: 'togglefullscreen', label: 'Celá obrazovka', accelerator: 'F11' }, { role: 'zoomIn', label: 'Zväčšiť' }, { role: 'zoomOut', label: 'Zmenšiť' }, { role: 'resetZoom', label: 'Pôvodná veľkosť' }] },
    { label: 'Pomocník', submenu: [{ label: 'O aplikácii', click: () => dialog.showMessageBox({ title: 'NetworkOps', message: `NetworkOps ${app.getVersion()}`, detail: 'Simulátor siete na prípravu na CCNA. Všetky zariadenia a príkazy sú simulované.' }) }] },
  ])); open()
})
