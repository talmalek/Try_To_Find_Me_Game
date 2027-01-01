import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ANCHORS_PATH = path.resolve('public/assets/maps/map_04/anchors.json');
const MASTER_8K = path.resolve('assets_src/map_04/master_map_04.png');
const SPRITE_PATH = path.resolve('assets_src/characters/clown_balloon/pose_standing.png');
const OUT_OVERVIEW = path.resolve('assets_src/map_04/anchors_verify.png');
const OUT_SHEET = path.resolve('assets_src/map_04/anchors_crops.png');

async function main() {
  const anchorsData = JSON.parse(await fs.readFile(ANCHORS_PATH, 'utf8'));
  const spriteMeta = await sharp(SPRITE_PATH).metadata();
  const baseW = spriteMeta.width;
  const baseH = spriteMeta.height;

  // 1. Overview with numbered markers
  const ovSize = 2048;
  const k = ovSize / 8192;
  const markersSvg = anchorsData.anchors
    .map((a, idx) => {
      const cx = Math.round(a.x * k);
      const cy = Math.round(a.y * k);
      return `
        <circle cx="${cx}" cy="${cy}" r="18" fill="rgba(239,68,68,0.85)" stroke="#fff" stroke-width="3" />
        <text x="${cx}" y="${cy + 6}" text-anchor="middle" fill="#fff" font-family="system-ui,sans-serif" font-size="16" font-weight="700">${idx + 1}</text>
      `;
    })
    .join('\n');

  await sharp(MASTER_8K, { limitInputPixels: false })
    .resize(ovSize, ovSize, { fit: 'fill' })
    .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${ovSize}" height="${ovSize}">${markersSvg}</svg>`), left: 0, top: 0 }])
    .png()
    .toFile(OUT_OVERVIEW);

  // 2. Contact sheet of 1:1 crops (each 512x512) with the clown rendered at anchor.scale!
  const cols = 5;
  const rows = Math.ceil(anchorsData.anchors.length / cols);
  const cell = 512;
  const composites = [];

  for (let i = 0; i < anchorsData.anchors.length; i++) {
    const a = anchorsData.anchors[i];
    const sw = Math.round(baseW * a.scale);
    const sh = Math.round(baseH * a.scale);

    const cropLeft = Math.max(0, Math.min(8192 - cell, Math.round(a.x - cell / 2)));
    const cropTop = Math.max(0, Math.min(8192 - cell, Math.round(a.y - cell * 0.65)));

    const spriteBuf = await sharp(SPRITE_PATH).resize(sw, sh).png().toBuffer();
    const bgBuf = await sharp(MASTER_8K, { limitInputPixels: false })
      .extract({ left: cropLeft, top: cropTop, width: cell, height: cell })
      .png()
      .toBuffer();

    const relX = Math.round(a.x - sw / 2 - cropLeft);
    const relY = Math.round(a.y - sh - cropTop);

    const labelSvg = Buffer.from(`
      <svg xmlns="http://www.w3.org/2000/svg" width="${cell}" height="${cell}">
        <rect x="6" y="6" width="320" height="30" rx="6" fill="rgba(15,23,42,0.82)" />
        <text x="14" y="26" fill="#f8fafc" font-family="ui-monospace,monospace" font-size="14" font-weight="700">#${i + 1} ${a.id} (${a.scale}x)</text>
      </svg>
    `);

    const cellBuf = await sharp(bgBuf)
      .composite([
        { input: spriteBuf, left: Math.max(0, relX), top: Math.max(0, relY) },
        { input: labelSvg, left: 0, top: 0 },
      ])
      .png()
      .toBuffer();

    composites.push({
      input: cellBuf,
      left: (i % cols) * cell,
      top: Math.floor(i / cols) * cell,
    });
  }

  await sharp({
    create: {
      width: cols * cell,
      height: rows * cell,
      channels: 4,
      background: { r: 15, g: 23, b: 42, alpha: 1 },
    },
  })
    .composite(composites)
    .png()
    .toFile(OUT_SHEET);

  console.log(`Saved ${OUT_OVERVIEW}`);
  console.log(`Saved ${OUT_SHEET}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
