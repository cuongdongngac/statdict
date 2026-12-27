// Shared configuration and .env loader (zero dependencies)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LIB_DIR = path.dirname(fileURLToPath(import.meta.url));
export const TOOLS_DIR = path.resolve(LIB_DIR, '..');
export const ROOT_DIR = path.resolve(TOOLS_DIR, '..');
export const SITE_DIR = path.join(ROOT_DIR, 'site');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const WORK_DIR = path.join(ROOT_DIR, '_work');

export function loadConfig() {
  const cfgPath = path.join(ROOT_DIR, 'dict.config.json');
  if (!fs.existsSync(cfgPath)) {
    throw new Error('Missing dict.config.json at ' + cfgPath);
  }
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  if (!cfg.slug || !/^[a-z0-9-]+$/.test(cfg.slug)) {
    throw new Error('dict.config.json: "slug" must match /^[a-z0-9-]+$/ (got: ' + cfg.slug + ')');
  }
  return cfg;
}

export function loadEnv() {
  const env = { ...process.env };
  for (const name of ['.env', '.env.local']) {
    const p = path.join(ROOT_DIR, name);
    if (!fs.existsSync(p)) continue;
    const raw = fs.readFileSync(p, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const k = trimmed.slice(0, eq).trim();
      let v = trimmed.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (!(k in env) || env[k] === '') env[k] = v;
    }
  }
  return env;
}

export function resolveRoot(relPath) {
  return path.isAbsolute(relPath) ? relPath : path.resolve(ROOT_DIR, relPath);
}

export function parseArgs(argv = process.argv.slice(2)) {
  const flags = {};
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      positionals.push(a);
      continue;
    }
    const eq = a.indexOf('=');
    if (eq !== -1) {
      flags[a.slice(2, eq)] = a.slice(eq + 1);
    } else if (argv[i + 1] && !argv[i + 1].startsWith('--')) {
      flags[a.slice(2)] = argv[++i];
    } else {
      flags[a.slice(2)] = true;
    }
  }
  return { flags, positionals };
}
