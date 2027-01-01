import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const SRC_PATH = process.argv[2] || 'assets_src/map_04/blueprint.png';
const OUT_DIR = path.resolve('assets_src/map_04');

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  const image = sharp(SRC_PATH);
  const meta = await image.metadata();
  if (!meta.width || !meta.height) {
    throw new Error(`Could not read dimensions of ${SRC_PATH}`);
  }

  // Save normalized PNG copy as blueprint.png if input was jpg/external
  const blueprintOut = path.join(OUT_DIR, 'blueprint.png');
  if (path.resolve(SRC_PATH) !== blueprintOut) {
    await sharp(SRC_PATH).png().toFile(blueprintOut);
  }

  const halfW = Math.floor(meta.width / 2);
  const halfH = Math.floor(meta.height / 2);

  const quadrants = [
    { name: 'raw_tl.png', left: 0, top: 0, width: halfW, height: halfH },
    { name: 'raw_tr.png', left: halfW, top: 0, width: meta.width - halfW, height: halfH },
    { name: 'raw_bl.png', left: 0, top: halfH, width: halfW, height: meta.height - halfH },
    { name: 'raw_br.png', left: halfW, top: halfH, width: meta.width - halfW, height: meta.height - halfH },
  ];

  for (const q of quadrants) {
    await sharp(SRC_PATH)
      .extract({ left: q.left, top: q.top, width: q.width, height: q.height })
      .png()
      .toFile(path.join(OUT_DIR, q.name));
  }

  console.log(`Split ${meta.width}x${meta.height} into 4 quadrants in ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
