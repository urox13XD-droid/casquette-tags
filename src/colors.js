export const PRESETS = [
  ['Noir', '#16171a'], ['Blanc', '#f2f2f0'], ['Gris', '#8a8d91'], ['Argent', '#c3c6cb'], ['Or', '#d4a63a'], ['Rouge', '#d12a2a'],
  ['Orange', '#f07c1c'], ['Jaune', '#f2c81c'], ['Vert', '#2e9e4f'], ['Turquoise', '#19a7b8'], ['Bleu', '#2255c8'], ['Violet', '#7a3fb5'],
  ['Rose', '#e86aa6'], ['Marron', '#7a4a2b'], ['Vert clair', '#8bd34a'], ['Bleu clair', '#6bb7ee'], ['Beige', '#d8c7a0'], ['Bordeaux', '#7d1d2e'],
];
export const colorName = hex => (PRESETS.find(p => p[1].toLowerCase() === hex.toLowerCase()) || [null])[0] || hex.toUpperCase();
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const dist = (a, b) => { const x = rgb(a), y = rgb(b); return (x[0]-y[0])**2 + (x[1]-y[1])**2 + (x[2]-y[2])**2; };

// Associe les couleurs utilisées à 4 extrudeurs max (Snapmaker U1). Les couleurs en trop sont rapprochées de la plus proche.
export function assignExtruders(colorUsage) { // colorUsage: Map hex -> nombre de pièces
  const list = [...colorUsage.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);
  const main = list.slice(0, 4), merged = [];
  const map = new Map(main.map((h, i) => [h, i + 1]));
  for (const h of list.slice(4)) {
    let best = main[0]; for (const m of main) if (dist(h, m) < dist(h, best)) best = m;
    map.set(h, map.get(best)); merged.push({ from: h, to: best });
  }
  return { filaments: main, map, merged };
}
