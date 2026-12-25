// Tags machiniste (claps) : extrait les tags des STL « CLAP MACH … COMPLET » (grand = 22 mm de haut, petit = 15 mm),
// fabrique « 2 CAM » et « RALENTI » avec la même police, écrit public/clap.bin + src/clapcatalog.json.
// Usage: node scripts/convert-clap.mjs "/chemin/CLAP MACH GRAND COMPLET.stl"
import fs from 'node:fs';
import earcut from 'earcut';
const SCALE = 100, FONT = '/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf';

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


// ---------- lecture des tags existants ----------
const src = process.argv[2]; if (!src) { console.error('Usage: node scripts/convert-clap.mjs <clap.stl>'); process.exit(1); }
const b = fs.readFileSync(src), n = b.readUInt32LE(80);
const T = []; for (let i = 0; i < n; i++) { const o = 96 + i * 50, v = []; for (let k = 0; k < 9; k++) v.push(Math.round(b.readFloatLE(o + k * 4) * 1000) / 1000); T.push(v); }
const par = new Map(); const find = a => { while (par.get(a) !== a) { par.set(a, par.get(par.get(a))); a = par.get(a); } return a; };
const vk = (t, k) => t[k*3] + ',' + t[k*3+1] + ',' + t[k*3+2];
for (const t of T) for (let k = 0; k < 3; k++) { const a = vk(t, k); if (!par.has(a)) par.set(a, a); if (k) { const x = find(vk(t, 0)), y = find(a); if (x !== y) par.set(x, y); } }
const comps = new Map(); for (const t of T) { const r = find(vk(t, 0)); if (!comps.has(r)) comps.set(r, []); comps.get(r).push(t); }
const boxes = [...comps.values()].map(tris => { const x = tris.flatMap(t => [t[0], t[3], t[6]]), y = tris.flatMap(t => [t[1], t[4], t[7]]), z = tris.flatMap(t => [t[2], t[5], t[8]]);
  return { tris, x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y), H: Math.max(...z), z }; });
// repères : position du coin bas-gauche dans le fichier
const PLACE = { grand: { 'CAM A': [60, 144], 'CAM B': [62, 109], JOUR: [92, 146], NUIT: [149, 145], EXT: [96, 119], INT: [147, 119], SOIR: [91, 94], MUET: [137, 94] },
  petit: { 'CAM A': [395, 149], 'CAM B': [396, 127], JOUR: [416, 150], NUIT: [458, 150], EXT: [421, 129], INT: [454, 129], SOIR: [419, 105], MUET: [449, 106] } };
const tags = [], chunks = []; let offset = 0;
function push(size, name, plate, text, w, h, H) {
  const arr = new Int16Array((plate.length + text.length) * 9); let p = 0; for (const t of [...plate, ...text]) for (const v of t) arr[p++] = v;
  tags.push({ id: `${size}/${name}`, size, name, plate: plate.length, text: text.length, offset, w: +w.toFixed(2), h: +h.toFixed(2), t: +H.toFixed(2) });
  chunks.push(Buffer.from(arr.buffer)); offset += arr.byteLength;
}
const info = {};
for (const [size, list] of Object.entries(PLACE)) for (const [name, [px, py]] of Object.entries(list)) {
  const c = boxes.find(c => Math.abs(c.x0 - px) < 3 && Math.abs(c.y0 - py) < 3); if (!c) throw new Error('tag introuvable ' + size + ' ' + name);
  const count = new Map(); for (const z of c.z) if (z > 0 && z < c.H - 0.3) count.set(z, (count.get(z) || 0) + 1);
  const P = [...count].sort((a, b) => b[1] - a[1])[0][0];
  const cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2;
  const q = t => t.map((v, k) => Math.round((k % 3 === 0 ? v - cx : k % 3 === 1 ? v - cy : v) * SCALE));
  const isText = t => Math.max(t[2], t[5], t[8]) > P + 0.001;
  const plate = c.tris.filter(t => !isText(t)).map(q), text = c.tris.filter(isText).map(q);
  for (const k of capTriangles(text, Math.round(P * SCALE))) { plate.push(k); text.push([k[0],k[1],k[2], k[6],k[7],k[8], k[3],k[4],k[5]]); }
  const ys = text.flatMap(t => [t[1], t[4], t[7]]);
  info[size + name] = { w: c.x1 - c.x0, h: c.y1 - c.y0, P, H: c.H, cap: (Math.max(...ys) - Math.min(...ys)) / SCALE };
  push(size, name, plate, text, c.x1 - c.x0, c.y1 - c.y0, c.H);
}

// ---------- police TrueType (contours) ----------
const f = fs.readFileSync(FONT), tab = {};
for (let i = 0; i < f.readUInt16BE(4); i++) { const o = 12 + i * 16; tab[f.toString('ascii', o, o + 4)] = f.readUInt32BE(o + 8); }
const long = f.readInt16BE(tab.head + 50), nH = f.readUInt16BE(tab.hhea + 34);
const loca = g => (long ? f.readUInt32BE(tab.loca + g * 4) : f.readUInt16BE(tab.loca + g * 2) * 2);
function gid(ch) { const c = ch.codePointAt(0); for (let i = 0; i < f.readUInt16BE(tab.cmap + 2); i++) { const s = tab.cmap + f.readUInt32BE(tab.cmap + 8 + i * 8); if (f.readUInt16BE(s) !== 4) continue;
  const sc = f.readUInt16BE(s + 6) / 2, E = s + 14, S = E + sc * 2 + 2, D = S + sc * 2, R = D + sc * 2;
  for (let k = 0; k < sc; k++) if (c <= f.readUInt16BE(E + k * 2)) { const st = f.readUInt16BE(S + k * 2); if (c < st) break; const ro = f.readUInt16BE(R + k * 2), d = f.readInt16BE(D + k * 2);
    return ro ? (f.readUInt16BE(R + k * 2 + ro + (c - st) * 2) + d) & 0xFFFF : (c + d) & 0xFFFF; } } throw new Error('glyphe absent ' + ch); }
function glyph(ch) {
  const g = gid(ch), adv = f.readUInt16BE(tab.hmtx + Math.min(g, nH - 1) * 4), a = tab.glyf + loca(g);
  if (ch === ' ') return { adv, loops: [] };
  const nc = f.readInt16BE(a); if (nc < 0) throw new Error('glyphe composé ' + ch);
  const ends = []; for (let i = 0; i < nc; i++) ends.push(f.readUInt16BE(a + 10 + i * 2));
  const np = ends[nc - 1] + 1; let p = a + 10 + nc * 2; p += 2 + f.readUInt16BE(p);
  const fl = []; while (fl.length < np) { const x = f[p++]; fl.push(x); if (x & 8) for (let r = f[p++]; r > 0; r--) fl.push(x); }
  const coord = (short, same) => { let v = 0; return fl.map(x => { if (x & short) { const d = f[p++]; v += x & same ? d : -d; } else if (!(x & same)) { v += f.readInt16BE(p); p += 2; } return v; }); };
  const xs = coord(2, 16), ys = coord(4, 32), loops = []; let s = 0;
  for (const e of ends) {
    let P = []; for (let i = s; i <= e; i++) P.push({ x: xs[i], y: ys[i], on: fl[i] & 1 }); s = e + 1;
    const full = []; P.forEach((c, i) => { const d = P[(i + 1) % P.length]; full.push(c); if (!c.on && !d.on) full.push({ x: (c.x + d.x) / 2, y: (c.y + d.y) / 2, on: 1 }); });
    const k0 = full.findIndex(c => c.on); P = [...full.slice(k0), ...full.slice(0, k0)];
    const out = []; for (let i = 0; i < P.length; i++) { const c = P[i]; if (c.on) out.push([c.x, c.y]); else { const a0 = P[i - 1], a1 = P[(i + 1) % P.length];
      for (let t = 1; t < 6; t++) { const u = t / 6; out.push([(1-u)*(1-u)*a0.x + 2*u*(1-u)*c.x + u*u*a1.x, (1-u)*(1-u)*a0.y + 2*u*(1-u)*c.y + u*u*a1.y]); } } }
    loops.push(out);
  }
  return { adv, loops };
}
// ---------- fabrication d'un tag : plaque arrondie + texte en relief ----------
const area = l => l.reduce((s, a, i) => { const c = l[(i + 1) % l.length]; return s + a[0] * c[1] - c[0] * a[1]; }, 0) / 2;
const inside = (pt, l) => { let c = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if ((l[i][1] > pt[1]) !== (l[j][1] > pt[1]) && pt[0] < (l[j][0] - l[i][0]) * (pt[1] - l[i][1]) / (l[j][1] - l[i][1]) + l[i][0]) c = !c; return c; };
function prism(loops, z0, z1) { // boucles en 1/100 mm ; extérieurs CCW, trous CW après orientation
  const out = [], inf = loops.map(l => ({ l, d: loops.filter(o => o !== l && Math.abs(area(o)) > Math.abs(area(l)) && inside(l[0], o)).length }));
  for (const x of inf) x.l = (area(x.l) > 0) === (x.d % 2 === 0) ? x.l : [...x.l].reverse();
  for (const x of inf) { for (let i = 0; i < x.l.length; i++) { const a = x.l[i], c = x.l[(i + 1) % x.l.length]; out.push([a[0],a[1],z0, c[0],c[1],z0, c[0],c[1],z1], [a[0],a[1],z0, c[0],c[1],z1, a[0],a[1],z1]); }
    if (x.d % 2) continue; const holes = inf.filter(h => h.d === x.d + 1 && inside(h.l[0], x.l)), pts = [...x.l], hi = []; for (const h of holes) { hi.push(pts.length); pts.push(...h.l); }
    const tri = earcut(pts.flat(), hi, 2);
    for (let k = 0; k < tri.length; k += 3) { let [a, c, d] = [pts[tri[k]], pts[tri[k+1]], pts[tri[k+2]]]; if (area([a, c, d]) < 0) [c, d] = [d, c]; out.push([a[0],a[1],z1, c[0],c[1],z1, d[0],d[1],z1], [a[0],a[1],z0, d[0],d[1],z0, c[0],c[1],z0]); } }
  return out;
}
function rounded(w, h, r) { const l = []; for (const [sx, sy, a0] of [[1, -1, -90], [1, 1, 0], [-1, 1, 90], [-1, -1, 180]]) for (let i = 0; i <= 8; i++) { const a = (a0 + i * 90 / 8) * Math.PI / 180; l.push([Math.round((sx * (w / 2 - r) + r * Math.cos(a)) * SCALE), Math.round((sy * (h / 2 - r) + r * Math.sin(a)) * SCALE)]); } return l; }
function make(size, name, text, w) {
  const ref = info[size + 'MUET'], h = ref.h, cap = ref.cap;
  const gs = [...text].map(glyph); let x = 0; const loops = [];
  for (const g of gs) { for (const l of g.loops) loops.push(l.map(p => [p[0] + x, p[1]])); x += g.adv; }
  const pts = loops.flat(), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const sy = cap / (y1 - y0), sx = Math.min(sy, (w - h * 0.22) / (x1 - x0));
  const q = loops.map(l => l.map(p => [Math.round((p[0] - (x0 + x1) / 2) * sx * SCALE), Math.round((p[1] - (y0 + y1) / 2) * sy * SCALE)]).filter((p, i, a) => { const o = a[(i + a.length - 1) % a.length]; return p[0] !== o[0] || p[1] !== o[1]; }));
  const P = Math.round(ref.P * SCALE), H = Math.round(ref.H * SCALE);
  push(size, name, prism([rounded(w, h, h * 0.18)], 0, P), prism(q, P, H), w, h, ref.H);
}
// SOIR et MUET : même plaque et même hauteur de lettres que JOUR / NUIT (le texte d'origine est agrandi)
for (const size of ['grand', 'petit']) for (const name of ['SOIR', 'MUET']) {
  const jour = info[size + 'JOUR'], me = info[size + name], k = jour.cap / me.cap;
  const i = tags.findIndex(t => t.id === `${size}/${name}`), old = tags[i];
  const src = new Int16Array(chunks[i].buffer, chunks[i].byteOffset + old.plate * 18, old.text * 9);
  const text = []; for (let v = 0; v < src.length; v += 9) text.push(Array.from(src.subarray(v, v + 9), (c, n) => (n % 3 === 2 ? c : Math.round(c * k))));
  const plate = prism([rounded(jour.w, jour.h, jour.h * 0.18)], 0, Math.round(jour.P * SCALE));
  const arr = new Int16Array((plate.length + text.length) * 9); let q = 0; for (const t of [...plate, ...text]) for (const c of t) arr[q++] = c;
  chunks[i] = Buffer.from(arr.buffer); tags[i] = { ...old, plate: plate.length, text: text.length, w: +jour.w.toFixed(2) };
}
{ let o = 0; tags.forEach((t, i) => { t.offset = o; o += chunks[i].byteLength; }); offset = o; }
for (const size of ['grand', 'petit']) { make(size, '2 CAM', '2 CAM', info[size + 'EXT'].w); make(size, 'RALENTI', 'RALENTI', info[size + 'JOUR'].w); }
fs.writeFileSync('public/clap.bin', Buffer.concat(chunks));
fs.writeFileSync('src/clapcatalog.json', JSON.stringify({ scale: SCALE, tags }));
for (const t of tags) console.log(t.id.padEnd(14), t.w, 'x', t.h, 'x', t.t, 'tris', t.plate, t.text);
