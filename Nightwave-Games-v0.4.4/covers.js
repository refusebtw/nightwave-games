'use strict';
const fs=require('node:fs');const path=require('node:path');
const norm=s=>String(s).normalize('NFKD').toLowerCase().replace(/\.(png|jpe?g|webp|exe)$/i,'').replace(/\b(?:v(?:ersion)?\s*)?\d+(?:\.\d+)+[a-z]?\b/g,'').replace(/[^a-z0-9]/g,'');
function index(root){const map=new Map(),stack=[root];while(stack.length){const dir=stack.pop();let entries;try{entries=fs.readdirSync(dir,{withFileTypes:true});}catch{continue;}for(const e of entries){const full=path.join(dir,e.name);if(e.isSymbolicLink())continue;if(e.isDirectory()){stack.push(full);continue;}if(!e.isFile()||!/\.(png|jpe?g|webp)$/i.test(e.name))continue;const k=norm(/^(cover|poster|logo|banner|boxart|folder)\./i.test(e.name)&&dir!==root?path.basename(dir):e.name);if(!k)continue;const list=map.get(k)||[];list.push(full);map.set(k,list);}}return map;}
function match(map,name){const list=map.get(norm(name));return list?.length===1?list[0]:null;}
module.exports={norm,index,match};
