// Stage 3: Build site/public/data/entries.json from data/bilingual.jsonl
// - Pre-renders LaTeX ($...$, $$...$$) via KaTeX with Vietnamese \text{} support
// - Converts Markdown (bold, italic, lists, GFM tables) via marked
// - Copies local Docling images & extracts base64 data:image/* to site/public/img/
// - Resolves cross-references: [[hw|label]], *term, See X, Xem X (against EN & VI headwords)
// - Copies KaTeX CSS & woff2 fonts into site/public/vendor/katex/ for 100% offline PWA use
// Usage: npm run build-dict
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadConfig, resolveRoot, TOOLS_DIR, SITE_DIR, DATA_DIR } from './lib/config.mjs';
import { readJsonl } from './lib/jsonl.mjs';
import { renderMarkdown } from './lib/markdown.mjs';
import { writeDictMeta } from './sync-config.mjs';

const BI_PATH = path.join(DATA_DIR, 'bilingual.jsonl');
const OUT_PATH = path.join(SITE_DIR, 'public', 'data', 'entries.json');
const IMG_OUT_DIR = path.join(SITE_DIR, 'public', 'img');
const AUDIO_DIR = path.join(SITE_DIR, 'public', 'audio');
const VENDOR_KATEX_DIR = path.join(SITE_DIR, 'public', 'vendor', 'katex');

let katex = null;

async function loadDeps() {
  try {
    katex = (await import('katex')).default;
  } catch {
    console.error('FATAL: katex not installed in _tools/. Run `npm run setup`.');
    process.exit(1);
  }
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normKey(s) {
  return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

const stats = {
  entries: 0,
  translated: 0,
  untranslated: 0,
  refsExplicit: 0,
  refsStar: 0,
  refsSee: 0,
  refsUnmatched: 0,
  formulasTotal: 0,
  formulasRendered: 0,
  katexErrors: 0,
  bareLatex: 0,
  imagesCopied: 0,
  imagesBase64: 0,
  imagesMissing: 0,
  audioFound: 0,
  emptyEN: 0,
  emptyVI: 0,
  missingViTerm: 0,
};
const katexErrorSamples = [];
const missingImageSamples = [];
const longViNoMarks = [];
let currentId = '';

// ---------- 1. Cross-reference index (EN + VI headwords) ----------
function buildIndex(records) {
  const enMap = new Map();
  const viMap = new Map();
  const dehyph = new Map();

  for (const r of records) {
    const enK = normKey(r.hw);
    if (enK && !enMap.has(enK)) {
      enMap.set(enK, { id: r.id, hw: r.hw });
      dehyph.set(enK.replace(/[‐‑‒–—−-]/g, ' ').replace(/\s+/g, ' ').trim(), { id: r.id, hw: r.hw });
    }
    const viK = normKey(r.vi);
    if (viK && !viMap.has(viK)) {
      viMap.set(viK, { id: r.id, hw: r.hw, vi: r.vi });
    }
  }
  return { enMap, viMap, dehyph, enSorted: [...enMap.keys()].sort() };
}

function lookupRef(candidate, idx, sourceLang = 'en') {
  const c = normKey(candidate).replace(/^[(\["']+|[)\].,;:!?…"“”'’]+$/g, '').trim();
  if (!c) return null;
  if (idx.enMap.has(c)) return idx.enMap.get(c);
  if (idx.viMap.has(c)) return idx.viMap.get(c);
  if (String(sourceLang).toLowerCase().startsWith('en')) {
    if (c.endsWith('ies') && idx.enMap.has(c.slice(0, -3) + 'y')) return idx.enMap.get(c.slice(0, -3) + 'y');
    if (c.endsWith('s') && idx.enMap.has(c.slice(0, -1))) return idx.enMap.get(c.slice(0, -1));
    if (c.endsWith("'s") && idx.enMap.has(c.slice(0, -2))) return idx.enMap.get(c.slice(0, -2));
  }
  const dh = c.replace(/[‐‑‒–—−-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (idx.dehyph.has(dh)) return idx.dehyph.get(dh);
  // Unique-prefix fallback for source headwords
  let hit = null;
  let n = 0;
  for (const k of idx.enSorted) {
    if (k.startsWith(c + ' ') || k === c) {
      hit = k;
      if (++n > 1) break;
    }
  }
  if (n === 1) return idx.enMap.get(hit);
  return null;
}

const DEFAULT_SEE_KEYWORDS = [
  'See also', 'See',
  'Xem thêm', 'Xem',
  'См. также', 'См.', 'Смотри',
  'Voir aussi', 'Voir',
  'Siehe auch', 'Siehe',
];

function buildSeeRegex(cfg) {
  const custom = Array.isArray(cfg.source?.seeKeywords) ? cfg.source.seeKeywords : [];
  const all = [...new Set([...custom, ...DEFAULT_SEE_KEYWORDS])].filter(Boolean);
  all.sort((a, b) => b.length - a.length);
  const esc = all.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  return new RegExp(`(?<![\\p{L}\\p{N}])(${esc})\\s+([^.<;\\n]{2,70}?)(?=[.;,]|$)`, 'gu');
}

// ---------- 2. Math (KaTeX pre-render) ----------
function normalizeLatex(src) {
  let s = String(src || '').replace(/\s+/g, ' ').trim();
  s = s.replace(/^\\\\\[(.*)\\\\\]$/, '$1');
  s = s.replace(/^\\\[(.*)\\\]$/, '$1');
  return s.trim();
}

function renderFormula(latex, displayMode) {
  stats.formulasTotal++;
  const viTexts = [];
  // Protect non-ASCII (Vietnamese) inside \text{...} because KaTeX fonts lack VN glyphs
  const prot = latex.replace(/\\text\{([^{}]*)\}/g, (m, inner) => {
    if (/[^\x00-\x7F]/.test(inner)) {
      viTexts.push(inner);
      return '\\text{VIEX' + (viTexts.length - 1) + 'X}';
    }
    return m;
  });
  let html;
  try {
    html = katex.renderToString(prot, { displayMode, throwOnError: false, strict: false, trust: false });
  } catch {
    stats.katexErrors++;
    if (katexErrorSamples.length < 10) katexErrorSamples.push(currentId + ' :: ' + latex.slice(0, 140));
    return '<code class="tex-raw">' + escapeHtml(latex) + '</code>';
  }
  if (html.includes('katex-error')) {
    stats.katexErrors++;
    if (katexErrorSamples.length < 10) katexErrorSamples.push(currentId + ' :: ' + latex.slice(0, 140));
    return '<code class="tex-raw">' + escapeHtml(latex) + '</code>';
  }
  html = html.replace(/VIEX(\d+)X/g, (m, i) => escapeHtml(viTexts[Number(i)] ?? ''));
  stats.formulasRendered++;
  return html;
}

// ---------- 3. Image handling (local Docling files & base64 data URIs) ----------
const copiedImgCache = new Map();

function resolveImageAsset(src, cfg) {
  const trimmed = String(src || '').trim();
  if (!trimmed) return null;

  // Case A: base64 embedded data URI from Docling
  const dataMatch = trimmed.match(/^data:image\/([a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
  if (dataMatch) {
    const extRaw = dataMatch[1].toLowerCase();
    const ext = extRaw === 'jpeg' ? 'jpg' : extRaw.replace('+xml', '');
    const buf = Buffer.from(dataMatch[2].replace(/\s+/g, ''), 'base64');
    const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12);
    const outName = `fig-${hash}.${ext}`;
    const outFile = path.join(IMG_OUT_DIR, outName);
    if (!fs.existsSync(outFile)) {
      fs.mkdirSync(IMG_OUT_DIR, { recursive: true });
      fs.writeFileSync(outFile, buf);
      stats.imagesBase64++;
    }
    return '/img/' + outName;
  }

  // Case B: already pointing to /img/...
  if (trimmed.startsWith('/img/')) {
    const existing = path.join(SITE_DIR, 'public', trimmed.slice(1));
    if (fs.existsSync(existing)) return trimmed;
  }

  // Case C: local path relative to markdownFile dir, imagesDir, or repo root
  if (copiedImgCache.has(trimmed)) return copiedImgCache.get(trimmed);
  const mdDir = path.dirname(resolveRoot(cfg.source?.markdownFile || 'source/sample.md'));
  const imgDir = resolveRoot(cfg.source?.imagesDir || 'source/images');
  const candidates = [
    path.resolve(mdDir, trimmed),
    path.resolve(imgDir, path.basename(trimmed)),
    resolveRoot(trimmed),
  ];
  const found = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
  if (!found) {
    stats.imagesMissing++;
    if (missingImageSamples.length < 15) missingImageSamples.push(currentId + ' :: ' + trimmed);
    return null;
  }

  const ext = path.extname(found) || '.png';
  const base = path.basename(found, ext).replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'fig';
  const hash = crypto.createHash('sha1').update(fs.readFileSync(found)).digest('hex').slice(0, 8);
  const outName = `${base}-${hash}${ext}`;
  const outFile = path.join(IMG_OUT_DIR, outName);
  fs.mkdirSync(IMG_OUT_DIR, { recursive: true });
  if (!fs.existsSync(outFile)) {
    fs.copyFileSync(found, outFile);
    stats.imagesCopied++;
  }
  const webPath = '/img/' + outName;
  copiedImgCache.set(trimmed, webPath);
  return webPath;
}

function makeFigureHtml(webPath, alt) {
  const cleanAlt = String(alt || '').trim();
  const showCap = cleanAlt && !/^image$/i.test(cleanAlt);
  return (
    '<figure class="dict-fig">' +
    `<img src="${escapeHtml(webPath)}" alt="${escapeHtml(cleanAlt)}" loading="lazy">` +
    (showCap ? `<figcaption>${escapeHtml(cleanAlt)}</figcaption>` : '') +
    '</figure>'
  );
}

// ---------- 4. Render Markdown -> HTML with math, images & cross-refs ----------
const WORD_FULL = "[\\p{L}\\p{N}][\\p{L}\\p{N}'\\-.,()/]*";
const STAR_REF_RE = new RegExp('(?<![*\\w])\\*((?:' + WORD_FULL + ')(?:\\s+' + WORD_FULL + '){0,5})', 'gu');

function renderMarkdownSide(md, idx, cfg) {
  if (!md || !md.trim()) return '';
  const slots = [];
  const putSlot = (html) => {
    const token = `DICTPH${slots.length}ENDPH`;
    slots.push({ token, html });
    return token;
  };

  let s = String(md).replace(/\r\n?/g, '\n');

  // 1. Protect escaped dollars (\$)
  const ESC_DOLLAR = 'DICTESCDOLLAR';
  s = s.replace(/\\\$/g, ESC_DOLLAR);

  // 2. Mask display math $$...$$
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (m, inner) => {
    const tex = normalizeLatex(inner).split(ESC_DOLLAR).join('\\$');
    return '\n\n' + putSlot(renderFormula(tex, true)) + '\n\n';
  });

  // 3. Mask inline math $...$ (Pandoc rule: no space after open $, no space before close $, close $ not followed by digit)
  s = s.replace(/\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/g, (m, inner) => {
    const tex = normalizeLatex(inner).split(ESC_DOLLAR).join('\\$');
    return putSlot(renderFormula(tex, false));
  });

  // Restore escaped dollars outside math
  s = s.split(ESC_DOLLAR).join('$');

  // 4. Mask inline code spans so they aren't touched by xref or star matching
  s = s.replace(/`([^`\n]+)`/g, (m, code) => putSlot('<code>' + escapeHtml(code) + '</code>'));

  // 5. Extract Markdown images ![alt](src) -> figure placeholder
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+(?:\s+"[^"]*")?)\)/g, (m, alt, rawSrc) => {
    const src = rawSrc.replace(/\s+"[^"]*"$/, '').trim();
    const webPath = resolveImageAsset(src, cfg);
    if (!webPath) return '';
    return '\n\n' + putSlot(makeFigureHtml(webPath, alt)) + '\n\n';
  });

  // 5b. Preserve raw inline HTML widget blocks (<div class="stat-widget-wrap">...</div>)
  s = s.replace(/<div class="stat-widget-wrap">([\s\S]*?)<\/div>(?=\s*(?:\n\n|$))/g, (m) => {
    return '\n\n' + putSlot(m) + '\n\n';
  });

  // 6. Explicit portable cross-references [[target|label]] or [[target]]
  const srcLang = cfg.sourceLang || 'en';
  s = s.replace(/\[\[([^|\]]+?)(?:\|([^\]]+?))?\]\]/g, (m, target, label) => {
    const disp = (label || target).trim();
    const hit = lookupRef(target, idx, srcLang);
    if (hit) {
      stats.refsExplicit++;
      return putSlot(`<a class="xref" href="#${hit.id}" data-id="${hit.id}">${escapeHtml(disp)}</a>`);
    }
    stats.refsUnmatched++;
    return disp;
  });

  // 7. Oxford-style *term cross-references (only replace when NOT closing an italic *...* span)
  s = s.replace(STAR_REF_RE, (full, words, offset, str) => {
    // Skip if this looks like markdown italic (*word*) — check if immediately closed by * without space
    const afterIdx = offset + full.length;
    if (str[afterIdx] === '*') return full;
    const parts = words.split(/\s+/);
    for (let k = Math.min(6, parts.length); k >= 1; k--) {
      const cand = parts.slice(0, k).join(' ');
      const hit = lookupRef(cand, idx, srcLang);
      if (hit) {
        const pm = cand.match(/^([\s\S]*?)([.,;:!?)\]"”’]+)$/);
        const label = pm ? pm[1] : cand;
        const trail = pm ? pm[2] : '';
        const rest = parts.slice(k).join(' ');
        stats.refsStar++;
        const link = putSlot(`<a class="xref" href="#${hit.id}" data-id="${hit.id}">${escapeHtml(label)}</a>`);
        return link + trail + (rest ? ' ' + rest : '');
      }
    }
    // Only strip '*' if it's clearly a lone prefix marker (not paired italic on the same line)
    const restOfLine = str.slice(offset + 1, str.indexOf('\n', offset) === -1 ? str.length : str.indexOf('\n', offset));
    if (!restOfLine.includes('*')) {
      stats.refsUnmatched++;
      return words;
    }
    return full;
  });

  // 8. Parse Markdown to HTML (zero-dependency GFM renderer)
  let html = renderMarkdown(s).trim();

  // Unwrap <p>DICTPHnENDPH</p> when placeholder is a block element (<figure> or display katex)
  html = html.replace(/<p>(DICTPH(\d+)ENDPH)<\/p>/g, (m, tok, num) => {
    const inner = slots[Number(num)]?.html || '';
    if (/^<(figure|div|span class="katex-display")/.test(inner)) return inner;
    return m;
  });

  // 9. Resolve "See X." / "Xem X." / "См. X." / "Voir X." in text outside HTML tags
  const seeRe = buildSeeRegex(cfg);
  html = html
    .split(/(<[^>]+>)/g)
    .map((chunk) => {
      if (chunk.startsWith('<')) return chunk;
      return chunk.replace(seeRe, (full, kw, cand) => {
        if (cand.includes('DICTPH')) return full;
        const hit = lookupRef(cand, idx, srcLang);
        if (!hit) return full;
        stats.refsSee++;
        return `${kw} <a class="xref" href="#${hit.id}" data-id="${hit.id}">${cand.trim()}</a>`;
      });
    })
    .join('');

  // 10. Restore placeholders (reverse order in case of nesting)
  for (let i = slots.length - 1; i >= 0; i--) {
    html = html.split(slots[i].token).join(slots[i].html);
  }

  return html;
}

function copyKatexAssets() {
  const katexDist = path.join(TOOLS_DIR, 'node_modules', 'katex', 'dist');
  if (!fs.existsSync(katexDist)) {
    console.warn('WARNING: katex/dist not found at ' + katexDist);
    return;
  }
  fs.mkdirSync(path.join(VENDOR_KATEX_DIR, 'fonts'), { recursive: true });
  fs.copyFileSync(path.join(katexDist, 'katex.min.css'), path.join(VENDOR_KATEX_DIR, 'katex.min.css'));
  for (const f of fs.readdirSync(path.join(katexDist, 'fonts'))) {
    if (f.endsWith('.woff2')) {
      fs.copyFileSync(path.join(katexDist, 'fonts', f), path.join(VENDOR_KATEX_DIR, 'fonts', f));
    }
  }
}

const VI_MARK = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđĐ]/;

async function main() {
  await loadDeps();
  const cfg = loadConfig();
  const records = readJsonl(BI_PATH);
  if (!records.length) {
    console.error('FATAL: data/bilingual.jsonl is empty or missing. Translate entries first.');
    process.exit(1);
  }

  stats.entries = records.length;
  const idx = buildIndex(records);
  const out = [];

  for (const r of records) {
    currentId = r.id + ' | ' + r.hw;
    if (r.status === 'translated' && r.viMd) stats.translated++;
    else stats.untranslated++;

    const enHtml = renderMarkdownSide(r.enMd, idx, cfg);
    const viHtml = renderMarkdownSide(r.viMd, idx, cfg);

    const enPlain = enHtml.replace(/<[^>]+>/g, '').trim();
    const viPlain = viHtml.replace(/<[^>]+>/g, '').trim();
    if (!enPlain) stats.emptyEN++;
    if (!viPlain) stats.emptyVI++;
    if (!r.vi || !String(r.vi).trim()) stats.missingViTerm++;
    if (viPlain.length > 150 && !VI_MARK.test(viPlain)) longViNoMarks.push(currentId);

    const audioFile = path.join(AUDIO_DIR, `${r.id}.mp3`);
    let hasAudio = false;
    if (fs.existsSync(audioFile) && fs.statSync(audioFile).size >= 256) {
      hasAudio = true;
      stats.audioFound++;
    }

    out.push({
      id: r.id,
      hw: r.hw,
      vi: r.vi || '',
      en: enHtml,
      viBody: viHtml,
      fig: /dict-fig/.test(enHtml + viHtml) ? 1 : 0,
      ...(hasAudio ? { audio: `/audio/${r.id}.mp3` } : {}),
    });
  }

  copyKatexAssets();
  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(
    OUT_PATH,
    JSON.stringify({
      meta: {
        slug: cfg.slug,
        title: cfg.titleEn || cfg.titleVi,
        count: out.length,
        builtAt: new Date().toISOString(),
      },
      entries: out,
    }),
    'utf8'
  );
  writeDictMeta(cfg, out.length);

  console.log(`entries: ${stats.entries} (translated=${stats.translated}, untranslated=${stats.untranslated})`);
  console.log(
    `refs: explicit=${stats.refsExplicit} star=${stats.refsStar} see=${stats.refsSee} unmatched=${stats.refsUnmatched}`
  );
  console.log(
    `formulas: total=${stats.formulasTotal} rendered=${stats.formulasRendered} katexErrors=${stats.katexErrors}`
  );
  console.log(
    `images: copied=${stats.imagesCopied} base64=${stats.imagesBase64} missing=${stats.imagesMissing} audio=${stats.audioFound}`
  );
  console.log(
    `health: missingViTerm=${stats.missingViTerm} emptyEN=${stats.emptyEN} emptyVI=${stats.emptyVI} longViNoMarks=${longViNoMarks.length}`
  );
  for (const s of katexErrorSamples) console.log('  KATEX-ERR ' + s);
  for (const s of missingImageSamples) console.log('  IMG-MISSING ' + s);
  for (const s of longViNoMarks.slice(0, 10)) console.log('  VI-NOMARK ' + s);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
