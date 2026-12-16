// Casquette = modèle 3D fourni par le client (cool+cat.stl, allégé par scripts/convert-cap.mjs → public/cap.bin).
// Unités = mm, +Y = haut, +Z = devant (visière). La zone velcro et les tags suivent la face avant du modèle
// grâce à une carte de hauteur (src/capfront.js).
import * as THREE from 'three';
import { HF, HF_DATA } from './capfront.js';

export const CAP_COLORS = [
  { id: 'kaki',  name: 'Beige / kaki', hex: '#b9a67b', mesh: '#b9a67b', velcro: '#a89669', lining: '#8d7c58' },
  { id: 'camo',  name: 'Camouflage',   hex: '#ffffff', mesh: '#121212', velcro: '#121212', lining: '#2c3320', camo: true, sw: 'linear-gradient(135deg,#4b5a34 0 35%,#1f1d18 35% 60%,#7c7f52 60%)' },
  { id: 'noir',  name: 'Noir',         hex: '#1b1c1f', mesh: '#1b1c1f', velcro: '#17181a', lining: '#0e0e10' },
  { id: 'olive', name: 'Vert olive',   hex: '#4a4d38', mesh: '#4a4d38', velcro: '#40432f', lining: '#33362a' },
];

export const PATCH = { w: 95, h: 60, cols: 4, rows: 4, off: 6, cy: 66 }; // cy : hauteur (mm) du centre de la zone velcro

// ---------- surface de la face avant (carte de hauteur 1 mm) ----------
const hfRaw = (() => { const b = Uint8Array.from(atob(HF_DATA), c => c.charCodeAt(0)); return new Int16Array(b.buffer); })();
function zAt(x, y) { // z (mm) de la surface, interpolation bilinéaire
  const fx = (x - HF.x0) / HF.step, fy = (y - HF.y0) / HF.step;
  const i = Math.max(0, Math.min(HF.w - 2, Math.floor(fx))), j = Math.max(0, Math.min(HF.h - 2, Math.floor(fy)));
  const tx = Math.min(1, Math.max(0, fx - i)), ty = Math.min(1, Math.max(0, fy - j));
  const g = (a, b) => hfRaw[b * HF.w + a] / 100;
  return (g(i, j) * (1 - tx) + g(i + 1, j) * tx) * (1 - ty) + (g(i, j + 1) * (1 - tx) + g(i + 1, j + 1) * tx) * ty;
}
const zs = (x, y) => (zAt(x, y) + zAt(x - 1.5, y) + zAt(x + 1.5, y) + zAt(x, y - 1.5) + zAt(x, y + 1.5)) / 5;

// v (mm, arc le long du méridien central) → y ; u (mm, arc horizontal) → x, à la hauteur y
const yTab = (() => { const up = [[0, PATCH.cy]], dn = [[0, PATCH.cy]]; let y = PATCH.cy, a = 0;
  for (let k = 0; k < 400; k++) { const y2 = y + 0.25; a += Math.hypot(0.25, zs(0, y2) - zs(0, y)); y = y2; up.push([a, y]); }
  y = PATCH.cy; a = 0; for (let k = 0; k < 400; k++) { const y2 = y - 0.25; a += Math.hypot(0.25, zs(0, y2) - zs(0, y)); y = y2; dn.push([a, y]); }
  return { up, dn }; })();
function yAt(v) { const t = v >= 0 ? yTab.up : yTab.dn, a = Math.abs(v); for (let i = 1; i < t.length; i++) if (t[i][0] >= a) { const f = (a - t[i-1][0]) / (t[i][0] - t[i-1][0] || 1); return t[i-1][1] + (t[i][1] - t[i-1][1]) * f; } return t[t.length - 1][1]; }
const xCache = new Map();
function xAt(u, y) {
  const key = y.toFixed(2); let tab = xCache.get(key);
  if (!tab) { tab = [[0, 0]]; let x = 0, a = 0; for (let k = 0; k < 500; k++) { const x2 = x + 0.2; a += Math.hypot(0.2, zs(x2, y) - zs(x, y)); x = x2; tab.push([a, x]); } xCache.set(key, tab); }
  const au = Math.abs(u); for (let i = 1; i < tab.length; i++) if (tab[i][0] >= au) { const f = (au - tab[i-1][0]) / (tab[i][0] - tab[i-1][0] || 1); return Math.sign(u) * (tab[i-1][1] + (tab[i][1] - tab[i-1][1]) * f); }
  return Math.sign(u) * tab[tab.length - 1][1];
}
export function surfaceAt(u, v, lift = 0) {
  const y = yAt(v), x = xAt(u, y), z = zs(x, y), e = 1;
  const ex = new THREE.Vector3(2 * e, 0, zs(x + e, y) - zs(x - e, y)).normalize();
  const eyr = new THREE.Vector3(0, 2 * e, zs(x, y + e) - zs(x, y - e)).normalize();
  const ez = new THREE.Vector3().crossVectors(ex, eyr).normalize();
  // les tags sont des plaques rigides : « haut » = verticale du monde projetée sur le plan tangent (pas de vrillage)
  const up = new THREE.Vector3(0, 1, 0); const ey = up.addScaledVector(ez, -up.dot(ez)).normalize();
  const exr = new THREE.Vector3().crossVectors(ey, ez).normalize();
  ex.copy(exr);
  return { pos: new THREE.Vector3(x, y, z).addScaledVector(ez, lift), ex, ey, ez };
}

// ---------- textures procédurales ----------
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
// Tissu sergé (twill) : fils chaîne/trame 2/2, profil arrondi par fil, légère irrégularité. Renvoie [hauteur, albedo]
const THREAD = 6; // px par fil (tuile 96 px = 16 fils)
function weaveCanvas(kind) {
  const N = 96, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), im = g.createImageData(N, N);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const th = []; for (let i = 0; i < 16 * 16; i++) th.push(0.85 + rnd() * 0.3); // épaisseur/teinte propre à chaque croisement
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const tx = Math.floor(x / THREAD), ty = Math.floor(y / THREAD), fx = (x % THREAD + 0.5) / THREAD, fy = (y % THREAD + 0.5) / THREAD;
    const warpOver = ((tx - ty) % 4 + 4) % 4 < 2;                       // sergé 2/2 : diagonale
    const across = warpOver ? Math.sin(fx * Math.PI) : Math.sin(fy * Math.PI); // bombé du fil
    const along = warpOver ? 0.75 + 0.25 * Math.sin(fy * Math.PI) : 0.75 + 0.25 * Math.sin(fx * Math.PI);
    let h = Math.pow(across, 0.7) * along * th[ty * 16 + tx];
    h = Math.min(1, h + (rnd() - 0.5) * 0.08);
    const v = kind === 'bump' ? h * 255 : (222 + h * 33);
    const k = (y * N + x) * 4; im.data[k] = im.data[k+1] = im.data[k+2] = v; im.data[k+3] = 255;
  }
  g.putImageData(im, 0, 0); return c;
}
function weaveTex(kind, srgb) { const t = new THREE.CanvasTexture(weaveCanvas(kind)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }
function fuzzBump() { // velcro côté crochets/boucles : bruit fin
  return canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) { const v = 90 + Math.random() * 150; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } }, false);
}
function camoBase(g, w, h) { // camouflage « woodland » : taches organiques lissées
  g.fillStyle = '#66773e'; g.fillRect(0, 0, w, h);
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const blob = (x, y, r) => {
    const n = 9, pts = [];
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, rr = r * (0.6 + rnd() * 0.7); pts.push([x + Math.cos(a) * rr * 1.7, y + Math.sin(a) * rr * 0.75]); }
    g.beginPath(); const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; let st = m(pts[n - 1], pts[0]); g.moveTo(st[0], st[1]);
    for (let k = 0; k < n; k++) { const c = pts[k], e = m(pts[k], pts[(k + 1) % n]); g.quadraticCurveTo(c[0], c[1], e[0], e[1]); }
    g.closePath(); g.fill();
  };
  const layers = [['#2f3d1c', 22, 46], ['#a09d5e', 16, 34], ['#5b4326', 14, 30], ['#14140e', 12, 26]];
  for (const [col, n, r] of layers) { g.fillStyle = col; for (let i = 0; i < n; i++) { const x = rnd() * w, y = rnd() * h; for (const dx of [-w, 0, w]) blob(x + dx, y, r * (0.7 + rnd() * 0.6)); } }
}
function camoTex() { // 2048 × 1024 px pour 190 × 95 mm : bords nets, armure sergé incrustée
  return canvasTex(2048, 1024, (g, w, h) => {
    g.save(); g.scale(2, 2); camoBase(g, 1024, 512); g.restore();
    const wv = weaveCanvas('albedo'); const pat = g.createPattern(wv, 'repeat'); const sc = 13 / THREAD; // fil ≈ 1,2 mm
    g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.4; g.scale(sc, sc); g.fillStyle = pat; g.fillRect(0, 0, w / sc, h / sc); g.restore();
  });
}

function meshAlpha() { // filet de casquette trucker : mailles losange, fils épais
  const t = canvasTex(32, 32, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 8;
    for (const [x0, y0, x1, y1] of [[0,0,32,32],[-32,0,0,32],[32,0,64,32],[0,-32,32,0],[0,32,32,64],[0,0,32,-32],[0,32,32,0]]) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
    g.beginPath(); g.moveTo(32,0); g.lineTo(0,32); g.stroke(); }, false);
  t.repeat.set(1, 1); return t;
}
function roundedAlpha() { // zone velcro : rectangle aux coins arrondis
  return canvasTex(256, 168, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; const r = 20; g.beginPath(); g.roundRect(2, 2, w - 4, h - 4, r); g.fill(); }, false);
}
const SEAM = 0.93, CZ = -45, ZS = 86 / 105; // couture de la face avant (angle autour de l'axe vertical), centre de la calotte

export function buildCap() {
  const root = new THREE.Group();
  const bump = weaveTex('bump', false); bump.repeat.set(190 / 19, 95 / 19);
  const weave = weaveTex('albedo', true); weave.repeat.set(190 / 19, 95 / 19);
  const camo = camoTex();
  const body = new THREE.MeshPhysicalMaterial({ roughness: 0.82, sheen: 0.6, sheenRoughness: 0.4, sheenColor: new THREE.Color('#ffffff'), bumpMap: bump, bumpScale: 1.6 });
  const fuzz = fuzzBump(); fuzz.repeat.set(40, 24);
  const velcro = new THREE.MeshStandardMaterial({ color: '#808080', roughness: 1, bumpMap: fuzz, bumpScale: 2.6, alphaMap: roundedAlpha(), alphaTest: 0.5 });
  const U = { tMesh: { value: meshAlpha() }, uMeshColor: { value: new THREE.Color('#121212') }, uBtn: { value: new THREE.Vector3(0, 125, -45) }, uBand: { value: 0 } };
  body.side = THREE.DoubleSide;
  body.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aIn; varying float vIn; varying vec3 vObj; varying vec2 vMUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIn = aIn; vObj = position; vMUv = uv * vec2(54.0, 33.0);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying float vIn; varying vec3 vObj; varying vec2 vMUv; uniform sampler2D tMesh; uniform vec3 uMeshColor; uniform vec3 uBtn; uniform float uBand;
float capTheta() { return abs(atan(vObj.x - uBtn.x, vObj.z - uBtn.z)); } // angle autour du bouton : les coutures partent toutes du bouton
float seamAt(float y) { return clamp(0.97 + 0.0045 * (y - 6.0), 0.97, 1.55); } // couture rectiligne : du bas du panneau jusqu'au milieu du bouton, de chaque côté
float capMesh() {
  float m = step(seamAt(vObj.y), capTheta());
  m *= 1.0 - step(vObj.y, uBand);
  m *= 1.0 - step(abs(vObj.x), 27.0) * step(vObj.z, -147.0) * step(vObj.y, 52.0);        // languette arrière pleine
  m *= 1.0 - step(length(vObj.xz - uBtn.xz), 9.0) * step(uBtn.y - 12.0, vObj.y);         // bouton
  return m;
}`).replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.sheenColor *= (1.0 - isM); material.roughness = mix(material.roughness, 1.0, isM);')
      .replace('#include <map_fragment>', `#include <map_fragment>
float isM = capMesh();
if (isM > 0.5) { // filet trucker : mailles en quinconce, rangées horizontales
  float row = floor(vMUv.y); vec2 q = vec2(fract(vMUv.x + 0.5 * mod(row, 2.0)) - 0.5, fract(vMUv.y) - 0.5);
  float hole = 1.0 - (q.x * q.x / 0.13 + q.y * q.y / 0.11); // ellipse plus large que haute
  if (hole > 0.0 && fwidth(vMUv.y) < 0.35) discard; }
diffuseColor.rgb = mix(diffuseColor.rgb, uMeshColor, isM);
float sd = abs(capTheta() - (seamAt(vObj.y) - 0.03));
diffuseColor.rgb *= 1.0 - 0.35 * (1.0 - isM) * step(uBand, vObj.y) * step(uBtn.z + 8.0, vObj.z) * (1.0 - smoothstep(0.0, 0.8, abs(vObj.x - uBtn.x))); // couture centrale
diffuseColor.rgb *= 1.0 - 0.32 * (1.0 - isM) * (1.0 - smoothstep(0.0, 0.006, sd)) * step(seamAt(vObj.y) - 0.2, capTheta());`);
  };
  let bodyMesh = null, band = null, cur = CAP_COLORS[0];
  const bandMat = new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide, map: weave, bumpMap: bump, bumpScale: 1.2 });

  // modèle : chargement + UV planaires (par triangle, selon l'axe dominant de la normale) pour le camouflage et le grain du tissu
  const ready = fetch('/cap.bin').then(r => r.arrayBuffer()).then(buf => {
    const [nv, ni] = new Uint32Array(buf, 0, 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, 8, nv * 3), 3));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf, 8 + nv * 12, ni), 1));
    g.computeVertexNormals();
    const ng = g.toNonIndexed(); const P = ng.attributes.position.array, uv = new Float32Array((P.length / 3) * 2);
    for (let t = 0; t < P.length; t += 9) {
      const nx = (P[t+4]-P[t+1])*(P[t+8]-P[t+2]) - (P[t+5]-P[t+2])*(P[t+7]-P[t+1]);
      const ny = (P[t+5]-P[t+2])*(P[t+6]-P[t]) - (P[t+3]-P[t])*(P[t+8]-P[t+2]);
      const nz = (P[t+3]-P[t])*(P[t+7]-P[t+1]) - (P[t+4]-P[t+1])*(P[t+6]-P[t]);
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
      for (let k = 0; k < 3; k++) { const x = P[t+k*3], y = P[t+k*3+1], z = P[t+k*3+2];
        const [a, b] = az >= ax && az >= ay ? [x, y] : ax >= ay ? [z, y] : [x, z]; uv[(t/3+k)*2] = a / 190; uv[(t/3+k)*2+1] = b / 95; }
    }
    ng.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    // surfaces « intérieures » (bandeau, doublure) : plus proches de l'axe que la coque extérieure à la même hauteur et au même angle
    const NA = 720, maxR = new Float32Array(NA * 140), bxy = [0, 0];
    let by = -1e9; for (let t = 0; t < P.length; t += 3) if (P[t+1] > by) by = P[t+1];
    // le bouton = le plus petit amas de points hauts (la crête du panneau avant est plus étalée)
    const top = []; for (let t = 0; t < P.length; t += 3) if (P[t+1] > by - 1.5) top.push([P[t], P[t+2]]); top.sort((a, b) => a[1] - b[1]);
    const cl = [[top[0]]]; for (let k = 1; k < top.length; k++) { if (top[k][1] - top[k-1][1] > 8) cl.push([]); cl[cl.length - 1].push(top[k]); }
    cl.sort((a, b) => (a[a.length-1][1] - a[0][1]) - (b[b.length-1][1] - b[0][1]));
    let bx = 0, bz = 0, bn = 0; for (const q of cl[0]) { bx += q[0]; bz += q[1]; bn++; }
    U.uBtn.value.set(bx / bn, by, bz / bn); bxy[0] = bx / bn; bxy[1] = bz / bn;
    { const bin = (x, y, z) => { const a = Math.atan2(x - bxy[0], z - bxy[1]); return [Math.min(NA - 1, Math.floor((a + Math.PI) / (2 * Math.PI) * NA)), Math.max(0, Math.min(139, Math.floor(y)))]; };
      for (let t = 0; t < P.length; t += 3) { const [ia, iy] = bin(P[t], P[t+1], P[t+2]); const r = Math.hypot(P[t] - bxy[0], P[t+2] - bxy[1]); if (r > maxR[ia * 140 + iy]) maxR[ia * 140 + iy] = r; }
      const aIn = new Float32Array(P.length / 3);
      for (let t = 0; t < P.length; t += 9) { let inn = 0; for (let k = 0; k < 3; k++) { const x = P[t+k*3], y = P[t+k*3+1], z = P[t+k*3+2]; const [ia, iy] = bin(x, y, z); let mx = 0; for (let d = -1; d <= 1; d++) mx = Math.max(mx, maxR[((ia + d + NA) % NA) * 140 + iy]); if (Math.hypot(x - bxy[0], z - bxy[1]) < mx - 2.5) inn += 1; } const f = inn >= 2 ? 1 : 0; aIn[t/3] = aIn[t/3+1] = aIn[t/3+2] = f; }
      ng.setAttribute('aIn', new THREE.BufferAttribute(aIn, 1));
      // bandeau intérieur en tissu, opaque, qui suit le profil de la coque (sauf à l'avant où le coton est déjà plein)
      const YR = [1, 5, 9, 13, 17, 21, 25, 29], pos2 = [], uv2 = [], idx2 = [], keep = [];
      for (let i = 0; i < NA; i++) { const a = -Math.PI + (i + 0.5) / NA * 2 * Math.PI; if (Math.abs(a) < 1.15) { keep.push(-1); continue; }
        let r = 1e9; for (let d = -12; d <= 12; d++) for (let y = 4; y <= 29; y += 5) { const m = maxR[((i + d + NA) % NA) * 140 + y]; if (m > 20) r = Math.min(r, m); }
        r -= 4.5; keep.push(pos2.length / 3 / YR.length);
        for (const y of YR) { pos2.push(bxy[0] + r * Math.sin(a), y, bxy[1] + r * Math.cos(a)); uv2.push(a * r / 190, y / 95); } }
      for (let i = 0; i < NA - 1; i++) if (keep[i] >= 0 && keep[i + 1] >= 0) for (let j = 0; j < YR.length - 1; j++) { const a0 = keep[i] * YR.length + j, a1 = keep[i + 1] * YR.length + j; idx2.push(a0, a1, a0 + 1, a1, a1 + 1, a0 + 1); }
      const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(pos2, 3)); g2.setAttribute('uv', new THREE.Float32BufferAttribute(uv2, 2)); g2.setIndex(idx2); g2.computeVertexNormals();
      band = new THREE.Mesh(g2, bandMat); band.receiveShadow = true; root.add(band); } console.log('bouton', bx / bn, by, bz / bn);
    bodyMesh = new THREE.Mesh(ng, body); bodyMesh.castShadow = true; bodyMesh.receiveShadow = true; root.add(bodyMesh);
  });

  // --- zone velcro (95 × 60 mm) : surface qui épouse la face avant
  const patch = (() => {
    const cx = 48, cy = 32, p = [], uv = [], ix = [];
    for (let j = 0; j <= cy; j++) for (let i = 0; i <= cx; i++) {
      const u = PATCH.off - PATCH.w / 2 + (i / cx) * PATCH.w, v = -PATCH.h / 2 + (j / cy) * PATCH.h;
      const s = surfaceAt(u, v, 0.5); p.push(s.pos.x, s.pos.y, s.pos.z); uv.push(i / cx, j / cy);
    }
    for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) { const a = j * (cx + 1) + i, b = a + 1, c = a + cx + 1, d = c + 1; ix.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
    const m = new THREE.Mesh(g, velcro); m.receiveShadow = true; return m; })();
  root.add(patch);

  function setColor(def) {
    cur = def; body.color.set(def.hex); body.map = def.camo ? camo : weave; body.needsUpdate = true; bandMat.color.set(def.camo ? def.lining : def.hex);
    velcro.color.set(def.velcro); U.uMeshColor.value.set(def.mesh);
  }
  setColor(cur);
  return { root, setColor, patch, ready };
}
