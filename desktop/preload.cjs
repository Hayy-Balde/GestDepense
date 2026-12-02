/**
 * Pont minimal entre la page et Electron : la page n'a accès ni à Node ni à
 * l'IPC brut, seulement à ces deux fonctions (lues par src/lib/native.ts).
 */
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('fintrackDesktop', {
  platform: 'desktop',
  /** Ouvre une URL https dans le navigateur du système. */
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  /** Lien profond fintrack://… reçu par l'appli. Renvoie une fonction de désabonnement. */
  onDeepLink: (callback) => {
    const listener = (_event, url) => callback(url)
    ipcRenderer.on('deep-link', listener)
    return () => ipcRenderer.removeListener('deep-link', listener)
  },
})
