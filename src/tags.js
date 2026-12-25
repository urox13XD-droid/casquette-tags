import * as THREE from 'three';
import catalog from './catalog.json';
import clapCatalog from './clapcatalog.json';

export const SCALE = catalog.scale;
export const MACH = 'Machiniste';
const MACH_ONLY = ['Clap', 'Camera']; // tags réservés au clap : absents des modes casquette / plaque
export const FAMILIES = catalog.families.filter(f => !MACH_ONLY.includes(f));
export const TAGS = catalog.tags.filter(t => !MACH_ONLY.includes(t.family));
// tags machiniste : un par nom et par taille de clap (id « grand/JOUR », « petit/JOUR »)
const ORDER = ['JOUR', 'NUIT', 'SOIR', 'EXT', 'INT', 'MUET', 'RALENTI', '2 CAM', 'CAM A', 'CAM B'];
export const CLAP_NAMES = ORDER;
export const CLAP_TAGS = clapCatalog.tags.map(t => ({ ...t, family: MACH, label: t.name, title: `${t.name} (${t.size} clap)`, clap: true }));
export const TAG_BY_ID = Object.fromEntries([...TAGS, ...CLAP_TAGS].map(t => [t.id, t]));
export const TAG_SIZE = { w: 22, h: 12, plate: 2, text: 1 };

let all = null, clapAll = null;
export async function loadTagData() {
  const get = async u => new Int16Array(await (await fetch(u)).arrayBuffer());
  [all, clapAll] = await Promise.all([get('/tags.bin'), get('/clap.bin')]);
}
// Triangles bruts (Int16, 9 valeurs par triangle) d'un tag
export function tagTris(id) {
  const t = TAG_BY_ID[id]; const o = t.offset / 2, src = t.clap ? clapAll : all;
  return { plate: src.subarray(o, o + t.plate * 9), text: src.subarray(o + t.plate * 9, o + (t.plate + t.text) * 9) };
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
