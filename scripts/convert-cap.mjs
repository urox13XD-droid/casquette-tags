// Convertit le STL de casquette en maillage allégé (public/cap.bin) + carte de hauteur de la face avant (public/cap-front.bin)
// Usage: node scripts/convert-cap.mjs "/chemin/cap.stl" [triangles_cibles]
import fs from 'node:fs';
import { MeshoptSimplifier } from 'meshoptimizer';
const file = process.argv[2], TARGET = +process.argv[3] || 160000;
const b = fs.readFileSync(file), n = b.readUInt32LE(80);
// axes principaux du modèle d'origine (orientation en diagonale) → repère propre : X largeur, Y haut, Z devant (visière vers +Z)
const C = [126.9, 132.9, 110.1];
const X = [0.709, 0.705, -0.007], Y = [-0.4, 0.41, 0.82]; let Z = [-0.581, 0.579, -0.573];
const cross = (a, c) => [a[1]*c[2]-a[2]*c[1], a[2]*c[0]-a[0]*c[2], a[0]*c[1]-a[1]*c[0]];
const dot = (a, c) => a[0]*c[0]+a[1]*c[1]+a[2]*c[2];
if (dot(cross(X, Y), Z) < 0) Z = Z.map(v => -v);
const tr = (x, y, z) => { const p = [x - C[0], y - C[1], z - C[2]]; return [dot(X, p), dot(Y, p), dot(Z, p)]; };
let pos = new Float32Array(n * 9), mn = [1e9,1e9,1e9], mx = [-1e9,-1e9,-1e9];
for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const o = 84 + i*50 + 12 + k*12; const p = tr(b.readFloatLE(o), b.readFloatLE(o+4), b.readFloatLE(o+8)); for (let a = 0; a < 3; a++) { pos[i*9+k*3+a] = p[a]; mn[a] = Math.min(mn[a], p[a]); mx[a] = Math.max(mx[a], p[a]); } }
// la visière est du côté où le modèle s'étend le plus : on la tourne vers +Z
if (false) { for (let i = 0; i < pos.length; i += 3) { pos[i] = -pos[i]; pos[i+2] = -pos[i+2]; } [mn[2], mx[2]] = [-mx[2], -mn[2]]; [mn[0], mx[0]] = [-mx[0], -mn[0]]; }
const dy = -mn[1]; for (let i = 1; i < pos.length; i += 3) pos[i] += dy; mn[1] = 0; mx[1] += dy;
console.log('bbox', mn.map(v => v.toFixed(1)), mx.map(v => v.toFixed(1)));
// soudure des sommets
const map = new Map(); const verts = []; const idx = new Uint32Array(n * 3);
for (let i = 0; i < n * 3; i++) { const x = pos[i*3], y = pos[i*3+1], z = pos[i*3+2]; const k = Math.round(x*1000)+','+Math.round(y*1000)+','+Math.round(z*1000); let id = map.get(k); if (id === undefined) { id = verts.length / 3; map.set(k, id); verts.push(x, y, z); } idx[i] = id; }
const P = new Float32Array(verts);
console.log('sommets soudés', P.length / 3, 'triangles', n);
// carte de hauteur de la face avant (surfaces tournées vers +Z), pas de 0,5 mm
const STEP = 1, X0 = -95, X1 = 95, Y0 = 0, Y1 = Math.ceil(mx[1]), W = Math.round((X1 - X0) / STEP) + 1, H = Math.round((Y1 - Y0) / STEP) + 1;
const hf = new Float32Array(W * H).fill(-1e9);
for (let t = 0; t < n; t++) {
  const a = idx[t*3], c = idx[t*3+1], d = idx[t*3+2];
  const ax = P[a*3], ay = P[a*3+1], az = P[a*3+2], bx = P[c*3], by = P[c*3+1], bz = P[c*3+2], cx = P[d*3], cy = P[d*3+1], cz = P[d*3+2];
  const nz = (bx-ax)*(cy-ay) - (by-ay)*(cx-ax); // composante z de la normale (projetée), >0 : face tournée vers +Z
  if (nz <= 1e-6 || (az + bz + cz) / 3 < 20) continue;
  const minx = Math.min(ax,bx,cx), maxx = Math.max(ax,bx,cx), miny = Math.min(ay,by,cy), maxy = Math.max(ay,by,cy);
  for (let j = Math.max(0, Math.ceil((miny - Y0) / STEP)); j <= Math.min(H - 1, Math.floor((maxy - Y0) / STEP)); j++) {
    const y = Y0 + j * STEP;
    for (let i = Math.max(0, Math.ceil((minx - X0) / STEP)); i <= Math.min(W - 1, Math.floor((maxx - X0) / STEP)); i++) {
      const x = X0 + i * STEP;
      const w0 = ((bx-x)*(cy-y) - (by-y)*(cx-x)) / nz, w1 = ((cx-x)*(ay-y) - (cy-y)*(ax-x)) / nz, w2 = 1 - w0 - w1;
      if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
      const z = w0*az + w1*bz + w2*cz; if (z > hf[j*W+i]) hf[j*W+i] = z;
    }
  }
}
// simplification
await MeshoptSimplifier.ready;
const [simp, err] = MeshoptSimplifier.simplify(idx, P, 3, TARGET * 3, 0.002, ['LockBorder']);
const used = new Map(); const out = []; const oi = new Uint32Array(simp.length);
for (let i = 0; i < simp.length; i++) { const v = simp[i]; let id = used.get(v); if (id === undefined) { id = out.length / 3; used.set(v, id); out.push(P[v*3], P[v*3+1], P[v*3+2]); } oi[i] = id; }
const OP = new Float32Array(out);
console.log('simplifié:', oi.length / 3, 'triangles,', OP.length / 3, 'sommets, erreur', err);
const head = new Uint32Array([OP.length / 3, oi.length]);
fs.writeFileSync('public/cap.bin', Buffer.concat([Buffer.from(head.buffer), Buffer.from(OP.buffer), Buffer.from(oi.buffer)]));
// trous (au-delà de la silhouette) : prolongés vers l'extérieur avec une pente qui s'accentue
for (let j = 0; j < H; j++) {
  let first = -1, last = -1; for (let i = 0; i < W; i++) if (hf[j*W+i] > -1e8) { if (first < 0) first = i; last = i; }
  if (first < 0) continue;
  for (let i = first - 1, k = 1; i >= 0; i--, k++) hf[j*W+i] = hf[j*W+first] - 1.2 * k * STEP - 0.03 * k * k;
  for (let i = last + 1, k = 1; i < W; i++, k++) hf[j*W+i] = hf[j*W+last] - 1.2 * k * STEP - 0.03 * k * k;
}
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (hf[j*W+i] < -1e8) { let a = j - 1; while (a >= 0 && hf[a*W+i] < -1e8) a--; hf[j*W+i] = a >= 0 ? hf[a*W+i] : 0; }
const q = new Int16Array(W * H); for (let i = 0; i < q.length; i++) q[i] = Math.round(hf[i] * 100);
fs.writeFileSync('src/capfront.js', `// généré par scripts/convert-cap.mjs — hauteur Z (mm × 100) de la face avant de la casquette, pas de ${STEP} mm\nexport const HF = ${JSON.stringify({ step: STEP, x0: X0, y0: Y0, w: W, h: H })};\nexport const HF_DATA = '${Buffer.from(q.buffer).toString('base64')}';\n`);
console.log('écrit', fs.statSync('public/cap.bin').size, fs.statSync('src/capfront.js').size);
