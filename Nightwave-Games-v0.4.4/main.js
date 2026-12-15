'use strict';
const {app, BrowserWindow, ipcMain, dialog, shell, nativeImage, clipboard} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const scanner = require('./scanner');
const covers = require('./covers');
const {autoUpdater} = require('electron-updater');

// The v0.1-v0.3 developer builds wrote here; pin the same directory in the installer.
app.setPath('userData', path.join(app.getPath('appData'), 'nightwave-games'));
if (process.platform === 'win32') app.setAppUserModelId('com.nightwave.games');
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
 if(updateBusy||updateState.phase==='ready')return updateState;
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
 win=new BrowserWindow({icon:path.join(__dirname,'assets','icon.png'),width:1400,height:900,minWidth:920,minHeight:650,backgroundColor:'#0b0c13',show:false,webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
 win.removeMenu();
 win.once('ready-to-show',()=>win.show());
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 win.webContents.on('will-navigate',e=>e.preventDefault());
 await win.loadFile('index.html');
 if(installed())setTimeout(()=>{checkUpdates();},3000);
});
app.on('window-all-closed',()=>app.quit());

// Only prune missing executables when their drive and immediate parent are accessible.
function syncMissing(){const kept=games.filter(g=>{try{fs.statSync(g.path);return true;}catch(e){if(e.code!=='ENOENT')return true;try{const root=path.parse(g.path).root;fs.accessSync(root);let parent=path.dirname(g.path);while(parent!==root){try{fs.readdirSync(parent);return false;}catch(err){if(err.code!=='ENOENT')return true;parent=path.dirname(parent);}}return true;}catch{return true;}}});if(kept.length!==games.length){const old=games;games=kept;try{save();}catch(e){games=old;throw e;}}return clone();}
function duplicateGroups(){const m=new Map();for(const g of games){const k=covers.norm(g.name)||scanner.identity(g.path);if(!m.has(k))m.set(k,[]);m.get(k).push(g);}return [...m.values()].filter(a=>a.length>1);}
function versionParts(g){const p=g.path.match(/(?:^|[\\/ _-])(?:v(?:ersion)?[ _-]*)?(\d+(?:\.\d+)+)(?=[a-z _./\\-]|$)/gi);return p?.length?p[p.length-1].match(/\d+(?:\.\d+)+/)[0].split('.').map(Number):[];}
function recommend(a){return [...a].sort((x,y)=>{const exists=Number(fs.existsSync(y.path))-Number(fs.existsSync(x.path));if(exists)return exists;const v=versionParts(x),w=versionParts(y);for(let i=0;i<Math.max(v.length,w.length);i++){const d=(w[i]||0)-(v[i]||0);if(d)return d;}return String(y.lastPlayed||'').localeCompare(String(x.lastPlayed||''));})[0].id;}
ipcMain.handle('dedupe',()=>duplicateGroups().map(a=>({name:a[0].name,recommended:recommend(a),entries:a.map(g=>({...g,version:versionParts(g).join('.')}))})));
ipcMain.handle('mergeDuplicates',(_,ids)=>{if(!Array.isArray(ids))throw Error('Invalid selection');const selected=new Set(ids),remove=new Set(),replacements=new Map();for(const a of duplicateGroups()){const picks=a.filter(g=>selected.has(g.id));if(picks.length!==1)continue;const g={...picks[0]};g.favourite=a.some(x=>x.favourite);g.cover=g.cover||a.find(x=>x.cover)?.cover;g.status=a.some(x=>x.status==='playing')?'playing':a.some(x=>x.status==='played')?'played':'never';g.lastPlayed=a.map(x=>x.lastPlayed||'').sort().pop()||g.lastPlayed;replacements.set(g.id,g);for(const x of a)if(x.id!==g.id)remove.add(x.id);}if(!remove.size)return {games:clone(),removed:0};const old=games;fs.copyFileSync(file,file+'.before-dedupe-'+Date.now());games=games.filter(g=>!remove.has(g.id)).map(g=>replacements.get(g.id)||g);try{save();}catch(e){games=old;throw e;}return {games:clone(),removed:remove.size};});
ipcMain.handle('list',()=>clone());
ipcMain.handle('syncMissing',()=>syncMissing());
ipcMain.handle('removeSelected',async(_,ids)=>{if(!Array.isArray(ids))throw Error('Invalid selection');const selected=new Set(ids);const count=games.filter(g=>selected.has(g.id)).length;if(!count)return clone();const r=await dialog.showMessageBox(win,{type:'warning',buttons:['Cancel','Remove games'],defaultId:0,cancelId:0,message:'Remove '+count+' game(s) from the library?',detail:'Game files and saves will not be deleted.'});if(r.response===1){const old=games;games=games.filter(g=>!selected.has(g.id));try{save();}catch(e){games=old;throw e;}}return clone();});
ipcMain.handle('getVersion',()=>({version:app.getVersion(),packaged:installed()}));
ipcMain.handle('add',async(_,target)=>{const r=await dialog.showOpenDialog(win,{properties:['openFile','multiSelections'],filters:[{name:'Windows games',extensions:['exe']}]});if(r.canceled)return clone();for(const p of r.filePaths){if(!games.some(g=>scanner.identity(g.path)===scanner.identity(p)))games.push({id:randomUUID(),name:path.basename(p,'.exe'),path:p,favourite:target==='favs',status:statusValues.has(target)?target:'never'});}save();return clone();});
ipcMain.handle('edit',(_,id,name)=>{const g=byId(id);if(g&&typeof name==='string'&&name.trim()){g.name=name.trim().slice(0,200);save();}return clone();});
ipcMain.handle('fav',(_,id)=>{const g=byId(id);if(g){g.favourite=!g.favourite;save();}return clone();});
ipcMain.handle('remove',(_,id)=>{games=games.filter(g=>g.id!==id);save();return clone();});
ipcMain.handle('removeAll',async()=>{if(scanning)throw Error('Wait for the scan to finish.');if(!games.length)return clone();const r=await dialog.showMessageBox(win,{type:'warning',buttons:['Cancel','Remove all games'],defaultId:0,cancelId:0,title:'Clear library',message:'Remove all games from Nightwave Games?',detail:'This clears library entries, favourites and play statuses. Game files and saves will not be deleted.'});if(r.response===1){const previous=games;games=[];try{save();pending.clear();}catch(e){games=previous;throw e;}}return clone();});
ipcMain.handle('setStatus',(_,id,status)=>{if(!statusValues.has(status))throw Error('Invalid status');const g=byId(id);if(g){g.status=status;save();}return clone();});
ipcMain.handle('play',async(_,id)=>{const g=byId(id);if(!g)return 'Game not found';const error=await shell.openPath(g.path);if(!error){if(!g.status||g.status==='never')g.status='playing';g.lastPlayed=new Date().toISOString();save();}return error;});
ipcMain.handle('folder',(_,id)=>{const g=byId(id);if(g)shell.showItemInFolder(g.path);});
ipcMain.handle('bulkStatus',(_,ids,status)=>{if(!Array.isArray(ids)||!statusValues.has(status))throw Error('Invalid selection');const selected=new Set(ids);for(const g of games)if(selected.has(g.id))g.status=status;save();return clone();});
ipcMain.handle('artwork',async(_,id)=>{const g=byId(id);if(!g)return null;try{const files=[g.cover];const dir=path.dirname(g.path);for(const folder of [dir,path.join(dir,'game'),path.join(dir,'www'),path.join(dir,'assets')]){try{for(const name of fs.readdirSync(folder)){if(/^(cover|poster|boxart|folder|banner|title|splash|icon|logo|thumbnail)\.(png|jpe?g|webp)$/i.test(name))files.push(path.join(folder,name));}}catch{}}for(const f of files){if(!f)continue;const img=nativeImage.createFromPath(f);if(!img.isEmpty()){const size=img.getSize();if(f===g.cover||Math.max(size.width,size.height)>=128)return {src:(size.width>800?img.resize({width:800,quality:'best'}):img).toDataURL(),icon:false};}}const img=await app.getFileIcon(g.path,{size:'large'});return img.isEmpty()?null:{src:img.toDataURL(),icon:true};}catch{return null;}});
function storeCover(id,img){const g=byId(id);if(!g)throw Error('Game not found');if(img.isEmpty())throw Error('No image found. Copy the image itself, not its address.');const dir=path.join(app.getPath('userData'),'covers');fs.mkdirSync(dir,{recursive:true});const size=img.getSize();if(Math.max(size.width,size.height)>1600)img=img.resize(size.width>=size.height?{width:1600}:{height:1600});const target=path.join(dir,randomUUID()+'.png');fs.writeFileSync(target,img.toPNG());const old=g.cover;g.cover=target;try{save();}catch(e){g.cover=old;fs.unlinkSync(target);throw e;}return clone();}
ipcMain.handle('pasteCover',(_,id)=>storeCover(id,clipboard.readImage()));
ipcMain.handle('dropCover',(_,id,data)=>{if(typeof data!=='string'||data.length>28000000||!/^data:image\/(png|jpeg|webp);base64,/.test(data))throw Error('Unsupported image or image too large');return storeCover(id,nativeImage.createFromDataURL(data));});
ipcMain.handle('chooseCover',async(_,id)=>{const g=byId(id);if(!g)return clone();const r=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'Image files',extensions:['png','jpg','jpeg','webp']}]});if(!r.canceled){g.cover=r.filePaths[0];save();}return clone();});
ipcMain.handle('clearCover',(_,id)=>{const g=byId(id);if(g){delete g.cover;save();}return clone();});
ipcMain.handle('scan',async(_,rescan)=>{if(scanning)throw Error('Scan already running');scanning=true;try{if(!rescan||!scanRoot){const r=await dialog.showOpenDialog(win,{properties:['openDirectory']});if(r.canceled)return null;scanRoot=r.filePaths[0];}const result=await scanner.scan(scanRoot);pending=new Map(result.items.filter(x=>!games.some(g=>scanner.identity(g.path)===scanner.identity(x.path))).map(x=>[randomUUID(),x]));return {root:scanRoot,skipped:result.skipped,items:[...pending].map(([id,x])=>({id,...x}))};}finally{scanning=false;}});
ipcMain.handle('importScan',(_,ids,target)=>{if(!Array.isArray(ids))throw Error('Invalid selection');for(const id of ids){const x=pending.get(id);if(x&&!games.some(g=>scanner.identity(g.path)===scanner.identity(x.path)))games.push({id:randomUUID(),name:x.name,path:x.path,favourite:target==='favs',status:statusValues.has(target)?target:'never'});}save();pending.clear();return clone();});
ipcMain.handle('download',async(_,url)=>{const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)throw Error('Use an authorised HTTPS download link');win.webContents.downloadURL(u.href);});
ipcMain.handle('checkUpdates',checkUpdates);
ipcMain.handle('getUpdateState',()=>updateState);
ipcMain.handle('downloadUpdate',async()=>{if(!installed())throw Error('Install Nightwave Games first.');if(updateState.phase!=='available')throw Error('No update is available yet.');if(updateBusy)return updateState;updateBusy=true;try{report('downloading','Starting download…',{progress:0});await autoUpdater.downloadUpdate();}catch(e){report('error',safeError(e));}finally{updateBusy=false;}return updateState;});
ipcMain.handle('installUpdate',()=>{if(updateState.phase!=='ready')throw Error('Update is not downloaded yet.');setImmediate(()=>autoUpdater.quitAndInstall(true,true));return true;});

let artworkCandidates=new Map();
ipcMain.handle('scanArtwork',async()=>{artworkCandidates=new Map();const results=[];for(const g of games){if(g.cover)continue;const root=path.dirname(g.path),stack=[[root,0]],found=[];let visited=0;while(stack.length&&visited<2500){const [dir,depth]=stack.pop();let entries;try{entries=await fs.promises.readdir(dir,{withFileTypes:true});}catch{continue;}for(const e of entries){if(++visited>2500)break;if(e.isSymbolicLink())continue;const p=path.join(dir,e.name);if(e.isDirectory()&&depth<5&&!/^(node_modules|cache|saves?|logs?|temp)$/i.test(e.name)){stack.push([p,depth+1]);continue;}if(!e.isFile())continue;const m=e.name.match(/^(cover|poster|boxart|folder|banner|title(?:[_ -]?screen)?|splash|logo|thumbnail|main[_ -]?menu|menu[_ -]?bg)(?:[_ -]?\d+)?\.(png|jpe?g|webp)$/i);if(m)found.push({p,score:(/^(cover|poster|boxart|folder)$/i.test(m[1])?100:/^(banner|title|logo)/i.test(m[1])?70:40)-depth});}}found.sort((a,b)=>b.score-a.score);let preview=null;for(const {p} of found.slice(0,12)){try{if((await fs.promises.stat(p)).size>20000000)continue;const img=nativeImage.createFromPath(p),z=img.getSize();if(img.isEmpty()||z.width<160||z.height<90)continue;artworkCandidates.set(g.id,p);preview=img.resize({width:180}).toDataURL();break;}catch{}}results.push({id:g.id,name:g.name,preview});}return results;});
ipcMain.handle('applyArtwork',(_,ids)=>{if(!Array.isArray(ids))throw Error('Invalid selection');let matched=0;for(const id of new Set(ids)){const g=byId(id),p=artworkCandidates.get(id);if(!g||g.cover||!p)continue;try{storeCover(id,nativeImage.createFromPath(p));matched++;}catch{}}artworkCandidates.clear();return {games:clone(),matched};});
ipcMain.handle('matchCovers',async()=>{const r=await dialog.showOpenDialog(win,{properties:['openDirectory']});if(r.canceled)return {games:clone(),matched:0,canceled:true};const idx=covers.index(r.filePaths[0]);const dest=path.join(app.getPath('userData'),'covers');fs.mkdirSync(dest,{recursive:true});let matched=0;for(const g of games){if(g.cover)continue;const src=covers.match(idx,g.name,g.path);if(!src)continue;try{const img=nativeImage.createFromPath(src);if(img.isEmpty())continue;const size=img.getSize();if(Math.max(size.width,size.height)<128)continue;const target=path.join(dest,randomUUID()+'.png');fs.writeFileSync(target,(size.width>1200?img.resize({width:1200,quality:'best'}):img).toPNG());g.cover=target;matched++;}catch{}}save();return {games:clone(),matched};});
