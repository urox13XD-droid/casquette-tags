// Clap de cinéma (claquette) : face avant imprimée comme un clap classique, dos blanc qui reçoit les tags machiniste.
import * as THREE from 'three';

export const CLAP_SIZES = { grand: { W: 280 }, petit: { W: 190 } };
export const CLAP_T = 5; // épaisseur (mm)
export const CLAP_OPEN = 30 * Math.PI / 180; // la claquette du bas est ouverte
// dessin de référence en « pixels » : 472 de large, 318 de haut (tableau) + 78 (claquette en bas)
const PW = 472, PB = 318, PS = 88, PH = PS / 2, PIVOT = 53; // PH : hauteur d'une claquette, PIVOT : axe (x) de la charnière
/** hauteur (mm) dont la claquette ouverte descend sous le bas du clap fermé */
export const clapDrop = size => { const { W, k } = clapDims(size); return (W - PIVOT * k) * Math.sin(CLAP_OPEN) - 5 * k + 2; };
export const clapDims = size => { const W = CLAP_SIZES[size].W, k = W / PW; return { W, H: (PB + PS) * k, k, cy: (PB + PS) * k / 2 }; };

function canvasTex(w, h, draw, S = 4) {
  const c = document.createElement('canvas'); c.width = w * S; c.height = h * S; const g = c.getContext('2d'); g.scale(S, S); draw(g);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const boardTex = () => canvasTex(PW, PB, g => {
  g.fillStyle = '#ecece9'; g.fillRect(0, 0, PW, PB); g.fillStyle = g.strokeStyle = '#111'; g.textBaseline = 'alphabetic'; g.translate(0, -28); // écritures tout en haut du tableau
  const line = (x0, y0, x1, y1) => { g.lineWidth = 2.6; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const txt = (s, x, y, size) => { g.font = `600 ${size}px "Palatino", "Optima", Georgia, serif`; g.fillText(s, x, y); };
  const caps = (s, x, y, big = 24, small = 18) => { g.font = `600 ${big}px "Palatino", Georgia, serif`; g.fillText(s[0], x, y); const w = g.measureText(s[0]).width; g.font = `600 ${small}px "Palatino", Georgia, serif`; g.fillText(s.slice(1), x + w, y); };
  caps('DATE', 10, 57); txt('NUIT', 305, 57, 23); txt('JOUR', 392, 57, 23);
  line(10, 66, 457, 66); line(288, 34, 288, 66); line(381, 34, 381, 66);
  caps('PRODUCTION', 10, 85); line(10, 115, 457, 115); caps('FILM', 10, 137); line(10, 150, 457, 150);
  txt('M.en Scène', 11, 168, 18); txt('Dir. Photo', 240, 168, 18); line(10, 198, 457, 198);
  txt('SEQUENCE', 11, 214, 19); txt('PRISE', 240, 214, 19); line(233, 150, 233, 334);
});
const stickTex = dir => canvasTex(PW, PH, g => { // noir strié de blanc ; dir 1 : « \ » (fixe), -1 : « / » (mobile)
  g.fillStyle = '#0d0d0f'; g.fillRect(0, 0, PW, PH); g.fillStyle = '#ecece9';
  for (let x = 118; x < PW - 30; x += 76) { const t = dir > 0 ? x : x + 34, b = dir > 0 ? x + 34 : x; g.beginPath(); g.moveTo(t, 4); g.lineTo(t + 30, 4); g.lineTo(b + 30, PH - 4); g.lineTo(b, PH - 4); g.fill(); }
});
function rounded(w, h, rt, rb) { // rectangle centré, rayons haut / bas
  const s = new THREE.Shape(), x = w / 2, y = h / 2;
  s.moveTo(-x + rb, -y); s.lineTo(x - rb, -y); s.absarc(x - rb, -y + rb, rb, -Math.PI / 2, 0); s.lineTo(x, y - rt); s.absarc(x - rt, y - rt, rt, 0, Math.PI / 2);
  s.lineTo(-x + rt, y); s.absarc(-x + rt, y - rt, rt, Math.PI / 2, Math.PI); s.lineTo(-x, -y + rb); s.absarc(-x + rb, -y + rb, rb, Math.PI, Math.PI * 1.5); return s;
}
const ringMat = new THREE.MeshBasicMaterial({ color: '#ff3b2f', side: THREE.DoubleSide, toneMapped: false });
export function buildClap() {
  // blanc « vrai » : surtout auto-éclairé, pour que le décor ne teinte pas le clap
  const paint = (color, map) => new THREE.MeshStandardMaterial({ color: '#2a2a2a', map, emissive: color, emissiveMap: map, emissiveIntensity: 0.82, roughness: 0.6, envMapIntensity: 0.12, toneMapped: false });
  const root = new THREE.Group(), white = paint('#eeeeea', null);
  const black = new THREE.MeshStandardMaterial({ color: '#101012', roughness: 0.4, envMapIntensity: 0.3 }), steel = new THREE.MeshStandardMaterial({ color: '#c8c8cc', roughness: 0.25, metalness: 1 });
  const front = paint('#ffffff', boardTex()), stripes = paint('#ffffff', stickTex(1)), stripesLow = paint('#ffffff', stickTex(-1));
  let back = null, ring = null;
  function setSize(size) {
    root.traverse(m => m.geometry && m.geometry.dispose()); root.clear();
    const { W, H, k, cy } = clapDims(size), hb = PB * k, hs = PS * k, ph = PH * k;
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; root.add(m); return m; };
    const slab = (w, h, rt, rb, d) => new THREE.ExtrudeGeometry(rounded(w, h, rt, rb), { depth: d, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -d / 2);
    add(slab(W, hb, 16 * k, 0.5, CLAP_T), white, 0, hs + hb / 2, 0);
    add(slab(W, ph - 0.6 * k, 1.5 * k, 1.5 * k, CLAP_T), black, 0, ph + ph / 2, 0); // claquette fixe
    const face = (mat, x, y, side) => { const m = add(new THREE.PlaneGeometry(W - 3 * k, ph - 3 * k), mat, x, y, side * (CLAP_T / 2 + 0.15)); if (side < 0) m.rotation.y = Math.PI; return m; }; // recto (1) et verso (-1)
    face(stripes, 0, ph + ph / 2, 1); face(stripes, 0, ph + ph / 2, -1);
    // claquette mobile, ouverte autour de l'axe de la charnière
    const pivot = new THREE.Group(); pivot.position.set(-W / 2 + PIVOT * k, ph, 0); pivot.rotation.z = -CLAP_OPEN; root.add(pivot);
    for (const m of [add(slab(W, ph - 0.6 * k, 1.5 * k, 3 * k, CLAP_T), black, W / 2 - PIVOT * k, -ph / 2, 0), face(stripesLow, W / 2 - PIVOT * k, -ph / 2, 1), face(stripesLow, W / 2 - PIVOT * k, -ph / 2, -1)]) pivot.add(m);
    add(new THREE.PlaneGeometry(W - 2, hb - 16 * k), front, 0, hs + (hb - 16 * k) / 2, CLAP_T / 2 + 0.15);
    // charnière noire et ses trois vis, en bas à gauche de la face avant
    const px = x => (x - PW / 2) * k, py = y => (PB + PS - y) * k; // y compté depuis le haut du dessin complet
    for (const side of [1, -1]) { // la charnière et ses vis sur les deux faces
      add(slab(96 * k, 74 * k, 10 * k, 10 * k, 3), black, px(53), py(PB + PH), side * (CLAP_T / 2 + 1.5));
      for (const [x, y] of [[19, PB + 22], [19, PB + 66], [86, PB + 22]]) add(new THREE.CylinderGeometry(5.5 * k, 5.5 * k, 2, 20).rotateX(Math.PI / 2), steel, px(x), py(y), side * (CLAP_T / 2 + 3.4));
    }
    // surface invisible du dos, pour poser / glisser les tags
    back = add(new THREE.PlaneGeometry(W, H).rotateY(Math.PI), new THREE.MeshBasicMaterial({ visible: false }), 0, cy, -CLAP_T / 2 - 0.05); back.castShadow = false;
    // cadre rouge autour du clap sélectionné (quand les deux sont là)
    const sh = rounded(W + 9, H + 9, 16 * k + 4.5, 6 * k + 4.5); sh.holes.push(rounded(W + 3, H + 3, 16 * k + 1.5, 6 * k + 1.5));
    ring = add(new THREE.ShapeGeometry(sh, 10), ringMat, 0, cy, 0); ring.castShadow = ring.receiveShadow = false; ring.visible = false;
  }
  return { root, setSize, get back() { return back; }, get ring() { return ring; } };
}
