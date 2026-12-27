// Custom parser for source/stata.xml (bilingual EN/VI Lexonomy XML)
// Cambridge Dictionary of Statistics (4th ed.)
// Converts entries directly into data/source.jsonl and data/bilingual.jsonl
// Usage: node _tools/parse-stata-xml.mjs
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, resolveRoot } from './lib/config.mjs';
import { writeJsonl, hashEntry } from './lib/jsonl.mjs';

const XML_PATH = resolveRoot('source/stata.xml');
const SOURCE_OUT = path.join(DATA_DIR, 'source.jsonl');
const BI_OUT = path.join(DATA_DIR, 'bilingual.jsonl');

function decodeXmlEntities(s) {
  return String(s || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function unescapeLatex(raw) {
  let s = String(raw || '');
  // Collapse multiple backslashes before LaTeX commands (e.g., \\frac -> \frac, \\\\alpha -> \alpha)
  s = s.replace(/\\{2,}([a-zA-Z]+)/g, '\\$1');
  // Collapse \\{ \\} \\_ \\% \\& \\# \\, \\; \\: \\! \\  \\-
  s = s.replace(/\\{2,}([{}_%&#,;:!\- ])/g, '\\$1');
  // Inside align/matrix/cases/array, XML often double-escapes row break \\ as \\\\
  s = s.replace(/\\{4}/g, '\\\\');
  // Collapse triple backslashes before non-letter to double backslash
  s = s.replace(/\\{3}(?=[^a-zA-Z])/g, '\\\\');
  // Collapse \\| (norm bar) to \|
  s = s.replace(/\\{2,}\|/g, '\\|');
  // Fix accidental missing brace in $y_{ij$ -> $y_{ij}$
  s = s.replace(/\$y_\{ij\$/g, '$y_{ij}$');
  // Fix stray $ inside Frailty equation
  s = s.replace(/\\text\{hàm nguy cơ cá thể\}\s*=\s*\$Z\\lambda\(t\)/g, '\\text{hàm nguy cơ cá thể} = Z\\lambda(t)');
  return s.trim();
}

function normalizeMathInText(s) {
  // Fix specific source XML math typos (never use $$ in replacement strings — use callback!)
  s = s.replace(/\${1,2}\s*(\\+begin\{matrix\}[\s\S]*?\\+end\{matrix\})\s*\${0,2}/g, (_, inner) => {
    return `\n\n$$\n${unescapeLatex(decodeXmlEntities(inner))}\n$$\n\n`;
  });
  s = s.replace(/\${1,2}\s*\\+begin\{align\*?\}\s*([\s\S]*?)\\+end\{align\*?\}\s*\${1,2}/g, (_, inner) => {
    const fixed = inner
      .replace(/(?<!\\text\{)\b(mean|variance|skewness|kurtosis|trung bình|phương sai|độ xiên|độ nhọn)\b(?!\})/g, '\\text{$1}');
    return `\n\n$$\n\\begin{aligned} ${unescapeLatex(fixed)} \\end{aligned}\n$$\n\n`;
  });
  s = s.replace(/\$X\$1/g, '$X_1$');
  s = s.replace(/treatment effect\s+\\+delta\s+can be estimated/g, 'treatment effect $\\delta$ can be estimated');
  s = s.replace(/X_\{\(1\)\}\s*\\le\s*X_\{\(2\)\}\s*\\le\s*\.\.\.\s*\\le\s*X_\{\(n\)\}/g, '$X_{(1)} \\le X_{(2)} \\le \\dots \\le X_{(n)}$');
  s = s.replace(/alpha\s*\(\\alpha\)-trimmed/g, 'alpha ($\\alpha$)-trimmed');
  s = s.replace(/known to be\s+\\+sigma\^2/g, 'known to be $\\sigma^2$');
  s = s.replace(/\\hat\{θ\}/g, '$\\hat{\\theta}$');
  s = s.replace(/N\(t\)\s*\\ge\s*0/g, '$N(t) \\ge 0$');
  s = s.replace(/N\(s\)\s*\\le\s*N\(t\)/g, '$N(s) \\le N(t)$');
  // Display math $$...$$
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, inner) => {
    const tex = unescapeLatex(decodeXmlEntities(inner));
    return tex ? `\n\n$$\n${tex}\n$$\n\n` : '';
  });
  // Inline math $...$ — also trim accidental spaces inside `$ expr $` (common in stat-12xxx)
  s = s.replace(/\$([^$\n]{1,120}?)\$/g, (m, inner) => {
    // Skip currency ranges like "$100 and $200"
    if (/^\d[\d,.\s]*(?:and|or|to|–|-)\s*$/i.test(inner)) return m;
    // If it had leading/trailing spaces, only treat as math if it looks like math
    const hasPad = /^\s|\s$/.test(inner);
    const trimmed = inner.trim();
    if (!trimmed) return m;
    if (hasPad && !/[\\^_{}=<>+\-*/()|]|^[a-zA-Z]{1,2}$/.test(trimmed)) return m;
    const tex = unescapeLatex(decodeXmlEntities(trimmed));
    return tex ? `$${tex}$` : '';
  });
  return s;
}

function imageTagToMd(inner, fallbackImgs = []) {
  const decoded = decodeXmlEntities(inner).trim();
  if (!decoded) return '';
  // Case 1: <img> tags pointing to remote/local URL
  const imgMatches = [...decoded.matchAll(/<img\b[^>]*>/gi)];
  if (imgMatches.length > 0) {
    const mdImgs = [];
    for (const im of imgMatches) {
      const tag = im[0];
      const src = (tag.match(/src\s*=\s*["']([^"']+)["']/i) || [])[1] || '';
      const altRaw = (tag.match(/alt\s*=\s*["']([^"']*)["']/i) || [])[1] || '';
      const file = path.basename(src.split('?')[0]);
      if (!file) continue;
      // Avoid generic "Bar Chart" placeholder alt text so captions stay clean
      const alt = /(bar chart|^image$|^chart$|^plot$|^figure$|^img$)/i.test(altRaw.trim()) ? '' : altRaw.trim();
      mdImgs.push(`![${alt}](${file})`);
    }
    return mdImgs.join('\n\n');
  }
  // Case 2: inline HTML table/widget <div>...</div>
  if (/^<div\b/i.test(decoded)) {
    // Keep compact single-line-safe HTML block so marked passes it verbatim
    const compact = decoded.replace(/\r?\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
    return `\n\n<div class="stat-widget-wrap">${compact}</div>\n\n`;
  }
  // Case 3: <image>thisisgraph</image> placeholder
  if (/thisisgraph/i.test(decoded) && fallbackImgs.length > 0) {
    return fallbackImgs.map((f) => `![](${f})`).join('\n\n');
  }
  return '';
}

function extractImageFiles(sectionXml) {
  const files = [];
  for (const m of sectionXml.matchAll(/<image[^>]*>([\s\S]*?)<\/image>/gi)) {
    const decoded = decodeXmlEntities(m[1]);
    for (const im of decoded.matchAll(/src\s*=\s*["']([^"']+)["']/gi)) {
      const file = path.basename(im[1].split('?')[0]);
      if (file) files.push(file);
    }
  }
  return files;
}

function inlineXmlToMd(lineHtml, fallbackImgs = []) {
  let s = String(lineHtml || '');

  // Handle escaped <image>thisisgraph</image> inside <line>
  s = s.replace(/&lt;image&gt;([\s\S]*?)&lt;\/image&gt;/gi, (_, inner) => {
    if (/thisisgraph/i.test(inner) && fallbackImgs.length > 0) {
      return '\n\n' + fallbackImgs.map((f) => `![](${f})`).join('\n\n') + '\n\n';
    }
    return '';
  });

  // Handle <bi>...</bi> (bold italic vectors like μ, β, θ)
  s = s.replace(/<bi[^>]*>([\s\S]*?)<\/bi>/gi, (_, inner) => {
    const t = inner.replace(/\s+/g, ' ').trim();
    return t ? `***${t}***` : '';
  });

  // Handle <b>...</b> and <i>...</i>
  s = s.replace(/<b[^>]*>([\s\S]*?)<\/b>/gi, (_, inner) => {
    const t = inner.replace(/\s+/g, ' ').trim();
    return t ? `**${t}**` : '';
  });
  s = s.replace(/<i[^>]*>([\s\S]*?)<\/i>/gi, (_, inner) => {
    const t = inner.replace(/\s+/g, ' ').trim();
    return t ? `*${t}*` : '';
  });

  // Strip any remaining XML tags inside a <line>
  s = s.replace(/<[^>]+>/g, ' ');
  s = decodeXmlEntities(s);

  // Protect display & inline math while normalizing whitespace
  s = normalizeMathInText(s);
  // Fix stray $y_{ij$ typo from source XML
  s = s.replace(/\$y_\{ij\$/g, '$y_{ij}$');

  // Normalize spaces on non-display-math segments
  s = s
    .split(/(\n\n\$\$\n[\s\S]*?\n\$\$\n\n|\n\n<div class="stat-widget-wrap">[\s\S]*?<\/div>\n\n)/)
    .map((part, i) => {
      if (i % 2 === 1) return part;
      return part
        .replace(/[ \t]+/g, ' ')
        .replace(/\s+([.,;:!?])/g, '$1')
        .replace(/\(\s+/g, '(')
        .replace(/\s+\)/g, ')')
        .replace(/\*\*\s+\*\*/g, ' ')
        .trim();
    })
    .join('\n\n');

  return s.replace(/\n{3,}/g, '\n\n').trim().normalize('NFC');
}

function sectionToMd(sectionXml, fallbackImgs = []) {
  const blocks = [];
  // Walk <line> and <image> elements in document order, AND keep bare prose between them!
  const tokenRe = /<(line|image)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m;
  let lastIdx = 0;
  while ((m = tokenRe.exec(sectionXml)) !== null) {
    if (m.index > lastIdx) {
      const gap = sectionXml.slice(lastIdx, m.index);
      if (gap.trim()) {
        const md = inlineXmlToMd(gap, fallbackImgs);
        if (md) blocks.push(md);
      }
    }
    const tag = m[1].toLowerCase();
    const inner = m[2];
    if (tag === 'image') {
      const imgMd = imageTagToMd(inner, fallbackImgs);
      if (imgMd) blocks.push(imgMd);
    } else {
      const md = inlineXmlToMd(inner, fallbackImgs);
      if (md) blocks.push(md);
    }
    lastIdx = tokenRe.lastIndex;
  }
  if (lastIdx < sectionXml.length) {
    const tail = sectionXml.slice(lastIdx);
    if (tail.trim()) {
      const md = inlineXmlToMd(tail, fallbackImgs);
      if (md) blocks.push(md);
    }
  }
  return blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

function firstBold(sectionXml) {
  const m = sectionXml.match(/<b[^>]*>([\s\S]*?)<\/b>/i);
  if (!m) return '';
  return decodeXmlEntities(m[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
}

function stripLeadingHeadword(md, hw) {
  // Keep clean dictionary prose; remove duplicate leading "Headword: " only if redundant?
  // Actually keep as-is to stay faithful to the Lexonomy output (matches APA pattern).
  return md;
}

const SEP_RE = /\$\$\s*\\+star\s*\\+qquad\s*\\+star\s*\\+qquad\s*\\+star\s*\$\$/;

function splitSpecial(id, defRaw) {
  if (id === '10478') {
    const idx = defRaw.indexOf('<b xml:space="preserve">\n    Toán tử dịch chuyển lùi');
    if (idx > 0) return [defRaw.slice(0, idx), defRaw.slice(idx)];
  }
  if (id === '10531') {
    const idx = defRaw.indexOf('<line xml:space="preserve">\n   <b xml:space="preserve">\n    Phân phối beta hai biến');
    if (idx > 0) return [defRaw.slice(0, idx), defRaw.slice(idx)];
  }
  if (id === '11314') {
    const marker = defRaw.indexOf('Đường cong đặc trưng hoạt động của bộ nhận');
    if (marker > 0) {
      const idx = defRaw.lastIndexOf('<line', marker);
      if (idx > 0) return [defRaw.slice(0, idx), defRaw.slice(idx)];
    }
  }
  return null;
}

function main() {
  if (!fs.existsSync(XML_PATH)) {
    console.error(`FATAL: Missing ${XML_PATH}`);
    process.exit(1);
  }
  const xml = fs.readFileSync(XML_PATH, 'utf8');
  const entryRe = /<entry\b[^>]*lxnm:id="([^"]+)"[^>]*>([\s\S]*?)<\/entry>/g;

  const sourceRecords = [];
  const biRecords = [];
  const usedIds = new Set();
  const imgUrlSet = new Set();
  let skippedMissing = 0;
  let missingSep = 0;
  let emptyVi = 0;
  let emptyEn = 0;
  let widgetCount = 0;

  let m;
  while ((m = entryRe.exec(xml)) !== null) {
    const rawId = m[1];
    const body = m[2];
    const hw = decodeXmlEntities((body.match(/<headword[^>]*>([\s\S]*?)<\/headword>/) || [])[1] || '')
      .normalize('NFC')
      .replace(/\s+/g, ' ')
      .trim();
    const defRaw = (body.match(/<definition[^>]*>([\s\S]*?)<\/definition>/) || [])[1] || '';

    // Skip empty placeholder entries "(Không tìm thấy trong tài liệu)"
    if (/\(Không tìm thấy trong tài liệu\)/i.test(defRaw)) {
      skippedMissing++;
      continue;
    }

    // Collect remote image URLs for downloading
    for (const im of defRaw.matchAll(/<image[^>]*>([\s\S]*?)<\/image>/gi)) {
      const dec = decodeXmlEntities(im[1]);
      for (const sm of dec.matchAll(/src\s*=\s*["']([^"']+)["']/gi)) {
        imgUrlSet.add(sm[1].trim());
      }
      if (/^\s*<div\b/i.test(dec)) widgetCount++;
    }

    let id = `stat-${rawId}`;
    if (usedIds.has(id)) {
      let k = 2;
      while (usedIds.has(`${id}-${k}`)) k++;
      id = `${id}-${k}`;
    }
    usedIds.add(id);

    let enXml = '';
    let viXml = '';

    if (rawId === '12649') {
      // Youden pure xref
      enXml = '<line>See <b>Youden, William John (1900-1972)</b>.</line>';
      viXml = defRaw;
    } else {
      const parts = defRaw.split(SEP_RE);
      if (parts.length >= 2) {
        enXml = parts[0];
        viXml = parts.slice(1).join('\n');
        // Balance orphaned tags when separator sits inside a <line>...</line>
        const firstClose = viXml.search(/<\/line>/i);
        const firstOpen = viXml.search(/<(line|image)\b/i);
        if (firstClose >= 0 && (firstOpen === -1 || firstClose < firstOpen)) {
          viXml = '<line>' + viXml;
        }
        const lastOpenEn = Math.max(enXml.lastIndexOf('<line'), enXml.lastIndexOf('<image'));
        const lastCloseEn = Math.max(enXml.lastIndexOf('</line>'), enXml.lastIndexOf('</image>'));
        if (lastOpenEn > lastCloseEn) {
          enXml = enXml + (enXml.slice(lastOpenEn).startsWith('<image') ? '</image>' : '</line>');
        }
      } else {
        const spec = splitSpecial(rawId, defRaw);
        if (spec) {
          enXml = spec[0];
          viXml = spec[1];
        } else {
          missingSep++;
          enXml = defRaw;
          viXml = '';
        }
      }
    }

    const enImgs = extractImageFiles(enXml);
    const viImgs = extractImageFiles(viXml);
    const viBold = firstBold(viXml).normalize('NFC');
    const vi = viBold || hw;

    let enMd = stripLeadingHeadword(sectionToMd(enXml, enImgs.length ? enImgs : viImgs), hw);
    let viMd = sectionToMd(viXml, enImgs.length ? enImgs : viImgs);

    // Ensure every entry shows its figure(s) on BOTH EN and VI sides!
    const enMdImgs = [...enMd.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((x) => x[1].trim());
    const viMdImgs = [...viMd.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((x) => x[1].trim());
    if (enMdImgs.length > 0 && viMdImgs.length === 0) {
      viMd = (viMd ? viMd + '\n\n' : '') + [...new Set(enMdImgs)].map((f) => `![](${f})`).join('\n\n');
    } else if (viMdImgs.length > 0 && enMdImgs.length === 0) {
      enMd = (enMd ? enMd + '\n\n' : '') + [...new Set(viMdImgs)].map((f) => `![](${f})`).join('\n\n');
    }

    if (!enMd) emptyEn++;
    if (!viMd) emptyVi++;

    const sourceHash = hashEntry(hw, enMd);
    sourceRecords.push({ id, hw, enMd, sourceHash });
    biRecords.push({
      id,
      hw,
      enMd,
      vi,
      viMd: viMd || enMd,
      status: viMd ? 'translated' : 'untranslated',
      sourceHash,
    });
  }

  writeJsonl(SOURCE_OUT, sourceRecords);
  writeJsonl(BI_OUT, biRecords);

  console.log(`Parsed ${sourceRecords.length} entries from source/stata.xml`);
  console.log(`  skippedMissing=${skippedMissing}, missingSep=${missingSep}, emptyEn=${emptyEn}, emptyVi=${emptyVi}`);
  console.log(`  uniqueImages=${imgUrlSet.size}, inlineHtmlWidgets=${widgetCount}`);
  console.log(`  wrote ${SOURCE_OUT}`);
  console.log(`  wrote ${BI_OUT}`);
}

main();
