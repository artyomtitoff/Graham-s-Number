# GRAHAM'S NUMBER — Infinite Scale Explorer

An interactive, infinite-feeling zoom experience over a square grid containing
**Graham's number (G) of tiles along each side** — visualized without ever
storing or enumerating the tiles.

## How it works

- **GPU procedural rendering** — a single WebGL2 full-screen shader generates
  every tile from its coordinates. No tiles are stored in memory.
- **Hierarchical zoom** — the scale is represented as a *power tower* of tens
  (`10^m`, `10^(10^m)`, …) mapped from a continuous zoom parameter, so the
  zoom range spans from ~2 tiles per side up to a symbolic state representing
  the entire `G × G` grid. No floating-point coordinate is used for the full
  range; the indicator shows symbolic notation for values that cannot be
  represented as numbers.
- **Deterministic, self-similar colors** — each tile's color is a function of
  its coordinates (a periodic, hierarchical 6-color pattern), so the same
  location always has the same color at every zoom level.
- **Statistical aggregation** — when tiles fall below a single pixel, the
  shader averages sub-samples; when far below a pixel it uses the global
  average color, so the view stays mathematically honest.
- **Six palettes** — OCEAN, SUNSET, FOREST, NORDIC, NEON, EARTH. Switching
  updates the whole visualization instantly while preserving zoom and camera.

## Controls

- Pinch (touch) / mouse wheel (desktop) to zoom
- Drag to pan
- `+` / `−` buttons and the slider for precise zoom
- Double-tap to zoom in (mobile)
- **Fit Grid** — jump to the full `G × G` view
- **Reset** — return to the starting view
- **Fullscreen**

## Develop

```bash
npm install
npm run dev      # local dev server
npm run build    # production build into dist/
npm run preview  # preview the production build
```

## Deploy (GitHub Pages)

A workflow in `.github/workflows/deploy.yml` builds the site and publishes it
to GitHub Pages on every push. In the repository **Settings → Pages**, set the
**Source** to **“GitHub Actions”**. The site is then served from:

```
https://artyomtitoff.github.io/Graham-s-Number/
```

The build uses relative asset paths, so it works on any static host with no
host-specific configuration.
