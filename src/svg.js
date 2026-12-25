// Export SVG pour gravure laser (Wooden Tag) : contour du tag en rouge (découpe) + écriture en noir (gravure, sans relief).
// Les contours sont retrouvés depuis les STL : arêtes frontières des faces du dessous de la plaque / du dessus du texte.

function loops(tris, face) { // tris : Int16Array (9 valeurs par triangle) ; face : 'min' | 'max' (z extrême retenu)
  const n = tris.length / 9; let z0 = face === 'min' ? Infinity : -Infinity;
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const z = tris[i * 9 + k * 3 + 2]; z0 = face === 'min' ? Math.min(z0, z) : Math.max(z0, z); }
  const key = (x, y) => x + ',' + y, dir = new Map();
  for (let i = 0; i < n; i++) {
    const o = i * 9; if (!(tris[o + 2] === z0 && tris[o + 5] === z0 && tris[o + 8] === z0)) continue;
    const P = [0, 1, 2].map(k => [tris[o + k * 3], tris[o + k * 3 + 1]]);
    for (let k = 0; k < 3; k++) { const a = P[k], b = P[(k + 1) % 3]; dir.set(key(...a) + '>' + key(...b), { a, b, ka: key(...a), kb: key(...b) }); }
  }
  // arêtes frontières orientées : celles dont l'arête inverse n'existe pas ; chaînées dans leur sens (pas de mélange aux points de contact)
  const out_ = new Map(), bnd = [];
  for (const e of dir.values()) if (!dir.has(e.kb + '>' + e.ka)) { bnd.push(e); if (!out_.has(e.ka)) out_.set(e.ka, []); out_.get(e.ka).push(e); }
  const out = [];
  for (const e0 of bnd) {
    if (e0.used) continue; e0.used = true; const pts = [e0.a]; let cur = e0;
    for (let guard = 0; guard < 1e6; guard++) {
      pts.push(cur.b); if (cur.kb === e0.ka) { pts.pop(); break; }
      const nx = (out_.get(cur.kb) || []).find(e => !e.used); if (!nx) break; nx.used = true; cur = nx;
    }
    // retire les points alignés
    const clean = pts.filter((p, i) => { const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length]; return (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]) !== 0; });
    if (clean.length > 2) out.push(clean);
  }
  return out;
}
const pathD = (ls, scale) => ls.map(l => 'M' + l.map(p => (p[0] / scale).toFixed(2) + ' ' + (-p[1] / scale).toFixed(2)).join('L') + 'Z').join('');

/** @param items [{ plate:Int16Array, text:Int16Array, x, y }] x,y en mm (y vers le haut) */
export function buildSvg(items, scale, title = 'Wooden Tag') {
  if (!items.length) return '';
  const pad = 14;
  const x0 = Math.min(...items.map(i => i.x - (i.w ? i.w / 2 + 3 : pad))), x1 = Math.max(...items.map(i => i.x + (i.w ? i.w / 2 + 3 : pad))), y0 = Math.min(...items.map(i => -i.y - (i.h ? i.h / 2 + 3 : pad))), y1 = Math.max(...items.map(i => -i.y + (i.h ? i.h / 2 + 3 : pad)));
  const cache = new Map();
  const shape = it => { const k = it.name; if (!cache.has(k)) cache.set(k, { cut: pathD(loops(it.plate, 'min'), scale), eng: pathD(loops(it.text, 'max'), scale) }); return cache.get(k); };
  const body = items.map(it => { const s = shape(it);
    return `<g transform="translate(${it.x.toFixed(2)} ${(-it.y).toFixed(2)})" id="${it.name.replace(/[^\w-]+/g, '_')}"><path d="${s.cut}" fill="none" stroke="#ff0000" stroke-width="0.1"/><path d="${s.eng}" fill="#000000" fill-rule="evenodd" stroke="none"/></g>`; }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${(x1 - x0).toFixed(2)}mm" height="${(y1 - y0).toFixed(2)}mm" viewBox="${x0.toFixed(2)} ${y0.toFixed(2)} ${(x1 - x0).toFixed(2)} ${(y1 - y0).toFixed(2)}">\n<title>${title}</title>\n<!-- rouge = découpe du contour (0,1 mm) · noir = gravure de l'écriture (sans relief) -->\n${body}\n</svg>\n`;
}
