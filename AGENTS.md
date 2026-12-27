# AGENTS.md — Hướng dẫn Vận hành cho AI Agent (Từ điển Song ngữ VitePress)

> Tài liệu chuẩn dành cho AI coding agent (Antigravity, Claude Code, Codex, Cursor…) khi nhận một bản sao của `_TEMPLATE` cùng file Markdown kết xuất từ **Docling** để dựng thành ứng dụng web tra từ điển chuyên ngành song ngữ Anh–Việt (VitePress + KaTeX offline + PWA).
>
> Đọc kèm:
> - `docs/TRANSLATION_GUIDE.md` — chuẩn dịch thuật chuyên ngành (không dịch máy kiểu Google Translate)
> - `docs/NAVIGATION_RULE.md` — quy chuẩn ghim Nav/search/sidebar & mobile app-shell
> - `docs/PWA_UPDATE_RULE.md` — quy chuẩn PWA tự cập nhật ngầm

---

## 1. Kiến trúc Pipeline (JSONL-first, KHÔNG qua XML Lexonomy)

```text
source/<book>.md (+ images/)        ← Dữ liệu Docling (có sẵn công thức LaTeX, bảng, ảnh)
        │  npm run parse:inspect    (kiểm tra cấu trúc sách)
        │  npm run parse
        ▼
data/source.jsonl                   ← Mục từ gốc có id, hw, enMd, images, sourceHash
        │
        ├─► [Chế độ A: LLM API]     npm run translate (--limit 20 pilot -> full)
        └─► [Chế độ B: AI Agent]    npm run batch:export -> Agent/Subagent dịch -> npm run batch:import
        ▼
data/bilingual.jsonl                ← Dữ liệu song ngữ chuẩn (EN + VI Markdown + sourceHash)
        │  npm run build-dict       (render Markdown + KaTeX + copy/decode ảnh + link xref)
        ▼
site/public/data/entries.json       ← JSON đã biên dịch + public/img/ + public/vendor/katex/
        │  npm run check            (bắt buộc PASS 3/3 nhóm)
        │  npm run build            (VitePress build + stamp-sw.mjs)
        ▼
site/.vitepress/dist/               ← Sẵn sàng deploy Vercel (Root Directory = site)
```

*Ghi chú*: Nếu người dùng cần xuất ngược ra XML tương thích Lexonomy để biên tập thủ công, chạy `npm run export-xml` (sinh `_work/<slug>-lexonomy.xml`). Không bao giờ ép luồng chính đi qua XML.

---

## 2. Kiểm tra Đầu vào (Pre-flight Checklist)

Trước khi bắt tay làm từ điển mới, kiểm tra thư mục `source/` và hỏi người dùng những thông tin còn thiếu (hỏi gọn 1 lần):

1. **File Markdown từ Docling** đã đặt trong `source/` chưa? Thư mục ảnh đi kèm nằm đâu (hay ảnh nhúng dạng base64)?
2. **Metadata từ điển** để điền vào `dict.config.json`:
   - `slug` (chữ thường không dấu, vd `meddict`, `lawdict`, `rusdict`)
   - `domain` / `domainVi` (lĩnh vực chuyên ngành)
   - Ngôn ngữ nguồn: `sourceLang` (`"en"`, `"ru"`, `"fr"`, `"de"`, `"el"`…), `sourceLangLabel` (`"EN"`, `"RU"`, `"FR"`…), `sourceLangNameVi` (`"tiếng Anh"`, `"tiếng Nga"`…), `letterBandMode` (`"auto"` — tự động hiện **2 dải chữ cái riêng biệt** khi hệ chữ khác Latin như Nga–Việt, và 1 dải gọn khi cùng hệ Latin như Anh–Việt; có thể ép `"dual"` hoặc `"active"`).
   - `titleVi` / `titleSrc` / `shortTitleVi` / `shortTitleSrc` / `pwaShortName`
   - `iconBadge` (2–3 chữ cái trên icon app, vd `YH`, `KT`, `NG`) & `brandColor` (mặc định `#0066cc`)
3. **Cách dịch LLM**:
   - **Chế độ A (API Script)**: người dùng cung cấp API key trong `.env` (`LLM_PROVIDER`, `LLM_API_KEY` / `GEMINI_API_KEY`, `LLM_MODEL`).
   - **Chế độ B (AI Agent dịch trực tiếp)**: không cần API key; agent tự chia lô bằng `batch:export`, dịch chuyên ngành (có thể gọi song song subagents), rồi gộp bằng `batch:import`.

---

## 3. Quy trình 7 bước (Thực hiện đúng thứ tự)

### Bước 1 — Cài dependencies & đồng bộ cấu hình
1. Xóa dữ liệu mẫu nếu đang bắt đầu từ điển thật (`source/sample.md`, `source/images/sample-curve.svg`, `site/public/img/sample-*`, `data/source.jsonl`, `data/bilingual.jsonl`), rồi đặt file `.md` + thư mục ảnh Docling mới vào `source/`.
2. Cập nhật `dict.config.json` với metadata và đường dẫn `source.markdownFile`, `source.imagesDir`.
3. Cài đặt gói (lưu ý mục 5 về `--cache` nếu chạy trong sandbox):
   ```bash
   npm --prefix _tools install
   npm --prefix site install
   ```
3. Đồng bộ cấu hình sang toàn bộ site/PWA/icon:
   ```bash
   npm run sync
   ```
   Lệnh này tự tạo/cập nhật: `site/.vitepress/theme/lib/dictMeta.mjs`, `brand.css`, `manifest.webmanifest`, `offline.html`, `icons/icon.svg`, `sw.js` marker và bộ PNG icons (nếu có `@napi-rs/canvas`).

### Bước 2 — Khảo sát & tách mục từ từ Docling Markdown
1. Chạy chế độ khảo sát (không ghi file):
   ```bash
   npm run parse:inspect
   ```
2. Đọc kỹ báo cáo:
   - Kiểm tra `mode` (`heading` hay `bold-para`) và 15 headword đầu tiên xem có khớp đúng bố cục sách không.
   - Đọc thử ~150 dòng đầu và giữa file `source/<book>.md` để kiểm tra header/footer lặp lại hoặc phần mục lục/lời nói đầu cần loại.
   - Nếu `imagePlaceholders > 0` (`<!-- image -->`): **báo ngay cho người dùng** biết Docling chưa xuất ảnh (hướng dẫn chạy lại Docling với `--image-export-mode referenced` hoặc `embedded`).
   - Nếu sách có mẫu định dạng đặc thù (ví dụ headword dạng `### **Term**` hoặc có dòng số trang dạng `Page 12`), cập nhật `source.entryMode`, `source.headingLevels`, `source.ignoreLinePatterns` trong `dict.config.json` (hoặc tinh chỉnh `_tools/parse-docling-md.mjs` cho đúng sách này).
3. Chạy tách thật:
   ```bash
   npm run parse
   ```
   Kiểm tra `data/source.jsonl` (số mục từ, số mục có công thức, bảng, ảnh).

### Bước 3 — Xây dựng bảng thuật ngữ chuyên ngành (`data/glossary.json`)
**Bắt buộc làm trước khi dịch hàng loạt** để giữ nhất quán thuật ngữ xuyên suốt hàng nghìn mục từ:
1. Trích danh sách thuật ngữ cốt lõi / được tham chiếu chéo nhiều nhất:
   ```bash
   npm run batch:glossary -- --write-draft
   ```
2. Rà soát 30–100 thuật ngữ trọng tâm của lĩnh vực, điền bản dịch chuẩn học thuật tiếng Việt vào `data/glossary.json`.
3. Cập nhật `translation.styleNote` trong `dict.config.json` nếu lĩnh vực có quy ước riêng (ví dụ: y học giữ tên Latin/ICD, luật giữ tên đạo luật gốc, kinh tế giữ ký hiệu chuẩn).

### Bước 4 — Dịch chuyên ngành bằng LLM (Pilot → Toàn bộ)
Đọc kỹ `docs/TRANSLATION_GUIDE.md` trước khi dịch. **Luôn dịch thử Pilot 15–25 mục đầu để kiểm tra chất lượng trước khi chạy toàn bộ.**

- **Chế độ A — Script LLM API (khuyên dùng cho sách lớn 1.000–5.000+ mục):**
  1. Kiểm tra `.env` và chạy dry-run: `npm run translate:dry`
  2. Chạy pilot 20 mục đầu: `npm run translate -- --limit 20`
  3. Đọc kiểm tra 5–10 mục đã dịch trong `data/bilingual.jsonl` (đặc biệt mục có công thức, bảng, ảnh). Nếu ổn, chạy toàn bộ:
     ```bash
     npm run translate -- --batch 10 --concurrency 3
     ```
  4. Script tự lưu sau **mỗi lô** và tự bỏ qua mục đã dịch khớp `sourceHash` → có thể dừng và chạy lại bất cứ lúc nào.

- **Chế độ B — AI Agent dịch theo lô (không cần API key):**
  1. Kiểm tra tiến độ: `npm run batch:status`
  2. Xuất lô chưa dịch ra `_work/batches/batch-001.json`…:
     ```bash
     npm run batch:export -- --size 20 --count 4
     ```
  3. Dịch từng file `batch-XXX.json` sang `batch-XXX.vi.json` (có thể phân bổ song song cho nhiều subagent), tuân thủ nghiêm `docs/TRANSLATION_GUIDE.md`:
     - Định dạng JSON: `{"entries": [{"id": "...", "vi": "...", "viMd": "..."}]}`
     - Giữ nguyên 100% LaTeX (`$...$`, `$$...$$`), bảng Markdown, và `src` trong `![alt](src)`.
     - Chuyển tham chiếu chéo sang `[[english headword|nhãn tiếng Việt]]`.
  4. Nạp và kiểm định:
     ```bash
     npm run batch:import
     npm run batch:status
     ```
  5. Lặp lại cho tới khi `pending: 0` và `stale: 0`.

### Bước 5 — Biên dịch JSON, KaTeX offline & tài sản ảnh
```bash
npm run build-dict
```
Đọc kỹ bảng thống kê in ra:
- Mục tiêu bắt buộc: `katexErrors=0`, `images missing=0`, `missingViTerm=0`, `emptyEN=0`, `emptyVI=0`, `longViNoMarks=0`.
- Nếu có công thức lỗi KaTeX (`KATEX-ERR`), sửa nguyên nhân trong `data/source.jsonl` / `data/bilingual.jsonl` (hoặc nguồn `.md`) rồi chạy lại `npm run build-dict`.
- Nếu cần cập nhật ví dụ minh họa ở trang Hướng dẫn (`samples` trong `dict.config.json`), sửa rồi chạy `npm run sync`.

### Bước 6 — Kiểm tra tự động & thêm Regression Guards
1. Bổ sung 4–8 assert đặc thù của cuốn từ điển này vào **Group 2** trong `_tools/check-dict.mjs` (chọn các mục tiêu biểu: 1 mục có công thức LaTeX, 1 mục có bảng, 1 mục có ảnh ở cả EN/VI, 1 mục có link tham chiếu chéo `class="xref"`).
2. Chạy kiểm tra:
   ```bash
   npm run check
   ```
   **Bắt buộc đạt `PASS ... groups=3/3`** mới được chuyển sang bước build web.

### Bước 7 — Build web VitePress & Commit sạch
1. Build production (tự động chạy `postbuild` đóng dấu `CACHE_NAME` vào `dist/sw.js`):
   ```bash
   npm run build
   ```
2. Kiểm tra `site/.vitepress/dist/` có đủ: `index.html`, `guide.html`, `offline.html`, `sw.js` (có `CACHE_NAME` đã đóng dấu), `data/entries.json`, `vendor/katex/katex.min.css`, `icons/icon.svg`, và `img/` (nếu sách có ảnh).
3. Commit theo quy tắc **không bao giờ `git add .`**:
   - Chạy `git status --short`.
   - Chỉ `git add -- <từng file>`: `dict.config.json`, `data/glossary.json`, `data/source.jsonl`, `data/bilingual.jsonl`, `site/public/data/entries.json`, `site/public/img/`, `site/public/vendor/katex/`, `site/public/icons/`, `site/public/manifest.webmanifest`, `site/public/offline.html`, `site/public/sw.js`, `site/.vitepress/`, `_tools/`, `package.json`, `docs/`, `AGENTS.md`, `README.md`.
   - **KHÔNG commit**: `node_modules/`, `_work/`, `.env`, `site/.vitepress/dist/`, `site/.vitepress/cache/`, `*.pdf`, `*.docx`.

---

## 4. Quy chuẩn Giao diện (Bất biến — KHÔNG tự ý phá vỡ)

- **1 cột `Parallel` + nút `+<SRC>/+VI`**: không đổi sang bố cục 2 cột song song.
- **1 nút gạt `VI | <SRC>` duy nhất trên Nav**: không thêm nút gạt cạnh ô tìm kiếm; khi gạt phải giữ nguyên mục đang đọc và vị trí cuộn.
- **Dải chữ cái đa hệ chữ (`letterBandMode: "auto"`)**: cặp cùng hệ Latin (Anh–Việt, Pháp–Việt) dùng 1 dải chữ cái đổi theo chiều đang tra; cặp khác hệ chữ (Nga–Việt Cyrillic/Latin, Hy Lạp–Việt…) tự động hiển thị **2 dải chữ cái riêng biệt** (`VI` và `RU`/`EL`…) để duyệt độc lập cả hai bảng chữ cái. Có thể tùy chỉnh `sourceAlphabet` / `targetAlphabet` thành mảng chữ cái riêng trong `dict.config.json` nếu cần.
- **Không bật `themeConfig.search` của VitePress**: ô tra từ duy nhất là `DictSearch`.
- **Theme sáng (`appearance: false`)**, màu thương hiệu quản lý duy nhất qua `dict.config.json` → `brand.css`.
- **100% offline PWA**: toàn bộ `entries.json`, ảnh `/img/`, CSS & font KaTeX `/vendor/katex/` đều phục vụ local và được commit vào repo.

---

## 5. Bẫy thường gặp trên Windows / PowerShell / Sandbox

- **PowerShell và ký tự `$`**: tránh nhúng trực tiếp ký tự `$` trong lệnh PowerShell (nó bị hiểu là biến).
- **npm cache trong sandbox**: nếu `npm install` bị chặn ghi cache mặc định, thêm `--cache _work/.npm-cache`.
- **Port binding trong sandbox**: `npm run dev` / `npm run preview` có thể báo `EACCES` trong môi trường sandbox — xác minh bằng `npm run check` + `npm run build` và kiểm tra đầu ra trong `site/.vitepress/dist/`.
- **Deploy Vercel**: Import repo → đặt **Root Directory = `site`**, giữ Build Command `npm run build` (`site/vercel.json` đã khai báo `outputDirectory: .vitepress/dist` và header `no-cache` cho `/sw.js`).
