'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const covers=require('./covers');
const scanner=require('./scanner');
test('reject invalid artwork and select valid alternative',()=>{const a=path.join('a','cover.png'),b=path.join('b','poster.png');assert.equal(covers.match(new Map([['game',[a,b]]]),'Game',null,p=>p===a?-1:40),b);});
test('reject ambiguous artwork',()=>{assert.equal(covers.match(new Map([['game',['a.png','b.png']]]),'Game',null,()=>40),null);});
test('prefer higher quality artwork',()=>{assert.equal(covers.match(new Map([['game',['a.png','b.png']]]),'Game',null,p=>p==='a.png'?70:30),'a.png');});
test('recursive scanner ignores helpers and merges architecture variants',async()=>{const root=await fs.mkdtemp(path.join(os.tmpdir(),'nw-test-'));try{const dir=path.join(root,'nested','Game');await fs.mkdir(dir,{recursive:true});for(const f of ['Game-x86.exe','Game-x64.exe','uninstall.exe'])await fs.writeFile(path.join(dir,f),'');const result=await scanner.scan(root);assert.equal(result.items.length,1);assert.match(result.items[0].path,/x64\.exe$/);}finally{await fs.rm(root,{recursive:true,force:true});}});

test('cover index associates named cover with its game folder',async()=>{const root=await fs.mkdtemp(path.join(os.tmpdir(),'nw-cover-'));try{const dir=path.join(root,'Example Game');await fs.mkdir(dir);const image=path.join(dir,'cover.png');await fs.writeFile(image,'');assert.equal(covers.match(covers.index(root),'Example Game',null),image);}finally{await fs.rm(root,{recursive:true,force:true});}});
test('all invalid artwork candidates leave game unmatched',()=>{assert.equal(covers.match(new Map([['game',['a.png','b.png']]]),'Game',null,()=>-1),null);});
test('scanner reports inaccessible or missing root without inventing games',async()=>{const root=await fs.mkdtemp(path.join(os.tmpdir(),'nw-missing-'));await fs.rm(root,{recursive:true,force:true});const result=await scanner.scan(root);assert.deepEqual(result.items,[]);assert.equal(result.skipped,1);});

test('duplicate titles preserve word boundaries',()=>{assert.notEqual(scanner.duplicateKey('AB C','a.exe'),scanner.duplicateKey('A BC','b.exe'));});
test('duplicate titles preserve international letters',()=>{assert.notEqual(scanner.duplicateKey('猫','a.exe'),scanner.duplicateKey('犬','b.exe'));});
test('duplicate titles ignore dotted versions and case',()=>{assert.equal(scanner.duplicateKey('Example Game v1.2','a.exe'),scanner.duplicateKey('EXAMPLE GAME v2.0','b.exe'));});

test('executable identity ignores extension case and architecture suffix',()=>{assert.equal(scanner.identity('Game_x64.EXE'),scanner.identity('game_x86.exe'));});

test('artwork matching preserves international titles',()=>{const map=new Map([[covers.norm('猫'),'cat.png'.split(',')],[covers.norm('犬'),['dog.png']]]);assert.equal(covers.match(map,'猫',null),'cat.png');assert.equal(covers.match(map,'犬',null),'dog.png');});

test('invalid title artwork can fall back to valid folder artwork',()=>{const map=new Map([[covers.norm('Example'),['bad.png']],[covers.norm('Example Folder'),['good.png']]]);assert.equal(covers.match(map,'Example',path.join('Example Folder','game.exe'),p=>p==='good.png'?100:-1),'good.png');});

test('large artwork library matches 10000 distinct titles without scanning unrelated candidates',t=>{const count=10000,map=new Map();for(let i=0;i<count;i++)map.set(covers.norm('Game '+i),['cover-'+i+'.png']);let checks=0;const start=performance.now();for(let i=0;i<count;i++)assert.equal(covers.match(map,'Game '+i,null,()=>{checks++;return 100;}),'cover-'+i+'.png');assert.equal(checks,count);t.diagnostic('10000 indexed matches in '+(performance.now()-start).toFixed(1)+' ms; '+checks+' candidate checks');});

test('backup retention keeps ten newest and excludes manual backups',()=>{const prefix='library.json.before-missing-';const names=Array.from({length:13},(_,i)=>prefix+(i+1));names.push('library.json.before-dedupe-1',prefix+'manual');assert.deepEqual(scanner.expiredBackups(names,prefix),[prefix+'3',prefix+'2',prefix+'1']);});


test('scanner prefers explicit 64-bit variants across architecture naming conventions',async()=>{const root=await fs.mkdtemp(path.join(os.tmpdir(),'nw-arch-'));try{for(const [i,pair] of [['32bit','64bit'],['win32','win64'],['x86','x64'],['32','64']].entries()){const dir=path.join(root,'Game'+i);await fs.mkdir(dir);for(const suffix of pair)await fs.writeFile(path.join(dir,'Example_'+suffix+'.exe'),'');await fs.writeFile(path.join(dir,'Example.exe'),'');}const result=await scanner.scan(root);assert.equal(result.items.length,4);for(const item of result.items)assert.match(item.path,/(?:64bit|win64|x64|_64)\.exe$/i);}finally{await fs.rm(root,{recursive:true,force:true});}});


test('backup validation preserves library metadata and accepts an empty library',()=>{const games=[{id:'a',name:'Example',path:'C:/Games/Example.exe',favourite:true,status:'played',cover:'cover.png',lastPlayed:'2026-12-20'}];assert.deepEqual(scanner.parseLibraryBackup(JSON.stringify(games)),games);assert.deepEqual(scanner.parseLibraryBackup('[]'),[]);});
test('backup validation rejects corruption, invalid entries and duplicate IDs',()=>{const g={id:'a',name:'Example',path:'game.exe'};for(const raw of ['{','{}','[null]',JSON.stringify([{...g,path:''}]),JSON.stringify([g,g])])assert.throws(()=>scanner.parseLibraryBackup(raw));});

// Exercise the actual registered restoration handler without starting Electron.
test('restore handler preserves current library on cancellation, invalid input and concurrent edits',async()=>{const source=await fs.readFile(path.join(__dirname,'main.js'),'utf8');const vm=require('node:vm');const line=source.split('\n').find(x=>x.startsWith("ipcMain.handle('restoreLibrary',"));assert.ok(line);const original=[{id:'a',name:'Original',path:'a.exe'}];const replacement=[{id:'b',name:'Restored',path:'b.exe',favourite:true}];let raw=JSON.stringify(replacement),cancel=false,change=false,failSave=false,saved=0,backups=0,handler;const ctx={games:original,scanning:false,win:null,file:'library.json',path,scanner,randomUUID:()=> 'test',clone:()=>ctx.games.map(g=>({...g})),pending:new Map(),missingSince:new Map(),save:()=>{if(failSave)throw Error('Disk write failed');saved++;},fs:{statSync:()=>({size:raw.length}),readFileSync:()=>raw,existsSync:()=>true,copyFileSync:()=>{backups++;},constants:{COPYFILE_EXCL:1}},dialog:{showOpenDialog:async()=>({canceled:false,filePaths:['backup']}),showMessageBox:async()=>{if(change)ctx.games=[...original,{id:'c',name:'New',path:'c.exe'}];return {response:cancel?0:1};}},ipcMain:{handle:(_,fn)=>{handler=fn;}}};vm.runInNewContext(line,ctx);cancel=true;await handler();assert.equal(saved,0);cancel=false;raw='{';await assert.rejects(handler);assert.equal(saved,0);raw=JSON.stringify(replacement);change=true;await assert.rejects(handler,/library changed/);assert.equal(saved,0);assert.equal(backups,0);change=false;const beforeFailure=JSON.stringify(ctx.games);failSave=true;await assert.rejects(handler,/Disk write failed/);assert.equal(JSON.stringify(ctx.games),beforeFailure);assert.equal(saved,0);assert.equal(backups,1);failSave=false;await handler();assert.equal(saved,1);assert.equal(backups,2);assert.equal(JSON.stringify(ctx.games),JSON.stringify(replacement));});
