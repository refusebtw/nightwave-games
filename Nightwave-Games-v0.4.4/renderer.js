'use strict';
const $=id=>document.getElementById(id);
let games=[],view='all',activeGame=null,candidates=[];
const nav={all:'All Games',playing:'Currently Playing',never:'Never Played',played:'Played',favs:'Favourites'};
const labelStatus={never:'Never played',playing:'Currently playing',played:'Played'};
const coverCache=new Map();const coverCacheLimit=256;
function cacheCover(id,val){coverCache.delete(id);coverCache.set(id,val);while(coverCache.size>coverCacheLimit)coverCache.delete(coverCache.keys().next().value);}let selectedId=null;let listMode=localStorage.getItem('nw-view')==='list';let panelVisible=localStorage.getItem('nw-panel')!=='off';
const call=async(fn,...args)=>{try{return await api[fn](...args);}catch(e){$('status').textContent=e.message;throw e;}};
const coverPending=new Map(),coverQueue=[];let coverActive=0;
function pumpCovers(){while(coverActive<4&&coverQueue.length){const job=coverQueue.shift();if(coverPending.get(job.id)!==job){job.resolve(null);continue;}coverActive++;call('artwork',job.id).then(val=>{if(coverPending.get(job.id)===job){cacheCover(job.id,val);job.resolve(val);}else job.resolve(null);},()=>job.resolve(null)).finally(()=>{if(coverPending.get(job.id)===job)coverPending.delete(job.id);coverActive--;pumpCovers();});}}
function requestCover(id){if(coverCache.has(id)){const val=coverCache.get(id);cacheCover(id,val);return Promise.resolve(val);}if(coverPending.has(id))return coverPending.get(id).promise;const job={id};job.promise=new Promise(resolve=>{job.resolve=resolve;});coverPending.set(id,job);coverQueue.push(job);pumpCovers();return job.promise;}
let selectedArtRevision=0;
function invalidateCover(id){coverCache.delete(id);coverPending.delete(id);if(id===selectedId)selectedArtRevision++;}
function invalidateCovers(){coverCache.clear();coverPending.clear();selectedArtRevision++;}
const coverObserver=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting){coverObserver.unobserve(entry.target);entry.target.loadCover?.();}}},{rootMargin:'300px'});
function initials(name){return (name.replace(/[^\p{L}\p{N}\s]/gu,' ').trim().split(/\s+/).slice(0,2).map(w=>w[0]||'').join('')||'NW').toUpperCase();}
function addCover(root,g,lazy=false){root.replaceChildren();root.classList.add('art');const fallback=document.createElement('span');fallback.className='art-fallback';fallback.textContent=initials(g.name);root.append(fallback);function show(val){if(!val||!fallback.isConnected)return;const img=new Image();img.alt='';img.decoding='async';if(val.icon)img.className='exe-icon';img.onload=()=>{if(val.icon)return;const ratio=img.naturalWidth/img.naturalHeight;img.classList.add(ratio>1.18?'art-landscape':ratio<.78?'art-portrait':'art-square');};img.onerror=()=>{if(img.isConnected)img.replaceWith(fallback);};img.src=val.src;fallback.replaceWith(img);}const load=()=>{if(fallback.isConnected)requestCover(g.id).then(show);};if(coverCache.has(g.id)){queueMicrotask(load);return;}if(lazy){fallback.loadCover=load;coverObserver.observe(fallback);}else queueMicrotask(load);}
function render(){
 $('removeAll').disabled=!games.length;
 const q=$('search').value.trim().toLowerCase();const counts=new Map();const list=[];for(const g of games){const status=g.status||'never';counts.set(status,(counts.get(status)||0)+1);if(g.favourite)counts.set('favs',(counts.get('favs')||0)+1);if((view==='all'||(view==='favs'?g.favourite:status===view))&&g.name.toLowerCase().includes(q))list.push(g);}
 for(const id of Object.keys(nav)){const n=id==='all'?games.length:(counts.get(id)||0);const btn=$(id);btn.classList.toggle('active',view===id);btn.querySelector('span').textContent=`${nav[id]} · ${n}`;}
 $('heading').innerHTML='';$('heading').append(document.createTextNode(view==='all'?'Your library':nav[view]));const dot=document.createElement('span');dot.className='heading-dot';dot.textContent='.';$('heading').append(dot);
 $('eyebrowView').textContent=nav[view].toUpperCase();$('count').textContent=`${list.length} GAMES`;
 const grid=$('grid');grid.classList.toggle('list-mode',listMode);coverObserver.disconnect();grid.replaceChildren();const sort=$('librarySort').value;if(sort==='name')list.sort((a,b)=>a.name.localeCompare(b.name));if(sort==='recent')list.sort((a,b)=>String(b.lastPlayed||'').localeCompare(String(a.lastPlayed||'')));if(!list.some(g=>g.id===selectedId))selectedId=list[0]?.id||null;updateSelection();
 if(!list.length){const empty=document.createElement('div');empty.className='empty';empty.textContent=games.length?'No games match this section.':'Your library is empty. Import a folder to get started.';grid.append(empty);return;}
 const cards=document.createDocumentFragment();for(const g of list){const card=document.createElement('article');card.className='game';const art=document.createElement('div');art.className='cover';addCover(art,g,true);wireCoverDrop(art,g.id);art.oncontextmenu=e=>{e.preventDefault();openDetails(g.id);};
 const overlay=document.createElement('div');overlay.className='cover-overlay';const play=document.createElement('button');play.className='play-now';play.textContent='▶  PLAY';play.onclick=async e=>{e.stopPropagation();await playGame(g.id);};const more=document.createElement('button');more.className='cover-more';more.textContent='⋯';more.title='Game details';more.onclick=e=>{e.stopPropagation();openDetails(g.id);};overlay.append(play,more);art.append(overlay);
 const title=document.createElement('h3');title.textContent=g.name;title.title=g.name;const meta=document.createElement('div');meta.className='card-meta';const status=document.createElement('span');status.textContent=labelStatus[g.status||'never'];status.className='status-tag '+(g.status||'never');meta.append(status);if(g.favourite){const star=document.createElement('span');star.textContent='★';star.className='fav-star';meta.append(star);}
 card.append(art,title,meta);card.dataset.gameId=g.id;card.classList.toggle('selected',g.id===selectedId);card.onclick=()=>selectGame(g.id);card.ondblclick=()=>playGame(g.id);card.onkeydown=e=>{if(e.key==='Enter')selectGame(g.id);};card.tabIndex=0;cards.append(card);}grid.append(cards);
}
async function refresh(){games=await call('list');render();}
async function playGame(id){const error=await call('play',id);$('status').textContent=error||'Game launched';await refresh();}
function showDetails(g){activeGame=g.id;$('detailsTitle').textContent=g.name;$('detailsStatus').value=g.status||'never';$('detailsPath').textContent=g.path;$('detailsFav').textContent=g.favourite?'★ Remove favourite':'☆ Add favourite';addCover($('detailsCover'),g);wireCoverDrop($('detailsCover'),g.id);}
function openDetails(id){const g=games.find(g=>g.id===id);if(!g)return;showDetails(g);$('detailsDialog').showModal();}
async function doDetails(op,...args){if(!activeGame)return;games=await call(op,activeGame,...args);invalidateCover(activeGame);const current=games.find(g=>g.id===activeGame);render();if(current)showDetails(current);else $('detailsDialog').close();}
$('closeDetails').onclick=()=>$('detailsDialog').close();
$('detailsStatus').onchange=async()=>{await doDetails('setStatus',$('detailsStatus').value);};
$('detailsFav').onclick=async()=>doDetails('fav');
$('detailsFolder').onclick=()=>call('folder',activeGame);
$('detailsPlay').onclick=async()=>{await playGame(activeGame);$('detailsDialog').close();};
function wireCoverDrop(el,id){el.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect='copy';};el.ondrop=async e=>{e.preventDefault();e.stopPropagation();try{const f=e.dataTransfer.files[0];if(!f||!/^image\/(png|jpeg|webp)$/.test(f.type)||f.size>20000000)throw Error('Drop a PNG, JPEG or WebP image under 20 MB.');const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(f);});games=await call('dropCover',id,data);invalidateCover(id);render();if(activeGame===id&&$('detailsDialog').open)showDetails(games.find(g=>g.id===id));}catch(e){alert(String(e));}};}
$('detailsPasteCover').onclick=async()=>{try{await doDetails('pasteCover');}catch(e){alert(String(e));}};
$('detailsCoverButton').onclick=async()=>doDetails('chooseCover');
$('detailsClearCover').onclick=async()=>doDetails('clearCover');
$('detailsRename').onclick=async()=>{const game=games.find(g=>g.id===activeGame);const name=await renameGame(game.name);if(name)await doDetails('edit',name);};
$('detailsRemove').onclick=async()=>{if(confirm('Remove from Nightwave Games? This will NOT delete game files.'))await doDetails('remove');};
function renameGame(name){return new Promise(resolve=>{const d=$('renameDialog');$('newName').value=name;d.onclose=()=>resolve(d.returnValue==='ok'?$('newName').value:null);d.showModal();});}
$('add').onclick=async()=>{games=await call('add',view);render();};
for(const id of Object.keys(nav))$(id).onclick=()=>{view=id;$('search').value='';render();};
let searchRenderFrame=null;
$('search').oninput=()=>{if(searchRenderFrame!==null)return;searchRenderFrame=requestAnimationFrame(()=>{searchRenderFrame=null;render();});};
function selectGame(id){selectedId=id;document.querySelectorAll('#grid .game').forEach(c=>c.classList.toggle('selected',c.dataset.gameId===id));updateSelection();}
let selectedArtKey=null;
function updateSelection(){const g=games.find(x=>x.id===selectedId);$('selectionPanel').hidden=!panelVisible;$('selectedName').textContent=g?.name||'Select a game';$('selectedMeta').textContent=g?labelStatus[g.status||'never']+(g.lastPlayed?' · Last played '+new Date(g.lastPlayed).toLocaleDateString():''):'';for(const id of ['selectedPlay','selectedDetails','selectedFolder'])$(id).disabled=!g;const key=g?JSON.stringify([g.id,g.name,selectedArtRevision]):null;if(key!==selectedArtKey){selectedArtKey=key;if(g)addCover($('selectedArt'),g);else $('selectedArt').replaceChildren();}}
$('selectedPlay').onclick=()=>playGame(selectedId);$('selectedDetails').onclick=()=>openDetails(selectedId);$('selectedFolder').onclick=()=>call('folder',selectedId);
$('viewMode').textContent=listMode?'Grid view':'List view';$('viewMode').onclick=()=>{listMode=!listMode;localStorage.setItem('nw-view',listMode?'list':'grid');$('viewMode').textContent=listMode?'Grid view':'List view';render();};
$('panelToggle').onclick=()=>{panelVisible=!panelVisible;localStorage.setItem('nw-panel',panelVisible?'on':'off');updateSelection();};
$('librarySort').value=localStorage.getItem('nw-sort')||'name';$('librarySort').onchange=()=>{localStorage.setItem('nw-sort',$('librarySort').value);render();};
$('coverSize').value=localStorage.getItem('nw-size')||150;document.documentElement.style.setProperty('--cover-width',$('coverSize').value+'px');$('coverSize').oninput=e=>{document.documentElement.style.setProperty('--cover-width',e.target.value+'px');localStorage.setItem('nw-size',e.target.value);};
$('downloads').onclick=()=>$('dl').showModal();$('close').onclick=()=>$('dl').close();
$('go').onclick=async()=>{try{await call('download',$('url').value);$('dl').close();$('status').textContent='Download started. Check your browser download location.';}catch{}};
async function scanFolder(rescan){$('scan').disabled=$('rescan').disabled=true;$('status').textContent='Scanning folders…';try{const result=await call('scan',rescan);if(!result){$('status').textContent='Scan cancelled';return;}candidates=result.items;$('importTarget').value=view==='all'?'never':view;$('scanInfo').textContent=`${candidates.length} new game executable(s) · ${result.skipped} unreadable folders. ${result.root}`;$('scanList').replaceChildren();for(const x of candidates){const label=document.createElement('label');const check=document.createElement('input');check.type='checkbox';check.checked=true;check.value=x.id;const details=document.createElement('span');details.textContent=`${x.name} · ${x.engine}`;const sub=document.createElement('small');sub.textContent=x.path;details.append(sub);label.append(check,details);$('scanList').append(label);}$('scanDialog').showModal();$('status').textContent='Scan finished';}finally{$('scan').disabled=$('rescan').disabled=false;}}
$('scan').onclick=()=>scanFolder(false);$('rescan').onclick=()=>scanFolder(true);
$('selectAll').onclick=()=>document.querySelectorAll('#scanList input').forEach(c=>c.checked=true);
$('selectNone').onclick=()=>document.querySelectorAll('#scanList input').forEach(c=>c.checked=false);
$('cancelScan').onclick=()=>$('scanDialog').close();
$('importSelected').onclick=async()=>{try{const ids=[...document.querySelectorAll('#scanList input:checked')].map(c=>c.value);games=await call('importScan',ids,$('importTarget').value);$('scanDialog').close();$('search').value='';render();$('status').textContent=`Imported ${ids.length} games.`;}catch{}};
$('bulkMove').onclick=()=>{const q=$('search').value.trim().toLowerCase();$('bulkList').replaceChildren();for(const g of games.filter(g=>(view==='all'||(view==='favs'?g.favourite:(g.status||'never')===view))&&g.name.toLowerCase().includes(q))){const l=document.createElement('label');const c=document.createElement('input');c.type='checkbox';c.value=g.id;l.append(c,document.createTextNode(g.name));$('bulkList').append(l);}$('bulkDialog').showModal();};
$('bulkAll').onclick=()=>document.querySelectorAll('#bulkList input').forEach(c=>c.checked=true);
$('bulkCancel').onclick=()=>$('bulkDialog').close();
$('bulkApply').onclick=async()=>{const ids=[...document.querySelectorAll('#bulkList input:checked')].map(c=>c.value);games=await call('bulkStatus',ids,$('bulkTarget').value);$('bulkDialog').close();render();};
$('restoreLibrary').onclick=async()=>{const button=$('restoreLibrary');button.disabled=true;try{games=await call('restoreLibrary');invalidateCovers();render();}catch(e){$('status').textContent=String(e.message||e);}finally{button.disabled=false;}};
$('removeAll').onclick=async()=>{try{games=await call('removeAll');invalidateCovers();render();if(!games.length){$('updatesDialog').close();$('status').textContent='Library cleared.';}}catch{}};
const categoryGames=()=>games.filter(g=>view==='all'||(view==='favs'?g.favourite:(g.status||'never')===view));
$('manageGames').onclick=()=>{$('manageTitle').textContent='Remove games · '+nav[view];$('manageList').replaceChildren();for(const g of categoryGames()){const l=document.createElement('label');const c=document.createElement('input');c.type='checkbox';c.value=g.id;l.append(c,document.createTextNode(' '+g.name));$('manageList').append(l);}$('manageDialog').showModal();};
$('manageClose').onclick=()=>$('manageDialog').close();
$('manageAll').onclick=()=>document.querySelectorAll('#manageList input').forEach(c=>c.checked=true);
$('manageNone').onclick=()=>document.querySelectorAll('#manageList input').forEach(c=>c.checked=false);
async function removeManaged(ids){if(!ids.length)return;try{games=await call('removeSelected',ids);invalidateCovers();$('manageDialog').close();render();}catch{}}
$('manageSelected').onclick=()=>removeManaged([...document.querySelectorAll('#manageList input:checked')].map(c=>c.value));
$('manageRemoveAll').onclick=()=>removeManaged(categoryGames().map(g=>g.id));
let duplicateGroups=[];
$('dedupe').onclick=async()=>{try{duplicateGroups=await call('dedupe');const list=$('duplicateList');list.replaceChildren();if(!duplicateGroups.length){$('status').textContent='No duplicates found.';return;}duplicateGroups.forEach((group,i)=>{const section=document.createElement('fieldset');section.style.margin='12px 0';const legend=document.createElement('legend');legend.textContent=group.name;section.append(legend);for(const entry of [...group.entries,{id:'',path:'Skip this group'}]){const label=document.createElement('label');label.style.display='block';label.style.padding='8px';label.style.overflowWrap='anywhere';const radio=document.createElement('input');radio.type='radio';radio.name='duplicate-'+i;radio.value=entry.id;radio.checked=entry.id===group.recommended;label.append(radio,document.createTextNode(' '+(entry.id===group.recommended?'Recommended · ':'')+(entry.version?'v'+entry.version+' · ':'')+entry.path));section.append(label);}list.append(section);});$('duplicateDialog').showModal();}catch(e){$('status').textContent=String(e);}};
$('duplicateClose').onclick=()=>$('duplicateDialog').close();
$('duplicateRecommend').onclick=()=>duplicateGroups.forEach((g,i)=>document.querySelectorAll('input[name="duplicate-'+i+'"]').forEach(c=>c.checked=c.value===g.recommended));
$('duplicateSkip').onclick=()=>document.querySelectorAll('#duplicateList input').forEach(c=>c.checked=!c.value);
$('duplicateMerge').onclick=async()=>{const ids=[...document.querySelectorAll('#duplicateList input:checked')].map(c=>c.value).filter(Boolean);if(!ids.length)return;try{const r=await call('mergeDuplicates',ids);games=r.games;invalidateCovers();$('duplicateDialog').close();render();$('status').textContent='Merged '+r.removed+' duplicate entries.';}catch(e){$('status').textContent=String(e);}};
let syncing=false;
async function syncLibrary(){if(syncing||document.querySelector('dialog[open]'))return;syncing=true;try{const next=await call('syncMissing');if(next.length!==games.length){games=next;invalidateCovers();render();}}catch{}finally{syncing=false;}}
window.addEventListener('focus',syncLibrary);
setInterval(syncLibrary,30000);
function renderUpdate(u){$('updateMessage').textContent=u.message;$('updateBadge').textContent=u.message;$('updateProgress').value=u.progress||0;$('updateProgress').hidden=u.phase!=='downloading'&&u.phase!=='ready';$('downloadUpdate').hidden=u.phase!=='available';$('installUpdate').hidden=u.phase!=='ready';}
api.onUpdate(renderUpdate);
$('checkUpdates').onclick=async()=>{$('updatesDialog').showModal();renderUpdate(await call('checkUpdates'));};
$('closeUpdates').onclick=()=>$('updatesDialog').close();
$('retryUpdates').onclick=async()=>renderUpdate(await call('checkUpdates'));
$('downloadUpdate').onclick=async()=>renderUpdate(await call('downloadUpdate'));
$('installUpdate').onclick=async()=>call('installUpdate');
Promise.all([call('syncMissing'),call('getVersion'),call('getUpdateState')]).then(([saved,version,u])=>{games=saved;$('appVersion').textContent=version.version;$('settingsVersion').textContent=version.version;renderUpdate(u);render();}).catch(e=>$('status').textContent=e.message);

$('matchCovers').onclick=async()=>{const b=$('matchCovers');b.disabled=true;try{const r=await call('matchCovers');if(!r.canceled){games=r.games;invalidateCovers();render();$('status').textContent=`Matched ${r.matched} covers. Existing custom covers were kept.`;}}finally{b.disabled=false;}};

$('bulkArtwork').onclick=()=>{$('artworkDialog').showModal();scanArtwork();};
function updateArtworkProgress(p){$('artworkProgressWrap').hidden=false;$('artworkProgressBar').value=p.percent||0;$('artworkProgressPercent').textContent=(p.percent||0)+'%';$('artworkProgressPhase').textContent=p.phase||'Scanning';$('artworkProgressGame').textContent=p.game?(p.completed+'/'+p.total+' games · '+p.game):((p.completed||0)+'/'+(p.total||0)+' games');$('artworkProgressDetail').textContent=p.detail||'';$('artworkSummary').textContent=p.total?(p.completed+' of '+p.total+' games processed'):'No games need scanning.';}
api.onArtworkScanProgress(updateArtworkProgress);
async function scanArtwork(){const list=$('artworkList'),apply=$('artworkApply');list.replaceChildren();apply.disabled=true;$('artworkRescan').disabled=true;$('artworkProgressWrap').hidden=false;updateArtworkProgress({percent:0,completed:0,total:0,phase:'Preparing scan',detail:'Starting artwork scanner…'});try{const rows=await call('scanArtwork',$('artworkRescan').checked);rows.sort((a,b)=>b.options.length-a.options.length);for(const g of rows){const section=document.createElement('fieldset');const legend=document.createElement('legend');legend.textContent=g.name;section.append(legend);if(!g.options.length)section.append('No confident game-specific artwork match found — skipped rather than using a random image.');else{for(const [i,o] of g.options.entries()){const label=document.createElement('label');label.style.cssText='display:inline-flex;align-items:center;gap:4px;margin:5px';const c=document.createElement('input');c.type='radio';c.name='art-'+g.id;c.value=o.token;c.checked=i===0;const img=new Image();img.src=o.preview;img.style.cssText='width:100px;height:65px;object-fit:contain';img.title=o.source||'Matched artwork';label.append(c,img);section.append(label);}const skip=document.createElement('label'),c=document.createElement('input');c.type='radio';c.name='art-'+g.id;c.value='';skip.append(c,'Skip');section.append(skip);}list.append(section);}const n=rows.filter(g=>g.options.length).length;$('artworkSummary').textContent=n+' matches · '+(rows.length-n)+' missing';$('artworkProgressWrap').hidden=false;$('artworkProgressBar').value=100;$('artworkProgressPercent').textContent='100%';$('artworkProgressPhase').textContent='Scan complete';$('artworkProgressGame').textContent=rows.length+' games processed';$('artworkProgressDetail').textContent=n+' games have suggestions. Review and apply when ready.';apply.disabled=!n;}catch(e){$('artworkSummary').textContent=String(e);$('artworkProgressPhase').textContent='Scan failed';$('artworkProgressDetail').textContent=String(e);}finally{$('artworkRescan').disabled=false;}}

$('artworkRescan').onchange=scanArtwork;
$('artworkAll').onclick=()=>document.querySelectorAll('#artworkList fieldset').forEach(f=>{const c=f.querySelector('input');if(c)c.checked=true;});
$('artworkNone').onclick=()=>document.querySelectorAll('#artworkList input').forEach(c=>{if(c.type==='checkbox')c.checked=false;else if(!c.value)c.checked=true;});
$('artworkClose').onclick=()=>$('artworkDialog').close();
$('artworkApply').onclick=async()=>{const b=$('artworkApply');b.disabled=true;try{const r=await call('applyArtwork',[...document.querySelectorAll('#artworkList input:checked')].map(c=>c.value).filter(Boolean));games=r.games;invalidateCovers();render();$('artworkDialog').close();$('status').textContent='Applied '+r.matched+' covers.';}catch(e){$('artworkSummary').textContent=String(e);b.disabled=false;}};

let companionItems=[];
async function refreshCompanionArtwork(){try{companionItems=await call('getCompanionArtwork');const list=$('artworkList');for(const item of companionItems){if(list.querySelector('[data-companion="'+item.token+'"]'))continue;const section=document.createElement('fieldset');section.dataset.companion=item.token;const legend=document.createElement('legend');legend.textContent=item.title+' — Chrome companion';section.append(legend);const label=document.createElement('label');label.style.cssText='display:inline-flex;align-items:center;gap:6px;margin:5px';const c=document.createElement('input');c.type='checkbox';c.name='companion-'+item.token;c.value=item.token;c.checked=true;const img=new Image();img.src=item.preview;img.style.cssText='width:110px;height:75px;object-fit:contain';label.append(c,img,document.createTextNode('Use this artwork'));section.append(label);list.prepend(section);}if(companionItems.length){$('artworkApply').disabled=false;$('f95Status').textContent=companionItems.length+' artwork item(s) received from Chrome. Select them and Apply selected covers.';}}catch(e){$('f95Status').textContent=String(e);}}
api.onCompanionArtwork(item=>{companionItems.push(item);refreshCompanionArtwork();});
$('companionFolder').onclick=()=>call('openCompanionFolder');
$('companionPair').onclick=async()=>{const x=await call('getCompanionInfo');$('companionToken').textContent='Pairing token (paste into the extension Options page): '+x.token;};
$('companionRefresh').onclick=refreshCompanionArtwork;
$('companionStart').onclick=async()=>{const r=await call('startCompanionScan');$('f95Status').textContent=r.total?'Guided artwork queue ready for '+r.total+' games. Open the Chrome companion to see the current title and paste a cover.':'No games need artwork.';};
$('companionStop').onclick=async()=>{await call('stopCompanionScan');$('f95Status').textContent='Automatic scan stopped.';};
setInterval(async()=>{try{const st=await call('getCompanionScanState');if(st.active)$('f95Status').textContent='Scanning '+st.done+' / '+st.total+(st.current?' · '+st.current:'');else if(st.total&&st.done==st.total)$('f95Status').textContent='Scan finished: '+st.done+' games checked. Review received artwork below.';}catch{}},2000);
$('artworkApply').addEventListener('click',()=>{});
refreshCompanionArtwork();

