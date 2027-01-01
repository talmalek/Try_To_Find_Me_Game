# Try To Find Me — High-Density 8K Hidden-Object Game

A client-side, zero-runtime-AI *Where's Wally?*-style hidden-object web game featuring an **`8192×8192` Deep Zoom** mega cruise ship illustration, **two hidden items** (**Balloon Clown** & **Ice Cream Stand**) placed randomly at perspective-matched crowd anchors, an authentic **`@pqina/flip`** split-flap timer, and a **1000% zone Hint** system.

**Live Game:** [https://talmalek.github.io/Try_To_Find_Me_Game/](https://talmalek.github.io/Try_To_Find_Me_Game/)

---

## Screenshots

| 8K Cruise Ship Map Overview | Balloon Clown — 1:1 Crowd Blend | Ice Cream Stand — 1:1 Crowd Blend |
| :---: | :---: | :---: |
| ![Map 4 Overview](docs/screenshots/map_overview.webp) | ![Clown Blend Preview](docs/screenshots/clown_blend_preview.png) | ![Ice Cream Stand Blend Preview](docs/screenshots/ice_cream_blend_preview.png) |

| 15 Verified Crowd-Matched Spawn Anchors (`0.36×` – `0.74×`) |
| :---: |
| ![Anchors Contact Sheet](docs/screenshots/anchors_contact_sheet.webp) |

---

## How the Assets Were Generated

1. **8K×8K Cruise Ship Map (`Map 4`) — Built-In Nano Banana 3 License**:
   - Generated a `1:1` Franco-Belgian *ligne claire* harbor & mega cruise ship blueprint directly via the user's built-in Antigravity license (**Nano Banana 3** `image-generator`).
   - Split into 4 quadrants (`scripts/split-blueprint.mjs`) and re-rendered each quadrant independently using Nano Banana 3 with strict edge alignment, targeting **4 × 4K quadrants** stitched into one seamless `8192×8192` master image.
   - Sliced into a `512×512` WebP Deep Zoom (`DZI`) tile pyramid (`scripts/slice-and-tile-8k.mjs`) so browsers stream only visible tiles with low RAM usage.
   - *Optional Fallback (Colab)*: If Nano Banana 3 hits its license quota (`HTTP 429`) or outputs `1024×1024` tiles instead of native `4K`, `scripts/upscale_colab.py` (`RealESRGAN_x4plus_anime_6B` on Colab T4) can be used as a fallback 4× line-art super-resolution step so `1:1 Native` stays razor-sharp.
2. **Balloon Clown Sprite**:
   - Authored cleanly in vector SVG (`assets_src/characters/clown_balloon/clown_balloon.svg` — **no Colab used**) matching the map's `3.6px` charcoal ink outlines, muted golden-hour palette, and left-down ground cast shadow.
   - Rendered to lossless transparent WebP + `256×256` avatar (`scripts/render-svg-sprite.mjs`) and verified at `1:1` next to real promenade pedestrians.
3. **Crowd-Matched Anchors (`anchors.json`)**:
   - 15 walkable crowd spots across all 4 quadrants (`0.36×` at the distant crane pier up to `0.74×` on the foreground promenade), visually verified via `scripts/verify-anchors.mjs`.

---

## How to Play

1. Hover (desktop) or tap (mobile) **Balloon Clown** in the top-center bar to preview the character at full size.
2. Press **Hide** — the clown is embedded into a random crowd spot and the **Flip Clock** starts.
3. Scroll / pinch to zoom and drag to pan across the 8K ship and harbor.
4. Need help? Press **Hint** to highlight a **1000% (10×)** circular search zone around the clown.
5. Click or tap directly on the clown to stop the clock and record your best time (`localStorage`).

---

## Tech Stack & Local Development

- **Frontend**: Vite + React + TypeScript (strict mode)
- **Deep Zoom Engine**: OpenSeadragon (`DZI` WebP tile pyramid)
- **Counter Clock**: [`@pqina/flip`](https://github.com/pqina/flip) split-flap display
- **Asset Pipeline**: `sharp` (Node.js) + `RealESRGAN_x4plus_anime_6B` (PyTorch / Colab T4)

```bash
npm install
npm run dev
```

Build for production:

```bash
npx tsc --noEmit && npm run build
```

---

## Documentation

- [Software Requirements Document (SRD)](docs/SRD.md)
- [Playbook: Adding New Maps & Characters](docs/ADDING_MAPS_AND_CHARACTERS.md)
