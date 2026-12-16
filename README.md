# Casquette Tags Filtres — configurateur 3D

Simulateur web (Three.js + Vite) : on choisit des tags de filtres caméra (22 × 12 × 3 mm), on règle les couleurs
par famille (plaque + écriture), on prévisualise sur une casquette (3 coloris) puis on exporte :

- un **3MF** pour Snapmaker Orca / OrcaSlicer (1 objet par tag, 2 pièces : plaque 2 mm + écriture 1 mm, un extrudeur par couleur, 4 max, à plat sur le plateau 270 × 270 mm) ;
- un **récapitulatif** de commande (.csv / .txt) et une capture .png.

## Lancer

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # dist/ (déployable tel quel sur Vercel)
```

## Données

`public/tags.bin` + `src/catalog.json` sont générés depuis les 130 STL :

```bash
node scripts/convert-stl.mjs /chemin/vers/dossier_stl
node scripts/check.mjs      # vérifie que plaque et texte sont des volumes étanches
```

Le script sépare la plaque (z ≤ 2 mm) du texte (z > 2 mm) et referme chaque pièce pour que les deux volumes soient étanches dans le slicer.

## Notes

- La casquette est **procédurale** (aucun modèle externe, donc aucune licence) : `src/cap.js`. La zone velcro 95 × 60 mm épouse la calotte, grille 4 × 4 (pas 23,75 × 15 mm).
- Maximum 16 tags (quantité comprise) = capacité de la zone velcro.

## Fond et lumière

Fond de plateau : HDRI « Ferndale Studio 03 » (Poly Haven, licence CC0, Dimitrios Savva / Greg Zaal), `public/env/studio.hdr`.
