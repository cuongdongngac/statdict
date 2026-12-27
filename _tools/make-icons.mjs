// Render PWA PNG icons from dict.config.json (iconBadge + brandColor).
// Usage: npm run icons
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, SITE_DIR } from './lib/config.mjs';

export async function generatePngIcons({ silentIfMissingCanvas = false } = {}) {
  let createCanvas;
  try {
    ({ createCanvas } = await import('@napi-rs/canvas'));
  } catch {
    if (!silentIfMissingCanvas) {
      console.error('make-icons: @napi-rs/canvas is not installed. Run `npm --prefix _tools install`.');
    }
    return { ok: false, files: [] };
  }

  const cfg = loadConfig();
  const outDir = path.join(SITE_DIR, 'public', 'icons');
  fs.mkdirSync(outDir, { recursive: true });

  const badge = String(cfg.iconBadge || cfg.slug.slice(0, 2).toUpperCase()).slice(0, 3);
  const bg = cfg.brandColor || '#0066cc';
  const fontScale = badge.length >= 3 ? 0.34 : 0.43;

  function draw(size, maskable) {
    const c = createCanvas(size, size);
    const g = c.getContext('2d');
    const r = maskable ? 0 : size * 0.1875;
    g.fillStyle = bg;
    g.beginPath();
    g.roundRect(0, 0, size, size, r);
    g.fill();
    const k = maskable ? 0.72 : 1;
    g.fillStyle = '#ffffff';
    g.font = `bold ${size * fontScale * k}px Georgia, serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(badge, size / 2, size * (maskable ? 0.46 : 0.52));
    g.fillStyle = '#9ec7f0';
    const w = size * 0.53 * k;
    const h = size * 0.027 * k;
    g.beginPath();
    g.roundRect((size - w) / 2, size * (maskable ? 0.66 : 0.76), w, h, h / 2);
    g.fill();
    return c.toBuffer('image/png');
  }

  const targets = [
    ['icon-32.png', 32, false],
    ['icon-192.png', 192, false],
    ['icon-512.png', 512, false],
    ['maskable-512.png', 512, true],
    ['apple-touch-icon.png', 180, false],
  ];
  const files = [];
  for (const [name, size, maskable] of targets) {
    fs.writeFileSync(path.join(outDir, name), draw(size, maskable));
    files.push(name);
  }
  return { ok: true, files };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  generatePngIcons().then((r) => {
    if (!r.ok) process.exit(1);
    console.log('make-icons: wrote ' + r.files.join(', '));
  });
}
