// Génère un 3MF au format Orca / Bambu : 1 objet par tag, 2 pièces (plaque + texte), un extrudeur par pièce.
import { zipSync, strToU8 } from 'fflate';

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

function meshXml(tris, scale) { // tris : Int16Array (9 par triangle), sommets dédupliqués
  const map = new Map(); const verts = []; const faces = [];
  const n = tris.length / 3;
  const ids = new Array(n);
  for (let i = 0; i < n; i++) {
    const x = tris[i * 3], y = tris[i * 3 + 1], z = tris[i * 3 + 2]; const k = x + ',' + y + ',' + z;
    let id = map.get(k); if (id === undefined) { id = verts.length / 3; map.set(k, id); verts.push(x / scale, y / scale, z / scale); }
    ids[i] = id;
  }
  for (let t = 0; t < n; t += 3) { if (ids[t] !== ids[t+1] && ids[t+1] !== ids[t+2] && ids[t] !== ids[t+2]) faces.push(ids[t], ids[t+1], ids[t+2]); }
  let s = '<mesh><vertices>';
  for (let i = 0; i < verts.length; i += 3) s += `<vertex x="${+verts[i].toFixed(3)}" y="${+verts[i+1].toFixed(3)}" z="${+verts[i+2].toFixed(3)}"/>`;
  s += '</vertices><triangles>';
  for (let i = 0; i < faces.length; i += 3) s += `<triangle v1="${faces[i]}" v2="${faces[i+1]}" v3="${faces[i+2]}"/>`;
  return { xml: s + '</triangles></mesh>', faceCount: faces.length / 3 };
}

/**
 * @param items [{ name, plate:Int16Array, text:Int16Array, x, y, plateExt, textExt }]  x,y = centre du tag sur le plateau (mm)
 * @param scale facteur Int16 → mm
 * @param filaments [{hex}] jusqu'à 4 (index 0 = extrudeur 1)
 */
export function build3mf(items, scale, filaments, plateName = 'Tags casquette') {
  let objs = '', build = '', cfg = '', inst = '', id = 0;
  items.forEach((it, k) => {
    if (it.single) { // pièce unique (plaque) : un seul volume, un seul extrudeur
      const m = meshXml(it.mesh, it.scale || scale), idO = ++id;
      objs += `<object id="${idO}" type="model">${m.xml}</object>\n`;
      build += `<item objectid="${idO}" transform="1 0 0 0 1 0 0 0 1 ${it.x.toFixed(3)} ${it.y.toFixed(3)} 0" printable="1"/>\n`;
      cfg += `<object id="${idO}"><metadata key="name" value="${esc(it.name)}"/><metadata key="extruder" value="${it.ext}"/><part id="${idO}" subtype="normal_part"><metadata key="name" value="${esc(it.name)}"/><metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/><metadata key="extruder" value="${it.ext}"/><mesh_stat face_count="${m.faceCount}" edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/></part></object>\n`;
      inst += `<model_instance><metadata key="object_id" value="${idO}"/><metadata key="instance_id" value="0"/><metadata key="identify_id" value="${100 + k}"/></model_instance>\n`;
      return;
    }
    const mp = meshXml(it.plate, scale), mt = meshXml(it.text, scale);
    const idP = ++id, idT = ++id, idO = ++id;
    objs += `<object id="${idP}" type="model">${mp.xml}</object>\n<object id="${idT}" type="model">${mt.xml}</object>\n`;
    objs += `<object id="${idO}" type="model"><components><component objectid="${idP}"/><component objectid="${idT}"/></components></object>\n`;
    build += `<item objectid="${idO}" transform="1 0 0 0 1 0 0 0 1 ${it.x.toFixed(3)} ${it.y.toFixed(3)} 0" printable="1"/>\n`;
    const part = (pid, nm, ext, mesh) => `<part id="${pid}" subtype="normal_part"><metadata key="name" value="${esc(nm)}"/><metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/><metadata key="extruder" value="${ext}"/><mesh_stat face_count="${mesh.faceCount}" edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/></part>`;
    cfg += `<object id="${idO}"><metadata key="name" value="${esc(it.name)}"/><metadata key="extruder" value="${it.plateExt}"/>${part(idP, it.name + ' plaque', it.plateExt, mp)}${part(idT, it.name + ' texte', it.textExt, mt)}</object>\n`;
    inst += `<model_instance><metadata key="object_id" value="${idO}"/><metadata key="instance_id" value="0"/><metadata key="identify_id" value="${100 + k}"/></model_instance>\n`;
  });

  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">
<metadata name="Application">BambuStudio-02.00.00.00</metadata>
<metadata name="BambuStudio:3mfVersion">1</metadata>
<metadata name="Title">${esc(plateName)}</metadata>
<resources>
${objs}</resources>
<build>
${build}</build>
</model>`;
  const modelSettings = `<?xml version="1.0" encoding="UTF-8"?>
<config>
${cfg}<plate><metadata key="plater_id" value="1"/><metadata key="plater_name" value="${esc(plateName)}"/><metadata key="locked" value="false"/>
${inst}</plate>
</config>`;
  const files = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="text/xml"/></Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`),
    '3D/3dmodel.model': strToU8(model),
    'Metadata/model_settings.config': strToU8(modelSettings),
  };
  return zipSync(files, { level: 6 });
}
