import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const SRC_DIR = path.resolve('assets_src/map_04');
const OUT_DIR = path.join(SRC_DIR, 'subtiles_raw');

const QUAD_SIZE = 1024;
const MASTER_2K = QUAD_SIZE * 2; // 2048
const TILE_SIZE = 608;
const STEP = 480; // 3 * 480 + 608 = 2048 exact

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  const master2kPath = path.join(SRC_DIR, 'master_2k.png');
  console.log('Stitching native 2048x2048 base from 4x 1024x1024 quadrants...');

  const [tl, tr, bl, br] = await Promise.all(
    ['q_tl.png', 'q_tr.png', 'q_bl.png', 'q_br.png'].map((f) =>
      sharp(path.join(SRC_DIR, f)).resize(QUAD_SIZE, QUAD_SIZE, { fit: 'fill' }).png().toBuffer()
    )
  );

  await sharp({
    create: {
      width: MASTER_2K,
      height: MASTER_2K,
      channels: 4,
      background: { r: 15, g: 23, b: 42, alpha: 1 },
    },
  })
    .composite([
      { input: tl, left: 0, top: 0 },
      { input: tr, left: QUAD_SIZE, top: 0 },
      { input: bl, left: 0, top: QUAD_SIZE },
      { input: br, left: QUAD_SIZE, top: QUAD_SIZE },
    ])
    .png()
    .toFile(master2kPath);

  console.log(`Saved ${master2kPath}`);

  let count = 0;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const left = c * STEP;
      const top = r * STEP;
      const outPath = path.join(OUT_DIR, `tile_r${r}_c${c}.png`);
      await sharp(master2kPath)
        .extract({ left, top, width: TILE_SIZE, height: TILE_SIZE })
        .png()
        .toFile(outPath);
      count++;
    }
  }

  console.log(`Extracted ${count} overlapping ${TILE_SIZE}x${TILE_SIZE} sub-tiles (step=${STEP}) into ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
