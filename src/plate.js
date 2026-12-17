// Plaque supplémentaire : rectangle noir à coins arrondis + léger congé sur l'arête, avec cases 23,5 × 14 mm (tag 22 × 12 mm).
import * as THREE from 'three';

export const PITCH_U = 23.5, PITCH_V = 14, MAX_N = 8;
export const PLATE_T = 3;       // épaisseur imprimée (mm)
export const PLATE_R = 4;       // rayon des coins
const MARGIN = 5, BEVEL = 0.4;  // marge autour des tags, congé de l'arête

export const plateSize = (cols, rows) => ({ w: cols * PITCH_U - (PITCH_U - 22) + 2 * MARGIN, h: rows * PITCH_V - (PITCH_V - 12) + 2 * MARGIN });

function roundedShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s;
}
/** Plaque centrée en x/y, face avant vers +z, z de 0 à PLATE_T. grow > 0 : version agrandie (contour de sélection). */
export function plateGeometry(cols, rows, grow = 0) {
  const { w, h } = plateSize(cols, rows);
  const g = new THREE.ExtrudeGeometry(roundedShape(w - 2 * BEVEL + 2 * grow, h - 2 * BEVEL + 2 * grow, PLATE_R - BEVEL + grow), {
    depth: PLATE_T - 2 * BEVEL, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL, bevelSegments: 3, curveSegments: 10 });
  g.translate(0, 0, BEVEL); return g;
}
/** Triangles (Float32, 9 valeurs par triangle, en mm) de la plaque pour l'export 3MF */
export function plateTris(cols, rows) {
  const g = plateGeometry(cols, rows).toNonIndexed(); const a = g.attributes.position.array;
  return Float32Array.from(a, v => Math.round(v * 1000) / 1000);
}

/** Cadre de sélection : simple anneau plat autour de la plaque (rien derrière) */
export function plateRing(cols, rows, outer = 1.8, inner = 0.15) {
  const { w, h } = plateSize(cols, rows), s = roundedShape(w + 2 * outer, h + 2 * outer, PLATE_R + outer);
  s.holes.push(roundedShape(w + 2 * inner, h + 2 * inner, PLATE_R + inner)); return new THREE.ShapeGeometry(s, 10);
}
