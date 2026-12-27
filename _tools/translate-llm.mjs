// Stage 2A: Automated Specialist LLM Translation (data/source.jsonl -> data/bilingual.jsonl)
// Zero external SDK deps (uses Node built-in fetch). Supports OpenAI-compatible & Gemini REST APIs.
// Usage:
//   npm run translate:dry
//   npm run translate -- --limit 20              (pilot run first!)
//   npm run translate -- --batch 10 --concurrency 3
//   npm run translate -- --only e0001,e0002 --force
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, loadEnv, parseArgs, DATA_DIR } from './lib/config.mjs';
import { readJsonl, writeJsonl } from './lib/jsonl.mjs';

const VI_MARK = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđĐ]/;
const IMG_SRC_RE = /!\[[^\]]*\]\(([^)\s]+)/g;

export function loadGlossary() {
  const p = path.join(DATA_DIR, 'glossary.json');
  if (!fs.existsSync(p)) return [];
  try {
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(j.terms) ? j.terms : [];
  } catch {
    return [];
  }
}

export function selectBatchGlossary(batch, allTerms) {
  if (!allTerms.length) return [];
  const haystack = batch.map((e) => (e.hw + ' ' + e.enMd).toLowerCase()).join('\n');
  const matched = [];
  const seen = new Set();
  for (const t of allTerms) {
    const en = String(t.en || '').trim();
    if (!en || seen.has(en.toLowerCase())) continue;
    if (haystack.includes(en.toLowerCase())) {
      matched.push(t);
      seen.add(en.toLowerCase());
    }
  }
  // Add up to 15 top glossary terms as general domain anchor if matched is small
  for (const t of allTerms.slice(0, 15)) {
    const en = String(t.en || '').trim();
    if (en && !seen.has(en.toLowerCase())) {
      matched.push(t);
      seen.add(en.toLowerCase());
    }
  }
  return matched;
}

export function extractImageSrcs(md) {
  const out = [];
  let m;
  const re = new RegExp(IMG_SRC_RE.source, 'g');
  while ((m = re.exec(md || ''))) out.push(m[1].trim());
  return out;
}

export function validateTranslationItem(src, item) {
  const errors = [];
  if (!item || typeof item !== 'object') return ['item is not an object'];
  if (item.id !== src.id) errors.push(`id mismatch (expected ${src.id}, got ${item.id})`);
  const vi = String(item.vi || '').trim();
  const viMd = String(item.viMd || '').trim();
  if (!vi) errors.push('empty vi headword');
  if (!viMd) errors.push('empty viMd body');
  if (viMd.length > 150 && !VI_MARK.test(viMd)) errors.push('long viMd has no Vietnamese diacritics');

  // Verify every image URL from source is preserved verbatim
  const srcImgs = extractImageSrcs(src.enMd);
  const viImgs = new Set(extractImageSrcs(viMd));
  for (const u of srcImgs) {
    if (!viImgs.has(u)) errors.push('missing image src in viMd: ' + u.slice(0, 60));
  }

  // Verify $$ display-math delimiter count matches
  const srcDD = (src.enMd.match(/\$\$/g) || []).length;
  const viDD = (viMd.match(/\$\$/g) || []).length;
  if (srcDD !== viDD) errors.push(`display-math $$ count mismatch (en=${srcDD}, vi=${viDD})`);

  return errors;
}

export function sanitizeViHeadword(raw) {
  const s = String(raw || '').replace(/\s+/g, ' ').trim();
  const cleaned = s.replace(/\s*\([^()]*\)\s*$/, '').replace(/[.;:]+$/, '').trim();
  return cleaned || s;
}

function buildSystemPrompt(cfg, glossary) {
  const srcNameVi = cfg.sourceLangNameVi || 'tiếng Anh';
  const glossBlock = glossary.length
    ? '\n\nBảng thuật ngữ chuẩn bắt buộc tuân thủ (Glossary):\n' +
      glossary
        .map((g) => `- "${g.en || g.src}" -> "${g.vi}"${g.note ? ' (' + g.note + ')' : ''}`)
        .join('\n')
    : '';

  return `Bạn là chuyên gia biên soạn và dịch thuật từ điển học thuật lĩnh vực ${cfg.domainVi || cfg.domain} (${srcNameVi} → tiếng Việt).
${cfg.translation?.styleNote || ''}

QUY TẮC BẮT BUỘC:
1. Trả về DUY NHẤT một đối tượng JSON hợp lệ có cấu trúc:
   {"entries": [{"id": "...", "vi": "...", "viMd": "..."}]}
2. Trường "vi": thuật ngữ tiếng Việt ngắn gọn, chuẩn chuyên ngành để lập chỉ mục tra cứu (KHÔNG kèm từ gốc trong ngoặc, KHÔNG có dấu chấm cuối).
3. Trường "viMd": bản dịch Markdown đầy đủ, bắt đầu bằng **Thuật ngữ tiếng Việt** (*thuật ngữ gốc*). Dịch súc tích, chính xác, tự nhiên theo văn phong từ điển chuyên ngành tiếng Việt (KHÔNG dịch máy móc kiểu Google Translate).
4. BẢO TOÀN TUYỆT ĐỐI:
   - Giữ nguyên 100% cú pháp công thức LaTeX ($...$, $$...$$). Không làm mất hoặc sai ký hiệu biến.
   - Giữ nguyên 100% đường dẫn ảnh trong ![alt](src) (có thể dịch phần alt sang tiếng Việt, TUYỆT ĐỐI không đổi src).
   - Giữ nguyên cấu trúc bảng Markdown GFM (số cột, số hàng, đường kẻ | --- |).
5. THAM CHIẾU CHÉO: Khi gặp tham chiếu sang mục từ khác (*term, See X, См. X, Voir X...), chuyển sang cú pháp [[headword gốc|nhãn tiếng Việt]] (ví dụ: Xem [[consumer price index|chỉ số giá tiêu dùng]]).
6. Dịch đủ 100% các mục từ trong đầu vào, giữ nguyên chính xác trường "id".${glossBlock}`;
}

function buildUserPrompt(batch) {
  const payload = batch.map((e) => ({ id: e.id, hw: e.hw, enMd: e.enMd }));
  return 'Hãy dịch chuyên ngành lô mục từ sau sang tiếng Việt theo đúng định dạng JSON:\n\n' +
    JSON.stringify({ entries: payload }, null, 2);
}

function parseJsonResponse(text) {
  const trimmed = String(text || '').trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const raw = fenced ? fenced[1] : trimmed;
  const parsed = JSON.parse(raw);
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed.entries)) return parsed.entries;
  throw new Error('JSON response missing "entries" array');
}

async function callOpenAiCompatible({ baseUrl, apiKey, model, temperature, system, user }) {
  const url = baseUrl.replace(/\/+$/, '') + '/chat/completions';
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + apiKey,
    },
    body: JSON.stringify({
      model,
      temperature,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error('Empty response content from OpenAI-compatible API');
  return parseJsonResponse(content);
}

async function callGemini({ apiKey, model, temperature, system, user }) {
  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=` +
    encodeURIComponent(apiKey);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: {
        temperature,
        responseMimeType: 'application/json',
      },
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }
  const data = await res.json();
  const content = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!content) throw new Error('Empty response content from Gemini API');
  return parseJsonResponse(content);
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function translateBatch(batch, cfg, env, allGlossary) {
  const provider = env.LLM_PROVIDER || cfg.translation?.provider || 'openai-compatible';
  const model = env.LLM_MODEL || cfg.translation?.model || (provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4.1-mini');
  const temperature = Number(cfg.translation?.temperature ?? 0.2);
  const glossary = selectBatchGlossary(batch, allGlossary);
  const system = buildSystemPrompt(cfg, glossary);
  const user = buildUserPrompt(batch);

  let lastErr = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const items =
        provider === 'gemini'
          ? await callGemini({ apiKey: env.GEMINI_API_KEY || env.LLM_API_KEY, model, temperature, system, user })
          : await callOpenAiCompatible({
              baseUrl: env.LLM_BASE_URL || 'https://api.openai.com/v1',
              apiKey: env.LLM_API_KEY,
              model,
              temperature,
              system,
              user,
            });

      const byId = new Map(items.map((x) => [x.id, x]));
      const validated = [];
      const bad = [];
      for (const src of batch) {
        const it = byId.get(src.id);
        const errs = validateTranslationItem(src, it);
        if (errs.length) {
          bad.push(`${src.id}: ${errs.join('; ')}`);
        } else {
          validated.push({
            id: src.id,
            hw: src.hw,
            vi: sanitizeViHeadword(it.vi),
            enMd: src.enMd,
            viMd: String(it.viMd).trim(),
            images: src.images || [],
            status: 'translated',
            sourceHash: src.sourceHash,
          });
        }
      }
      if (bad.length) {
        throw new Error('Validation failed: ' + bad.slice(0, 4).join(' | '));
      }
      return validated;
    } catch (err) {
      lastErr = err;
      if (attempt < 3) await sleep(1500 * Math.pow(2, attempt - 1));
    }
  }
  throw lastErr;
}

function saveCanonical(sourceEntries, bilingualMap, outPath) {
  const ordered = [];
  for (const s of sourceEntries) {
    if (bilingualMap.has(s.id)) ordered.push(bilingualMap.get(s.id));
  }
  writeJsonl(outPath, ordered);
}

async function main() {
  const { flags } = parseArgs();
  const cfg = loadConfig();
  const env = loadEnv();
  const srcPath = path.join(DATA_DIR, 'source.jsonl');
  const outPath = path.join(DATA_DIR, 'bilingual.jsonl');

  const sourceEntries = readJsonl(srcPath);
  if (!sourceEntries.length) {
    console.error('FATAL: data/source.jsonl is empty or missing. Run `npm run parse` first.');
    process.exit(1);
  }

  const existing = readJsonl(outPath);
  const bilingualMap = new Map(existing.map((e) => [e.id, e]));
  const onlySet = flags.only ? new Set(String(flags.only).split(',').map((s) => s.trim())) : null;
  const force = Boolean(flags.force);

  let todo = sourceEntries.filter((s) => {
    if (onlySet && !onlySet.has(s.id)) return false;
    if (force) return true;
    const prev = bilingualMap.get(s.id);
    return !prev || prev.status !== 'translated' || prev.sourceHash !== s.sourceHash;
  });

  const limit = flags.limit ? Number(flags.limit) : 0;
  if (limit > 0) todo = todo.slice(0, limit);

  const batchSize = Number(flags.batch || cfg.translation?.batchSize || 10);
  const concurrency = Math.max(1, Number(flags.concurrency || cfg.translation?.concurrency || 3));
  const glossary = loadGlossary();
  const provider = env.LLM_PROVIDER || cfg.translation?.provider || 'openai-compatible';
  const model = env.LLM_MODEL || cfg.translation?.model || 'gpt-4.1-mini';

  const batches = [];
  for (let i = 0; i < todo.length; i += batchSize) {
    batches.push(todo.slice(i, i + batchSize));
  }

  console.log(
    `translate-llm: source=${sourceEntries.length} existing=${existing.length} todo=${todo.length} ` +
    `batches=${batches.length} (size=${batchSize}, concurrency=${concurrency}) provider=${provider} model=${model}`
  );

  if (flags['dry-run']) {
    if (batches[0]) {
      const g = selectBatchGlossary(batches[0], glossary);
      console.log('--- DRY RUN: sample system prompt ---\n' + buildSystemPrompt(cfg, g).slice(0, 1200));
    }
    return;
  }

  if (!todo.length) {
    console.log('Nothing to translate. All entries are up to date.');
    return;
  }

  const apiKey = provider === 'gemini' ? (env.GEMINI_API_KEY || env.LLM_API_KEY) : env.LLM_API_KEY;
  if (!apiKey) {
    console.error(
      'FATAL: Missing API key. Set LLM_API_KEY (or GEMINI_API_KEY) in .env, ' +
      'or use the AI Agent batch workflow (`npm run batch:export` / `npm run batch:import`).'
    );
    process.exit(1);
  }

  let nextIdx = 0;
  let doneCount = 0;
  let failCount = 0;

  async function worker() {
    while (true) {
      const idx = nextIdx++;
      if (idx >= batches.length) break;
      const batch = batches[idx];
      const label = `batch ${idx + 1}/${batches.length} (${batch[0].id}..${batch[batch.length - 1].id})`;
      try {
        const res = await translateBatch(batch, cfg, env, glossary);
        for (const r of res) bilingualMap.set(r.id, r);
        saveCanonical(sourceEntries, bilingualMap, outPath);
        doneCount += res.length;
        console.log(`  OK  ${label} — total translated: ${bilingualMap.size}/${sourceEntries.length}`);
      } catch (err) {
        failCount += batch.length;
        console.error(`  ERR ${label}: ${err.message}`);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, batches.length) }, () => worker()));
  console.log(`translate-llm finished: ok=${doneCount} failed=${failCount} saved=${bilingualMap.size}/${sourceEntries.length}`);
  if (failCount > 0) process.exit(1);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
