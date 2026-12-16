// Casquette baseball procédurale (unités = mm, +Z = devant, +Y = haut). Aucun modèle externe → aucun souci de licence.
import * as THREE from 'three';

export const CAP_COLORS = [
  { id: 'kaki',  name: 'Beige / kaki', hex: '#b9a67b', mesh: '#b9a67b', lining: '#8d7c58' },
  { id: 'camo',  name: 'Camouflage',   hex: '#ffffff', mesh: '#121212', lining: '#2c3320', camo: true, sw: 'linear-gradient(135deg,#4b5a34 0 35%,#1f1d18 35% 60%,#7c7f52 60%)' },
  { id: 'noir',  name: 'Noir',         hex: '#1b1c1f', mesh: '#1b1c1f', lining: '#0e0e10' },
  { id: 'olive', name: 'Vert olive',   hex: '#4a4d38', mesh: '#4a4d38', lining: '#33362a' },
];

export const PATCH = { w: 95, h: 60, cols: 4, rows: 4, off: 8 }; // off : décalage vers la droite (mm), comme sur la casquette réelle

const A = 96, B = 100, H = 94, N = 4;   // demi-largeur, demi-profondeur, hauteur, exposant superellipse
const PHI0 = 0.52;                        // élévation du centre de la zone velcro
const sgnp = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);

export function crownPoint(theta, phi) {
  const s = Math.sin(theta), c = Math.cos(theta);
  const k = Math.pow(Math.cos(phi), 0.7);
  return new THREE.Vector3(A * sgnp(s, 2 / N) * k, H * Math.sin(phi), B * sgnp(c, 2 / N) * k - 18 * Math.pow(Math.sin(phi), 2));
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
const SEAMS = [0.9, -0.9, 2.0, -2.0, Math.PI];
const seamDepth = (theta, phi) => {
  let d = 9; for (const sm of SEAMS) { let x = Math.abs(((theta - sm + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI); d = Math.min(d, x); }
  return 0.7 * Math.exp(-Math.pow((d * A * Math.cos(phi)) / 1.1, 2)) * (phi < 1.48 ? 1 : 0);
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
const STITCH_U = [0.9 / (Math.PI * 2), -0.9 / (Math.PI * 2)];
function crownStitchTex() { // surpiqûres de part et d'autre des jonctions de la face avant
  return canvasTex(2048, 512, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(0,0,0,0.30)'; g.lineWidth = 2; g.setLineDash([9, 7]);
    for (const c of STITCH_U) for (const off of [-0.008, 0.008]) { const x = (((c + off) % 1) + 1) % 1 * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  });
}
function camoBase(g, w, h) { // camouflage « woodland » : taches organiques lissées
  g.fillStyle = '#5d6a3c'; g.fillRect(0, 0, w, h);
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const blob = (x, y, r) => {
    const n = 9, pts = [];
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, rr = r * (0.6 + rnd() * 0.7); pts.push([x + Math.cos(a) * rr * 1.7, y + Math.sin(a) * rr * 0.75]); }
    g.beginPath(); const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; let st = m(pts[n - 1], pts[0]); g.moveTo(st[0], st[1]);
    for (let k = 0; k < n; k++) { const c = pts[k], e = m(pts[k], pts[(k + 1) % n]); g.quadraticCurveTo(c[0], c[1], e[0], e[1]); }
    g.closePath(); g.fill();
  };
  const layers = [['#3b4627', 22, 46], ['#8c8a58', 16, 34], ['#4a3a26', 14, 30], ['#1f1f18', 12, 26]];
  for (const [col, n, r] of layers) { g.fillStyle = col; for (let i = 0; i < n; i++) { const x = rnd() * w, y = rnd() * h; for (const dx of [-w, 0, w]) blob(x + dx, y, r * (0.7 + rnd() * 0.6)); } }
}
function camoTex(brim) {
  return canvasTex(1024, brim ? 256 : 512, (g, w, h) => { camoBase(g, w, h);
    if (brim) { g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 2; g.setLineDash([9, 7]); for (const v of [0.84, 0.88, 0.92, 0.96]) { g.beginPath(); g.moveTo(0, v * h); g.lineTo(w, v * h); g.stroke(); } } });
}
function brimStitchTex() {
  return canvasTex(2048, 256, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 2; g.setLineDash([9, 7]);
    for (const v of [0.84, 0.88, 0.92, 0.96]) { g.beginPath(); g.moveTo(0, v * h); g.lineTo(w, v * h); g.stroke(); }
  });
}
function meshAlpha() { // filet : fils en diagonale, trous hexagonaux
  const t = canvasTex(32, 32, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 5;
    for (const [x0, y0, x1, y1] of [[0,0,32,32],[-32,0,0,32],[32,0,64,32],[0,-32,32,0],[0,32,32,64],[0,0,32,-32],[0,32,32,0]]) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
    g.beginPath(); g.moveTo(32,0); g.lineTo(0,32); g.stroke(); }, false);
  t.repeat.set(190, 70); return t;
}

export function buildCap() {
  const root = new THREE.Group();
  const bump = twillBump(); bump.repeat.set(70, 28);
  const crownTex = crownStitchTex(), brimTex = brimStitchTex(), crownCamo = camoTex(false), brimCamo = camoTex(true);
  crownCamo.repeat.set(2, 1); const alpha = meshAlpha();
  const mats = {
    crown: new THREE.MeshPhysicalMaterial({ roughness: 0.8, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color('#ffffff'), bumpMap: bump, bumpScale: 0.9, map: crownTex, side: THREE.FrontSide }),
    lining: new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.BackSide }),
    brim: new THREE.MeshPhysicalMaterial({ roughness: 0.62, sheen: 0.6, sheenRoughness: 0.5, clearcoat: 0.15, clearcoatRoughness: 0.5, map: brimTex, side: THREE.FrontSide }),
    under: new THREE.MeshStandardMaterial({ roughness: 0.9 }),
    edge: new THREE.MeshStandardMaterial({ roughness: 0.8 }),
    band: new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide }),
    mesh: new THREE.MeshStandardMaterial({ roughness: 0.9, alphaMap: alpha, alphaTest: 0.5, side: THREE.DoubleSide }),
    metal: new THREE.MeshStandardMaterial({ color: '#2a2a2c', roughness: 0.4, metalness: 0.8 }),
    velcro: new THREE.MeshStandardMaterial({ color: '#808080', roughness: 1, bumpMap: bump, bumpScale: 2.2 }),
  };

  // --- calotte : face avant en coton (|θ| < 0,9 rad) + filet sur les côtés et l'arrière
  function crownGeo(th0, th1, nT) {
    const SEG_P = 64, pos = [], uv = [], idx = [];
    for (let j = 0; j <= SEG_P; j++) {
      const phi = (j / SEG_P) * (Math.PI / 2 - 0.0001);
      for (let i = 0; i <= nT; i++) {
        const th = th0 + (i / nT) * (th1 - th0); const p = crownPoint(th, phi);
        const n = new THREE.Vector3(p.x / (A * A), 0, p.z / (B * B)).normalize(); p.addScaledVector(n, -seamDepth(th, phi));
        pos.push(p.x, p.y, p.z); uv.push(th / (Math.PI * 2), j / SEG_P);
      }
    }
    for (let j = 0; j < SEG_P; j++) for (let i = 0; i < nT; i++) { const a = j * (nT + 1) + i, b = a + 1, c = a + nT + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  const front = crownGeo(-0.9, 0.9, 72), back = crownGeo(0.9, Math.PI * 2 - 0.9, 150);
  const crown = new THREE.Mesh(front, mats.crown); crown.castShadow = true; crown.receiveShadow = true; root.add(crown);
  root.add(new THREE.Mesh(front, mats.lining));
  const meshM = new THREE.Mesh(back, mats.mesh); meshM.castShadow = true; root.add(meshM);

  // --- bandeau intérieur
  { const p2 = [], i2 = []; const S = 128;
    for (let i = 0; i <= S; i++) { const th = (i / S) * Math.PI * 2 - Math.PI; const t = crownPoint(th, 0); const b = crownPoint(th, 0);
      p2.push(t.x * 0.985, 0, t.z * 0.985, b.x * 0.985, -9, b.z * 0.985); }
    for (let i = 0; i < S; i++) { const a = i * 2; i2.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3)); g2.setIndex(i2); g2.computeVertexNormals();
    root.add(new THREE.Mesh(g2, mats.band)); }

  // --- bouton + œillets
  const btn = new THREE.Mesh(new THREE.SphereGeometry(6.5, 24, 16), mats.crown); btn.scale.set(1, 0.55, 1); btn.position.set(0, H - 0.5, 0); btn.castShadow = true; root.add(btn);

  // --- visière
  { const SW = 96, SD = 24, thick = 2.2; const top = [], uvs = [], ix = [], ixr = [], bot = [];
    const dOf = th => 3 + 54 * Math.pow(Math.max(Math.cos(th / 0.98 * Math.PI / 2), 0), 1.1);
    const base = [];
    for (let i = 0; i <= SW; i++) {
      const th = -0.98 + (i / SW) * 1.96; const p = crownPoint(th, 0);
      const n = new THREE.Vector3(p.x / (A * A), 0, p.z / (B * B)).normalize();
      base.push({ p, n, d: dOf(th), th });
    }
    for (let i = 0; i <= SW; i++) for (let j = 0; j <= SD; j++) {
      const { p, n, d } = base[i]; const t = j / SD, r = t * d;
      const q = p.clone().addScaledVector(n, r);
      q.y = -1.2 - 0.0062 * r * r - 0.0018 * Math.abs(q.x) * t * 0 - 0.0008 * q.x * q.x * t;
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
      const u = PATCH.off - PATCH.w / 2 + (i / cx) * PATCH.w, v = -PATCH.h / 2 + (j / cy) * PATCH.h;
      const s = surfaceAt(u, v, 0.35); p.push(s.pos.x, s.pos.y, s.pos.z);
    }
    for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) { const a = j * (cx + 1) + i, b = a + 1, c = a + cx + 1, d = c + 1; ix.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mats.velcro); m.receiveShadow = true; return m; })();
  root.add(patch);

  function setColor(def) {
    const c = new THREE.Color(def.hex);
    mats.crown.color.copy(c); mats.brim.color.copy(c);
    mats.crown.map = def.camo ? crownCamo : crownTex; mats.brim.map = def.camo ? brimCamo : brimTex;
    mats.edge.color.copy(def.camo ? new THREE.Color('#3a4128') : c).multiplyScalar(0.8);
    mats.mesh.color.set(def.mesh); mats.velcro.color.set(def.mesh).multiplyScalar(def.camo ? 1 : 0.88);
    const l = new THREE.Color(def.lining); mats.lining.color.copy(l); mats.under.color.copy(l); mats.band.color.copy(l);
    mats.crown.needsUpdate = mats.brim.needsUpdate = true;
  }
  return { root, setColor, patch };
}
