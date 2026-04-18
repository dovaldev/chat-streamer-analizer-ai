import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import sharp from 'sharp';

const repoRoot = process.cwd();
const srcSvgPath = path.join(repoRoot, 'public', 'icons', 'icon.svg');
const outDir = path.join(repoRoot, 'public', 'icons');

const sizes = [16, 32, 48, 128];

async function main() {
  const svg = await fs.readFile(srcSvgPath);
  await fs.mkdir(outDir, { recursive: true });

  await Promise.all(
    sizes.map(async (size) => {
      const outPath = path.join(outDir, `icon-${size}.png`);
      await sharp(svg, { density: 512 })
        .resize(size, size, { fit: 'cover' })
        .png({ compressionLevel: 9 })
        .toFile(outPath);
      console.log(`✓ Generated ${outPath}`);
    }),
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
