import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const CHAR_ID = 'ice_cream_stand';
const SRC_DIR = path.resolve(`assets_src/characters/${CHAR_ID}`);
const PUB_DIR = path.resolve(`public/assets/characters/${CHAR_ID}`);
const SVG_PATH = path.join(SRC_DIR, `${CHAR_ID}.svg`);
const SCENE_REF = path.resolve('assets_src/map_04/verify_1to1_crop.png');
const DOCS_SHOT = path.resolve('docs/screenshots/ice_cream_blend_preview.png');

const TARGET_HEIGHT = 384;

async function main() {
  await fs.mkdir(SRC_DIR, { recursive: true });
  await fs.mkdir(PUB_DIR, { recursive: true });
  await fs.mkdir(path.dirname(DOCS_SHOT), { recursive: true });

  const svgBuf = await fs.readFile(SVG_PATH);

  const spriteRendered = await sharp(svgBuf, { density: 288 })
    .resize({ height: TARGET_HEIGHT, kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer({ resolveWithObject: true });

  const w = spriteRendered.info.width;
  const h = spriteRendered.info.height;

  const srcPngOut = path.join(SRC_DIR, 'pose_standing.png');
  const pubWebpOut = path.join(PUB_DIR, 'pose_standing.webp');
  const pubAvatarOut = path.join(PUB_DIR, 'avatar.webp');
  const metaOut = path.join(PUB_DIR, 'meta.json');

  await fs.writeFile(srcPngOut, spriteRendered.data);
  await sharp(spriteRendered.data).webp({ lossless: true }).toFile(pubWebpOut);

  await sharp({
    create: { width: 256, height: 256, channels: 4, background: { r: 241, g: 245, b: 249, alpha: 1 } },
  })
    .composite([
      {
        input: await sharp(svgBuf, { density: 288 })
          .resize({ width: 224, height: 224, fit: 'inside' })
          .png()
          .toBuffer(),
        gravity: 'center',
      },
    ])
    .webp({ quality: 95 })
    .toFile(pubAvatarOut);

  // Relative paths for GitHub Pages subpath compatibility
  const meta = {
    id: CHAR_ID,
    displayName: 'Ice Cream Stand',
    avatar: `assets/characters/${CHAR_ID}/avatar.webp`,
    baseHeightPx: h,
    poses: [
      {
        id: 'standing',
        src: `assets/characters/${CHAR_ID}/pose_standing.webp`,
        hitbox: {
          x: 0.16,
          y: 0.08,
          w: 0.72,
          h: 0.84,
        },
      },
    ],
  };
  await fs.writeFile(metaOut, JSON.stringify(meta, null, 2));

  // Build 1:1 in-scene blend preview next to real market stalls & pedestrians
  const inSceneHeight = 310;
  const spriteInScene = await sharp(svgBuf, { density: 288 })
    .resize({ height: inSceneHeight, kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();

  const sceneCrop = await sharp(SCENE_REF)
    .extract({ left: 160, top: 180, width: 640, height: 640 })
    .png()
    .toBuffer();

  const inSceneBuf = await sharp(sceneCrop)
    .composite([{ input: spriteInScene, left: 120, top: 100 }])
    .png()
    .toBuffer();

  const leftCard = await sharp({
    create: { width: 512, height: 640, channels: 4, background: { r: 244, g: 241, b: 234, alpha: 1 } },
  })
    .composite([
      {
        input: await sharp(svgBuf, { density: 320 })
          .resize({ width: 420, height: 480, fit: 'inside' })
          .png()
          .toBuffer(),
        gravity: 'center',
      },
      {
        input: Buffer.from(`
          <svg xmlns="http://www.w3.org/2000/svg" width="512" height="640">
            <text x="24" y="38" fill="#1e293b" font-family="system-ui,sans-serif" font-size="18" font-weight="700">Ice Cream Stand — Vector Ligne Claire</text>
            <text x="24" y="612" fill="#475569" font-family="ui-monospace,monospace" font-size="14">${w}x${h}px · Transparent Lossless WebP + Shadow</text>
          </svg>
        `),
        left: 0,
        top: 0,
      },
    ])
    .png()
    .toBuffer();

  const rightLabel = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="640" height="640">
      <rect x="14" y="14" width="388" height="36" rx="8" fill="rgba(15,23,42,0.82)" />
      <text x="28" y="38" fill="#f8fafc" font-family="system-ui,sans-serif" font-size="16" font-weight="700">1:1 In-Scene Blend Preview (Next to Crowd)</text>
    </svg>
  `);

  const compositePreview = await sharp({
    create: { width: 1176, height: 640, channels: 4, background: { r: 15, g: 23, b: 42, alpha: 1 } },
  })
    .composite([
      { input: leftCard, left: 0, top: 0 },
      { input: inSceneBuf, left: 536, top: 0 },
      { input: rightLabel, left: 536, top: 0 },
    ])
    .png()
    .toBuffer();

  const previewOut = path.join(SRC_DIR, 'blend_preview.png');
  await fs.writeFile(previewOut, compositePreview);
  await fs.writeFile(DOCS_SHOT, compositePreview);

  console.log(`Rendered stand: ${srcPngOut} (${w}x${h})`);
  console.log(`WebP: ${pubWebpOut}`);
  console.log(`Avatar: ${pubAvatarOut}`);
  console.log(`Meta: ${metaOut}`);
  console.log(`Preview: ${previewOut}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
