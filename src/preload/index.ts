import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('overlay', {
  onItem: (cb: (view: unknown) => void) => ipcRenderer.on('item', (_e, view) => cb(view)),
  onEcran: (cb: (t: unknown) => void) => ipcRenderer.on('ecran', (_e, t) => cb(t)),
  onHotkey: (cb: (label: string) => void) => ipcRenderer.on('hotkey', (_e, label) => cb(label)),
  onPrices: (cb: (prices: unknown) => void) => ipcRenderer.on('prices', (_e, prices) => cb(prices)),
  onUpdate: (cb: (version: string, web: boolean) => void) => ipcRenderer.on('update', (_e, version, web) => cb(version, web)),
  onPatch: (cb: (p: { game: string; data: string }) => void) => ipcRenderer.on('patch', (_e, p) => cb(p)),
  onBuilds: (cb: (s: unknown) => void) => ipcRenderer.on('builds', (_e, s) => cb(s)),
  refreshBuilds: () => ipcRenderer.send('builds-refresh'),
  installUpdate: () => ipcRenderer.send('install-update'),
  captureHotkey: () => ipcRenderer.send('capture-hotkey'),
  simulate: (item: unknown, steps: unknown) => ipcRenderer.invoke('simulate', item, steps),
  plan: (item: unknown, wanted: string[], all: boolean) => ipcRenderer.invoke('plan', item, wanted, all),
  setStage: (key: string, stage: number) => ipcRenderer.send('build-stage', key, stage),
  deleteBuild: (key: string) => ipcRenderer.send('build-delete', key),
  buildWanted: (itemClass: string) => ipcRenderer.invoke('build-wanted', itemClass),
  hide: () => ipcRenderer.send('hide'),
  fit: (height: number | null) => ipcRenderer.send('fit', height),
  quit: () => ipcRenderer.send('quit'),
});
