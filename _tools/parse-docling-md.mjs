// Stage 1: Parse Docling Markdown -> data/source.jsonl
// Usage:
//   npm run parse:inspect   (analyze Docling .md structure without writing)
//   npm run parse           (write data/source.jsonl)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, resolveRoot, parseArgs, DATA_DIR } from './lib/config.mjs';
import { writeJsonl, hashEntry } from './lib/jsonl.mjs';

const IMG_RE = /!\[([^\]]*)\]\(([^)\s]+(?:\s+"[^"]*")?)\)/g;
const IMG_PLACEHOLDER_RE = /<!--\s*image\s*-->/gi;
const TABLE_SEP_RE = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/m;
const LETTER_BANNER_RE = /^\p{Lu}(?:\s*[–—-]\s*\p{Lu})?$/u;

function cleanHeadword(raw) {
  return raw
    .replace(/^\*+|\*+$/g, '')
    .replace(/^_+|_+$/g, '')
    .replace(/`+/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[.:;]+$/, '')
    .trim();
}

function cleanDoclingText(raw, srcCfg) {
  let text = raw.replace(/\r\n?/g, '\n');
  const ignoreRes = (srcCfg.ignoreLinePatterns || []).map((p) => new RegExp(p));
  const lines = text.split('\n');
  const out = [];
  let inFence = false;
  let inMathBlock = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (/^```/.test(trimmed)) inFence = !inFence;
    if (!inFence && /^\$\$/.test(trimmed) && !/^\$\$.+\$\$$/.test(trimmed)) {
      inMathBlock = !inMathBlock;
    }

    if (!inFence && !inMathBlock) {
      if (srcCfg.stripPageHeaders && /^\d{1,4}$/.test(trimmed)) continue;
      if (ignoreRes.some((re) => re.test(line))) continue;
    }

    // Merge PDF soft hyphenation across line breaks (outside tables/fences/math)
    if (
      srcCfg.mergeHyphenatedLines !== false &&
      !inFence &&
      !inMathBlock &&
      out.length > 0 &&
      !/^\s*\|/.test(line) &&
      !/^\s*#{1,6}\s/.test(line) &&
      !/^\s*[-*+]\s/.test(line) &&
      !/^\s*\d+\.\s/.test(line) &&
      /\p{L}-\s*$/u.test(out[out.length - 1]) &&
      /^\p{Ll}/u.test(trimmed)
    ) {
      out[out.length - 1] = out[out.length - 1].replace(/-\s*$/, '') + trimmed;
      continue;
    }
    out.push(line);
  }
  return out.join('\n');
}

function extractImagesFromMd(md) {
  const imgs = [];
  let m;
  const re = new RegExp(IMG_RE.source, 'g');
  while ((m = re.exec(md))) {
    const src = m[2].replace(/\s+"[^"]*"$/, '').trim();
    imgs.push(src.startsWith('data:image/') ? '[data:image/inline]' : src);
  }
  return imgs;
}

function hasMathFormula(md) {
  if (/\$\$[\s\S]+?\$\$/.test(md)) return true;
  // Inline math (exclude currency like $100)
  return /(?<!\\)\$(?!\s)(?:[^$\n]|\\\$)+?(?<!\s)\$(?!\d)/.test(md);
}

function parseByHeadings(text, headingLevels) {
  const levels = new Set(headingLevels || [2, 3]);
  const lines = text.split('\n');
  const entries = [];
  let cur = null;
  let inFence = false;

  const flush = () => {
    if (!cur) return;
    const body = cur.lines.join('\n').trim();
    if (body) entries.push({ hw: cur.hw, enMd: body, sourceLine: cur.sourceLine });
    cur = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) inFence = !inFence;
    if (!inFence) {
      const hm = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
      if (hm) {
        const lvl = hm[1].length;
        const title = cleanHeadword(hm[2]);
        // Single-letter alphabet banner or top-level book title ends current entry without creating one
        if (LETTER_BANNER_RE.test(title) || !levels.has(lvl)) {
          flush();
          continue;
        }
        flush();
        if (title) cur = { hw: title, lines: [], sourceLine: i + 1 };
        continue;
      }
    }
    if (cur) cur.lines.push(line);
  }
  flush();
  return entries;
}

function parseByBoldPara(text) {
  const lines = text.split('\n');
  const entries = [];
  let cur = null;
  let inFence = false;
  let prevBlank = true;

  const flush = () => {
    if (!cur) return;
    const body = cur.lines.join('\n').trim();
    if (body) entries.push({ hw: cur.hw, enMd: body, sourceLine: cur.sourceLine });
    cur = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (/^```/.test(trimmed)) inFence = !inFence;
    if (!inFence) {
      // Skip alphabet banner headings
      const hm = trimmed.match(/^#{1,6}\s+(.+)$/);
      if (hm && LETTER_BANNER_RE.test(cleanHeadword(hm[1]))) {
        flush();
        prevBlank = true;
        continue;
      }
      // Match bold-leading paragraph: **headword** rest...
      const bm = prevBlank ? trimmed.match(/^\*\*([^*]{1,100}?)\*\*([\s.,;:(—–-][\s\S]*)$/) : null;
      if (bm) {
        const hw = cleanHeadword(bm[1]);
        if (hw && !LETTER_BANNER_RE.test(hw) && !/^(Figure|Table|Box|Note|See|Рис\.|Таблица|См\.|Voir|Abb\.)\b/i.test(hw)) {
          flush();
          cur = { hw, lines: [line], sourceLine: i + 1 };
          prevBlank = false;
          continue;
        }
      }
    }
    if (cur) cur.lines.push(line);
    prevBlank = trimmed === '';
  }
  flush();
  return entries;
}

export function parseDoclingMarkdown(rawMd, srcCfg = {}) {
  const cleaned = cleanDoclingText(rawMd, srcCfg);
  const mode = srcCfg.entryMode || 'auto';
  const headingLevels = srcCfg.headingLevels || [2, 3];

  const byHeading = parseByHeadings(cleaned, headingLevels);
  const byBold = parseByBoldPara(cleaned);

  let chosenMode = mode;
  let rawEntries;
  if (mode === 'heading') {
    rawEntries = byHeading;
  } else if (mode === 'bold-para') {
    rawEntries = byBold;
  } else {
    // Auto: prefer heading when it finds >= bold entries (or at least 3 and >= 50% of bold)
    if (byHeading.length > 0 && byHeading.length >= byBold.length * 0.5) {
      chosenMode = 'heading';
      rawEntries = byHeading;
    } else if (byBold.length > 0) {
      chosenMode = 'bold-para';
      rawEntries = byBold;
    } else {
      chosenMode = 'heading';
      rawEntries = byHeading;
    }
  }

  const width = Math.max(4, String(rawEntries.length).length);
  const entries = rawEntries.map((e, i) => {
    const id = 'e' + String(i + 1).padStart(width, '0');
    const images = extractImagesFromMd(e.enMd);
    const hasMath = hasMathFormula(e.enMd);
    const hasTable = TABLE_SEP_RE.test(e.enMd);
    const placeholders = (e.enMd.match(IMG_PLACEHOLDER_RE) || []).length;
    return {
      id,
      hw: e.hw,
      enMd: e.enMd,
      images,
      hasMath,
      hasTable,
      imagePlaceholders: placeholders,
      sourceLine: e.sourceLine,
      sourceHash: hashEntry(e.hw, e.enMd),
    };
  });

  const stats = {
    chosenMode,
    headingCandidates: byHeading.length,
    boldParaCandidates: byBold.length,
    entries: entries.length,
    withMath: entries.filter((e) => e.hasMath).length,
    withTables: entries.filter((e) => e.hasTable).length,
    withImages: entries.filter((e) => e.images.length > 0).length,
    totalImages: entries.reduce((a, e) => a + e.images.length, 0),
    imagePlaceholders: (cleaned.match(IMG_PLACEHOLDER_RE) || []).length,
    duplicateHeadwords: entries.length - new Set(entries.map((e) => e.hw.toLowerCase())).size,
  };

  return { entries, stats };
}

function main() {
  const { flags } = parseArgs();
  const cfg = loadConfig();
  const mdPath = resolveRoot(flags.input || cfg.source?.markdownFile || 'source/sample.md');
  if (!fs.existsSync(mdPath)) {
    console.error('FATAL: Docling markdown file not found: ' + mdPath);
    process.exit(1);
  }
  const raw = fs.readFileSync(mdPath, 'utf8');
  const { entries, stats } = parseDoclingMarkdown(raw, cfg.source || {});

  console.log('source: ' + mdPath + ' (' + raw.split(/\r?\n/).length + ' lines)');
  console.log(
    `mode=${stats.chosenMode} (candidates: heading=${stats.headingCandidates}, bold-para=${stats.boldParaCandidates})`
  );
  console.log(
    `entries=${stats.entries} math=${stats.withMath} tables=${stats.withTables} ` +
    `entriesWithImages=${stats.withImages} totalImages=${stats.totalImages} dupHw=${stats.duplicateHeadwords}`
  );
  if (stats.imagePlaceholders > 0) {
    console.warn(
      `WARNING: Found ${stats.imagePlaceholders} Docling "<!-- image -->" placeholder(s). ` +
      'Re-export from Docling with image export enabled (referenced or embedded) if figures are needed.'
    );
  }

  if (flags.inspect) {
    console.log('\nFirst 15 detected headwords:');
    for (const e of entries.slice(0, 15)) {
      const tags = [
        e.hasMath ? 'math' : '',
        e.hasTable ? 'table' : '',
        e.images.length ? `img:${e.images.length}` : '',
      ].filter(Boolean).join(',');
      console.log(`  ${e.id} [L${e.sourceLine}] ${e.hw}${tags ? ' (' + tags + ')' : ''}`);
    }
    return;
  }

  const outPath = path.join(DATA_DIR, 'source.jsonl');
  writeJsonl(outPath, entries);
  console.log('wrote: ' + outPath);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
