// Convertit les STL des tags (dossier passé en argument) en public/tags.bin + src/catalog.json
// Usage: node scripts/convert-stl.mjs "/chemin/vers/dossier_stl"
import fs from 'node:fs';
import path from 'node:path';
import earcut from 'earcut';

const dir = process.argv[2];
if (!dir) { console.error('Usage: node scripts/convert-stl.mjs <dossier_stl>'); process.exit(1); }
const Z_SPLIT = 2.01; // plaque 0-2 mm, texte 2-3 mm
const SCALE = 100;    // Int16 en 1/100 mm

const SINGLE = { Jour: 'Clap', Nuit: 'Clap', Soir: 'Clap', Muet: 'Clap', Interieur: 'Clap', Exterieur: 'Clap',
  'Camera A': 'Camera', 'Camera B': 'Camera', Clear: 'Clear', Polarisant: 'Polarisant' };
const FAMILY_ORDER = ['Glimmer Glass','Black Pro-Mist','Pro-Mist','Hollywood Black Magic','Classic Soft','Neutral Density',
  'Dioptre','Diffusion','Gold Diffusion','Panchro Diff Mitchell','Ultra Contrast','Satin','Black Satin','Black Diff FX',
  'Pearlescent','Black Pearlescent','True Streak Blue','True Streak Clear','True Streak Gold','Soft FX','Low Contrast',
  'Degrade','Degrade Soft','Degrade Hard','Clap','Camera','Clear','Polarisant'];


// Boucles du bord ouvert (z = zc) → triangles de remplissage orientés +z (avec trous : intérieurs des lettres)
function capTriangles(text, zc) {
  const edges = new Map();
  for (const t of text) for (let k = 0; k < 3; k++) {
    const a = [t[k*3], t[k*3+1], t[k*3+2]], b = [t[((k+1)%3)*3], t[((k+1)%3)*3+1], t[((k+1)%3)*3+2]];
    if (a[2] !== zc || b[2] !== zc) continue;
    const ka = a[0]+','+a[1], kb = b[0]+','+b[1], fw = ka+'>'+kb, bw = kb+'>'+ka;
    if (edges.has(bw)) edges.delete(bw); else edges.set(fw, [a, b]);
  }
  const next = new Map();
  for (const [, [a, b]] of edges) { const ka = a[0]+','+a[1]; if (!next.has(ka)) next.set(ka, []); next.get(ka).push(b); }
  const loops = [];
  for (const [, [a0, b0]] of edges) {
    const k0 = a0[0]+','+a0[1]; const lst0 = next.get(k0); if (!lst0 || !lst0.length) continue;
    const loop = []; let cur = a0, guard = 0;
    for (;;) {
      const kc = cur[0]+','+cur[1]; const lst = next.get(kc); if (!lst || !lst.length) break;
      const nx = lst.shift(); loop.push([cur[0], cur[1]]); cur = nx; if (++guard > 100000 || (cur[0]+','+cur[1]) === k0) break;
    }
    if (loop.length >= 3) loops.push(loop);
  }
  const area = l => { let s = 0; for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i+1)%l.length]; s += a[0]*b[1]-b[0]*a[1]; } return s/2; };
  const inside = (pt, l) => { let c = false; for (let i = 0, j = l.length-1; i < l.length; j = i++) if ((l[i][1] > pt[1]) !== (l[j][1] > pt[1]) && pt[0] < (l[j][0]-l[i][0])*(pt[1]-l[i][1])/(l[j][1]-l[i][1])+l[i][0]) c = !c; return c; };
  const info = loops.map(l => ({ l, a: Math.abs(area(l)), depth: 0, parent: -1 }));
  info.forEach((x, i) => { let best = -1; info.forEach((y, j) => { if (i !== j && y.a > x.a && inside(x.l[0], y.l)) { x.depth++; if (best < 0 || y.a < info[best].a) best = j; } }); x.parent = best; });
  const out = [];
  info.forEach((o, i) => {
    if (o.depth % 2) return;
    const holes = info.filter(h => h.parent === i && h.depth === o.depth + 1);
    const ring = l => (area(l) > 0 ? l : [...l].reverse()); // outer CCW
    const ringH = l => (area(l) < 0 ? l : [...l].reverse()); // holes CW
    const pts = [], hidx = [];
    ring(o.l).forEach(p => pts.push(p));
    holes.forEach(h => { hidx.push(pts.length); ringH(h.l).forEach(p => pts.push(p)); });
    const flat = pts.flatMap(p => p); const tri = earcut(flat, hidx, 2);
    for (let k = 0; k < tri.length; k += 3) { const a = pts[tri[k]], b = pts[tri[k+1]], c = pts[tri[k+2]]; out.push([a[0],a[1],zc, b[0],b[1],zc, c[0],c[1],zc]); }
  });
  return repairTJunctions(out, loops.flat());
}

// earcut supprime les points colinéaires : on les réinsère (découpe récursive) pour garder un maillage étanche
function repairTJunctions(tris, pts) {
  const res = [];
  const split = (V, zc) => {
    for (let k = 0; k < 3; k++) {
      const a = V[k], b = V[(k + 1) % 3], c = V[(k + 2) % 3];
      const p = pts.find(p => (p[0] !== a[0] || p[1] !== a[1]) && (p[0] !== b[0] || p[1] !== b[1]) &&
        (b[0]-a[0])*(p[1]-a[1]) - (b[1]-a[1])*(p[0]-a[0]) === 0 &&
        (p[0]-a[0])*(b[0]-a[0]) + (p[1]-a[1])*(b[1]-a[1]) > 0 && (p[0]-b[0])*(a[0]-b[0]) + (p[1]-b[1])*(a[1]-b[1]) > 0);
      if (p) { split([a, p, c], zc); split([p, b, c], zc); return; }
    }
    res.push([V[0][0],V[0][1],zc, V[1][0],V[1][1],zc, V[2][0],V[2][1],zc]);
  };
  for (const t of tris) split([[t[0], t[1]], [t[3], t[4]], [t[6], t[7]]], t[2]);
  return res;
}

function parseName(name) {
  if (SINGLE[name]) return { family: SINGLE[name], label: name };
  const m = name.match(/^(.*?) (GLIM )?(\+?[\d.]+(?:-\d+)?|[A-E])$/);
  if (!m) throw new Error('nom non reconnu: ' + name);
  let label = (m[2] ? 'GLIM ' : '') + m[3];
  return { family: m[1], label };
}

const files = fs.readdirSync(dir).filter(f => f.toLowerCase().endsWith('.stl'));
const chunks = []; const tags = []; let offset = 0;
for (const f of files) {
  const name = f.replace(/\.stl$/i, '');
  const b = fs.readFileSync(path.join(dir, f));
  const n = b.readUInt32LE(80);
  const tris = [];
  let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
  for (let i = 0; i < n; i++) {
    const o = 84 + i * 50 + 12; const v = [];
    for (let k = 0; k < 9; k++) v.push(b.readFloatLE(o + k * 4));
    for (let k = 0; k < 3; k++) { minx = Math.min(minx, v[k*3]); maxx = Math.max(maxx, v[k*3]); miny = Math.min(miny, v[k*3+1]); maxy = Math.max(maxy, v[k*3+1]); }
    tris.push(v);
  }
  const cx = (minx + maxx) / 2, cy = (miny + maxy) / 2;
  const isText = t => (t[2] + t[5] + t[8]) / 3 > Z_SPLIT;
  const q = v => v.map((x, k) => Math.round((k % 3 === 0 ? x - cx : k % 3 === 1 ? x - cy : x) * SCALE));
  const plate = tris.filter(t => !isText(t)).map(q), text = tris.filter(isText).map(q);
  // fermeture des deux pièces : on triangule l'empreinte du texte à z=2 (bords ouverts du texte) pour obtenir 2 volumes étanches
  const cap = capTriangles(text, Math.round(2 * SCALE));
  for (const c of cap) { plate.push(c); text.push([c[0],c[1],c[2], c[6],c[7],c[8], c[3],c[4],c[5]]); }
  const arr = new Int16Array((plate.length + text.length) * 9);
  let p = 0;
  for (const t of [...plate, ...text]) for (let k = 0; k < 9; k++) arr[p++] = t[k];
  const { family, label } = parseName(name);
  tags.push({ id: name, family, label, plate: plate.length, text: text.length, offset, size: [+(maxx-minx).toFixed(2), +(maxy-miny).toFixed(2)] });
  chunks.push(Buffer.from(arr.buffer)); offset += arr.byteLength;
}
const fams = [...new Set(tags.map(t => t.family))];
for (const f of fams) if (!FAMILY_ORDER.includes(f)) FAMILY_ORDER.push(f);
const families = FAMILY_ORDER.filter(f => fams.includes(f));
const natural = (a, b) => a.label.localeCompare(b.label, 'en', { numeric: true });
tags.sort((a, b) => families.indexOf(a.family) - families.indexOf(b.family) || natural(a, b));
fs.writeFileSync('public/tags.bin', Buffer.concat(chunks));
fs.writeFileSync('src/catalog.json', JSON.stringify({ scale: SCALE, families, tags }));
console.log(tags.length, 'tags,', families.length, 'familles,', (offset/1e6).toFixed(2), 'Mo');
console.log(families.join(' | '));
