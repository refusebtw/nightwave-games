'use strict';
const {app, BrowserWindow, ipcMain, dialog, shell, nativeImage} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const scanner = require('./scanner');
const {autoUpdater} = require('electron-updater');

// The v0.1-v0.3 developer builds wrote here; pin the same directory in the installer.
app.setPath('userData', path.join(app.getPath('appData'), 'nightwave-games'));
let win;
let games = [];
let file;
let scanRoot = null;
let scanning = false;
let pending = new Map();
let updateState = {phase:'idle', message:'No update check performed', current:app.getVersion(), progress:0};
let updateBusy = false;
const statusValues = new Set(['never','playing','played']);
const byId = id => games.find(g=>g.id===id);
const clone = () => games.map(g=>({...g}));
const save = () => { const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify(games,null,2));fs.renameSync(temp,file); };
function report(phase,message,extra={}) {updateState={...updateState,...extra,phase,message};if(win&&!win.isDestroyed())win.webContents.send('update-state',updateState);}
function safeError(e) {return e instanceof Error?e.message:String(e);}
const installed = () => app.isPackaged;

async function checkUpdates(){
 if(!installed()) {report('development','Updates require the Windows installer (npm start is development mode).');return updateState;}
 if(updateBusy)return updateState;
 updateBusy=true;
 try {report('checking','Checking GitHub Releases…', {progress:0});await autoUpdater.checkForUpdates();}
 catch(e){report('error',`Update check failed: ${safeError(e)}`);}
 finally{updateBusy=false;}
 return updateState;
}
autoUpdater.autoDownload=false;
autoUpdater.autoInstallOnAppQuit=false;
autoUpdater.on('update-available', info=>report('available',`Version ${info.version} is available.`,{version:info.version,progress:0}));
autoUpdater.on('update-not-available',()=>report('current','You are using the latest version.',{progress:0}));
autoUpdater.on('download-progress',x=>report('downloading',`Downloading update: ${Math.round(x.percent)}%`,{progress:x.percent}));
autoUpdater.on('update-downloaded',info=>report('ready',`Version ${info.version} is ready to install.`,{progress:100,version:info.version}));
autoUpdater.on('error',e=>{updateBusy=false;report('error',`Updater: ${safeError(e)}`);});

app.whenReady().then(async()=>{
 const dir=app.getPath('userData');fs.mkdirSync(dir,{recursive:true});file=path.join(dir,'library.json');
 try {const stored=JSON.parse(fs.readFileSync(file,'utf8'));games=Array.isArray(stored)?stored.filter(g=>g&&typeof g.path==='string'&&typeof g.name==='string'):[];}catch{games=[];}
 win=new BrowserWindow({width:1400,height:900,minWidth:920,minHeight:650,backgroundColor:'#0b0c13',show:false,webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
 win.once('ready-to-show',()=>win.show());
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 win.webContents.on('will-navigate',e=>e.preventDefault());
 await win.loadFile('index.html');
 if(installed())setTimeout(()=>{checkUpdates();},3000);
});
app.on('window-all-closed',()=>app.quit());

ipcMain.handle('list',()=>clone());
ipcMain.handle('getVersion',()=>({version:app.getVersion(),packaged:installed()}));
ipcMain.handle('add',async()=>{const r=await dialog.showOpenDialog(win,{properties:['openFile','multiSelections'],filters:[{name:'Windows games',extensions:['exe']}]});if(r.canceled)return clone();for(const p of r.filePaths){if(!games.some(g=>scanner.key(g.path)===scanner.key(p)))games.push({id:randomUUID(),name:path.basename(p,'.exe'),path:p,favourite:false,status:'never'});}save();return clone();});
ipcMain.handle('edit',(_,id,name)=>{const g=byId(id);if(g&&typeof name==='string'&&name.trim()){g.name=name.trim().slice(0,200);save();}return clone();});
ipcMain.handle('fav',(_,id)=>{const g=byId(id);if(g){g.favourite=!g.favourite;save();}return clone();});
ipcMain.handle('remove',(_,id)=>{games=games.filter(g=>g.id!==id);save();return clone();});
ipcMain.handle('setStatus',(_,id,status)=>{if(!statusValues.has(status))throw Error('Invalid status');const g=byId(id);if(g){g.status=status;save();}return clone();});
ipcMain.handle('play',async(_,id)=>{const g=byId(id);if(!g)return 'Game not found';const error=await shell.openPath(g.path);if(!error){if(!g.status||g.status==='never')g.status='playing';g.lastPlayed=new Date().toISOString();save();}return error;});
ipcMain.handle('folder',(_,id)=>{const g=byId(id);if(g)shell.showItemInFolder(g.path);});
ipcMain.handle('artwork',async(_,id)=>{const g=byId(id);if(!g)return null;try{if(g.cover&&fs.existsSync(g.cover)){const img=nativeImage.createFromPath(g.cover);if(!img.isEmpty())return img.resize({width:400,height:600,quality:'good'}).toDataURL();}const img=await app.getFileIcon(g.path,{size:'large'});return img.isEmpty()?null:img.toDataURL();}catch{return null;}});
ipcMain.handle('chooseCover',async(_,id)=>{const g=byId(id);if(!g)return clone();const r=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'Image files',extensions:['png','jpg','jpeg','webp']}]});if(!r.canceled){g.cover=r.filePaths[0];save();}return clone();});
ipcMain.handle('clearCover',(_,id)=>{const g=byId(id);if(g){delete g.cover;save();}return clone();});
ipcMain.handle('scan',async(_,rescan)=>{if(scanning)throw Error('Scan already running');scanning=true;try{if(!rescan||!scanRoot){const r=await dialog.showOpenDialog(win,{properties:['openDirectory']});if(r.canceled)return null;scanRoot=r.filePaths[0];}const result=await scanner.scan(scanRoot);pending=new Map(result.items.filter(x=>!games.some(g=>scanner.key(g.path)===scanner.key(x.path))).map(x=>[randomUUID(),x]));return {root:scanRoot,skipped:result.skipped,items:[...pending].map(([id,x])=>({id,...x}))};}finally{scanning=false;}});
ipcMain.handle('importScan',(_,ids)=>{if(!Array.isArray(ids))throw Error('Invalid selection');for(const id of ids){const x=pending.get(id);if(x&&!games.some(g=>scanner.key(g.path)===scanner.key(x.path)))games.push({id:randomUUID(),name:x.name,path:x.path,favourite:false,status:'never'});}save();pending.clear();return clone();});
ipcMain.handle('download',async(_,url)=>{const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)throw Error('Use an authorised HTTPS download link');win.webContents.downloadURL(u.href);});
ipcMain.handle('checkUpdates',checkUpdates);
ipcMain.handle('getUpdateState',()=>updateState);
ipcMain.handle('downloadUpdate',async()=>{if(!installed())throw Error('Install Nightwave Games first.');if(updateState.phase!=='available')throw Error('No update is available yet.');if(updateBusy)return updateState;updateBusy=true;try{report('downloading','Starting download…',{progress:0});await autoUpdater.downloadUpdate();}catch(e){report('error',safeError(e));}finally{updateBusy=false;}return updateState;});
ipcMain.handle('installUpdate',()=>{if(updateState.phase!=='ready')throw Error('Update is not downloaded yet.');setImmediate(()=>autoUpdater.quitAndInstall(false,true));return true;});
