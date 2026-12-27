// Safe JSONL helpers and deterministic source hashing
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, 'utf8');
  const out = [];
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    try {
      out.push(JSON.parse(line));
    } catch (err) {
      throw new Error(`Invalid JSONL at ${filePath}:${i + 1}: ${err.message}`);
    }
  }
  return out;
}

export function writeJsonl(filePath, records) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const body = records.map((r) => JSON.stringify(r)).join('\n') + (records.length ? '\n' : '');
  const tmp = filePath + '.tmp';
  fs.writeFileSync(tmp, body, 'utf8');
  fs.renameSync(tmp, filePath);
}

export function hashEntry(hw, enMd) {
  return crypto
    .createHash('sha256')
    .update(String(hw || '') + '\0' + String(enMd || ''))
    .digest('hex')
    .slice(0, 12);
}
