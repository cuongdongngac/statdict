// Optional utility: export data/bilingual.jsonl -> _work/lexonomy.xml
// Use ONLY if you later want to import the bilingual dictionary into Lexonomy for manual editing.
// Usage: npm run export-xml
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, DATA_DIR, WORK_DIR } from './lib/config.mjs';
import { readJsonl } from './lib/jsonl.mjs';

function escXml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function mdToLines(md) {
  return String(md || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function main() {
  const cfg = loadConfig();
  const records = readJsonl(path.join(DATA_DIR, 'bilingual.jsonl'));
  if (!records.length) {
    console.error('FATAL: data/bilingual.jsonl is empty or missing.');
    process.exit(1);
  }

  const out = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push(`<dictionary xmlns:lxnm="http://www.lexonomy.eu/" name="${escXml(cfg.slug)}">`);

  records.forEach((r, i) => {
    const numId = String(r.id).replace(/\D+/g, '') || String(i + 1);
    out.push(`  <entry lxnm:id="${escXml(numId)}">`);
    out.push(`    <headword>${escXml(r.hw)}</headword>`);
    out.push('    <definition>');
    for (const line of mdToLines(r.enMd)) {
      out.push(`      <line>${escXml(line)}</line>`);
    }
    out.push('      <line>$$\\star\\qquad\\star\\qquad\\star$$</line>');
    for (const line of mdToLines(r.viMd)) {
      out.push(`      <line>${escXml(line)}</line>`);
    }
    out.push('    </definition>');
    out.push('  </entry>');
  });

  out.push('</dictionary>');
  fs.mkdirSync(WORK_DIR, { recursive: true });
  const outPath = path.join(WORK_DIR, `${cfg.slug}-lexonomy.xml`);
  fs.writeFileSync(outPath, out.join('\n') + '\n', 'utf8');
  console.log(`export-lexonomy-xml: wrote ${records.length} entries -> ${outPath}`);
}

main();
