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
function storeCover(id,img){const g=byId(id);if(!g)throw Error('Game not found');if(img.isEmpty())throw Error('No image found. Copy the image itself, not its address.');const dir=path.join(app.getPath('userData'),'covers');fs.mkdirSync(dir,{recursive:true});const size=img.getSize();if(Math.max(size.width,size.height)>1600)img=img.resize(size.width>=size.height?{width:1600}:{height:1600});const target=path.join(dir,randomUUID()+'.png');fs.writeFileSync(target,img.toPNG());const old=g.cover,oldSource=g.coverSource;g.cover=target;delete g.coverSource;try{save();}catch(e){g.cover=old;g.coverSource=oldSource;fs.unlinkSync(target);throw e;}return clone();}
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
function imageQuality(img){const z=img.getSize();if(z.width<320||z.height<180)return -1;const p=img.resize({width:48,height:32}).toBitmap();let edges=0,opaque=0;const colors=new Set();for(let i=0;i<p.length;i+=4){if(p[i+3]<200)continue;opaque++;colors.add((p[i]>>4)*256+(p[i+1]>>4)*16+(p[i+2]>>4));if(i%192&&i>=4){const d=Math.abs(p[i]-p[i-4])+Math.abs(p[i+1]-p[i-3])+Math.abs(p[i+2]-p[i-2]);if(d>45)edges++;}}if(opaque<1000||colors.size<35||edges<65)return -1;return Math.min(60,edges/10)+Math.min(25,colors.size/10);}
function artTokens(s){return String(s).toLowerCase().replace(/\\.(png|jpe?g|webp|exe)$/i,'').replace(/\\b(v?\\d+(?:[._-]\\d+)+|win64|win32|x64|x86|pc|compressed|public|final)\\b/g,' ').split(/[^a-z0-9]+/).filter(x=>x.length>2&&!['the','and','for','game','games','www','com','org'].includes(x));}
function artTitleMatch(g,p){const title=artTokens(g.name),file=artTokens(path.basename(p));if(!title.length||!file.length)return 0;const hit=title.filter(t=>file.includes(t));return hit.length/title.length;}
ipcMain.handle('scanArtwork',async(_,rescan=false)=>{artworkCandidates=new Map();const results=[];const targets=games.filter(g=>!g.cover||(rescan&&g.coverSource==='auto'));const total=targets.length;let completed=0;const progress=(phase,game,detail='',sub=0)=>{const percent=total?Math.min(100,Math.round(((completed+sub)/total)*100)):100;if(win&&!win.isDestroyed())win.webContents.send('artwork-scan-progress',{percent,completed,total,game:game?.name||'',phase,detail});};progress('Starting',null,total+' games queued');for(const g of targets){const root=path.dirname(g.path),stack=[[root,0]],found=[];let visited=0;while(stack.length&&visited<10000){const [dir,depth]=stack.pop();let entries;try{entries=await fs.promises.readdir(dir,{withFileTypes:true});}catch{continue;}for(const e of entries){if(++visited>10000)break;if(visited%150===0)progress('Scanning folders',g,visited+' files and folders inspected',Math.min(.45,visited/10000*.45));if(e.isSymbolicLink())continue;const p=path.join(dir,e.name);if(e.isDirectory()&&depth<9&&!/^(node_modules|cache|saves?|logs?|temp|gui|ui|screenshots?|cg|characters?|sprites?)$/i.test(e.name)){stack.push([p,depth+1]);continue;}if(!e.isFile()||! /\\.(png|jpe?g|webp)$/i.test(e.name)||/(button|panel|dialog|textbox|texture|gradient|overlay|cursor|sprite|mask|screenshot|\\bcg\\b|\\bscene\\b|\\bbg\\b|background|character|\\bchar\\b|thumbnail_small)/i.test(e.name))continue;const base=path.basename(p);const named=/^(cover|poster|boxart|folder|banner|keyart|header)(?:[_ -]?\\d+)?\\.(png|jpe?g|webp)$/i.test(base);const titleMatch=artTitleMatch(g,p);if(!named&&titleMatch<0.6)continue;const sizePath=path.relative(root,dir).split(path.sep).length;const score=(named?120:0)+titleMatch*160-Math.max(0,sizePath-1)*3-depth;found.push({p,score,named,titleMatch});}}found.sort((a,b)=>b.score-a.score);const choices=[],candidates=found.slice(0,80);progress('Checking matched artwork',g,candidates.length+' name-matched image candidates',.5);for(let i=0;i<candidates.length;i++){const {p,score,named,titleMatch}=candidates[i];try{const st=await fs.promises.stat(p);if(st.size>20000000||st.size<8000)continue;const img=nativeImage.createFromPath(p);if(img.isEmpty())continue;const z=img.getSize(),ratio=z.width/z.height;if(z.width<320||z.height<180)continue;if(!named&&titleMatch<0.75)continue;if(named&&ratio>1.8)continue;const q=imageQuality(img);if(q<0)continue;const shape=ratio>=0.48&&ratio<=0.82?35:ratio>1.15? -10:0;choices.push({p,score:score+q+shape,preview:img.resize({width:180}).toDataURL()});}catch{}if(i%5===0||i===candidates.length-1)progress('Ranking matched artwork',g,(i+1)+' / '+candidates.length+' candidates checked',.5+.45*((i+1)/Math.max(1,candidates.length)));}choices.sort((a,b)=>b.score-a.score);const options=choices.slice(0,5).map(c=>{const token=randomUUID();artworkCandidates.set(token,{id:g.id,p:c.p});return {token,preview:c.preview,source:path.basename(c.p)};});results.push({id:g.id,name:g.name,options});completed++;progress('Game complete',g,options.length+' confident matches found',0);}progress('Complete',null,'Artwork scan finished');return results;});
ipcMain.handle('applyArtwork',(_,ids)=>{if(!Array.isArray(ids))throw Error('Invalid selection');let matched=0;const seen=new Set();for(const token of ids){const c=artworkCandidates.get(token);if(!c||seen.has(c.id))continue;const g=byId(c.id);if(!g||(g.cover&&g.coverSource!=='auto'))continue;try{storeCover(g.id,nativeImage.createFromPath(c.p));g.coverSource='auto';save();seen.add(g.id);matched++;}catch{}}artworkCandidates.clear();return {games:clone(),matched};});
ipcMain.handle('matchCovers',async()=>{const r=await dialog.showOpenDialog(win,{properties:['openDirectory']});if(r.canceled)return {games:clone(),matched:0,canceled:true};const idx=covers.index(r.filePaths[0]);const dest=path.join(app.getPath('userData'),'covers');fs.mkdirSync(dest,{recursive:true});let matched=0;for(const g of games){if(g.cover)continue;const src=covers.match(idx,g.name,g.path);if(!src)continue;try{const img=nativeImage.createFromPath(src);if(img.isEmpty())continue;const size=img.getSize();if(Math.max(size.width,size.height)<128)continue;const target=path.join(dest,randomUUID()+'.png');fs.writeFileSync(target,(size.width>1200?img.resize({width:1200,quality:'best'}):img).toPNG());g.cover=target;g.coverSource='auto';matched++;}catch{}}save();return {games:clone(),matched};});
