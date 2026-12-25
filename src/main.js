import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildCap, CAP_COLORS, PATCH, surfaceAt } from './cap.js';
import { FAMILIES, TAGS, TAG_BY_ID, TAG_SIZE, CLAP_NAMES, loadTagData, tagGeometries, tagTris, SCALE } from './tags.js';
import { buildClap, clapDims, CLAP_T } from './clap.js';
import { PRESETS, colorName, assignExtruders } from './colors.js';
import { build3mf } from './export3mf.js';
import { PITCH_U, PITCH_V, MAX_N, PLATE_T, plateSize, plateGeometry, plateRing, plateTris } from './plate.js';
import { zipWithPassword } from './zipcrypt.js';
import { buildSvg } from './svg.js';

const MAX_TAGS = PATCH.cols * PATCH.rows;
const PLATE_HEX = '#16171a'; // la plaque supplémentaire est toujours noire
const $ = s => document.querySelector(s);
const KEY = 'casquette-tags-v1';
const BG_ROT = 3.3;
const disp = t => String(t).replace(/(\d)-(?=\d)/g, '$1/'); // affichage : « 1/2 » plutôt que « 1-2 » (le STL garde son tiret)

// ---------------- état ----------------
const defFam = () => Object.fromEntries([...FAMILIES, ...CLAP_NAMES.map(n => 'm:' + n)].map(f => [f, { plate: '#16171a', text: '#f2f2f0', wood: false }]));
const colorKey = tag => (tag.clap ? 'm:' + tag.name : tag.family); // couleurs : par famille de filtre, ou par tag machiniste
const isWood = tag => !!state.fam[colorKey(tag)].wood;
const CLAP_SIZES_ = ['grand', 'petit'], CLAP_COLS = 4, CLAP_ROWS = 8, CLAP_SLOTS = CLAP_COLS * CLAP_ROWS;
const CLAP_PITCH = { grand: [56, 28], petit: [39, 18] }; // taille d'une case (mm) : le plus grand tag tient dedans, rien ne se chevauche
const sizeName = z => (z === 'grand' ? 'Grand clap' : 'Petit clap');
let state = { cap: 'kaki', fam: defFam(), slots: Array(MAX_TAGS).fill(null), open: [], target: 'cap', mode: 'cap', clap: { on: { grand: true, petit: false }, active: 'grand', slots: { grand: Array(CLAP_SLOTS).fill(null), petit: Array(CLAP_SLOTS).fill(null) } }, plate: { on: false, cols: 4, rows: 4, slots: Array(16).fill(null) } };
try {
  const s = null; // la casquette repart toujours vide à l'ouverture de la page
  if (s) {
    state = { ...state, ...s, fam: { ...state.fam, ...s.fam } };
    if (!Array.isArray(s.slots) && Array.isArray(s.sel)) { // ancienne version : liste + quantités
      const flat = s.sel.flatMap(x => Array(x.qty || 1).fill(x.id)).slice(0, MAX_TAGS); state.slots = [...flat, ...Array(MAX_TAGS - flat.length).fill(null)];
    }
    state.slots = Array.from({ length: MAX_TAGS }, (_, i) => (TAG_BY_ID[state.slots[i]] ? state.slots[i] : null));
    const P = { on: false, cols: 4, rows: 4, ...(s.plate || {}) }; P.cols = Math.min(MAX_N, Math.max(1, P.cols | 0)); P.rows = Math.min(MAX_N, Math.max(1, P.rows | 0));
    P.slots = Array.from({ length: P.cols * P.rows }, (_, i) => (TAG_BY_ID[(s.plate && s.plate.slots || [])[i]] ? s.plate.slots[i] : null)); state.plate = P;
    if (state.target === 'plate' && !P.on) state.target = 'cap';
  }
} catch {}
delete state.sel; state.open = []; // tous les onglets de familles fermés à l'ouverture
const save = () => localStorage.setItem(KEY, JSON.stringify(state));
const slotsOf = t => (t === 'plate' ? state.plate.slots : t === 'cap' ? state.slots : state.clap.slots[t]);
const curTarget = () => (state.target === 'plate' && state.plate.on ? 'plate' : 'cap');
const total = () => state.slots.filter(Boolean).length;
const totalPlate = () => (state.plate.on ? state.plate.slots.filter(Boolean).length : 0);
const countOf = (id, t = curTarget()) => slotsOf(t).filter(x => x === id).length;
const maxOf = t => (t === 'plate' ? state.plate.cols * state.plate.rows : MAX_TAGS);

// ---------------- scène ----------------
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.environmentIntensity = 2.0; renderer.setClearColor('#15130f');
// Fond rendu avec un champ plus large que la caméra principale : le décor n'est plus « zoomé »
const bgScene = new THREE.Scene(); bgScene.backgroundBlurriness = 0.05; bgScene.backgroundIntensity = 1;
const bgCam = new THREE.PerspectiveCamera(120, 1, 0.1, 10);
const loadEnv = () => new Promise(res => new THREE.TextureLoader().load('/env/plateau.jpg', tex => { tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.SRGBColorSpace; scene.environment = tex; bgScene.background = tex; res(); }, undefined, () => res()));
bgScene.backgroundRotation.y = BG_ROT; scene.environmentRotation.y = BG_ROT;
const camera = new THREE.PerspectiveCamera(40, 1, 5, 3000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.minDistance = 90; controls.maxDistance = 900; controls.maxPolarAngle = Math.PI * 0.62; controls.enablePan = false;
const key = new THREE.DirectionalLight('#ffe9d2', 0.9); key.position.set(180, 320, 260); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -220, right: 220, top: 220, bottom: -220, near: 50, far: 900 }); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.6;
scene.add(key, new THREE.DirectionalLight('#9ec5ff', 0.15).translateX(-300).translateY(100).translateZ(100));
const ground = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.ShadowMaterial({ opacity: 0.4 }));
ground.rotation.x = -Math.PI / 2; ground.position.y = -2; ground.receiveShadow = true; scene.add(ground);

const cap = buildCap(); scene.add(cap.root);
const tagGroup = new THREE.Group(); scene.add(tagGroup);

// matériaux par famille (partagés entre tous les tags de la famille)
const famMats = {};
const famMat = f => famMats[f] ||= {
  plate: new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 }),
  text: new THREE.MeshPhysicalMaterial({ roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.35 }),
};
// Wooden Tag : bloc de bois (3 mm), écriture gravée à plat (sans relief), brunie
const woodTex = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#c99a62'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 90; i++) { const y = Math.random() * 256, a = 0.05 + Math.random() * 0.13; g.strokeStyle = `rgba(${90 + Math.random() * 40 | 0},${50 + Math.random() * 25 | 0},20,${a})`; g.lineWidth = 0.6 + Math.random() * 2.2;
    g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x / 70 + i) * (2 + Math.random() * 2)); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; })();
const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.72 });
const burnMat = new THREE.MeshStandardMaterial({ color: '#3a2112', roughness: 0.95 });
const woodGeos = new Map();
function woodGeo(id) { let g = woodGeos.get(id); if (!g) { g = tagGeometries(id).plate.clone(); const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  const tg = TAG_BY_ID[id], w = tg.w || 22, h = tg.h || 12; for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / w + 0.5; uv[i * 2 + 1] = p.getY(i) / h + 0.5; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); woodGeos.set(id, g); } return g; }

function refreshColors() {
  for (const f of Object.keys(state.fam)) { const m = famMat(f); m.plate.color.set(state.fam[f].plate); m.text.color.set(state.fam[f].text); }
  if (!CAP_COLORS.some(c => c.id === state.cap)) state.cap = CAP_COLORS[0].id;
  const def = CAP_COLORS.find(c => c.id === state.cap); cap.setColor(def);
}

// ---------- cases invisibles (grille 4 × 4 sur la zone velcro) ----------
const slotUV = i => { const r = Math.floor(i / PATCH.cols), c = i % PATCH.cols; return [PATCH.off + (c - (PATCH.cols - 1) / 2) * PITCH_U, ((PATCH.rows - 1) / 2 - r) * PITCH_V]; };
const slotFrames = Array.from({ length: MAX_TAGS }, (_, i) => { const [u, v] = slotUV(i); return surfaceAt(u, v, 0.8); });
const orient = (g, f, pos) => { g.matrix.makeBasis(f.ex, f.ey, f.ez).setPosition(pos || f.pos); g.matrixAutoUpdate = false; g.matrixWorldNeedsUpdate = true; };
const instances = () => state.slots.map((id, slot) => id && { tag: TAG_BY_ID[id], slot }).filter(Boolean);
const plateInstances = () => (state.plate.on ? state.plate.slots.map((id, slot) => id && { tag: TAG_BY_ID[id], slot }).filter(Boolean) : []);

// ---------- plaque supplémentaire (posée contre le côté de la casquette) ----------
const plateGroup = new THREE.Group(); scene.add(plateGroup);
const plateMat = new THREE.MeshPhysicalMaterial({ color: '#0d0d0f', roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.4 });
const outlineMat = new THREE.MeshBasicMaterial({ color: '#ff3b2f', side: THREE.DoubleSide });
const PLATE_TILT = 14 * Math.PI / 180; // inclinaison d'appui contre le flanc
const FLANK = [[0, 83], [36, 83], [56, 82], [76, 80], [96, 74], [106, 68], [116, 57], [130, 10]]; // demi-largeur de la casquette selon la hauteur
const flankAt = y => { for (let i = 1; i < FLANK.length; i++) if (y <= FLANK[i][0]) { const [y0, w0] = FLANK[i - 1], [y1, w1] = FLANK[i]; return w0 + (w1 - w0) * (y - y0) / (y1 - y0); } return 10; };
let plateMesh = null, plateOutline = null, plateFrames = [], plateGuides = [], plateBox = null;
const guides = new THREE.Group(); guides.visible = false; scene.add(guides);
const guideMats = { idle: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.16, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  hot: new THREE.MeshBasicMaterial({ color: '#ff3b2f', transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }) };
function guideFor(f, lift, w = TAG_SIZE.w + 1.4, h = TAG_SIZE.h + 1.4) {
  const p = [], ix = [];
  for (let j = 0; j <= 2; j++) for (let i = 0; i <= 2; i++) { const q = f.pos.clone().addScaledVector(f.ex, (i - 1) * w / 2).addScaledVector(f.ey, (j - 1) * h / 2).addScaledVector(f.ez, lift); p.push(q.x, q.y, q.z); }
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const a = j * 3 + i; ix.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix);
  const m = new THREE.Mesh(g, guideMats.idle); guides.add(m); return m;
}
const capGuides = slotFrames.map(f => guideFor(f, 0.25));
function buildPlate() {
  plateGroup.clear(); plateGuides.forEach(m => { guides.remove(m); m.geometry.dispose(); }); plateGuides = []; plateFrames = []; plateMesh = plateOutline = null;
  plateGroup.visible = state.plate.on; if (!state.plate.on) return;
  const { cols, rows } = state.plate, { w, h } = plateSize(cols, rows), hh = h / 2, c = Math.cos(PLATE_TILT), sn = Math.sin(PLATE_TILT);
  plateMesh = new THREE.Mesh(plateGeometry(cols, rows), plateMat); plateMesh.castShadow = plateMesh.receiveShadow = true;
  plateOutline = new THREE.Mesh(plateRing(cols, rows), outlineMat); plateOutline.position.z = PLATE_T / 2; plateOutline.visible = curTarget() === 'plate';
  plateGroup.add(plateOutline, plateMesh);
  // posée sur le flanc droit : face tournée vers l'extérieur, bord bas au sol, haut appuyé contre la casquette (tags lisibles de ce côté)
  let xb = 0; for (let y = 0; y <= 2 * hh * c; y += 2) xb = Math.max(xb, flankAt(y) + y * Math.tan(PLATE_TILT));
  plateGroup.rotation.set(0, Math.PI / 2, PLATE_TILT, 'ZYX'); plateGroup.position.set(xb - hh * sn + 1, hh * c, -20); plateGroup.updateMatrixWorld(true);
  plateBox = { w, h, centre: plateGroup.position.clone(), ez: new THREE.Vector3(0, 0, 1).transformDirection(plateGroup.matrixWorld) };
  for (let i = 0; i < cols * rows; i++) {
    const r = Math.floor(i / cols), cc = i % cols;
    const pos = new THREE.Vector3((cc - (cols - 1) / 2) * PITCH_U, ((rows - 1) / 2 - r) * PITCH_V, PLATE_T + 0.4).applyMatrix4(plateGroup.matrixWorld);
    const f = { pos, ex: new THREE.Vector3(1, 0, 0).transformDirection(plateGroup.matrixWorld), ey: new THREE.Vector3(0, 1, 0).transformDirection(plateGroup.matrixWorld), ez: new THREE.Vector3(0, 0, 1).transformDirection(plateGroup.matrixWorld) };
    plateFrames.push(f); plateGuides.push(guideFor(f, -0.15));
  }
}
const framesOf = t => (t === 'plate' ? plateFrames : t === 'cap' ? slotFrames : clapFrames[t]);

function tagMesh(tag) {
  const g = new THREE.Group(); const geo = tagGeometries(tag.id), m = famMat(colorKey(tag));
  let a, b;
  if (isWood(tag)) { geo.plate.computeBoundingBox(); const P = geo.plate.boundingBox.max.z;
    a = new THREE.Mesh(woodGeo(tag.id), woodMat); a.scale.z = 1.5; b = new THREE.Mesh(geo.text, burnMat); b.scale.z = 0.02; b.position.z = P * 1.48 + 0.02; }
  else { a = new THREE.Mesh(geo.plate, m.plate); b = new THREE.Mesh(geo.text, m.text); }
  a.castShadow = true; b.castShadow = !isWood(tag); g.add(a, b); return g;
}
function layoutTags() {
  tagGroup.clear();
  for (const t of isClap() ? shownClaps() : ['cap', 'plate']) {
    const list = t === 'plate' ? plateInstances() : t === 'cap' ? instances() : clapInstances(t);
    for (const { tag, slot } of list) { const g = tagMesh(tag); g.userData.slot = slot; g.userData.t = t; orient(g, framesOf(t)[slot]); tagGroup.add(g); }
  }
  tagGroup.updateMatrixWorld(true); // cliquable tout de suite, sans attendre l'image suivante
}

// ---------- mode clap : grand et/ou petit clap, tags machiniste au dos dans des cases invisibles ----------
const claps = Object.fromEntries(CLAP_SIZES_.map(z => { const c = buildClap(); c.setSize(z); c.root.visible = false; scene.add(c.root); return [z, c]; }));
const clapLight = new THREE.DirectionalLight('#ffffff', 1.5); clapLight.position.set(-150, 260, -300); clapLight.visible = false; scene.add(clapLight);
const isClap = () => state.mode === 'clap';
const shownClaps = () => CLAP_SIZES_.filter(z => state.clap.on[z]);
const clapInstances = z => state.clap.slots[z].map((name, slot) => name && { tag: TAG_BY_ID[`${z}/${name}`], slot }).filter(Boolean);
const clapFrames = { grand: [], petit: [] }, clapGuides = { grand: [], petit: [] };
const clapIdle = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
const CLAP_GAP = 30;
function clapLayout() { // positions côte à côte, cases et cadre de sélection
  const shown = shownClaps(), total = shown.reduce((a, z) => a + clapDims(z).W, 0) + CLAP_GAP * (shown.length - 1);
  let x = -total / 2;
  for (const z of CLAP_SIZES_) {
    const c = claps[z], { W, H, cy } = clapDims(z), on = state.clap.on[z];
    clapGuides[z].forEach(m => { guides.remove(m); m.geometry.dispose(); }); clapGuides[z] = []; clapFrames[z] = [];
    c.root.visible = isClap() && on; c.ring.visible = on && shown.length > 1 && state.clap.active === z;
    if (!on) continue;
    const x0 = x + W / 2; x += W + CLAP_GAP; c.root.position.x = x0; c.root.updateMatrixWorld(true);
    const [pu, pv] = CLAP_PITCH[z];
    for (let i = 0; i < CLAP_SLOTS; i++) {
      const r = Math.floor(i / CLAP_COLS), k = i % CLAP_COLS, u = (k - (CLAP_COLS - 1) / 2) * pu, v = H / 2 - 6 - pv / 2 - r * pv;
      const f = { pos: new THREE.Vector3(x0 - u, cy + v, -CLAP_T / 2), ex: new THREE.Vector3(-1, 0, 0), ey: new THREE.Vector3(0, 1, 0), ez: new THREE.Vector3(0, 0, -1) };
      clapFrames[z].push(f); const g = guideFor(f, 0.3, pu - 1.5, pv - 1.5); g.material = clapIdle; clapGuides[z].push(g);
    }
  }
}
const nameCount = name => shownClaps().reduce((a, z) => a + countOf(name, z), 0);
function applyMode() {
  const c = isClap(); clapLight.visible = c; scene.environmentIntensity = c ? 0.6 : 2.0; // clap : moins de reflets colorés du décor, le blanc reste blanc
  cap.root.visible = !c; plateGroup.visible = !c && state.plate.on; guides.visible = false; controls.maxDistance = c ? 1600 : 900;
  clapLayout();
  $('#vPlate').hidden = c; $('#views button[data-view="tags"]').textContent = c ? 'Dos (tags)' : 'Zoom tags'; $('#views button[data-view="front"]').textContent = c ? 'Devant' : 'Face';
  $('#secCap').textContent = c ? 'Clap' : 'Casquette'; $('#secTags').textContent = c ? 'Machiniste' : 'Filtres';
  $('#search').hidden = c;
}
function setMode(mode) { const changedMode = state.mode !== mode; state.mode = mode; applyMode(); layoutTags(); renderCaps(); renderCatalog(); renderSelection(); renderExport(); save(); if (changedMode) goView(mode === 'clap' ? 'front' : 'three'); }
function setActiveClap(z) { state.clap.active = z; for (const s of CLAP_SIZES_) claps[s].ring.visible = shownClaps().length > 1 && state.clap.on[s] && s === z; renderCaps(); renderCatalog(); renderSelection(); save(); }
function toggleClap(z, on) {
  if (!on) { const n = state.clap.slots[z].filter(Boolean).length; if (n && !confirm(`Retirer le ${sizeName(z).toLowerCase()} et ses ${n} tag(s) ?`)) return; state.clap.slots[z].fill(null); }
  state.clap.on[z] = on; state.clap.active = on ? z : CLAP_SIZES_.find(s => s !== z); setMode('clap'); goView('front');
}

// ---------- glisser-déposer + sélection de la cible ----------
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(); let drag = null;
const setPtr = e => { const r = canvas.getBoundingClientRect(); ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ptr, camera); };
const tagAt = e => { setPtr(e); const h = ray.intersectObjects(tagGroup.children, true)[0]; let o = h && h.object; while (o && o.parent !== tagGroup) o = o.parent; return o || null; };
function nearestSlot(frames, point) { let best = 0, bd = 1e9; frames.forEach((f, i) => { const d = f.pos.distanceToSquared(point); if (d < bd) { bd = d; best = i; } }); return best; }
function setHot(t, i) {
  for (const [name, list, idle] of [['cap', capGuides, guideMats.idle], ['plate', plateGuides, guideMats.idle], ['grand', clapGuides.grand, clapIdle], ['petit', clapGuides.petit, clapIdle]])
    list.forEach((m, k) => { m.visible = isClap() ? name === 'grand' || name === 'petit' : name === 'cap' || name === 'plate'; m.material = t === name && k === i ? guideMats.hot : idle; });
}
let down = null, lastClick = null;
canvas.addEventListener('pointerdown', e => {
  if (e.button !== 0) return; down = { x: e.clientX, y: e.clientY }; const g = tagAt(e); if (!g) return;
  drag = { g, from: { t: g.userData.t, slot: g.userData.slot }, to: { t: g.userData.t, slot: g.userData.slot }, pid: e.pointerId, moved: false }; controls.enabled = false; canvas.setPointerCapture(e.pointerId);
  guides.visible = true; setHot(drag.to.t, drag.to.slot); canvas.style.cursor = 'grabbing';
});
canvas.addEventListener('pointermove', e => {
  if (!drag) { canvas.style.cursor = tagAt(e) ? 'grab' : ''; return; }
  if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) drag.moved = true;
  setPtr(e); let h, t;
  if (isClap()) { const hits = shownClaps().map(z => ({ z, h: ray.intersectObject(claps[z].back)[0] })).filter(x => x.h).sort((x, y) => x.h.distance - y.h.distance); if (!hits.length) return; h = hits[0].h; t = hits[0].z; }
  else { const hc = ray.intersectObject(cap.patch)[0], hp = plateMesh && ray.intersectObject(plateMesh)[0]; h = hp && (!hc || hp.distance < hc.distance) ? hp : hc; if (!h) return; t = h === hp ? 'plate' : 'cap'; }
  drag.to = { t, slot: nearestSlot(framesOf(t), h.point) }; setHot(t, drag.to.slot);
  const f = framesOf(t)[drag.to.slot]; orient(drag.g, f, h.point.clone().addScaledVector(f.ez, 4));
});
function endDrag(e) {
  if (!drag) return;
  const { from, to, moved } = drag; drag = null; controls.enabled = true; guides.visible = false; canvas.style.cursor = '';
  if (!moved) { // simple clic : sélectionne casquette ou plaque ; deux clics rapprochés sur le même tag : le retire
    const now = performance.now();
    if (lastClick && lastClick.t === from.t && lastClick.slot === from.slot && now - lastClick.time < 450) { lastClick = null; slotsOf(from.t)[from.slot] = null; changed(); return; }
    lastClick = { ...from, time: now }; if (isClap()) setActiveClap(from.t); else setTarget(from.t); return;
  }
  const A = slotsOf(from.t), B = slotsOf(to.t); const tmp = B[to.slot]; B[to.slot] = A[from.slot]; A[from.slot] = tmp;
  changed();
}
canvas.addEventListener('pointerup', e => {
  const wasDrag = !!drag; endDrag(e);
  if (wasDrag || !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) { down = null; return; }
  down = null; setPtr(e);
  if (isClap()) { const h = ray.intersectObjects(shownClaps().map(z => claps[z].root), true)[0]; if (h) setActiveClap(shownClaps().find(z => { let o = h.object; while (o && o !== claps[z].root) o = o.parent; return !!o; })); return; }
  const objs = [cap.root, ...(plateMesh ? [plateGroup] : [])]; const h = ray.intersectObjects(objs, true)[0]; if (!h) return;
  let o = h.object, onPlate = false; while (o) { if (o === plateGroup) onPlate = true; o = o.parent; }
  setTarget(onPlate ? 'plate' : 'cap');
});
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('dblclick', e => { const g = tagAt(e); if (g) { slotsOf(g.userData.t)[g.userData.slot] = null; changed(); } });

$('#vReset').onclick = () => { if (!confirm('Tout réinitialiser ? (tags, couleurs, plaque)')) return; try { localStorage.removeItem(KEY); } catch {} location.reload(); };
$('#vPlate').onclick = () => { if (!state.plate.on) { state.plate.on = true; state.target = 'plate'; plateChanged('three'); } else goView('plate'); };
function setTarget(t) {
  state.target = t === 'plate' && state.plate.on ? 'plate' : 'cap'; save();
  if (plateOutline) plateOutline.visible = state.target === 'plate'; // la plaque seule s'illumine ; la casquette sélectionnée ne change pas d'aspect
  renderCaps(); renderCatalog(); renderSelection(); renderExport();
}

// ---------------- caméra ----------------
const patchC = () => surfaceAt(PATCH.off, 0, 0);
const clapView = (ax, ay, az) => {
  const shown = shownClaps(), W = shown.reduce((a, z) => a + clapDims(z).W, 0) + CLAP_GAP * (shown.length - 1), H = Math.max(...shown.map(z => clapDims(z).H)), cy = H / 2;
  const d = Math.max(H, W / camera.aspect) * 0.5 / Math.tan(20 * Math.PI / 180) * 1.08 + 20, p = new THREE.Vector3(ax, ay, az).normalize().multiplyScalar(d); return { pos: [p.x, cy + p.y, p.z], tgt: [0, cy, 0] }; };
const CLAP_VIEWS = { front: () => clapView(0, 0.08, 1), three: () => clapView(0.6, 0.25, 0.75), side: () => clapView(1, 0.05, 0.12), top: () => clapView(0, 1, 0.35), tags: () => clapView(0, 0.08, -1) };
const VIEWS = {
  front: () => ({ pos: [0, 100, 460], tgt: [0, 60, 0] }),
  three: () => ({ pos: [330, 190, 340], tgt: [0, 55, -5] }),
  side:  () => ({ pos: [state.plate.on ? -480 : 480, 80, -10], tgt: [0, 60, -5] }), // plaque à droite : on regarde le profil par la gauche
  top:   () => ({ pos: [0, 520, 40], tgt: [0, 60, -5] }),
  plate: () => { if (!plateBox) return VIEWS.three(); const c = plateBox.centre, d = Math.max(plateBox.h, plateBox.w / camera.aspect) * 0.5 / Math.tan(20 * Math.PI / 180) * 1.35 + 20, p = c.clone().addScaledVector(plateBox.ez, d); return { pos: [p.x, p.y, p.z], tgt: [c.x, c.y, c.z] }; },
  tags:  () => { const s = patchC(); const p = s.pos.clone().addScaledVector(s.ez, 190); return { pos: [p.x, p.y, p.z], tgt: [s.pos.x, s.pos.y, s.pos.z] }; },
};
let anim = null;
function goView(name, instant) {
  const v = (isClap() ? CLAP_VIEWS : VIEWS)[name](); const t1 = new THREE.Vector3(...v.tgt); let fit = isClap() || name === 'tags' || name === 'plate' ? 1 : Math.max(1, 1.15 / camera.aspect);
  const p1 = new THREE.Vector3(...v.pos).sub(t1).multiplyScalar(fit).add(t1);
  if (instant) { camera.position.copy(p1); controls.target.copy(t1); controls.update(); return; }
  anim = { t: 0, p0: camera.position.clone(), t0: controls.target.clone(), p1, t1 };
}
document.querySelectorAll('#views button:not(#vPlate)').forEach(b => b.onclick = () => goView(b.dataset.view));

function resize() {
  const r = $('#stage').getBoundingClientRect(); renderer.setSize(r.width, r.height, false);
  camera.aspect = bgCam.aspect = r.width / r.height; camera.updateProjectionMatrix(); bgCam.updateProjectionMatrix();
}
addEventListener('resize', resize);
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  if (anim) { anim.t = Math.min(1, anim.t + clock.getDelta() * 1.6); const e = 1 - Math.pow(1 - anim.t, 3);
    camera.position.lerpVectors(anim.p0, anim.p1, e); controls.target.lerpVectors(anim.t0, anim.t1, e); if (anim.t >= 1) anim = null; } else clock.getDelta();
  controls.update(); renderer.autoClear = false; renderer.clear(); bgCam.quaternion.copy(camera.quaternion); renderer.render(bgScene, bgCam); renderer.clearDepth(); renderer.render(scene, camera);
});

// ---------------- UI ----------------
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 3200); }

function plateChanged(view) { buildPlate(); layoutTags(); renderCaps(); renderCatalog(); renderSelection(); renderExport(); save(); if (view) goView(view); }
function setPlateSize(cols, rows) {
  const P = state.plate; const next = Array(cols * rows).fill(null), over = [];
  P.slots.forEach((id, i) => { if (!id) return; const r = Math.floor(i / P.cols), c = i % P.cols; if (r < rows && c < cols) next[r * cols + c] = id; else over.push(id); });
  for (const id of over) { const k = next.indexOf(null); if (k < 0) return toast('Retirez des tags de la plaque avant de la réduire'); next[k] = id; }
  Object.assign(P, { cols, rows, slots: next }); plateChanged('plate');
}
function renderCaps() {
  $('#vPlate').textContent = state.plate.on ? 'Plaque' : '+ Plaque';
  const P = state.plate, tgt = curTarget(), sz = plateSize(P.cols, P.rows);
  const stepper = (k, label) => `<span class="st"><em>${label}</em><button data-k="${k}" data-d="-1" ${P[k] <= 1 ? 'disabled' : ''}>−</button><b>${P[k]}</b><button data-k="${k}" data-d="1" ${P[k] >= MAX_N ? 'disabled' : ''}>+</button></span>`;
  $('#caps').innerHTML = CAP_COLORS.map(c => `<button class="cap ${c.id === state.cap && !isClap() ? 'on' : ''} ${c.id === state.cap && tgt === 'cap' && !isClap() ? 'tgt' : ''}" data-id="${c.id}"><i style="background:${c.sw || c.hex}"></i>${c.name}</button>`).join('')
    + `<button class="cap clapbtn ${isClap() ? 'on' : ''}" data-id="clap"><svg viewBox="0 0 34 34" width="34" height="34" aria-hidden="true"><rect x="3" y="4" width="28" height="20" rx="3" fill="#ecebe6"/><path d="M6 10h22M6 15h22M17 15v7" stroke="#111" stroke-width="1.2"/><rect x="3" y="24" width="28" height="8" rx="1" fill="#ecebe6"/><path d="M11 24h4l5 8h-4zM20 24h4l5 8h-4z" fill="#111"/><rect x="4" y="25" width="6" height="6" rx="1" fill="#111"/></svg>Clap</button>`;
  $('#caps').querySelectorAll('button').forEach(b => b.onclick = () => { if (b.dataset.id === 'clap') return setMode('clap'); state.cap = b.dataset.id; refreshColors(); if (isClap()) { state.target = 'cap'; setMode('cap'); } else setTarget('cap'); });
  if (isClap()) {
    const both = shownClaps().length > 1;
    $('#plateBox').innerHTML = CLAP_SIZES_.map(z => { const { W, H } = clapDims(z); return state.clap.on[z]
      ? `<div class="plate ${state.clap.active === z ? 'on tgt' : ''}"><button class="ptile" data-sel="${z}"><i class="ci"></i><span>${sizeName(z)}<small>${W.toFixed(0)} × ${H.toFixed(0)} mm · ${state.clap.slots[z].filter(Boolean).length} / ${CLAP_SLOTS} tags</small></span></button>${both ? `<button class="x" data-rm="${z}" title="Retirer">×</button>` : ''}</div>`
      : `<button class="ghost wide" data-add="${z}">+ Ajouter le ${sizeName(z).toLowerCase()}</button>`; }).join('');
    $('#plateBox').querySelectorAll('button').forEach(b => b.onclick = () => b.dataset.sel ? setActiveClap(b.dataset.sel) : b.dataset.add ? toggleClap(b.dataset.add, true) : toggleClap(b.dataset.rm, false));
    return; }
  $('#plateBox').innerHTML = P.on
    ? `<div class="plate ${tgt === 'plate' ? 'on tgt' : ''}"><button class="ptile" id="selPlate"><i></i><span>Plaque noire<small>${P.cols} × ${P.rows} · ${sz.w.toFixed(0)} × ${sz.h.toFixed(0)} mm</small></span></button>
        <div class="steps">${stepper('cols', 'Col.')}${stepper('rows', 'Lig.')}</div><button class="x" id="rmPlate" title="Retirer la plaque">×</button></div>`
    : `<button class="ghost wide" id="addPlate">+ Ajouter une plaque noire (jusqu'à ${MAX_N} × ${MAX_N})</button>`;
  const add = $('#addPlate'); if (add) add.onclick = () => { state.plate.on = true; state.target = 'plate'; plateChanged('three'); };
  const sel = $('#selPlate'); if (sel) sel.onclick = () => setTarget('plate');
  const rm = $('#rmPlate'); if (rm) rm.onclick = () => { if (totalPlate() && !confirm(`Retirer la plaque et ses ${totalPlate()} tag(s) ?`)) return; state.plate.on = false; state.plate.slots.fill(null); state.target = 'cap'; plateChanged(); };
  $('#plateBox').querySelectorAll('.st button').forEach(b => b.onclick = () => setPlateSize(P.cols + (b.dataset.k === 'cols' ? +b.dataset.d : 0), P.rows + (b.dataset.k === 'rows' ? +b.dataset.d : 0)));
}

let query = '';
const colorButtons = c => `<span class="cols"><button class="wd ${c.wood ? 'on' : ''}" data-k="wood" title="Wooden Tag : tags en bois, gravés sans relief (export SVG)"><i></i>Wood</button>${c.wood ? '' : `<button class="dot" data-k="plate" title="Couleur du fond (la plaque du tag)"><i style="background:${c.plate}"></i>Fond</button><button class="dot" data-k="text" title="Couleur de l'écriture"><i style="background:${c.text}"></i>Écriture</button>`}</span>`;
function wireColors(el, f) {
  el.querySelector('.wd').onclick = e => { e.stopPropagation(); state.fam[f].wood = !state.fam[f].wood; save(); layoutTags(); renderCatalog(); renderSelection(); renderExport(); };
  el.querySelectorAll('.dot').forEach(d => d.onclick = e => { e.stopPropagation(); openPicker(d, f, d.dataset.k); });
}
function renderCatalog() {
  if (isClap()) {
    const root = $('#catalog'), z = state.clap.active; root.innerHTML = shownClaps().length > 1 ? `<div class="empty">Ajout sur le <b>${sizeName(z).toLowerCase()}</b> (cliquez sur un clap pour changer).</div>` : '';
    for (const n of CLAP_NAMES) {
      const el = document.createElement('div'), on = countOf(n, z) > 0; el.className = 'fam mrow';
      el.innerHTML = `<div class="hd"><button class="chip ${on ? 'on' : ''}">${n}</button>${colorButtons(state.fam['m:' + n])}</div>`;
      el.querySelector('.hd').onclick = e => { if (e.target.closest('.dot, .wd')) return; if (on) slotsOf(z).forEach((x, i, L) => { if (x === n) L[i] = null; }); else if (!clapAdd(n, z)) return; else goView('tags'); changed(); };
      root.appendChild(el); wireColors(el, 'm:' + n);
    }
    $('#catCount').textContent = `${CLAP_NAMES.length} tags`; return;
  }
  const q = query.trim().toLowerCase(); const root = $('#catalog'); root.innerHTML = '';
  let shown = 0;
  for (const f of FAMILIES) {
    const tags = TAGS.filter(t => t.family === f && (!q || (f + ' ' + t.label + ' ' + t.id + ' ' + disp(t.label) + ' ' + disp(t.id)).toLowerCase().includes(q)));
    if (!tags.length) continue; shown += tags.length;
    const nSel = slotsOf(curTarget()).filter(id => id && TAG_BY_ID[id].family === f).length;
    const el = document.createElement('div'); el.className = 'fam' + (q || state.open.includes(f) ? ' open' : '');
    const c = state.fam[f];
    el.innerHTML = `<div class="hd"><span class="chev">▶</span><span class="nm">${f}</span>${nSel ? `<span class="n">${nSel}</span>` : ''}
      ${colorButtons(c)}</div>
      <div class="chips">${tags.map(t => `<button class="chip ${countOf(t.id) ? 'on' : ''}" data-id="${t.id}">${disp(t.label)}</button>`).join('')}</div>`;
    el.querySelector('.hd').onclick = e => { if (e.target.closest('.dot, .wd')) return; el.classList.toggle('open'); state.open = el.classList.contains('open') ? [...new Set([...state.open, f])] : state.open.filter(x => x !== f); save(); };
    wireColors(el, f);
    el.querySelectorAll('.chip').forEach(ch => ch.onclick = () => toggleTag(ch.dataset.id));
    root.appendChild(el);
  }
  if (!shown) root.innerHTML = '<div class="empty">Aucun tag ne correspond.</div>';
  $('#catCount').textContent = `${TAGS.length} tags`;
}
$('#search').oninput = e => { query = e.target.value; renderCatalog(); };

function clapAdd(name, z) { const L = slotsOf(z), i = L.indexOf(null); if (i < 0) { toast('Plus de case libre sur ce clap'); return false; } L[i] = name; return true; }
function addTag(id) { const t = curTarget(), L = slotsOf(t), i = L.indexOf(null);
  if (i < 0) { toast(t === 'plate' ? `Plaque pleine : ${L.length} tags (${state.plate.cols} × ${state.plate.rows}). Agrandissez-la avec + / −` : `Zone pleine : ${MAX_TAGS} tags maximum (${PATCH.w} × ${PATCH.h} mm)`); return false; } L[i] = id; return true; }
function removeTag(id, t = curTarget()) { const L = slotsOf(t), i = L.lastIndexOf(id); if (i >= 0) L[i] = null; }
function toggleTag(id) { const t = curTarget(); if (countOf(id, t)) slotsOf(t).forEach((x, i, L) => { if (x === id) L[i] = null; }); else if (!addTag(id)) return; changed(); }
function setQty(id, d, t) { if (d > 0) { if (t !== curTarget()) { state.target = t; } if (!addTag(id)) return; } else if (d === -99) slotsOf(t).forEach((x, i, L) => { if (x === id) L[i] = null; }); else removeTag(id, t); changed(); }
$('#clear').onclick = () => { if (isClap()) CLAP_SIZES_.forEach(z => state.clap.slots[z].fill(null)); else { state.slots.fill(null); state.plate.slots.fill(null); } changed(); };

function renderSelection() {
  if (isClap()) {
    const r = $('#selection'), shown = shownClaps(); let html = '';
    $('#selCount').textContent = shown.map(z => `${slotsOf(z).filter(Boolean).length} / ${CLAP_SLOTS}`).join(' + ');
    for (const z of shown) {
      const names = CLAP_NAMES.filter(n => countOf(n, z));
      if (shown.length > 1) html += `<div class="sgrp ${state.clap.active === z ? 'tgt' : ''}">${sizeName(z)}<small>${slotsOf(z).filter(Boolean).length} / ${CLAP_SLOTS}</small></div>`;
      if (!names.length) { html += '<div class="empty">Aucun tag.</div>'; continue; }
      html += names.map(n => { const c = state.fam['m:' + n]; return `<div class="sel"><span class="prev" style="background:${c.wood ? '#c99a62' : c.plate};color:${c.wood ? '#3a2112' : c.text}">Aa</span><span>${n}</span>
        <span class="qty"><button data-d="-1" data-z="${z}" data-id="${n}">−</button>${countOf(n, z)}<button data-d="1" data-z="${z}" data-id="${n}">+</button></span><button class="x" data-d="0" data-z="${z}" data-id="${n}" title="Retirer">×</button></div>`; }).join('');
    }
    r.innerHTML = html;
    r.querySelectorAll('button').forEach(b => b.onclick = () => { const n = b.dataset.id, z = b.dataset.z, d = +b.dataset.d, L = slotsOf(z); if (d > 0) clapAdd(n, z); else if (d < 0) removeTag(n, z); else L.forEach((x, i) => { if (x === n) L[i] = null; }); changed(); });
    return;
  }
  const T = state.plate.on ? ['cap', 'plate'] : ['cap'];
  $('#selCount').textContent = state.plate.on ? `${total()} / ${MAX_TAGS} + ${totalPlate()} / ${maxOf('plate')}` : `${total()} / ${MAX_TAGS}`;
  const r = $('#selection'); let html = '';
  for (const t of T) {
    const ids = [...new Set(slotsOf(t).filter(Boolean))];
    if (T.length > 1) html += `<div class="sgrp ${curTarget() === t ? 'tgt' : ''}">${t === 'cap' ? 'Casquette' : 'Plaque noire'}<small>${slotsOf(t).filter(Boolean).length} / ${maxOf(t)}</small></div>`;
    if (!ids.length) { html += '<div class="empty">' + (t === 'cap' && T.length === 1 ? 'Aucun tag. Ouvrez une famille et cliquez sur les filtres.' : 'Aucun tag.') + '</div>'; continue; }
    html += ids.map(id => { const tg = TAG_BY_ID[id], c = state.fam[tg.family];
      return `<div class="sel"><span class="prev" style="background:${c.wood ? '#c99a62' : c.plate};color:${c.wood ? '#3a2112' : c.text}">Aa</span><span>${disp(tg.id)}</span>
      <span class="qty"><button data-d="-1" data-t="${t}" data-id="${tg.id}">−</button>${countOf(id, t)}<button data-d="1" data-t="${t}" data-id="${tg.id}">+</button></span><button class="x" data-d="-99" data-t="${t}" data-id="${tg.id}" title="Retirer">×</button></div>`; }).join('');
  }
  r.innerHTML = html;
  r.querySelectorAll('button').forEach(b => b.onclick = () => setQty(b.dataset.id, +b.dataset.d, b.dataset.t));
}

function currentPlan() {
  const list = isClap() ? shownClaps().flatMap(z => clapInstances(z).map(x => x.tag)) : [...instances(), ...plateInstances()].map(x => x.tag);
  const usage = new Map(); const add = (h, n = 1) => usage.set(h.toLowerCase(), (usage.get(h.toLowerCase()) || 0) + n);
  for (const t of list) if (!isWood(t)) { add(state.fam[colorKey(t)].plate); add(state.fam[colorKey(t)].text); }
  if (state.plate.on && !isClap()) add(PLATE_HEX, 1000); // la plaque garde toujours son extrudeur noir
  return { list, list3d: list.filter(t => !isWood(t)), listWood: list.filter(isWood), ...assignExtruders(usage) };
}
function renderExport() {
  const plan = currentPlan();
  $('#filaments').innerHTML = plan.filaments.map((h, i) => `<div><i style="background:${h}"></i>Extrudeur ${i + 1} : ${colorName(h)}</div>`).join('') || '<div class="empty">Choisissez des tags pour préparer l\'export.</div>';
  const hint = $('#exportHint');
  const n3 = plan.list3d.length, nw = plan.listWood.length, pl = state.plate.on && !isClap();
  $('#filaments').style.display = n3 || pl ? '' : 'none';
  if (plan.merged.length) { hint.className = 'hint warn'; hint.textContent = `L'imprimante a 4 extrudeurs : ${plan.merged.length} couleur(s) peu utilisée(s) seront remplacées par la plus proche (${plan.merged.map(m => colorName(m.from) + ' → ' + colorName(m.to)).join(', ')}).`; }
  else { hint.className = 'hint'; hint.textContent = 'Un .zip protégé par mot de passe contient ' + (nw ? `${n3 || pl ? 'le 3MF (' + n3 + ' tag' + (n3 > 1 ? 's' : '') + (pl ? ' + plaque' : '') + ' en couleur) et ' : ''}le SVG (${nw} tag${nw > 1 ? 's' : ''} en bois gravé).` : 'le 3MF (tags à plat sur le plateau 270 × 270 mm, pour Snapmaker Orca).'); }
  $('#export3mf').textContent = 'Exporter (.zip protégé)';
  $('#export3mf').disabled = !(n3 || nw || pl);
}

function changed() { save(); layoutTags(); renderCaps(); renderCatalog(); renderSelection(); renderExport(); }

// ---------------- sélecteur de couleur ----------------
const pop = $('#pop'); let lastEdited = null;
function openPicker(anchor, fam, k) {
  const cur = state.fam[fam][k];
  pop.innerHTML = `<div class="t">${fam.replace(/^m:/, '')} — ${k === 'plate' ? 'couleur du tag' : 'couleur de l\'écriture'}</div>
    <div class="g">${PRESETS.map(([n, h]) => `<button title="${n}" data-h="${h}" class="${h.toLowerCase() === cur.toLowerCase() ? 'on' : ''}" style="background:${h}"></button>`).join('')}</div>
    <div class="cust"><span>Perso</span><input type="color" value="${cur}"></div>`;
  const set = h => { state.fam[fam][k] = h; lastEdited = fam; save(); refreshColors(); renderCatalog(); renderSelection(); renderExport(); };
  pop.querySelectorAll('.g button').forEach(b => b.onclick = () => { set(b.dataset.h); pop.hidden = true; });
  pop.querySelector('input').oninput = e => set(e.target.value);
  pop.hidden = false; const r = anchor.getBoundingClientRect();
  pop.style.left = Math.min(r.left, innerWidth - 220) + 'px'; pop.style.top = Math.min(r.bottom + 8, innerHeight - 190) + 'px';
}
addEventListener('pointerdown', e => { if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('.dot')) pop.hidden = true; });
// ---------------- exports ----------------
function download(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const stamp = () => new Date().toISOString().slice(0, 10).replace(/-/g, '');

// L'export est un .zip protégé par mot de passe (double-clic + code pour l'ouvrir, aucune autre appli nécessaire)
const ZIP_CODE = 'poupy';
$('#export3mf').onclick = async () => {
  const plan = currentPlan(); const capAll = instances(), plAll = plateInstances();
  const capI = capAll.filter(x => !isWood(x.tag)), plI = plAll.filter(x => !isWood(x.tag));
  const woodTags = [...capAll, ...plAll].filter(x => isWood(x.tag)).map(x => x.tag);
  if (!isClap() && !capI.length && !plI.length && !woodTags.length && !state.plate.on) return;
  const BED = 270, PX = 26, PY = 16, ext = f => ({ plateExt: plan.map.get(f.plate.toLowerCase()), textExt: plan.map.get(f.text.toLowerCase()) });
  const tagItem = (tag, x, y) => { const f = state.fam[tag.family]; const { plate, text } = tagTris(tag.id); return { name: tag.id, plate, text, x, y, ...ext(f) }; };
  const done = [], files = []; let warn = '';
  // rangées qui tiennent compte de la largeur de chaque tag (claps) : centrées, 250 mm max
  const flow = tags => { const rows = [[]]; let w = 0; for (const t of tags) { if (rows.at(-1).length && w + t.w + 4 > 250) { rows.push([]); w = 0; } rows.at(-1).push(t); w += t.w + 4; }
    const rh = Math.max(0, ...tags.map(t => t.h)) + 4;
    return rows.flatMap((row, r) => { let x = -(row.reduce((a, t) => a + t.w + 4, -4)) / 2; return row.map(t => { const o = { tag: t, x: x + t.w / 2, y: ((rows.length - 1) / 2 - r) * rh }; x += t.w + 4; return o; }); }); };
  const named = (tag, x, y, extra) => { const { plate, text } = tagTris(tag.id); return { name: tag.title || tag.id, plate, text, x, y, w: tag.w, h: tag.h, ...extra }; };
  try {
    if (isClap()) {
      const tags = currentPlan(); if (!tags.list.length) return; const tag3 = flow(tags.list3d), tagW = flow(tags.listWood);
      if (tag3.some(o => Math.abs(o.y) + o.tag.h / 2 > BED / 2 - 2)) warn = ' — attention : ça dépasse du plateau 270 × 270 mm';
      if (tags.list3d.length) { files.push({ name: `clap_tags_${stamp()}.3mf`, data: build3mf(tag3.map(o => named(o.tag, BED / 2 + o.x, BED / 2 + o.y, ext(state.fam[colorKey(o.tag)]))), SCALE, plan.filaments.map(hex => ({ hex })), 'Tags clap') }); done.push(`3MF (${tags.list3d.length} tag${tags.list3d.length > 1 ? 's' : ''})`); }
      if (tags.listWood.length) { files.push({ name: `wooden_clap_${stamp()}.svg`, data: new TextEncoder().encode(buildSvg(tagW.map(o => named(o.tag, o.x, o.y)), SCALE, 'Wooden Tag')) }); done.push(`SVG (${tags.listWood.length} tag${tags.listWood.length > 1 ? 's' : ''} bois)`); }
    } else {
    if (capI.length || plI.length || state.plate.on) { // 3MF : tags en relief + couleurs (+ plaque)
      let items = [];
      if (!state.plate.on) {
        const rowsUsed = [...new Set(capI.map(x => Math.floor(x.slot / PATCH.cols)))].sort((a, b) => a - b);
        const colsUsed = [...new Set(capI.map(x => x.slot % PATCH.cols))].sort((a, b) => a - b);
        items = capI.map(({ tag, slot }) => tagItem(tag, BED / 2 + (colsUsed.indexOf(slot % PATCH.cols) - (colsUsed.length - 1) / 2) * PX, BED / 2 + ((rowsUsed.length - 1) / 2 - rowsUsed.indexOf(Math.floor(slot / PATCH.cols))) * PY));
      } else {
        const { cols, rows } = state.plate, { w, h } = plateSize(cols, rows);
        const all = [...capI.map(x => x.tag), ...plI.map(x => x.tag)], nc = Math.max(1, Math.min(10, all.length)), nr = Math.ceil(all.length / nc);
        const GAP = all.length ? 8 : 0, totalH = h + GAP + nr * PY, top = (BED - totalH) / 2;
        if (totalH > BED - 4 || w > BED) warn = ' — attention : ça dépasse du plateau 270 × 270 mm';
        items.push({ name: `Plaque ${cols}x${rows}`, single: true, mesh: plateTris(cols, rows), scale: 1, ext: plan.map.get(PLATE_HEX), x: BED / 2, y: BED - top - h / 2 });
        all.forEach((tag, k) => { const r = Math.floor(k / nc), c = k % nc, inRow = Math.min(nc, all.length - r * nc);
          items.push(tagItem(tag, BED / 2 + (c - (inRow - 1) / 2) * PX, BED - top - h - GAP - PY / 2 - r * PY)); });
      }
      files.push({ name: `casquette_tags_${stamp()}.3mf`, data: build3mf(items, SCALE, plan.filaments.map(hex => ({ hex })), 'Tags casquette') }); done.push(`3MF (${plan.list3d.length} tag${plan.list3d.length > 1 ? 's' : ''}${state.plate.on ? ' + plaque' : ''})`);
    }
    if (woodTags.length) { // SVG : tags en bois gravés
      const nc = Math.min(10, woodTags.length);
      const svg = buildSvg(woodTags.map((tag, k) => { const r = Math.floor(k / nc), c = k % nc, inRow = Math.min(nc, woodTags.length - r * nc), { plate, text } = tagTris(tag.id); return { name: tag.id, plate, text, x: (c - (inRow - 1) / 2) * 26, y: -r * 16 }; }), SCALE, 'Wooden Tag');
      files.push({ name: `wooden_tags_${stamp()}.svg`, data: new TextEncoder().encode(svg) }); done.push(`SVG (${woodTags.length} tag${woodTags.length > 1 ? 's' : ''} bois)`);
    }
    }
    download(`${isClap() ? 'clap' : 'casquette'}_tags_${stamp()}.zip`, zipWithPassword(files, ZIP_CODE), 'application/zip'); toast('Exporté (zip protégé) : ' + done.join(' + ') + warn);
  } catch (e) { toast('Export impossible : ' + e.message); }
};

$('#fs').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); }; // toute la page : le panneau de gauche reste présent
addEventListener('fullscreenchange', () => setTimeout(resize, 60));
// ---------------- démarrage ----------------
(async function init() {
  await Promise.all([loadTagData(), loadEnv(), cap.ready]);
  resize(); refreshColors(); buildPlate(); applyMode(); renderCaps(); layoutTags(); renderCatalog(); renderSelection(); renderExport(); goView('three', true);
  $('#loading').classList.add('done');
  window.__app = { state, scene, camera, controls, goView, slotFrames, renderer, setTarget };
})();
