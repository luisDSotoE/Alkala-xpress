import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  isDesktop: true,
  saveExcelFile: (payload: { filename: string; contentBase64: string }) =>
    ipcRenderer.invoke('file:saveExcel', payload),
  driveAction: (payload: unknown) => ipcRenderer.invoke('drive:proxy', payload),
});
