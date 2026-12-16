import * as THREE from 'three';
import catalog from './catalog.json';

export const SCALE = catalog.scale;
export const FAMILIES = catalog.families;
export const TAGS = catalog.tags;
export const TAG_BY_ID = Object.fromEntries(TAGS.map(t => [t.id, t]));
export const TAG_SIZE = { w: 22, h: 12, plate: 2, text: 1 };

let all = null;
export async function loadTagData() {
  const buf = await (await fetch('/tags.bin')).arrayBuffer();
  all = new Int16Array(buf);
}
// Triangles bruts (Int16, 9 valeurs par triangle) d'un tag
export function tagTris(id) {
  const t = TAG_BY_ID[id]; const o = t.offset / 2;
  return { plate: all.subarray(o, o + t.plate * 9), text: all.subarray(o + t.plate * 9, o + (t.plate + t.text) * 9) };
}
const geoCache = new Map();
function toGeo(tris) {
  const a = new Float32Array(tris.length); for (let i = 0; i < a.length; i++) a[i] = tris[i] / SCALE;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.computeVertexNormals(); return g;
}
export function tagGeometries(id) {
  let g = geoCache.get(id);
  if (!g) { const { plate, text } = tagTris(id); g = { plate: toGeo(plate), text: toGeo(text) }; geoCache.set(id, g); }
  return g;
}
