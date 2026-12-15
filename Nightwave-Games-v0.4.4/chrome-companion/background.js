async function local(path,body){const {token}=await chrome.storage.local.get('token');if(!token)throw Error('Pair extension in Options first');const method=body?'POST':'GET';const url='http://127.0.0.1:32179'+path+(path.includes('?')?'&':'?')+'token='+encodeURIComponent(token);const r=await fetch(url,{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify({...body,token}):undefined});const d=await r.json();if(!r.ok)throw Error(d.error||'Nightwave connection failed');return d;}
function dec(s){return s.replace(/&amp;/g,'&').replace(/&#39;|&#039;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>');}
function toks(s){return String(s).toLowerCase().replace(/\b(v?\d+(?:[._-]\d+)+|pc|windows|compressed|public|uncensored)\b/g,' ').split(/[^a-z0-9]+/).filter(x=>x.length>2&&!['the','and','for','game'].includes(x));}
function score(a,b){const x=toks(a),y=toks(b);return x.length?x.filter(t=>y.includes(t)).length/x.length:0;}
async function getText(url){const r=await fetch(url,{credentials:'include',headers:{Accept:'text/html,application/xhtml+xml'}});if(!r.ok)throw Error('F95Zone HTTP '+r.status);const h=await r.text();if(/Unavailable to UK visitors|Cloudflare Ray ID|Just a moment/i.test(h.slice(0,6000)))throw Error('F95Zone block or verification page');return h;}
function candidates(html,name){const out=[],re=/<a\b([^>]*href=["']([^"']*\/threads\/[^"']+)["'][^>]*)>([\s\S]*?)<\/a>/gi;let m;while((m=re.exec(html))){const title=dec((m[1].match(/title=["']([^"']+)/i)||[])[1]||m[3].replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim()),url=new URL(dec(m[2]),'https://f95zone.to').href;if(!out.some(x=>x.url===url))out.push({title,url,score:score(name,title)});}return out.filter(x=>x.score>=.7).sort((a,b)=>b.score-a.score).slice(0,5);}
function firstPostImages(){return [];}
let busy=false;
async function tick(){await chrome.storage.local.set({scanStatus:'Remote scanning disabled; use local artwork import.'});}
chrome.alarms.onAlarm.addListener(a=>{if(a.name==='nightwave-scan')tick();});
chrome.runtime.onInstalled.addListener(()=>chrome.alarms.create('nightwave-scan',{periodInMinutes:0.5}));
chrome.runtime.onStartup.addListener(()=>chrome.alarms.create('nightwave-scan',{periodInMinutes:0.5}));
chrome.runtime.onMessage.addListener((m,s,reply)=>{if(m?.type==='start-scan'){tick().then(()=>reply({ok:true}));return true;}if(m?.type==='stop-scan'){local('/stop',{}).then(()=>reply({ok:true})).catch(e=>reply({ok:false,error:e.message}));return true;}});
