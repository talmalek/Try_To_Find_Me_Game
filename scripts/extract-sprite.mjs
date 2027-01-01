import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const inputPath = process.argv[2];
if (!inputPath) {
  console.error('Usage: node scripts/extract-sprite.mjs <raw_image.png> [char_id]');
  process.exit(1);
}
const charId = process.argv[3] || 'clown_balloon';
const SRC_OUT_DIR = path.resolve(`assets_src/characters/${charId}`);
const PUB_OUT_DIR = path.resolve(`public/assets/characters/${charId}`);
const SCENE_REF = path.resolve('assets_src/map_04/verify_1to1_crop.png');

const TARGET_HEIGHT = 256;
const PAD = 12;

function isNearWhite(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lum = (r + g + b) / 3;
  return lum >= 228 && max - min <= 28;
}

async function main() {
  await fs.mkdir(SRC_OUT_DIR, { recursive: true });
  await fs.mkdir(PUB_OUT_DIR, { recursive: true });

  const { data, info } = await sharp(inputPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const rgba = Buffer.from(data);
  const total = width * height;

  // Border-seeded BFS flood fill to mark exterior white background ONLY
  const exterior = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryPush = (x, y) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const idx = y * width + x;
    if (exterior[idx]) return;
    const o = idx * channels;
    if (isNearWhite(rgba[o], rgba[o + 1], rgba[o + 2])) {
      exterior[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    tryPush(x, 0);
    tryPush(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    tryPush(0, y);
    tryPush(width - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;
    tryPush(x - 1, y);
    tryPush(x + 1, y);
    tryPush(x, y - 1);
    tryPush(x, y + 1);
  }

  // Apply transparency to exterior + gentle 1px anti-halo edge feathering
  for (let i = 0; i < total; i++) {
    const o = i * channels;
    if (exterior[i]) {
      rgba[o + 3] = 0;
    }
  }

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      if (exterior[idx]) continue;
      const touchesExt =
        exterior[idx - 1] || exterior[idx + 1] || exterior[idx - width] || exterior[idx + width];
      if (!touchesExt) continue;
      const o = idx * channels;
      const r = rgba[o];
      const g = rgba[o + 1];
      const b = rgba[o + 2];
      const lum = (r + g + b) / 3;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      // Softly feather light fringe pixels bordering the cutout while keeping dark ink opaque
      if (lum > 180 && sat < 45) {
        const alpha = Math.max(0, Math.min(255, Math.round(((235 - lum) / 55) * 255)));
        rgba[o + 3] = Math.min(rgba[o + 3], alpha);
        // Darken residual white bleed slightly toward warm ink
        if (alpha > 0 && alpha < 255) {
          rgba[o] = Math.round(r * 0.7);
          rgba[o + 1] = Math.round(g * 0.7);
          rgba[o + 2] = Math.round(b * 0.7);
        }
      }
    }
  }

  // Find bounding box of opaque content
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = rgba[(y * width + x) * channels + 3];
      if (a > 20) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    throw new Error('Could not find foreground sprite pixels after background removal');
  }

  // Crop cleanly with small padding
  const cropX = Math.max(0, minX - PAD);
  const cropY = Math.max(0, minY - PAD);
  const cropW = Math.min(width - cropX, maxX - minX + 1 + PAD * 2);
  const cropH = Math.min(height - cropY, maxY - minY + 1 + PAD * 2);

  const trimmedBuf = await sharp(rgba, { raw: { width, height, channels } })
    .extract({ left: cropX, top: cropY, width: cropW, height: cropH })
    .png()
    .toBuffer();

  // Resize so sprite height fits cleanly inside TARGET_HEIGHT (leaving bottom room for shadow)
  const spriteInnerH = TARGET_HEIGHT - 24;
  const resizedBuf = await sharp(trimmedBuf)
    .resize({ height: spriteInnerH, kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer({ resolveWithObject: true });

  const sw = resizedBuf.info.width;
  const sh = resizedBuf.info.height;
  const canvasW = Math.max(sw + 48, 128);
  const canvasH = TARGET_HEIGHT;
  const spriteLeft = Math.round((canvasW - sw) / 2);
  const spriteTop = 6;

  // Create angled cast shadow matching verify_1to1_crop.png (warm-dark, soft blur, down-left offset)
  const shadowCx = Math.round(canvasW * 0.48) - 8;
  const shadowCy = spriteTop + sh - 6;
  const shadowRx = Math.round(sw * 0.34);
  const shadowRy = Math.max(7, Math.round(sw * 0.11));
  const shadowSvg = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}">
      <defs>
        <filter id="blur" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="4.5" />
        </filter>
      </defs>
      <ellipse cx="${shadowCx}" cy="${shadowCy}" rx="${shadowRx}" ry="${shadowRy}"
        transform="rotate(-12 ${shadowCx} ${shadowCy})"
        fill="rgba(24, 21, 18, 0.30)" filter="url(#blur)" />
    </svg>
  `);

  const finalSprite = await sharp({
    create: {
      width: canvasW,
      height: canvasH,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      { input: shadowSvg, left: 0, top: 0 },
      { input: resizedBuf.data, left: spriteLeft, top: spriteTop },
    ])
    .png()
    .toBuffer();

  const srcPngOut = path.join(SRC_OUT_DIR, 'pose_standing.png');
  const pubWebpOut = path.join(PUB_OUT_DIR, 'pose_standing.webp');
  const pubAvatarOut = path.join(PUB_OUT_DIR, 'avatar.webp');
  const metaOut = path.join(PUB_OUT_DIR, 'meta.json');

  await fs.writeFile(srcPngOut, finalSprite);
  await sharp(finalSprite).webp({ quality: 95, alphaQuality: 100 }).toFile(pubWebpOut);

  // Create 256x256 avatar card
  await sharp({
    create: { width: 256, height: 256, channels: 4, background: { r: 241, g: 245, b: 249, alpha: 1 } },
  })
    .composite([
      {
        input: await sharp(finalSprite).resize({ width: 224, height: 224, fit: 'inside' }).toBuffer(),
        gravity: 'center',
      },
    ])
    .webp({ quality: 92 })
    .toFile(pubAvatarOut);

  // Write CharacterMeta JSON
  const meta = {
    id: charId,
    displayName: 'Balloon Clown',
    avatar: `/assets/characters/${charId}/avatar.webp`,
    baseHeightPx: canvasH,
    poses: [
      {
        id: 'standing',
        src: `/assets/characters/${charId}/pose_standing.webp`,
        hitbox: {
          x: Number((spriteLeft / canvasW).toFixed(3)),
          y: Number((spriteTop / canvasH).toFixed(3)),
          w: Number((sw / canvasW).toFixed(3)),
          h: Number((sh / canvasH).toFixed(3)),
        },
      },
    ],
  };
  await fs.writeFile(metaOut, JSON.stringify(meta, null, 2));

  // Build side-by-side blend preview against verify_1to1_crop.png
  const previewScaleHeight = 205; // visually aligned with ~165-190px pedestrians + balloon
  const spriteInScene = await sharp(finalSprite)
    .resize({ height: previewScaleHeight, kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer({ resolveWithObject: true });

  // Right panel: 512x512 crop of promenade with clown embedded next to real crowd pedestrians
  const sceneCrop = await sharp(SCENE_REF)
    .extract({ left: 160, top: 220, width: 640, height: 640 })
    .png()
    .toBuffer();

  const embedX = 330; // open sandy promenade spot between pedestrians and stalls
  const embedY = 230;
  const inSceneBuf = await sharp(sceneCrop)
    .composite([{ input: spriteInScene.data, left: embedX, top: embedY }])
    .png()
    .toBuffer();

  // Left panel: enlarged isolated clown on neutral light slate card + checkerboard hint
  const leftCard = await sharp({
    create: { width: 512, height: 640, channels: 4, background: { r: 244, g: 241, b: 234, alpha: 1 } },
  })
    .composite([
      {
        input: await sharp(finalSprite).resize({ width: 420, height: 540, fit: 'inside' }).toBuffer(),
        gravity: 'center',
      },
      {
        input: Buffer.from(`
          <svg xmlns="http://www.w3.org/2000/svg" width="512" height="640">
            <text x="24" y="36" fill="#334155" font-family="system-ui,sans-serif" font-size="18" font-weight="700">Isolated Sprite (RGBA + Ground Shadow)</text>
            <text x="24" y="616" fill="#64748b" font-family="ui-monospace,monospace" font-size="14">${canvasW}x${canvasH}px · Transparent WebP</text>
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
      <rect x="14" y="14" width="380" height="34" rx="8" fill="rgba(15,23,42,0.78)" />
      <text x="28" y="37" fill="#f8fafc" font-family="system-ui,sans-serif" font-size="16" font-weight="700">1:1 In-Scene Blend Preview (Next to Crowd)</text>
    </svg>
  `);

  const previewOut = path.join(SRC_OUT_DIR, 'blend_preview.png');
  await sharp({
    create: { width: 1176, height: 640, channels: 4, background: { r: 15, g: 23, b: 42, alpha: 1 } },
  })
    .composite([
      { input: leftCard, left: 0, top: 0 },
      { input: inSceneBuf, left: 536, top: 0 },
      { input: rightLabel, left: 536, top: 0 },
    ])
    .png()
    .toFile(previewOut);

  console.log(`Sprite saved: ${srcPngOut} (${canvasW}x${canvasH})`);
  console.log(`WebP saved: ${pubWebpOut}`);
  console.log(`Avatar saved: ${pubAvatarOut}`);
  console.log(`Meta saved: ${metaOut}`);
  console.log(`Preview saved: ${previewOut}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
