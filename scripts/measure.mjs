import { surfaceAt, PATCH } from '../src/cap.js';
const d = (a, b) => a.pos.distanceTo(b.pos);
const f = (u, v) => surfaceAt(u, v, 0);
console.log('largeur patch (arc, mm) bord à bord :', d(f(PATCH.off - 47.5, 0), f(PATCH.off + 47.5, 0)).toFixed(1), '(arc 95)');
console.log('hauteur patch :', d(f(PATCH.off, -30), f(PATCH.off, 30)).toFixed(1), '(arc 60)');
const a = surfaceAt(PATCH.off - 1.5 * 23.5, 0), b = surfaceAt(PATCH.off + 1.5 * 23.5, 0);
console.log('entre centres col 1 et 4 (3 pas = 70.5 attendu, corde) :', d(a, b).toFixed(1));
const c = surfaceAt(PATCH.off, -21), e = surfaceAt(PATCH.off, 21); console.log('entre centres lignes 1 et 4 (3 pas = 42 attendu) :', d(c, e).toFixed(1));
const t0 = surfaceAt(PATCH.off - 23.5, 0), t1 = surfaceAt(PATCH.off, 0); console.log('pas horizontal réel :', d(t0, t1).toFixed(2));
