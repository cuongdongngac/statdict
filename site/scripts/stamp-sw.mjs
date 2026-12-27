// Stamp dist/sw.js with a unique build id AFTER build (postbuild), so every
// deploy is byte-different and browsers pick up the update silently.
// Reads slug from ../dict.config.json automatically.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const SW = path.join(HERE, '..', '.vitepress', 'dist', 'sw.js');

if (!fs.existsSync(SW)) {
  console.warn('stamp-sw: dist/sw.js missing, skip');
  process.exit(0);
}

let slug = 'mydict';
try {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'dict.config.json'), 'utf8'));
  if (cfg.slug) slug = cfg.slug;
} catch { /* fallback to default */ }

let git = 'nogit';
try {
  git = execSync('git rev-parse --short HEAD', {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'ignore'],
  }).toString().trim() || 'nogit';
} catch { /* not a git checkout */ }

const id = slug + '-' + git + '-' + Date.now().toString(36);
const MARKER = `const CACHE_NAME = '${slug}-v1';`;
const s = fs.readFileSync(SW, 'utf8');
if (!s.includes(MARKER)) {
  console.warn('stamp-sw: CACHE marker not found (' + MARKER + '), skip');
  process.exit(0);
}
fs.writeFileSync(SW, s.replace(MARKER, `const CACHE_NAME = '${id}';`));
console.log('stamp-sw: CACHE_NAME=' + id);
