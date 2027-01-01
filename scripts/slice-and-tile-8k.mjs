import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';

const SRC_DIR = path.resolve('assets_src/map_04');
const MASTER_8K = path.join(SRC_DIR, 'master_map_04.png');
const PUBLIC_MAP_DIR = path.resolve('public/assets/maps/map_04');
const QUAD_SIZE = 4096;
const MASTER_SIZE = 8192;

async function trashIfExists(targetPath) {
  try {
    await fs.access(targetPath);
    execFileSync('trash', [targetPath]);
  } catch {
    // does not exist
  }
}

async function main() {
  const meta = await sharp(MASTER_8K, { limitInputPixels: false }).metadata();
  if (meta.width !== MASTER_SIZE || meta.height !== MASTER_SIZE) {
    throw new Error(`Expected ${MASTER_SIZE}x${MASTER_SIZE}, got ${meta.width}x${meta.height}`);
  }
  console.log(`Verified master: ${meta.width}x${meta.height}`);

  const quadrants = [
    { key: 'tl', left: 0, top: 0, out: path.join(SRC_DIR, 'q_tl_4k.png') },
    { key: 'tr', left: QUAD_SIZE, top: 0, out: path.join(SRC_DIR, 'q_tr_4k.png') },
    { key: 'bl', left: 0, top: QUAD_SIZE, out: path.join(SRC_DIR, 'q_bl_4k.png') },
    { key: 'br', left: QUAD_SIZE, top: QUAD_SIZE, out: path.join(SRC_DIR, 'q_br_4k.png') },
  ];

  // Clean old DZI outputs via trash (non-destructive)
  await fs.mkdir(PUBLIC_MAP_DIR, { recursive: true });
  await trashIfExists(path.join(PUBLIC_MAP_DIR, 'scene.dzi'));
  await trashIfExists(path.join(PUBLIC_MAP_DIR, 'scene_files'));
  await trashIfExists(path.join(PUBLIC_MAP_DIR, 'quadrants'));
  await fs.mkdir(path.join(PUBLIC_MAP_DIR, 'quadrants'), { recursive: true });

  // 1. Slice 4 exact 4096x4096 quadrant PNGs + per-quadrant DZI pyramids + overview WebP tiles
  for (const q of quadrants) {
    console.log(`Slicing ${q.key} -> ${q.out} (4096x4096)...`);
    await sharp(MASTER_8K, { limitInputPixels: false })
      .extract({ left: q.left, top: q.top, width: QUAD_SIZE, height: QUAD_SIZE })
      .png({ compressionLevel: 5 })
      .toFile(q.out);

    const qPublicDir = path.join(PUBLIC_MAP_DIR, 'quadrants', q.key);
    await fs.mkdir(qPublicDir, { recursive: true });

    console.log(`Building DZI pyramid for quadrant ${q.key}...`);
    await sharp(q.out, { limitInputPixels: false })
      .webp({ quality: 90 })
      .tile({ layout: 'dz', size: 512, overlap: 1 })
      .toFile(path.join(qPublicDir, 'scene'));

    // 1024x1024 crisp preview tile for the Fit-Map 2x2 interactive selector
    await sharp(q.out, { limitInputPixels: false })
      .resize(1024, 1024, { fit: 'fill', kernel: sharp.kernel.lanczos3 })
      .webp({ quality: 90 })
      .toFile(path.join(qPublicDir, 'preview.webp'));
  }

  // 2. Extract 1024x1024 1:1 native verification crop from crowded promenade in q_bl_4k
  const cropPath = path.join(SRC_DIR, 'verify_1to1_crop.png');
  await sharp(path.join(SRC_DIR, 'q_bl_4k.png'), { limitInputPixels: false })
    .extract({ left: 1024, top: 1024, width: 1024, height: 1024 })
    .png()
    .toFile(cropPath);
  console.log(`Saved 1:1 verification crop: ${cropPath}`);

  // 3. Also rebuild full 8192x8192 DZI pyramid and thumbnail
  console.log('Building full 8192x8192 DZI pyramid (512x512 WebP Q=90)...');
  await sharp(MASTER_8K, { limitInputPixels: false })
    .webp({ quality: 90 })
    .tile({ layout: 'dz', size: 512, overlap: 1 })
    .toFile(path.join(PUBLIC_MAP_DIR, 'scene'));

  await sharp(MASTER_8K, { limitInputPixels: false })
    .resize(512, 512, { fit: 'cover', kernel: sharp.kernel.lanczos3 })
    .webp({ quality: 88 })
    .toFile(path.join(PUBLIC_MAP_DIR, 'thumbnail.webp'));

  console.log('DONE: 4x 4096x4096 PNGs, 4x quadrant DZI pyramids, and full 8K DZI pyramid ready.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
