// Sync dict.config.json -> VitePress metadata, brand CSS, PWA manifest, SW, offline page, SVG/PNG icons.
// Usage: npm run sync
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, SITE_DIR } from './lib/config.mjs';
import { generatePngIcons } from './make-icons.mjs';

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function readEntryCount() {
  const p = path.join(SITE_DIR, 'public', 'data', 'entries.json');
  if (!fs.existsSync(p)) return 0;
  try {
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Number(j?.meta?.count ?? j?.entries?.length ?? 0);
  } catch {
    return 0;
  }
}

export function writeDictMeta(cfg, countOverride = null) {
  const count = countOverride !== null ? countOverride : readEntryCount();
  const metaObj = {
    slug: cfg.slug,
    domain: cfg.domain || '',
    domainVi: cfg.domainVi || '',
    sourceLang: cfg.sourceLang || 'en',
    sourceLangLabel: cfg.sourceLangLabel || String(cfg.sourceLang || 'EN').toUpperCase(),
    sourceLangNameVi: cfg.sourceLangNameVi || 'tiếng Anh',
    sourceLangNameEn: cfg.sourceLangNameEn || 'English',
    sourceAlphabet: cfg.sourceAlphabet ?? 'auto',
    targetLang: cfg.targetLang || 'vi',
    targetLangLabel: cfg.targetLangLabel || 'VI',
    targetAlphabet: cfg.targetAlphabet ?? 'auto',
    letterBandMode: cfg.letterBandMode || 'auto',
    titleVi: cfg.titleVi,
    titleSrc: cfg.titleSrc || cfg.titleEn || cfg.titleVi,
    shortTitleVi: cfg.shortTitleVi,
    shortTitleSrc: cfg.shortTitleSrc || cfg.shortTitleEn || cfg.shortTitleVi,
    descriptionVi: cfg.descriptionVi,
    descriptionSrc: cfg.descriptionSrc || cfg.descriptionEn || cfg.descriptionVi,
    count,
    samples: cfg.samples || {},
  };
  const outPath = path.join(SITE_DIR, '.vitepress', 'theme', 'lib', 'dictMeta.mjs');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const content =
    '// AUTO-GENERATED from dict.config.json by _tools/sync-config.mjs (and updated by build-dict.mjs)\n' +
    'export const DICT_META = ' + JSON.stringify(metaObj, null, 2) + ';\n';
  fs.writeFileSync(outPath, content, 'utf8');
  return count;
}

export async function syncAll({ withIcons = true } = {}) {
  const cfg = loadConfig();
  const count = writeDictMeta(cfg);

  // 1. brand.css (CSS variables driven by dict.config.json)
  const brandCssPath = path.join(SITE_DIR, '.vitepress', 'theme', 'brand.css');
  const brandCss = `/* AUTO-GENERATED from dict.config.json by _tools/sync-config.mjs */
:root {
  --vp-c-brand-1: ${cfg.brandColor || '#0066cc'};
  --vp-c-brand-2: ${cfg.brandColorDark || '#0053a6'};
  --vp-c-brand-3: ${cfg.brandColorDeep || '#003f7d'};
  --vp-c-brand-soft: ${cfg.brandColorSoft || '#e3eefb'};
  --dict-soft-bg: ${cfg.softBg || '#f0f6fd'};
}
`;
  fs.writeFileSync(brandCssPath, brandCss, 'utf8');

  // 2. manifest.webmanifest
  const manifestPath = path.join(SITE_DIR, 'public', 'manifest.webmanifest');
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  const manifest = {
    name: cfg.titleVi,
    short_name: cfg.pwaShortName || cfg.shortTitleVi,
    description: cfg.descriptionVi,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: cfg.brandColor || '#0066cc',
    icons: [
      { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  // 3. offline.html
  const offlinePath = path.join(SITE_DIR, 'public', 'offline.html');
  const modeKey = cfg.slug + '-mode';
  const offlineHtml = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ngoại tuyến — ${escapeHtml(cfg.shortTitleVi)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:560px;margin:40px auto;padding:0 16px;color:#333}h1{color:${escapeHtml(cfg.brandColorDeep || '#003f7d')}}</style>
</head>
<body>
<div id="msg-vi">
<h1>Bạn đang ngoại tuyến</h1>
<p>Trang này chưa được lưu. Hãy mở <a href="/">trang tra từ</a> (đã lưu sẵn) để tiếp tục tra cứu không cần mạng.</p>
</div>
<div id="msg-en" hidden>
<h1>You are offline</h1>
<p>This page is not saved. Open the <a href="/">lookup page</a> (already saved) to keep browsing without a network connection.</p>
</div>
<script>try{var m=localStorage.getItem(${JSON.stringify(modeKey)});if(m==='src'||m==='en'){document.getElementById('msg-vi').hidden=true;document.getElementById('msg-en').hidden=false;document.documentElement.lang=${JSON.stringify(cfg.sourceLang || 'en')};document.title=${JSON.stringify('Offline — ' + (cfg.shortTitleSrc || cfg.shortTitleEn || cfg.shortTitleVi))};}}catch(e){}</script>
</body>
</html>
`;
  fs.writeFileSync(offlinePath, offlineHtml, 'utf8');

  // 4. icon.svg
  const badge = String(cfg.iconBadge || cfg.slug.slice(0, 2).toUpperCase()).slice(0, 3);
  const fontSize = badge.length >= 3 ? 175 : 220;
  const iconSvgPath = path.join(SITE_DIR, 'public', 'icons', 'icon.svg');
  fs.mkdirSync(path.dirname(iconSvgPath), { recursive: true });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<rect width="512" height="512" rx="96" fill="${escapeHtml(cfg.brandColor || '#0066cc')}"/>
<text x="256" y="330" font-family="Georgia, serif" font-size="${fontSize}" font-weight="bold" fill="#fff" text-anchor="middle">${escapeHtml(badge)}</text>
<rect x="120" y="380" width="272" height="14" rx="7" fill="#9ec7f0"/>
</svg>
`;
  fs.writeFileSync(iconSvgPath, svg, 'utf8');

  // 5. sw.js marker sync (keeps CACHE_NAME marker aligned with cfg.slug)
  const swPath = path.join(SITE_DIR, 'public', 'sw.js');
  if (fs.existsSync(swPath)) {
    const swRaw = fs.readFileSync(swPath, 'utf8');
    const updated = swRaw.replace(
      /const CACHE_NAME = '[^']+';/,
      `const CACHE_NAME = '${cfg.slug}-v1';`
    );
    if (updated !== swRaw) fs.writeFileSync(swPath, updated, 'utf8');
  }

  // 6. PNG icons (optional if @napi-rs/canvas is installed)
  let pngStatus = 'skipped';
  if (withIcons) {
    const res = await generatePngIcons({ silentIfMissingCanvas: true });
    pngStatus = res.ok ? `generated (${res.files.length})` : 'skipped (@napi-rs/canvas not installed)';
  }

  console.log(`sync-config: slug=${cfg.slug} count=${count} icons=${pngStatus}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  syncAll().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
