// Casquette baseball procédurale (unités = mm, +Z = devant, +Y = haut). Aucun modèle externe → aucun souci de licence.
import * as THREE from 'three';

export const CAP_COLORS = [
  { id: 'noir',   name: 'Noir',        hex: '#1b1c1f', lining: '#0e0e10' },
  { id: 'marine', name: 'Bleu marine', hex: '#1f3358', lining: '#14203a' },
  { id: 'sable',  name: 'Sable',       hex: '#c9b48a', lining: '#a99468' },
];

export const PATCH = { w: 95, h: 60, cols: 4, rows: 4 };

const A = 92, B = 100, H = 96, N = 2.6;   // demi-largeur, demi-profondeur, hauteur, exposant superellipse
const PHI0 = 0.52;                        // élévation du centre de la zone velcro
const sgnp = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);

export function crownPoint(theta, phi) {
  const s = Math.sin(theta), c = Math.cos(theta);
  const k = Math.pow(Math.cos(phi), 0.95);
  return new THREE.Vector3(A * sgnp(s, 2 / N) * k, H * Math.sin(phi), B * sgnp(c, 2 / N) * k);
}

// ---------- surface paramétrée en mm sur la face avant (pour poser le velcro et les tags) ----------
const phiTable = (() => { // longueur d'arc sur le méridien avant, depuis PHI0
  const pts = []; let arc = 0, prev = crownPoint(0, PHI0);
  for (let i = 1; i <= 400; i++) { const p = crownPoint(0, PHI0 + (i / 400) * 0.9); arc += p.distanceTo(prev); pts.push([arc, PHI0 + (i / 400) * 0.9]); prev = p; }
  const neg = []; arc = 0; prev = crownPoint(0, PHI0);
  for (let i = 1; i <= 400; i++) { const p = crownPoint(0, PHI0 - (i / 400) * 0.5); arc -= p.distanceTo(prev); neg.push([arc, PHI0 - (i / 400) * 0.5]); prev = p; }
  return { pos: pts, neg };
})();
function phiAt(v) {
  if (v === 0) return PHI0;
  const t = v > 0 ? phiTable.pos : phiTable.neg;
  for (let i = 0; i < t.length; i++) if (Math.abs(t[i][0]) >= Math.abs(v)) {
    const a = i ? t[i - 1] : [0, PHI0], b = t[i]; const f = (Math.abs(v) - Math.abs(a[0])) / (Math.abs(b[0]) - Math.abs(a[0]) || 1);
    return a[1] + (b[1] - a[1]) * f;
  }
  return t[t.length - 1][1];
}
const thetaCache = new Map();
function thetaAt(u, phi) { // angle pour une distance horizontale u (mm) à l'élévation phi
  const key = phi.toFixed(4);
  let tab = thetaCache.get(key);
  if (!tab) {
    tab = [[0, 0]]; let arc = 0, prev = crownPoint(0, phi);
    for (let i = 1; i <= 600; i++) { const th = (i / 600) * 1.3; const p = crownPoint(th, phi); arc += p.distanceTo(prev); tab.push([arc, th]); prev = p; }
    thetaCache.set(key, tab);
  }
  const au = Math.abs(u);
  for (let i = 1; i < tab.length; i++) if (tab[i][0] >= au) {
    const a = tab[i - 1], b = tab[i]; const th = a[1] + (b[1] - a[1]) * ((au - a[0]) / (b[0] - a[0] || 1));
    return Math.sign(u) * th;
  }
  return Math.sign(u) * tab[tab.length - 1][1];
}
const seamDepth = (theta, phi) => {
  const seg = Math.PI / 3; let d = Math.abs(((theta % seg) + seg) % seg); d = Math.min(d, seg - d);
  return 0.9 * Math.exp(-Math.pow((d * A * Math.cos(phi)) / 1.1, 2)) * (phi < 1.48 ? 1 : 0);
};
function radialGroove(theta, phi) { return seamDepth(theta, phi); }

export function surfaceAt(u, v, lift = 0) {
  const phi = phiAt(v), th = thetaAt(u, phi);
  const e = 1e-3, P = (t, p) => crownPoint(t, p);
  const p0 = P(th, phi);
  const ex = P(th + e, phi).sub(P(th - e, phi)).normalize();
  const ey = P(th, phi + e).sub(P(th, phi - e)).normalize();
  const ez = new THREE.Vector3().crossVectors(ex, ey).normalize();
  const ey2 = new THREE.Vector3().crossVectors(ez, ex).normalize();
  return { pos: p0.addScaledVector(ez, lift), ex, ey: ey2, ez };
}

// ---------- textures procédurales ----------
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
function twillBump() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (let y = -h; y < h * 2; y += 8) { g.strokeStyle = '#d0d0d0'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + w); g.stroke(); }
    for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${Math.random() > .5 ? 255 : 0},${Math.random() > .5 ? 255 : 0},0,0.05)`; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
  }, false);
}
function crownStitchTex() { // couture apparente de part et d'autre de chaque jonction de panneaux
  return canvasTex(2048, 512, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(0,0,0,0.30)'; g.lineWidth = 2; g.setLineDash([9, 7]);
    for (let k = 0; k < 6; k++) for (const off of [-0.011, 0.011]) {
      const x = ((k / 6 + off) % 1 + 1) % 1 * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
    }
  });
}
function brimStitchTex() {
  return canvasTex(2048, 256, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 2; g.setLineDash([9, 7]);
    for (const v of [0.9, 0.935, 0.97]) { g.beginPath(); g.moveTo(0, v * h); g.lineTo(w, v * h); g.stroke(); }
  });
}

export function buildCap() {
  const root = new THREE.Group();
  const bump = twillBump(); bump.repeat.set(70, 28);
  const crownTex = crownStitchTex(), brimTex = brimStitchTex();
  const mats = {
    crown: new THREE.MeshPhysicalMaterial({ roughness: 0.92, sheen: 1, sheenRoughness: 0.6, bumpMap: bump, bumpScale: 0.9, map: crownTex, side: THREE.FrontSide }),
    lining: new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.BackSide }),
    brim: new THREE.MeshPhysicalMaterial({ roughness: 0.8, sheen: 0.6, sheenRoughness: 0.6, map: brimTex, side: THREE.FrontSide }),
    under: new THREE.MeshStandardMaterial({ roughness: 0.9 }),
    edge: new THREE.MeshStandardMaterial({ roughness: 0.8 }),
    band: new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide }),
    metal: new THREE.MeshStandardMaterial({ color: '#2a2a2c', roughness: 0.4, metalness: 0.8 }),
    velcro: new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: 1, bumpMap: bump, bumpScale: 1.4 }),
  };

  // --- calotte
  const SEG_T = 192, SEG_P = 64;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= SEG_P; j++) {
    const phi = (j / SEG_P) * (Math.PI / 2 - 0.0001);
    for (let i = 0; i <= SEG_T; i++) {
      const th = (i / SEG_T) * Math.PI * 2 - Math.PI; // -π..π, avant en θ=0
      const p = crownPoint(th, phi);
      const g = radialGroove(th, phi);
      const n = new THREE.Vector3(p.x / (A * A), 0, p.z / (B * B)).normalize();
      p.addScaledVector(n, -g);
      pos.push(p.x, p.y, p.z); uv.push(th / (Math.PI * 2), j / SEG_P);
    }
  }
  for (let j = 0; j < SEG_P; j++) for (let i = 0; i < SEG_T; i++) {
    const a = j * (SEG_T + 1) + i, b = a + 1, c = a + SEG_T + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  // la couture centrale à θ=0 : décalage UV de 0.5 → u=0.5 ; les coutures tombent aux multiples de 1/6 + 0.5 (=0.5 ≡ 3/6)
  const crown = new THREE.Mesh(geo, mats.crown); crown.castShadow = true; crown.receiveShadow = true; root.add(crown);
  const crownIn = new THREE.Mesh(geo, mats.lining); root.add(crownIn);

  // --- bandeau intérieur
  { const p2 = [], i2 = []; const S = 128;
    for (let i = 0; i <= S; i++) { const th = (i / S) * Math.PI * 2 - Math.PI; const t = crownPoint(th, 0); const b = crownPoint(th, 0);
      p2.push(t.x * 0.985, 0, t.z * 0.985, b.x * 0.985, -9, b.z * 0.985); }
    for (let i = 0; i < S; i++) { const a = i * 2; i2.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3)); g2.setIndex(i2); g2.computeVertexNormals();
    root.add(new THREE.Mesh(g2, mats.band)); }

  // --- bouton + œillets
  const btn = new THREE.Mesh(new THREE.SphereGeometry(6.5, 24, 16), mats.crown); btn.scale.set(1, 0.55, 1); btn.position.set(0, H - 0.5, 0); btn.castShadow = true; root.add(btn);
  for (let k = 0; k < 6; k++) {
    const th = Math.PI / 6 + k * Math.PI / 3, phi = 1.12;
    const p = crownPoint(th, phi); const n = new THREE.Vector3(p.x / (A * A), (p.y) / (H * H), p.z / (B * B)).normalize();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.7, 8, 20), mats.metal);
    ring.position.copy(p).addScaledVector(n, 0.3); ring.lookAt(p.clone().add(n)); root.add(ring);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(1.9, 16), new THREE.MeshBasicMaterial({ color: '#000' }));
    hole.position.copy(p).addScaledVector(n, 0.15); hole.lookAt(p.clone().add(n)); root.add(hole);
  }

  // --- visière
  { const SW = 96, SD = 24, thick = 2.2; const top = [], uvs = [], ix = [], ixr = [], bot = [];
    const dOf = th => 14 + 66 * Math.pow(Math.max(Math.cos(th * 1.0), 0), 0.9);
    const base = [];
    for (let i = 0; i <= SW; i++) {
      const th = -1.45 + (i / SW) * 2.9; const p = crownPoint(th, 0);
      const n = new THREE.Vector3(p.x / (A * A), 0, p.z / (B * B)).normalize();
      base.push({ p, n, d: dOf(th), th });
    }
    for (let i = 0; i <= SW; i++) for (let j = 0; j <= SD; j++) {
      const { p, n, d } = base[i]; const t = j / SD, r = t * d;
      const q = p.clone().addScaledVector(n, r);
      q.y = -1.2 - 0.0034 * r * r - 0.0018 * Math.abs(q.x) * t * 0 - 0.00045 * q.x * q.x * t;
      top.push(q.x, q.y + thick / 2, q.z); bot.push(q.x, q.y - thick / 2, q.z); uvs.push(i / SW, t);
    }
    for (let i = 0; i < SW; i++) for (let j = 0; j < SD; j++) { const a = i * (SD + 1) + j, b = a + 1, c = a + SD + 1, d = c + 1; ix.push(a, b, c, b, d, c); ixr.push(a, c, b, b, c, d); }
    const gt = new THREE.BufferGeometry(); gt.setAttribute('position', new THREE.Float32BufferAttribute(top, 3)); gt.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); gt.setIndex(ix); gt.computeVertexNormals();
    const gb = new THREE.BufferGeometry(); gb.setAttribute('position', new THREE.Float32BufferAttribute(bot, 3)); gb.setIndex(ixr); gb.computeVertexNormals();
    const mt = new THREE.Mesh(gt, mats.brim); mt.castShadow = true; mt.receiveShadow = true; root.add(mt);
    root.add(new THREE.Mesh(gb, mats.under));
    // tranche
    const ep = [], ei = []; const edgeIdx = [];
    for (let i = 0; i <= SW; i++) { const k = i * (SD + 1) + SD; ep.push(top[k*3], top[k*3+1], top[k*3+2], bot[k*3], bot[k*3+1], bot[k*3+2]); }
    for (let i = 0; i < SW; i++) { const a = i * 2; ei.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3)); ge.setIndex(ei); ge.computeVertexNormals();
    mats.edge.side = THREE.DoubleSide; root.add(new THREE.Mesh(ge, mats.edge));
    // côtés (extrémités)
    for (const i of [0, SW]) { const ep2 = [], ei2 = [];
      for (let j = 0; j <= SD; j++) { const k = (i * (SD + 1) + j) * 3; ep2.push(top[k], top[k+1], top[k+2], bot[k], bot[k+1], bot[k+2]); }
      for (let j = 0; j < SD; j++) { const a = j * 2; ei2.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      const g3 = new THREE.BufferGeometry(); g3.setAttribute('position', new THREE.Float32BufferAttribute(ep2, 3)); g3.setIndex(ei2); g3.computeVertexNormals(); root.add(new THREE.Mesh(g3, mats.edge)); } }

  // --- patch velcro (zone 95 x 60 mm) : surface qui épouse la calotte
  const patch = (() => {
    const cx = 48, cy = 31, p = [], ix = [];
    for (let j = 0; j <= cy; j++) for (let i = 0; i <= cx; i++) {
      const u = -PATCH.w / 2 + (i / cx) * PATCH.w, v = -PATCH.h / 2 + (j / cy) * PATCH.h;
      const s = surfaceAt(u, v, 0.35); p.push(s.pos.x, s.pos.y, s.pos.z);
    }
    for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) { const a = j * (cx + 1) + i, b = a + 1, c = a + cx + 1, d = c + 1; ix.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mats.velcro); m.receiveShadow = true; return m; })();
  root.add(patch);

  function setColor(def) {
    const c = new THREE.Color(def.hex); mats.crown.color.copy(c); mats.brim.color.copy(c); mats.edge.color.copy(c).multiplyScalar(0.8);
    const l = new THREE.Color(def.lining); mats.lining.color.copy(l); mats.under.color.copy(l); mats.band.color.copy(l);
  }
  return { root, setColor };
}
