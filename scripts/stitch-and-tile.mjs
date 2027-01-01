import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const QUADRANT_SIZE = 4096;
const MASTER_SIZE = QUADRANT_SIZE * 2; // 8192x8192

const SRC_DIR = path.resolve('assets_src/map_04');
const PUBLIC_MAP_DIR = path.resolve('public/assets/maps/map_04');

async function main() {
  const inputs = {
    tl: path.join(SRC_DIR, 'q_tl.png'),
    tr: path.join(SRC_DIR, 'q_tr.png'),
    bl: path.join(SRC_DIR, 'q_bl.png'),
    br: path.join(SRC_DIR, 'q_br.png'),
  };

  for (const [key, file] of Object.entries(inputs)) {
    await fs.access(file);
    const meta = await sharp(file).metadata();
    console.log(`Quadrant ${key}: ${meta.width}x${meta.height}`);
  }

  console.log('Normalizing quadrants to 4096x4096 (Lanczos3)...');
  const [tlBuf, trBuf, blBuf, brBuf] = await Promise.all(
    [inputs.tl, inputs.tr, inputs.bl, inputs.br].map((file) =>
      sharp(file)
        .resize(QUADRANT_SIZE, QUADRANT_SIZE, {
          fit: 'fill',
          kernel: sharp.kernel.lanczos3,
        })
        .png()
        .toBuffer()
    )
  );

  const masterPath = path.join(SRC_DIR, 'master_map_04.png');
  console.log(`Stitching ${MASTER_SIZE}x${MASTER_SIZE} master canvas...`);

  await sharp({
    create: {
      width: MASTER_SIZE,
      height: MASTER_SIZE,
      channels: 4,
      background: { r: 15, g: 23, b: 42, alpha: 1 },
    },
    limitInputPixels: false,
  })
    .composite([
      { input: tlBuf, left: 0, top: 0 },
      { input: trBuf, left: QUADRANT_SIZE, top: 0 },
      { input: blBuf, left: 0, top: QUADRANT_SIZE },
      { input: brBuf, left: QUADRANT_SIZE, top: QUADRANT_SIZE },
    ])
    .png()
    .toFile(masterPath);

  console.log(`Saved master: ${masterPath}`);

  await fs.mkdir(PUBLIC_MAP_DIR, { recursive: true });
  const dziBase = path.join(PUBLIC_MAP_DIR, 'scene');

  console.log('Generating Deep Zoom tile pyramid (512x512 WebP Q=85)...');
  await sharp(masterPath, { limitInputPixels: false })
    .webp({ quality: 85 })
    .tile({
      layout: 'dz',
      size: 512,
      overlap: 1,
    })
    .toFile(dziBase);

  const thumbPath = path.join(PUBLIC_MAP_DIR, 'thumbnail.webp');
  await sharp(masterPath, { limitInputPixels: false })
    .resize(512, 512, { fit: 'cover', kernel: sharp.kernel.lanczos3 })
    .webp({ quality: 85 })
    .toFile(thumbPath);

  console.log(`DZI pyramid ready at ${dziBase}.dzi`);
  console.log(`Thumbnail ready at ${thumbPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
