import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildCap, CAP_COLORS, PATCH, surfaceAt } from './cap.js';
import { FAMILIES, TAGS, TAG_BY_ID, TAG_SIZE, loadTagData, tagGeometries, tagTris, SCALE } from './tags.js';
import { PRESETS, colorName, assignExtruders } from './colors.js';
import { build3mf } from './export3mf.js';

const MAX_TAGS = PATCH.cols * PATCH.rows;
const PITCH_U = 23.5, PITCH_V = 14; // 4 × 23,5 = 94 mm et 4 × 14 = 56 mm : tient dans la zone velcro 95 × 60 mm (tag 22 × 12 mm)
const $ = s => document.querySelector(s);
const KEY = 'casquette-tags-v1';
const BG_ROT = 3.3;

// ---------------- état ----------------
const defFam = () => Object.fromEntries(FAMILIES.map(f => [f, { plate: '#16171a', text: '#f2f2f0' }]));
let state = { cap: 'kaki', fam: defFam(), slots: Array(MAX_TAGS).fill(null), open: [] };
try {
  const s = JSON.parse(localStorage.getItem(KEY));
  if (s) {
    state = { ...state, ...s, fam: { ...state.fam, ...s.fam } };
    if (!Array.isArray(s.slots) && Array.isArray(s.sel)) { // ancienne version : liste + quantités
      const flat = s.sel.flatMap(x => Array(x.qty || 1).fill(x.id)).slice(0, MAX_TAGS); state.slots = [...flat, ...Array(MAX_TAGS - flat.length).fill(null)];
    }
    state.slots = Array.from({ length: MAX_TAGS }, (_, i) => (TAG_BY_ID[state.slots[i]] ? state.slots[i] : null));
  }
} catch {}
delete state.sel;
const save = () => localStorage.setItem(KEY, JSON.stringify(state));
const total = () => state.slots.filter(Boolean).length;
const countOf = id => state.slots.filter(x => x === id).length;

// ---------------- scène ----------------
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.environmentIntensity = 2.0; renderer.setClearColor('#15130f');
// Fond rendu avec un champ plus large que la caméra principale : le décor n'est plus « zoomé »
const bgScene = new THREE.Scene(); bgScene.backgroundBlurriness = 0.02; bgScene.backgroundIntensity = 1;
const bgCam = new THREE.PerspectiveCamera(100, 1, 0.1, 10);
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
function refreshColors() {
  for (const f of FAMILIES) { const m = famMat(f); m.plate.color.set(state.fam[f].plate); m.text.color.set(state.fam[f].text); }
  if (!CAP_COLORS.some(c => c.id === state.cap)) state.cap = CAP_COLORS[0].id;
  const def = CAP_COLORS.find(c => c.id === state.cap); cap.setColor(def);
}

// ---------- cases invisibles (grille 4 × 4 sur la zone velcro) ----------
const slotUV = i => { const r = Math.floor(i / PATCH.cols), c = i % PATCH.cols; return [PATCH.off + (c - (PATCH.cols - 1) / 2) * PITCH_U, ((PATCH.rows - 1) / 2 - r) * PITCH_V]; };
const slotFrames = Array.from({ length: MAX_TAGS }, (_, i) => { const [u, v] = slotUV(i); return surfaceAt(u, v, 0.8); });
const orient = (g, f, pos) => { g.matrix.makeBasis(f.ex, f.ey, f.ez).setPosition(pos || f.pos); g.matrixAutoUpdate = false; g.matrixWorldNeedsUpdate = true; };
const instances = () => state.slots.map((id, slot) => id && { tag: TAG_BY_ID[id], slot }).filter(Boolean);

// repères visibles uniquement pendant le déplacement
const guides = new THREE.Group(); guides.visible = false; scene.add(guides);
const guideMats = { idle: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.16, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  hot: new THREE.MeshBasicMaterial({ color: '#ff3b2f', transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }) };
const guideMeshes = slotFrames.map(f => {
  const w = TAG_SIZE.w + 1.4, h = TAG_SIZE.h + 1.4; const p = [], ix = [];
  for (let j = 0; j <= 2; j++) for (let i = 0; i <= 2; i++) { const q = f.pos.clone().addScaledVector(f.ex, (i - 1) * w / 2).addScaledVector(f.ey, (j - 1) * h / 2).addScaledVector(f.ez, 0.25); p.push(q.x, q.y, q.z); }
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const a = j * 3 + i; ix.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix);
  const m = new THREE.Mesh(g, guideMats.idle); guides.add(m); return m;
});

function layoutTags() {
  tagGroup.clear();
  for (const { tag, slot } of instances()) {
    const g = new THREE.Group(); const geo = tagGeometries(tag.id), m = famMat(tag.family);
    const a = new THREE.Mesh(geo.plate, m.plate), b = new THREE.Mesh(geo.text, m.text); a.castShadow = b.castShadow = true; g.add(a, b);
    g.userData.slot = slot; orient(g, slotFrames[slot]); tagGroup.add(g);
  }
}

// ---------- glisser-déposer ----------
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(); let drag = null;
const setPtr = e => { const r = canvas.getBoundingClientRect(); ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ptr, camera); };
const tagAt = e => { setPtr(e); const h = ray.intersectObjects(tagGroup.children, true)[0]; let o = h && h.object; while (o && o.parent !== tagGroup) o = o.parent; return o || null; };
function nearestSlot(point) { let best = 0, bd = 1e9; slotFrames.forEach((f, i) => { const d = f.pos.distanceToSquared(point); if (d < bd) { bd = d; best = i; } }); return best; }
function setHot(i) { guideMeshes.forEach((m, k) => m.material = k === i ? guideMats.hot : guideMats.idle); }
canvas.addEventListener('pointerdown', e => {
  if (e.button !== 0) return; const g = tagAt(e); if (!g) return;
  drag = { g, from: g.userData.slot, to: g.userData.slot, pid: e.pointerId }; controls.enabled = false; canvas.setPointerCapture(e.pointerId);
  guides.visible = true; setHot(drag.to); canvas.style.cursor = 'grabbing';
});
canvas.addEventListener('pointermove', e => {
  if (!drag) { canvas.style.cursor = tagAt(e) ? 'grab' : ''; return; }
  setPtr(e); const h = ray.intersectObject(cap.patch)[0];
  if (h) { drag.to = nearestSlot(h.point); setHot(drag.to); const f = slotFrames[drag.to]; orient(drag.g, f, h.point.clone().addScaledVector(f.ez, 4)); }
});
function endDrag() {
  if (!drag) return; const { from, to } = drag; drag = null; controls.enabled = true; guides.visible = false; canvas.style.cursor = '';
  if (to !== from) { const t = state.slots[to]; state.slots[to] = state.slots[from]; state.slots[from] = t; }
  changed();
}
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('dblclick', e => { const g = tagAt(e); if (g) { state.slots[g.userData.slot] = null; changed(); } });

// ---------------- caméra ----------------
const patchC = () => surfaceAt(PATCH.off, 0, 0);
const VIEWS = {
  front: () => ({ pos: [0, 100, 460], tgt: [0, 60, 0] }),
  three: () => ({ pos: [330, 190, 340], tgt: [0, 55, -5] }),
  side:  () => ({ pos: [480, 80, -10], tgt: [0, 60, -5] }),
  top:   () => ({ pos: [0, 520, 40], tgt: [0, 60, -5] }),
  tags:  () => { const s = patchC(); const p = s.pos.clone().addScaledVector(s.ez, 190); return { pos: [p.x, p.y, p.z], tgt: [s.pos.x, s.pos.y, s.pos.z] }; },
};
let anim = null;
function goView(name, instant) {
  const v = VIEWS[name](); const t1 = new THREE.Vector3(...v.tgt); const fit = name === 'tags' ? 1 : Math.max(1, 1.15 / camera.aspect);
  const p1 = new THREE.Vector3(...v.pos).sub(t1).multiplyScalar(fit).add(t1);
  if (instant) { camera.position.copy(p1); controls.target.copy(t1); controls.update(); return; }
  anim = { t: 0, p0: camera.position.clone(), t0: controls.target.clone(), p1, t1 };
}
document.querySelectorAll('#views button').forEach(b => b.onclick = () => goView(b.dataset.view));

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

function renderCaps() {
  $('#caps').innerHTML = CAP_COLORS.map(c => `<button class="cap ${c.id === state.cap ? 'on' : ''}" data-id="${c.id}"><i style="background:${c.sw || c.hex}"></i>${c.name}</button>`).join('');
  $('#caps').querySelectorAll('button').forEach(b => b.onclick = () => { state.cap = b.dataset.id; save(); refreshColors(); renderCaps(); });
}

let query = '';
function renderCatalog() {
  const q = query.trim().toLowerCase(); const root = $('#catalog'); root.innerHTML = '';
  let shown = 0;
  for (const f of FAMILIES) {
    const tags = TAGS.filter(t => t.family === f && (!q || (f + ' ' + t.label + ' ' + t.id).toLowerCase().includes(q)));
    if (!tags.length) continue; shown += tags.length;
    const nSel = state.slots.filter(id => id && TAG_BY_ID[id].family === f).length;
    const el = document.createElement('div'); el.className = 'fam' + (q || state.open.includes(f) ? ' open' : '');
    const c = state.fam[f];
    el.innerHTML = `<div class="hd"><span class="chev">▶</span><span class="nm">${f}</span>${nSel ? `<span class="n">${nSel}</span>` : ''}
      <span class="cols"><button class="dot" data-k="plate" title="Couleur du tag (plaque)" style="background:${c.plate}"></button><button class="dot" data-k="text" title="Couleur de l'écriture" style="background:${c.text}"></button></span></div>
      <div class="chips">${tags.map(t => `<button class="chip ${countOf(t.id) ? 'on' : ''}" data-id="${t.id}">${t.label}</button>`).join('')}</div>`;
    el.querySelector('.hd').onclick = e => { if (e.target.closest('.dot')) return; el.classList.toggle('open'); state.open = el.classList.contains('open') ? [...new Set([...state.open, f])] : state.open.filter(x => x !== f); save(); };
    el.querySelectorAll('.dot').forEach(d => d.onclick = e => { e.stopPropagation(); openPicker(d, f, d.dataset.k); });
    el.querySelectorAll('.chip').forEach(ch => ch.onclick = () => toggleTag(ch.dataset.id));
    root.appendChild(el);
  }
  if (!shown) root.innerHTML = '<div class="empty">Aucun tag ne correspond.</div>';
  $('#catCount').textContent = `${TAGS.length} tags`;
}
$('#search').oninput = e => { query = e.target.value; renderCatalog(); };

function addTag(id) { const i = state.slots.indexOf(null); if (i < 0) { toast(`Zone pleine : ${MAX_TAGS} tags maximum (${PATCH.w} × ${PATCH.h} mm)`); return false; } state.slots[i] = id; return true; }
function removeTag(id) { const i = state.slots.lastIndexOf(id); if (i >= 0) state.slots[i] = null; }
function toggleTag(id) { if (countOf(id)) state.slots = state.slots.map(x => (x === id ? null : x)); else if (!addTag(id)) return; changed(); }
function setQty(id, d) { if (d > 0) { if (!addTag(id)) return; } else if (d === -99) state.slots = state.slots.map(x => (x === id ? null : x)); else removeTag(id); changed(); }
$('#clear').onclick = () => { state.slots.fill(null); changed(); };

function renderSelection() {
  $('#selCount').textContent = `${total()} / ${MAX_TAGS}`;
  const r = $('#selection'); const ids = [...new Set(state.slots.filter(Boolean))];
  if (!ids.length) { r.innerHTML = '<div class="empty">Aucun tag. Ouvrez une famille et cliquez sur les filtres.</div>'; return; }
  r.innerHTML = ids.map(id => { const t = TAG_BY_ID[id], c = state.fam[t.family];
    return `<div class="sel"><span class="prev" style="background:${c.plate};color:${c.text}">Aa</span><span>${t.id}</span>
      <span class="qty"><button data-d="-1" data-id="${t.id}">−</button>${countOf(id)}<button data-d="1" data-id="${t.id}">+</button></span><button class="x" data-d="-99" data-id="${t.id}" title="Retirer">×</button></div>`; }).join('');
  r.querySelectorAll('button').forEach(b => b.onclick = () => setQty(b.dataset.id, +b.dataset.d));
}

function currentPlan() {
  const list = instances().map(x => x.tag);
  const usage = new Map(); const add = h => usage.set(h.toLowerCase(), (usage.get(h.toLowerCase()) || 0) + 1);
  for (const t of list) { add(state.fam[t.family].plate); add(state.fam[t.family].text); }
  return { list, ...assignExtruders(usage) };
}
function renderExport() {
  const plan = currentPlan();
  $('#filaments').innerHTML = plan.filaments.map((h, i) => `<div><i style="background:${h}"></i>Extrudeur ${i + 1} : ${colorName(h)}</div>`).join('') || '<div class="empty">Choisissez des tags pour préparer l\'export.</div>';
  const hint = $('#exportHint');
  if (plan.merged.length) { hint.className = 'hint warn'; hint.textContent = `L'imprimante a 4 extrudeurs : ${plan.merged.length} couleur(s) peu utilisée(s) seront remplacées par la plus proche (${plan.merged.map(m => colorName(m.from) + ' → ' + colorName(m.to)).join(', ')}).`; }
  else { hint.className = 'hint'; hint.textContent = 'Le 3MF s\'ouvre dans Snapmaker Orca / OrcaSlicer : tags à plat sur le plateau 270 × 270 mm, même disposition que sur la casquette.'; }
  $('#export3mf').disabled = !plan.list.length;
}

function changed() { save(); layoutTags(); renderCatalog(); renderSelection(); renderExport(); }

// ---------------- sélecteur de couleur ----------------
const pop = $('#pop'); let lastEdited = null;
function openPicker(anchor, fam, k) {
  const cur = state.fam[fam][k];
  pop.innerHTML = `<div class="t">${fam} — ${k === 'plate' ? 'couleur du tag' : 'couleur de l\'écriture'}</div>
    <div class="g">${PRESETS.map(([n, h]) => `<button title="${n}" data-h="${h}" class="${h.toLowerCase() === cur.toLowerCase() ? 'on' : ''}" style="background:${h}"></button>`).join('')}</div>
    <div class="cust"><span>Perso</span><input type="color" value="${cur}"></div>`;
  const set = h => { state.fam[fam][k] = h; lastEdited = fam; save(); refreshColors(); renderCatalog(); renderSelection(); renderExport(); };
  pop.querySelectorAll('.g button').forEach(b => b.onclick = () => { set(b.dataset.h); pop.hidden = true; });
  pop.querySelector('input').oninput = e => set(e.target.value);
  pop.hidden = false; const r = anchor.getBoundingClientRect();
  pop.style.left = Math.min(r.left, innerWidth - 220) + 'px'; pop.style.top = Math.min(r.bottom + 8, innerHeight - 190) + 'px';
}
addEventListener('pointerdown', e => { if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('.dot')) pop.hidden = true; });
$('#applyAll').onclick = () => {
  const f = lastEdited || FAMILIES.find(x => state.slots.some(id => id && TAG_BY_ID[id].family === x)) || FAMILIES[0];
  const c = { ...state.fam[f] }; for (const x of FAMILIES) state.fam[x] = { ...c }; save(); refreshColors(); renderCatalog(); renderSelection(); renderExport(); toast(`Couleurs de « ${f} » appliquées à toutes les familles`);
};

// ---------------- exports ----------------
function download(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const stamp = () => new Date().toISOString().slice(0, 10).replace(/-/g, '');

$('#export3mf').onclick = () => {
  const plan = currentPlan(); if (!plan.list.length) return;
  const inst = instances(), BED = 270, PX = 26, PY = 16;
  // mêmes positions relatives que sur la casquette (grille de cases), à plat au centre du plateau, compactées sur les lignes/colonnes utilisées
  const rowsUsed = [...new Set(inst.map(x => Math.floor(x.slot / PATCH.cols)))].sort((a, b) => a - b);
  const colsUsed = [...new Set(inst.map(x => x.slot % PATCH.cols))].sort((a, b) => a - b);
  const items = inst.map(({ tag, slot }) => {
    const r = rowsUsed.indexOf(Math.floor(slot / PATCH.cols)), c = colsUsed.indexOf(slot % PATCH.cols); const f = state.fam[tag.family]; const { plate, text } = tagTris(tag.id);
    return { name: tag.id, plate, text, x: BED / 2 + (c - (colsUsed.length - 1) / 2) * PX, y: BED / 2 + ((rowsUsed.length - 1) / 2 - r) * PY,
      plateExt: plan.map.get(f.plate.toLowerCase()), textExt: plan.map.get(f.text.toLowerCase()) };
  });
  download(`casquette_tags_${stamp()}.3mf`, build3mf(items, SCALE, plan.filaments.map(hex => ({ hex })), 'Tags casquette'), 'model/3mf');
  toast(`3MF exporté : ${items.length} tag(s), ${plan.filaments.length} extrudeur(s)`);
};

function recapRows() {
  const plan = currentPlan(); const ids = [...new Set(state.slots.filter(Boolean))];
  return { plan, rows: ids.map(id => { const t = TAG_BY_ID[id], f = state.fam[t.family];
    return { famille: t.family, tag: t.id, qte: countOf(id), plaque: colorName(f.plate), ecriture: colorName(f.text), ext_plaque: plan.map.get(f.plate.toLowerCase()), ext_ecriture: plan.map.get(f.text.toLowerCase()) }; }) };
}
$('#exportCsv').onclick = () => {
  const { rows } = recapRows(); if (!rows.length) return toast('Aucun tag sélectionné');
  const cap = (CAP_COLORS.find(c => c.id === state.cap) || CAP_COLORS[0]).name;
  const csv = ['Casquette;Famille;Tag;Quantité;Couleur plaque;Couleur écriture;Extrudeur plaque;Extrudeur écriture',
    ...rows.map(r => [cap, r.famille, r.tag, r.qte, r.plaque, r.ecriture, r.ext_plaque, r.ext_ecriture].join(';'))].join('\n');
  download(`commande_tags_${stamp()}.csv`, '﻿' + csv, 'text/csv;charset=utf-8');
};
$('#exportTxt').onclick = () => {
  const { rows, plan } = recapRows(); if (!rows.length) return toast('Aucun tag sélectionné');
  const cap = (CAP_COLORS.find(c => c.id === state.cap) || CAP_COLORS[0]).name;
  const txt = [`RÉCAPITULATIF DE COMMANDE — ${new Date().toLocaleDateString('fr-FR')}`, `Casquette : ${cap}`, `Zone velcro : ${PATCH.w} × ${PATCH.h} mm — ${total()} tag(s) (22 × 12 × 3 mm)`, '',
    ...rows.map(r => `• ${r.tag} × ${r.qte}  —  plaque ${r.plaque}, écriture ${r.ecriture}`), '',
    'Extrudeurs :', ...plan.filaments.map((h, i) => `  ${i + 1} = ${colorName(h)} (${h})`),
    ...(plan.merged.length ? ['', 'Attention : couleurs rapprochées (4 extrudeurs max) : ' + plan.merged.map(m => `${colorName(m.from)} → ${colorName(m.to)}`).join(', ')] : [])].join('\n');
  download(`commande_tags_${stamp()}.txt`, txt, 'text/plain;charset=utf-8');
};
$('#snap').onclick = () => { renderer.clear(); renderer.render(bgScene, bgCam); renderer.clearDepth(); renderer.render(scene, camera); canvas.toBlob(b => download(`casquette_${stamp()}.png`, b, 'image/png')); };

// ---------------- démarrage ----------------
(async function init() {
  await Promise.all([loadTagData(), loadEnv(), cap.ready]);
  resize(); refreshColors(); renderCaps(); layoutTags(); renderCatalog(); renderSelection(); renderExport(); goView('three', true);
  $('#loading').classList.add('done');
  window.__app = { state, scene, camera, controls, goView, slotFrames, renderer };
})();
