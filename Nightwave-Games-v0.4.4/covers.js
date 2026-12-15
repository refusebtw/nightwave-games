'use strict';
const fs=require('node:fs');const path=require('node:path');
const norm=s=>String(s).normalize('NFKD').toLowerCase().replace(/\.[a-z0-9]{2,5}$/i,'').replace(/\b(?:v(?:ersion)?\s*)?\d+(?:\.\d+)+[a-z]?\b/g,'').replace(/[^a-z0-9]/g,'');
function index(root){const map=new Map();for(const e of fs.readdirSync(root,{withFileTypes:true})){if(!e.isFile()||! /\.(png|jpe?g|webp)$/i.test(e.name))continue;const k=norm(e.name);if(!k)continue;const list=map.get(k)||[];list.push(path.join(root,e.name));map.set(k,list);}return map;}
function match(map,name){const list=map.get(norm(name));return list?.length===1?list[0]:null;}
module.exports={norm,index,match};
