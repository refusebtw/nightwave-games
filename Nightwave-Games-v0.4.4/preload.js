'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const names=['matchCovers','scanArtwork','applyArtwork','connectF95','f95Status','searchF95Artwork','getCompanionInfo','openCompanionFolder','getCompanionArtwork','openNextF95Search','startCompanionScan','stopCompanionScan','getCompanionScanState','list','add','edit','fav','remove','removeAll','restoreLibrary','dedupe','mergeDuplicates','removeSelected','syncMissing','play','folder','download','scan','importScan','setStatus','bulkStatus','getVersion','artwork','chooseCover','pasteCover','dropCover','clearCover','checkUpdates','getUpdateState','downloadUpdate','installUpdate'];
const api=Object.fromEntries(names.map(k=>[k,(...args)=>ipcRenderer.invoke(k,...args)]));
api.onCompanionArtwork=listener=>{const cb=(_,item)=>listener(item);ipcRenderer.on('companion-artwork',cb);return ()=>ipcRenderer.removeListener('companion-artwork',cb);};
api.onArtworkScanProgress=listener=>{const cb=(_,state)=>listener(state);ipcRenderer.on('artwork-scan-progress',cb);return ()=>ipcRenderer.removeListener('artwork-scan-progress',cb);};
api.onUpdate=listener=>{const cb=(_,state)=>listener(state);ipcRenderer.on('update-state',cb);return ()=>ipcRenderer.removeListener('update-state',cb);};
contextBridge.exposeInMainWorld('api',api);
