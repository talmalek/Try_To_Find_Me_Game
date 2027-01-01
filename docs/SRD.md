# Software Requirements Document (SRD): Try To Find Me Game

## 1. System Overview
A client-side, zero-runtime-AI hidden-object web game inspired by *Where's Wally?*. Players explore an `8192×8192` Deep Zoom (`DZI`) illustration, press **Hide** to spawn a character in a random crowd-matched anchor, and locate/click the hidden character against a live split-flap timer.

```mermaid
flowchart TD
    A["App Mount (React + Vite)"] --> B["Load anchors.json & meta.json via BASE_URL"]
    B --> C["OpenSeadragon 8192x8192 DZI Viewer"]
    D["User Clicks Hide / Hide Again"] --> E["Pick Random Anchor (!= lastAnchorId)"]
    E --> F["Compute Bottom-Center Sprite Rect & Hitbox"]
    F --> G["Embed Sprite Overlay (pointer-events: none) + Start FlipClock"]
    G --> H{"User Clicks Map (evt.quick)"}
    H -->|"Hitbox + 12px Screen Padding Match"| I["Stop FlipClock + Save Best + Show Found Ring + Victory Card"]
    H -->|"Miss"| J["Increment Misclicks + Ripple + Tick Sound"]
    D2["User Toggles Hint"] --> K["Render 1000% (10x Diameter) Dashed Search Zone Circle"]
```

---

## 2. Functional Requirements

| ID | Requirement | Implementation |
|---|---|---|
| **FR-1** | **8K Deep Zoom Exploration** | Serve `8192×8192` map as `512×512` WebP DZI tiles (`overlap: 1`) via OpenSeadragon (`maxZoomPixelRatio: 2.0`, `constrainDuringPan: true`). |
| **FR-2** | **Crowd-Matched Random Placement** | `Hide` selects a random anchor from `anchors.json` (excluding previous round), applying perspective `scale`, `brightness`, and `rotationDeg`. |
| **FR-3** | **Stealth Sprite Compositing** | Sprite renders as an OpenSeadragon overlay (`draggable=false`, `pointer-events: none`, `user-select: none`) with no hover cursor change. |
| **FR-4** | **Drag-Safe Hit Detection** | `canvas-click` checks `evt.quick` to ignore pan gestures, maps pointer to `8192×8192` coords, and tests `hitboxRect` + `12px` screen-space padding. |
| **FR-5** | **Split-Flap Counter Clock** | `@pqina/flip` (`FlipClock.tsx`) displays elapsed `MM:SS` in top-center HUD; stops immediately on find and persists best time in `localStorage`. |
| **FR-6** | **1000% Range Hint Circle** | `Hint` draws a dashed circle with diameter `10×` (`radius = 5×`) of the target sprite, randomly offset up to `±30%` so the player still searches. |
| **FR-7** | **Target Hover/Tap Preview** | Hovering (desktop) or tapping (mobile) the target pill opens an out-of-flow enlarged sprite card without shifting the HUD bar. |
| **FR-8** | **Mobile & Desktop Support** | Responsive CSS Grid (`@media (max-width: 720px)`), `100dvh`, `viewport-fit=cover` safe-area insets, pinch-to-zoom, and `40px` min tap targets. |

---

## 3. Data Schemas

### `anchors.json` (Per Map)
```ts
export interface SpawnAnchor {
  id: string;
  x: number;           // Bottom-center X in 0..8192 master pixel space
  y: number;           // Bottom-center Y in 0..8192 master pixel space
  scale: number;       // Perspective scale (0.36 to 0.74 for Map 4)
  rotationDeg?: number;
  brightness?: number;
  zone?: "street" | "window" | "rooftop" | "balcony" | "crowd";
  difficulty?: "easy" | "medium" | "hard";
  allowedPoses?: string[];
}
```

### `meta.json` (Per Character)
```ts
export interface CharacterMeta {
  id: string;
  displayName: string;
  avatar: string;      // Relative path from BASE_URL
  baseHeightPx: number;
  poses: {
    id: string;
    src: string;       // Relative path from BASE_URL
    hitbox: { x: number; y: number; w: number; h: number }; // Normalized 0..1
  }[];
}
```

---

## 4. Asset Pipeline & Non-Functional Requirements
- **Primary Asset Workflow (Nano Banana 3 License)**: Master maps and 4 aligned `4K` quadrants are generated via the user's built-in Antigravity **Nano Banana 3** license and sliced into WebP DZI tiles. Character sprites use matched *ligne claire* SVG (`render-svg-sprite.mjs`) or Nano Banana 3 when quota allows. Colab T4 (`RealESRGAN_x4plus_anime_6B`) is strictly an optional fallback if license quota (`HTTP 429`) is exhausted or tiles need 4× super-resolution.
- **Zero Runtime Network/AI**: All tiles, sprites, and JSON load statically from `public/assets/`.
- **Strict TypeScript**: `tsc -b` with `noUnusedLocals`, `noUnusedParameters`, and zero `any` types.
- **Resource Safety**: OpenSeadragon viewers, `Tick.DOM` instances, and `requestAnimationFrame` loops are destroyed/cancelled cleanly on unmount.
- **Relative Base Support**: `vite.config.ts` uses `base: './'` and `import.meta.env.BASE_URL` for subpath deployments (GitHub Pages).
