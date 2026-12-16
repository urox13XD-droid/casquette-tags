import fs from 'node:fs';
const cat = JSON.parse(fs.readFileSync('src/catalog.json'));
const bin = fs.readFileSync('public/tags.bin'); const all = new Int16Array(bin.buffer, bin.byteOffset, bin.byteLength / 2);
function open(tris){ const m=new Map(); for(let i=0;i<tris.length;i+=9){ const v=[0,1,2].map(k=>tris[i+k*3]+','+tris[i+k*3+1]+','+tris[i+k*3+2]); for(let k=0;k<3;k++){const a=v[k],b=v[(k+1)%3]; if(a===b)continue; const f=a+'>'+b,r=b+'>'+a; if(m.has(r)){m.delete(r)} else if(m.has(f)){m.set(f,(m.get(f)||1)+1)} else m.set(f,1);} } return m.size; }
let bad=0;
for(const t of cat.tags){ const o=t.offset/2; const p=open(all.subarray(o,o+t.plate*9)), x=open(all.subarray(o+t.plate*9,o+(t.plate+t.text)*9)); if(p||x){bad++; console.log(t.id,'plate open',p,'text open',x);} }
console.log('tags non étanches:',bad,'/',cat.tags.length);
