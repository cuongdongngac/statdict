// Pure search & multi-script alphabet library shared by the web UI and _tools/check-dict.mjs.
// Supports Latin (EN, VI, FR, DE...), Cyrillic (RU, UK, BG...), Greek (EL), and general Unicode scripts.

const CYRILLIC_LANGS = new Set(['ru', 'uk', 'bg', 'sr', 'be', 'mk', 'kk', 'ky', 'mn', 'tg']);
const GREEK_LANGS = new Set(['el']);
const ARABIC_LANGS = new Set(['ar', 'fa', 'ur']);
const HEBREW_LANGS = new Set(['he', 'iw']);
const CJK_LANGS = new Set(['zh', 'ja', 'ko']);

export function baseLang(lang) {
  return String(lang || 'en').toLowerCase().split(/[-_]/)[0];
}

export function scriptOfLang(lang) {
  const l = baseLang(lang);
  if (CYRILLIC_LANGS.has(l)) return 'cyrillic';
  if (GREEK_LANGS.has(l)) return 'greek';
  if (ARABIC_LANGS.has(l)) return 'arabic';
  if (HEBREW_LANGS.has(l)) return 'hebrew';
  if (CJK_LANGS.has(l)) return 'cjk';
  return 'latin';
}

export function isDualScript(sourceLang, targetLang = 'vi') {
  return scriptOfLang(sourceLang) !== scriptOfLang(targetLang);
}

// Search folding: strips diacritics on Latin & Greek ONLY (preserves Cyrillic Й vs И),
// folds Russian ё -> е, and folds common Latin letters (đ -> d, ß -> ss, etc.).
export function fold(s) {
  return (s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/đ/g, 'd')
    .replace(/ł/g, 'l')
    .replace(/ø/g, 'o')
    .replace(/ß/g, 'ss')
    .replace(/æ/g, 'ae')
    .replace(/œ/g, 'oe')
    .replace(/ς/g, 'σ')
    .replace(/[\p{Script=Latin}\p{Script=Greek}]/gu, (ch) =>
      ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    );
}

export function primaryTerm(e, side) {
  return side === 'vi' ? (e.vi || e.hw) : e.hw;
}

export function stripTags(html) {
  return (html || '').replace(/<[^>]+>/g, ' ');
}

// Score a single entry against folded query. Lower is better; -1 = no match.
export function scoreEntry(e, qf, mode) {
  if (!qf) return 99;
  const term = fold(primaryTerm(e, mode));
  const hwF = fold(e.hw);
  const viF = fold(e.vi || '');
  const enF = fold(stripTags(e.en));
  const viBodyF = fold(stripTags(e.viBody));
  const inTerm = term.includes(qf);
  const inOtherTerm = mode === 'vi' ? hwF.includes(qf) : viF.includes(qf);
  if (term === qf) return 0;
  if (term.startsWith(qf)) return 1;
  if (term.split(/[\s\-/(),]+/).some((w) => w.startsWith(qf))) return 2;
  if (inTerm) return 3;
  if (inOtherTerm) return 4;
  if (enF.includes(qf) || viBodyF.includes(qf)) return 5;
  return -1;
}

export function search(entries, query, mode, limit = 60, lang = '') {
  const qf = fold(query.trim());
  if (!qf) return [];
  const out = [];
  for (const e of entries) {
    const s = scoreEntry(e, qf, mode);
    if (s >= 0) out.push({ e, s });
  }
  const collator = new Intl.Collator(lang || (mode === 'vi' ? 'vi' : 'en'), { sensitivity: 'base' });
  out.sort(
    (a, b) =>
      a.s - b.s ||
      primaryTerm(a.e, mode).length - primaryTerm(b.e, mode).length ||
      collator.compare(String(primaryTerm(a.e, mode)), String(primaryTerm(b.e, mode)))
  );
  return out.slice(0, limit).map((x) => x.e);
}

// Compute the letter-band bucket for a headword in a given language & optional custom alphabet.
export function letterOf(term, lang = 'vi', alphabet = null) {
  const clean = String(term || '').trim().replace(/^[^\p{L}\p{N}]+/u, '');
  const first = [...clean][0];
  if (!first) return '#';
  if (/\p{N}/u.test(first)) return '#';

  const upperRaw = first.toUpperCase();
  const foldedFirst = [...fold(first)][0] || first.toLowerCase();
  const upperFolded = foldedFirst.toUpperCase();

  if (Array.isArray(alphabet) && alphabet.length) {
    const set = new Set(alphabet.map((x) => String(x).toUpperCase()));
    if (set.has(upperRaw)) return upperRaw;
    if (set.has(upperFolded)) return upperFolded;
    return '#';
  }

  const script = scriptOfLang(lang);
  if (script === 'latin') {
    if (upperFolded >= 'A' && upperFolded <= 'Z') return upperFolded;
    return '#';
  }
  if (script === 'cyrillic') {
    // Only bucket Cyrillic letters into the Cyrillic band; stray Latin/digits go to '#'
    if (/\p{Script=Cyrillic}/u.test(upperFolded)) return upperFolded;
    return '#';
  }
  if (script === 'greek') {
    if (/\p{Script=Greek}/u.test(upperFolded)) return upperFolded;
    return '#';
  }
  if (/\p{L}/u.test(upperFolded)) return upperFolded;
  return '#';
}

export function lettersFor(entries, side, lang = '', alphabet = null) {
  const effectiveLang = lang || (side === 'vi' ? 'vi' : 'en');
  const set = new Set();
  for (const e of entries) {
    set.add(letterOf(primaryTerm(e, side), effectiveLang, alphabet));
  }
  const arr = [...set];
  if (Array.isArray(alphabet) && alphabet.length) {
    const order = new Map(alphabet.map((ch, idx) => [String(ch).toUpperCase(), idx]));
    return arr.sort((a, b) => {
      if (a === '#') return 1;
      if (b === '#') return -1;
      return (order.get(a) ?? 9999) - (order.get(b) ?? 9999);
    });
  }
  const collator = new Intl.Collator(effectiveLang, { sensitivity: 'base' });
  return arr.sort((a, b) => {
    if (a === '#') return 1;
    if (b === '#') return -1;
    return collator.compare(a, b);
  });
}

export function byLetter(entries, side, letter, lang = '', alphabet = null) {
  const effectiveLang = lang || (side === 'vi' ? 'vi' : 'en');
  const collator = new Intl.Collator(effectiveLang, { sensitivity: 'base' });
  return entries
    .filter((e) => letterOf(primaryTerm(e, side), effectiveLang, alphabet) === letter)
    .sort((a, b) => collator.compare(primaryTerm(a, side), primaryTerm(b, side)));
}

export function escapeHtml(s) {
  return (s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Highlight query matches inside a plain term, preserving original diacritics and multi-char fold lengths.
export function highlight(term, query) {
  const t = term || '';
  const qf = fold(query.trim());
  if (!qf) return escapeHtml(t);
  const chars = [...t];
  const foldedParts = [];
  const charIndexOfFoldedPos = [];
  for (let i = 0; i < chars.length; i++) {
    const f = fold(chars[i]);
    for (const fc of [...f]) {
      foldedParts.push(fc);
      charIndexOfFoldedPos.push(i);
    }
  }
  const foldedStr = foldedParts.join('');
  const qLen = [...qf].length;
  const at = foldedStr.indexOf(qf);
  if (at === -1) return escapeHtml(t);
  const startChar = charIndexOfFoldedPos[at];
  const endChar = charIndexOfFoldedPos[Math.min(at + qLen - 1, charIndexOfFoldedPos.length - 1)] + 1;
  const before = chars.slice(0, startChar).join('');
  const mid = chars.slice(startChar, endChar).join('');
  const after = chars.slice(endChar).join('');
  return escapeHtml(before) + '<mark>' + escapeHtml(mid) + '</mark>' + escapeHtml(after);
}
