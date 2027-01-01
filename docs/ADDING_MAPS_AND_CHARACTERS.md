# Playbook: Adding New Maps & Characters

Use this exact workflow tomorrow when adding new maps (`map_01`–`map_03`, etc.) and new characters.

---

## 1. Adding a New 8K Map (Primary: Nano Banana 3 License)

### Step A: Generate Blueprint & 4 Aligned 4K Quadrants
1. Pass a style reference image (or prompt) to the built-in Antigravity **Nano Banana 3** (`image-generator`) tool using your user license to generate the `1:1` *ligne claire* master blueprint (zero text/watermarks).
2. Split into 4 quadrants:
   ```bash
   node scripts/split-blueprint.mjs <path-to-blueprint>
   ```
3. Using **Nano Banana 3** with each quadrant as reference (`raw_tl.png`, `raw_tr.png`, `raw_bl.png`, `raw_br.png`), request **4 aligned `4K` (`4096×4096`) quadrants** with strict edge preservation, and save them as `assets_src/<map_id>/q_{tl,tr,bl,br}.png`.
4. Stitch the 4 quadrants into the `8192×8192` master canvas (`assets_src/<map_id>/master_<map_id>.png`).

> **Important Lesson:** Never stretch `1024×1024` tiles to `4096×4096` with Lanczos — `1:1 Native` zoom will look blurry.

### Step B: Slice DZI Tile Pyramid
Run `node scripts/slice-and-tile-8k.mjs` (update `SRC_DIR` / `PUBLIC_MAP_DIR` for the new `map_id`) to generate:
- `public/assets/maps/<map_id>/scene.dzi` + `scene_files/` (`512×512` WebP Q=90)
- `public/assets/maps/<map_id>/thumbnail.webp`

### Step C: Optional Fallback (Colab T4 — Only If Nano Banana 3 Fails or Hits Quota)
If Nano Banana 3 hits its license quota (`HTTP 429`) or returns `1024×1024` outputs instead of `4096×4096`, stitch the native `2048×2048` base (`master_2k.png`) and run **4× line-art super-resolution (`RealESRGAN_x4plus_anime_6B`)** on a Colab T4 GPU:
```bash
colab new --gpu T4 -s map-upscale
colab upload -s map-upscale assets_src/<map_id>/master_2k.png /content/master_2k.png
colab exec -s map-upscale -f scripts/upscale_colab.py
colab download -s map-upscale /content/master_map_04_8k.png assets_src/<map_id>/master_<map_id>.png
colab stop -s map-upscale && colab sessions
```
*(Colab is strictly a fallback — it was **not** used to generate the Balloon Clown sprite, and `Qwen-Image-2.1` is too large for a T4's system RAM.)*

### Step D: Author & Visually Verify `anchors.json`
1. Create `public/assets/maps/<map_id>/anchors.json` placing `(x, y)` **only in walkable/crowd zones** (never on water, roofs, or walls) with perspective-matched `scale`:
   - Distant piers/upper decks: `0.35` – `0.48`
   - Mid-ground decks/streets: `0.50` – `0.64`
   - Foreground promenade/crowd: `0.68` – `0.78`
2. Run `node scripts/verify-anchors.mjs` and inspect `assets_src/<map_id>/anchors_crops.png` to verify every single anchor stands cleanly next to real characters at matching height.

---

## 2. Adding a New Character

### Step A: Author Vector Sprite (or Clean RGBA Cutout)
Match the map's *ligne claire* visual rules so the character blends in:
- **Ink stroke**: `#1d1916`, `~3.6px` rounded caps/joins (`viewBox` ~`210×310`).
- **Palette**: Muted golden-hour tones (e.g., mustard `#d8b65c`, slate blue `#527fa3`, brick red `#b84437`), never neon primaries.
- **Minimal face**: Tiny dot eyes, small nose/minimal line — avoid oversized cartoon smiles.
- **Ground shadow**: Soft blurred ellipse/path angled **left-down** (`rgba(54, 49, 44, 0.36)`) matching the harbor sun angle.

### Step B: Render WebP + Avatar + `meta.json`
1. Place `<char_id>.svg` in `assets_src/characters/<char_id>/`.
2. Run `node scripts/render-svg-sprite.mjs` (adapt `CHAR_ID` to `<char_id>`) to generate:
   - `public/assets/characters/<char_id>/pose_standing.webp` (lossless RGBA)
   - `public/assets/characters/<char_id>/avatar.webp` (`256×256`)
   - `public/assets/characters/<char_id>/meta.json`
   - `assets_src/characters/<char_id>/blend_preview.png` (inspect 1:1 next to real crowd!)

> **Important Path Rule:** Keep `avatar` and `src` in `meta.json` **relative without a leading slash** (e.g., `assets/characters/<char_id>/pose_standing.webp`) so `import.meta.env.BASE_URL` resolves properly on both `localhost` and GitHub Pages.

---

## 3. Git & Deployment Rules
- **Never commit `assets_src/`**: Keep raw PNGs/masters gitignored; only `public/assets/` WebP tiles & sprites ship to GitHub.
- Pushing to `main` automatically triggers `.github/workflows/deploy.yml` and updates GitHub Pages.
