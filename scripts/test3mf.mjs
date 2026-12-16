import fs from 'node:fs';
import { build3mf } from '../src/export3mf.js';
const cat = JSON.parse(fs.readFileSync('src/catalog.json'));
const bin = fs.readFileSync('public/tags.bin'); const all = new Int16Array(bin.buffer, bin.byteOffset, bin.byteLength / 2);
const pick = ['Glimmer Glass 1-2', 'Black Pearlescent 1-8', 'Degrade Soft 0.3', 'Clear'];
const items = pick.map((n, i) => { const t = cat.tags.find(t => t.id === n); const o = t.offset / 2;
  return { name: n, plate: all.subarray(o, o + t.plate * 9), text: all.subarray(o + t.plate * 9, o + (t.plate + t.text) * 9), x: 120 + i * 26, y: 135, plateExt: 1 + (i % 2), textExt: 3 }; });
fs.writeFileSync(process.argv[2], build3mf(items, cat.scale, [{ hex: '#111111' }, { hex: '#d12a2a' }, { hex: '#f2f2f2' }, { hex: '#2255c8' }]));
console.log('ok');
