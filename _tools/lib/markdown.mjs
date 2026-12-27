// Zero-dependency GFM-subset Markdown renderer tailored for Docling dictionary entries.
// Supports: paragraphs, headings, lists (ul/ol), blockquotes, GFM tables, fenced code,
// bold/italic/bold-italic, links, and raw HTML pass-through for pre-rendered placeholders.

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderInline(raw) {
  let s = escapeHtml(raw);
  // Links [label](url)
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (m, label, url) => {
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });
  // Bold + italic ***...***
  s = s.replace(/\*\*\*([^*\n]+?)\*\*\*/g, '<strong><em>$1</em></strong>');
  // Bold **...**
  s = s.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
  // Italic *...* (avoid matching stray spaces right inside *)
  s = s.replace(/(?<!\*)\*(?!\s)([^*\n]+?)(?<!\s)\*(?!\*)/g, '<em>$1</em>');
  // Italic _..._ (word-boundary safe so foo_bar_baz is untouched)
  s = s.replace(/(?<![\p{L}\p{N}_])_(?!\s)([^_\n]+?)(?<!\s)_(?![\p{L}\p{N}_])/gu, '<em>$1</em>');
  // Strikethrough ~~...~~
  s = s.replace(/~~([^~\n]+?)~~/g, '<del>$1</del>');
  return s;
}

function splitTableRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (s[i] === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += s[i];
    }
  }
  cells.push(cur.trim());
  return cells;
}

function isTableSep(line) {
  if (!line || !line.includes('-')) return false;
  const cells = splitTableRow(line);
  return cells.length >= 2 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function parseAligns(sepLine) {
  return splitTableRow(sepLine).map((c) => {
    const l = c.startsWith(':');
    const r = c.endsWith(':');
    if (l && r) return 'center';
    if (r) return 'right';
    if (l) return 'left';
    return '';
  });
}

export function renderMarkdown(md) {
  const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (/^```/.test(trimmed)) {
      const codeLines = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push('<pre><code>' + escapeHtml(codeLines.join('\n')) + '</code></pre>');
      continue;
    }

    // Standalone block placeholder line (e.g. DICTPH0ENDPH for figure or display math)
    if (/^DICTPH\d+ENDPH$/.test(trimmed)) {
      blocks.push('<p>' + trimmed + '</p>');
      i++;
      continue;
    }

    // Heading inside entry body
    const hm = trimmed.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (hm) {
      const lvl = Math.min(6, Math.max(3, hm[1].length + 1));
      blocks.push(`<h${lvl}>${renderInline(hm[2])}</h${lvl}>`);
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push('<hr>');
      i++;
      continue;
    }

    // GFM Table
    if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const headers = splitTableRow(line);
      const aligns = parseAligns(lines[i + 1]);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      const thHtml = headers
        .map((h, idx) => {
          const a = aligns[idx] ? ` style="text-align:${aligns[idx]}"` : '';
          return `<th${a}>${renderInline(h)}</th>`;
        })
        .join('');
      const bodyHtml = rows
        .map((r) => {
          const tds = headers
            .map((_, idx) => {
              const a = aligns[idx] ? ` style="text-align:${aligns[idx]}"` : '';
              return `<td${a}>${renderInline(r[idx] ?? '')}</td>`;
            })
            .join('');
          return `<tr>${tds}</tr>`;
        })
        .join('');
      blocks.push(
        `<div class="dict-table-wrap"><table><thead><tr>${thHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>`
      );
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(trimmed)) {
      const qLines = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push('<blockquote><p>' + renderInline(qLines.join(' ')) + '</p></blockquote>');
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i++;
      }
      blocks.push('<ul>' + items.map((it) => `<li>${renderInline(it)}</li>`).join('') + '</ul>');
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push('<ol>' + items.map((it) => `<li>${renderInline(it)}</li>`).join('') + '</ol>');
      continue;
    }

    // Paragraph (gather until blank line or next block opener)
    const pLines = [];
    while (i < lines.length) {
      const cur = lines[i];
      const ct = cur.trim();
      if (!ct) break;
      if (
        pLines.length > 0 &&
        (/^```/.test(ct) ||
          /^#{1,6}\s/.test(ct) ||
          /^>\s?/.test(ct) ||
          /^[-*+]\s+/.test(ct) ||
          /^\d+\.\s+/.test(ct) ||
          /^DICTPH\d+ENDPH$/.test(ct) ||
          (cur.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])))
      ) {
        break;
      }
      pLines.push(ct);
      i++;
    }
    const text = pLines.join(' ').replace(/\s+/g, ' ').trim();
    if (text) blocks.push('<p>' + renderInline(text) + '</p>');
  }

  return blocks.join('\n');
}
