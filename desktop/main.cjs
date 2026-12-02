/**
 * Fin-Track pour macOS (Electron).
 *
 * Le frontend React compilé (`web/`) est servi par un protocole interne
 * `app://fintrack` plutôt qu'en `file://` : l'origine est stable (à autoriser
 * dans le CORS de l'API), le routeur React fonctionne avec des URL normales,
 * et IndexedDB (cache hors ligne) dispose d'une origine sécurisée.
 *
 * La connexion Google s'ouvre dans le navigateur du système (Google refuse les
 * fenêtres embarquées) et revient par le lien profond `fintrack://auth/callback`.
 */
const { app, BrowserWindow, protocol, net, shell, ipcMain } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const SCHEME = 'app'
const HOST = 'fintrack'
const ORIGIN = `${SCHEME}://${HOST}`
const DEEP_LINK_SCHEME = 'fintrack'
const WEB_ROOT = path.join(__dirname, 'web')

protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  },
])

/** @type {BrowserWindow | null} */
let mainWindow = null
/** Lien profond reçu avant que la fenêtre soit prête. */
let pendingDeepLink = null

function isDeepLink(url) {
  return typeof url === 'string' && url.startsWith(`${DEEP_LINK_SCHEME}://`)
}

function deliverDeepLink(url) {
  if (!isDeepLink(url)) return
  if (mainWindow && !mainWindow.webContents.isLoading()) {
    mainWindow.webContents.send('deep-link', url)
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  } else {
    pendingDeepLink = url
  }
}

/** Sert `web/` ; toute route inconnue renvoie index.html (routeur côté client). */
function serveWebApp() {
  protocol.handle(SCHEME, async (request) => {
    const { host, pathname } = new URL(request.url)
    if (host !== HOST) return new Response('Not found', { status: 404 })

    const relative = decodeURIComponent(pathname).replace(/^\/+/, '')
    const target = path.normalize(path.join(WEB_ROOT, relative))
    // Refuse toute sortie du dossier web (../).
    const inside = target === WEB_ROOT || target.startsWith(WEB_ROOT + path.sep)
    const hasExtension = path.extname(relative) !== ''

    if (inside && hasExtension) {
      const response = await net.fetch(pathToFileURL(target).toString()).catch(() => null)
      if (response && response.ok) return response
      return new Response('Not found', { status: 404 })
    }
    return net.fetch(pathToFileURL(path.join(WEB_ROOT, 'index.html')).toString())
  })
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 380,
    minHeight: 600,
    title: 'Fin-Track',
    backgroundColor: '#f5f6fa',
    titleBarStyle: 'default',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())

  // Liens externes (http/https) : navigateur du système, jamais une fenêtre Electron.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(ORIGIN)) return
    event.preventDefault()
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
  })

  mainWindow.webContents.on('did-finish-load', () => {
    if (pendingDeepLink) {
      const url = pendingDeepLink
      pendingDeepLink = null
      mainWindow?.webContents.send('deep-link', url)
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  void mainWindow.loadURL(`${ORIGIN}/`)
}

// Une seule instance : un lien profond ouvert alors que l'appli tourne déjà
// revient à la fenêtre existante.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    deliverDeepLink(argv.find(isDeepLink))
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  // macOS : liens profonds (y compris celui qui lance l'appli).
  app.on('open-url', (event, url) => {
    event.preventDefault()
    deliverDeepLink(url)
  })

  if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME, process.execPath, [path.resolve(process.argv[1])])
  } else {
    app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME)
  }

  ipcMain.handle('open-external', (_event, url) => {
    if (typeof url !== 'string' || !/^https:\/\//.test(url)) return false
    void shell.openExternal(url)
    return true
  })

  app.whenReady().then(() => {
    serveWebApp()
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
