import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const SRC_DIR = path.resolve('assets_src/map_04');
const HD_DIR = path.join(SRC_DIR, 'subtiles_hd');
const OUT_PATH = path.join(SRC_DIR, 'master_4k.png');

const CANVAS_SIZE = 4096;
const TILE_OUT = 1216; // 608 * 2
const STEP = 960;      // 480 * 2 -> 3 * 960 + 1216 = 4096 exact
const OVERLAP = TILE_OUT - STEP; // 256px overlap zone
const FEATHER_HALF = 24; // 48px cosine feather ramp centered on seam (128px into overlap)

// Weight function for a tile spanning [0, TILE_OUT) along one axis.
// At interior boundaries, seam sits at center of overlap: OVERLAP / 2 = 128px from tile edge.
function axisWeight(pos, hasLowNeighbor, hasHighNeighbor) {
  let w = 1.0;
  const seam = OVERLAP / 2;
  if (hasLowNeighbor) {
    const start = seam - FEATHER_HALF;
    const end = seam + FEATHER_HALF;
    if (pos <= start) return 0;
    if (pos < end) {
      const t = (pos - start) / (end - start);
      w *= 0.5 - 0.5 * Math.cos(Math.PI * t);
    }
  }
  if (hasHighNeighbor) {
    const d = TILE_OUT - 1 - pos;
    const start = seam - FEATHER_HALF;
    const end = seam + FEATHER_HALF;
    if (d <= start) return 0;
    if (d < end) {
      const t = (d - start) / (end - start);
      w *= 0.5 - 0.5 * Math.cos(Math.PI * t);
    }
  }
  return w;
}

async function main() {
  const accum = new Float32Array(CANVAS_SIZE * CANVAS_SIZE * 3);
  const weightSum = new Float32Array(CANVAS_SIZE * CANVAS_SIZE);

  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const filePath = path.join(HD_DIR, `tile_r${r}_c${c}.png`);
      await fs.access(filePath);
      const { data } = await sharp(filePath)
        .resize(TILE_OUT, TILE_OUT, { fit: 'fill', kernel: sharp.kernel.lanczos3 })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      const hasLeft = c > 0;
      const hasRight = c < 3;
      const hasTop = r > 0;
      const hasBottom = r < 3;

      const wx = new Float32Array(TILE_OUT);
      const wy = new Float32Array(TILE_OUT);
      for (let i = 0; i < TILE_OUT; i++) {
        wx[i] = axisWeight(i, hasLeft, hasRight);
        wy[i] = axisWeight(i, hasTop, hasBottom);
      }

      const ox = c * STEP;
      const oy = r * STEP;

      for (let y = 0; y < TILE_OUT; y++) {
        const wyVal = wy[y];
        if (wyVal === 0) continue;
        const canvasRow = (oy + y) * CANVAS_SIZE;
        const tileRow = y * TILE_OUT * 3;
        for (let x = 0; x < TILE_OUT; x++) {
          const w = wyVal * wx[x];
          if (w === 0) continue;
          const ci = canvasRow + ox + x;
          const ci3 = ci * 3;
          const ti3 = tileRow + x * 3;
          accum[ci3] += data[ti3] * w;
          accum[ci3 + 1] += data[ti3 + 1] * w;
          accum[ci3 + 2] += data[ti3 + 2] * w;
          weightSum[ci] += w;
        }
      }
      console.log(`Blended tile_r${r}_c${c}`);
    }
  }

  const outBuf = Buffer.allocUnsafe(CANVAS_SIZE * CANVAS_SIZE * 3);
  const totalPixels = CANVAS_SIZE * CANVAS_SIZE;
  for (let i = 0; i < totalPixels; i++) {
    const w = weightSum[i] || 1;
    const i3 = i * 3;
    outBuf[i3] = Math.min(255, Math.max(0, Math.round(accum[i3] / w)));
    outBuf[i3 + 1] = Math.min(255, Math.max(0, Math.round(accum[i3 + 1] / w)));
    outBuf[i3 + 2] = Math.min(255, Math.max(0, Math.round(accum[i3 + 2] / w)));
  }

  await sharp(outBuf, {
    raw: { width: CANVAS_SIZE, height: CANVAS_SIZE, channels: 3 },
  })
    .png({ compressionLevel: 6 })
    .toFile(OUT_PATH);

  console.log(`Saved seamless 4K master to ${OUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
