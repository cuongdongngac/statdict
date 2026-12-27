// Stage 2B: AI Agent Batch Translation Helper (no external API key required)
// Usage:
//   npm run batch:status
//   npm run batch:glossary [-- --write-draft]
//   npm run batch:export -- --size 25 --count 4
//   npm run batch:import
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, parseArgs, DATA_DIR, WORK_DIR } from './lib/config.mjs';
import { readJsonl, writeJsonl } from './lib/jsonl.mjs';
import {
  loadGlossary,
  selectBatchGlossary,
  validateTranslationItem,
  sanitizeViHeadword,
} from './translate-llm.mjs';

const SRC_PATH = path.join(DATA_DIR, 'source.jsonl');
const BI_PATH = path.join(DATA_DIR, 'bilingual.jsonl');
const BATCH_DIR = path.join(WORK_DIR, 'batches');

function loadState() {
  const source = readJsonl(SRC_PATH);
  if (!source.length) {
    console.error('FATAL: data/source.jsonl is empty or missing. Run `npm run parse` first.');
    process.exit(1);
  }
  const bilingual = readJsonl(BI_PATH);
  const biMap = new Map(bilingual.map((e) => [e.id, e]));
  const pending = [];
  const stale = [];
  let translated = 0;

  for (const s of source) {
    const b = biMap.get(s.id);
    if (!b || b.status !== 'translated') pending.push(s);
    else if (b.sourceHash !== s.sourceHash) stale.push(s);
    else translated++;
  }
  return { source, biMap, pending, stale, translated };
}

function cmdStatus() {
  const { source, pending, stale, translated } = loadState();
  const pct = ((translated / source.length) * 100).toFixed(1);
  console.log(`source:     ${source.length}`);
  console.log(`translated: ${translated} (${pct}%)`);
  console.log(`pending:    ${pending.length}`);
  console.log(`stale:      ${stale.length} (EN changed since last translation)`);
}

function cmdGlossary(flags) {
  const { source } = loadState();
  const refCounts = new Map();
  const hwMap = new Map(source.map((e) => [e.hw.toLowerCase(), e.hw]));

  for (const e of source) {
    for (const m of e.enMd.matchAll(/\*([\p{L}][\p{L}\p{N}\- ]{1,40})/gu)) {
      const words = m[1].trim().split(/\s+/);
      for (let k = Math.min(4, words.length); k >= 1; k--) {
        const cand = words.slice(0, k).join(' ').replace(/[.,;:!?)]+$/, '').toLowerCase();
        if (hwMap.has(cand)) {
          const canon = hwMap.get(cand);
          refCounts.set(canon, (refCounts.get(canon) || 0) + 1);
          break;
        }
      }
    }
    for (const m of e.enMd.matchAll(/(?:See(?:\s+also)?|См\.(?:\s+также)?|Смотри|Voir(?:\s+aussi)?|Siehe(?:\s+auch)?)\s+([^.;\n]{2,60})/giu)) {
      const cand = m[1].replace(/[*_`]/g, '').trim().toLowerCase();
      if (hwMap.has(cand)) {
        const canon = hwMap.get(cand);
        refCounts.set(canon, (refCounts.get(canon) || 0) + 1);
      }
    }
  }

  const ranked = [...refCounts.entries()].sort((a, b) => b[1] - a[1]);
  const limit = Number(flags.limit || 80);
  const top = ranked.length
    ? ranked.slice(0, limit).map(([en, count]) => ({ en, refs: count }))
    : source.slice(0, limit).map((e) => ({ en: e.hw, refs: 0 }));

  console.log(`Top ${top.length} candidate glossary terms (by cross-reference frequency):`);
  for (const t of top.slice(0, 30)) {
    console.log(`  - ${t.en}${t.refs ? ' (refs=' + t.refs + ')' : ''}`);
  }
  if (flags['write-draft']) {
    fs.mkdirSync(WORK_DIR, { recursive: true });
    const out = path.join(WORK_DIR, 'glossary-candidates.json');
    fs.writeFileSync(
      out,
      JSON.stringify({ terms: top.map((t) => ({ en: t.en, vi: '', note: '' })) }, null, 2) + '\n',
      'utf8'
    );
    console.log('wrote draft: ' + out);
  }
}

function cmdExport(flags) {
  const cfg = loadConfig();
  const { pending, stale } = loadState();
  const todo = [...stale, ...pending];
  if (!todo.length) {
    console.log('Nothing to export — all entries are translated and up to date.');
    return;
  }
  const size = Math.max(1, Number(flags.size || 25));
  const maxBatches = flags.all ? Math.ceil(todo.length / size) : Math.max(1, Number(flags.count || 4));
  const glossary = loadGlossary();

  fs.mkdirSync(BATCH_DIR, { recursive: true });
  let exported = 0;
  for (let b = 0; b < maxBatches; b++) {
    const slice = todo.slice(b * size, (b + 1) * size);
    if (!slice.length) break;
    const batchId = 'batch-' + String(b + 1).padStart(3, '0');
    const outPath = path.join(BATCH_DIR, batchId + '.json');
    const payload = {
      batchId,
      outputFile: path.join('_work', 'batches', batchId + '.vi.json'),
      domain: cfg.domain,
      domainVi: cfg.domainVi,
      styleNote: cfg.translation?.styleNote || '',
      instructions:
        'Translate each entry in "entries" into specialist Vietnamese. Save result as {"entries":[{"id":"...","vi":"...","viMd":"..."}]} in outputFile. Preserve all LaTeX ($...$, $$...$$), Markdown tables, and image src paths verbatim. Use [[english headword|nhãn Việt]] for cross-references.',
      glossary: selectBatchGlossary(slice, glossary),
      entries: slice.map((e) => ({
        id: e.id,
        hw: e.hw,
        enMd: e.enMd,
        images: e.images || [],
      })),
    };
    fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    console.log(`exported ${outPath} (${slice.length} entries: ${slice[0].id}..${slice[slice.length - 1].id})`);
    exported += slice.length;
  }
  console.log(`Total exported: ${exported} entries across ${Math.min(maxBatches, Math.ceil(todo.length / size))} batch file(s).`);
}

function cmdImport() {
  const { source, biMap } = loadState();
  const srcMap = new Map(source.map((s) => [s.id, s]));
  if (!fs.existsSync(BATCH_DIR)) {
    console.error('No _work/batches directory found. Run `npm run batch:export` first.');
    process.exit(1);
  }
  const files = fs.readdirSync(BATCH_DIR).filter((f) => f.endsWith('.vi.json')).sort();
  if (!files.length) {
    console.error('No *.vi.json files found in _work/batches/.');
    process.exit(1);
  }

  let imported = 0;
  let errors = 0;
  for (const f of files) {
    const fp = path.join(BATCH_DIR, f);
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(fp, 'utf8'));
    } catch (err) {
      console.error(`ERR ${f}: invalid JSON — ${err.message}`);
      errors++;
      continue;
    }
    const items = Array.isArray(parsed) ? parsed : parsed.entries;
    if (!Array.isArray(items)) {
      console.error(`ERR ${f}: missing "entries" array`);
      errors++;
      continue;
    }
    let fileOk = 0;
    for (const it of items) {
      const src = srcMap.get(it?.id);
      if (!src) {
        console.error(`ERR ${f}: unknown id "${it?.id}"`);
        errors++;
        continue;
      }
      const errs = validateTranslationItem(src, it);
      if (errs.length) {
        console.error(`ERR ${f} [${src.id}]: ${errs.join('; ')}`);
        errors++;
        continue;
      }
      biMap.set(src.id, {
        id: src.id,
        hw: src.hw,
        vi: sanitizeViHeadword(it.vi),
        enMd: src.enMd,
        viMd: String(it.viMd).trim(),
        images: src.images || [],
        status: 'translated',
        sourceHash: src.sourceHash,
      });
      fileOk++;
      imported++;
    }
    console.log(`imported ${f}: ${fileOk}/${items.length} valid entries`);
  }

  const ordered = [];
  for (const s of source) {
    if (biMap.has(s.id)) ordered.push(biMap.get(s.id));
  }
  writeJsonl(BI_PATH, ordered);
  console.log(`saved ${BI_PATH}: ${ordered.length}/${source.length} entries (imported=${imported}, errors=${errors})`);
  if (errors > 0) process.exit(1);
}

function main() {
  const { flags, positionals } = parseArgs();
  const cmd = positionals[0] || 'status';
  if (cmd === 'status') cmdStatus();
  else if (cmd === 'glossary') cmdGlossary(flags);
  else if (cmd === 'export') cmdExport(flags);
  else if (cmd === 'import') cmdImport();
  else {
    console.error('Unknown command: ' + cmd + ' (expected: status | glossary | export | import)');
    process.exit(1);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
