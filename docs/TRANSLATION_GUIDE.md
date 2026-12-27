# Hướng dẫn Dịch thuật Chuyên ngành bằng LLM (`TRANSLATION_GUIDE.md`)

Tài liệu này quy định chuẩn mực dịch thuật chuyên ngành áp dụng cho cả hai chế độ:
- Chế độ **LLM API tự động** (`_tools/translate-llm.mjs`)
- Chế độ **AI Agent dịch theo lô** (`_tools/batch-helper.mjs`)

---

## 1. Nguyên tắc dịch thuật chuyên ngành (không dịch kiểu Google Translate)

1. **Chuẩn thuật ngữ học thuật tiếng Việt**:
   - Tra và ưu tiên tuyệt đối thuật ngữ đã chuẩn hóa trong `data/glossary.json`.
   - Khi thuật ngữ có viết tắt quốc tế phổ biến (vd: GDP, CPI, ANOVA, MRI), giữ nguyên viết tắt chuẩn và giải thích rõ khi cần.
   - Ở đầu `viMd`, trình bày nhất quán dạng:
     `**Thuật ngữ tiếng Việt** (*English headword*). Nội dung định nghĩa...`
   - Trường `vi` (headword tiếng Việt dùng để tra cứu & lập chỉ mục A–Z) phải **ngắn gọn, sạch sẽ**:
     - Không kèm `(English headword)` trong ngoặc.
     - Không kèm dấu chấm câu cuối hoặc số nghĩa (`1.`).
     - Ví dụ đúng: `"vi": "Chỉ số giá tiêu dùng"`; ví dụ sai: `"vi": "Chỉ số giá tiêu dùng (CPI) 1."`.
2. **Chính xác khái niệm & tự nhiên trong tiếng Việt**:
   - Không dịch từng từ máy móc (word-by-word). Được phép đảo cấu trúc câu bị động tiếng Anh sang câu chủ động tự nhiên trong tiếng Việt miễn giữ nguyên 100% nội hàm khoa học.
   - Phân biệt sắc thái giữa các thuật ngữ gần nghĩa (vd trong kinh tế: *nominal* = danh nghĩa vs *real* = thực tế; *return* = tỷ suất sinh lời vs *profit* = lợi nhuận).
   - Giữ đúng tên riêng học giả, đạo luật, tổ chức quốc tế (có thể giữ nguyên tiếng Anh hoặc kèm tên phổ biến tiếng Việt nếu chuẩn hóa).
3. **Không lược bỏ, không bịa thêm**:
   - Dịch đủ mọi nghĩa (1., 2., 3.), mọi ví dụ, mọi chú thích, mọi dòng trong bảng.
   - Không tự thêm nhận định ngoài văn bản gốc.

---

## 2. Bảo toàn định dạng kỹ thuật (BẮT BUỘC)

### 2.1. Công thức toán học (LaTeX)
- Giữ nguyên **100% cú pháp** mọi khối `$$...$$` và nội tuyến `$...$`.
- Không đổi tên biến toán học ($P, Q, x, \alpha, \varepsilon_d$).
- Nếu trong `\text{...}` có nhãn chữ tiếng Anh mang nghĩa mô tả (ví dụ `\text{Total Cost}`), có thể dịch sang `\text{Tổng chi phí}` (bộ build KaTeX đã hỗ trợ tiếng Việt trong `\text{...}`), hoặc giữ nguyên ký hiệu quốc tế (`\text{CPI}`, `\text{GDP}`).
- Không làm rò rỉ dấu `$` lẻ; với tiền tệ tiếng Anh (`$100`), có thể giữ `$100` hoặc viết `100 đô-la` / `100 USD` (lưu ý `100 USD` tránh nhầm lẫn ký hiệu `$` với LaTeX).

### 2.2. Hình ảnh kết xuất từ Docling
- Giữ nguyên **tuyệt đối đường dẫn / data URI** trong `![alt](src)`.
- Chỉ dịch phần mô tả `alt` sang tiếng Việt (ví dụ `![Đường cầu minh họa độ co giãn theo giá](images/sample-curve.svg)`).
- Giữ đúng vị trí ảnh trong cấu trúc đoạn văn.

### 2.3. Bảng Markdown & danh sách
- Giữ nguyên cấu trúc bảng GFM (`| ... |`, dòng phân cách `| --- |`), số lượng cột và số lượng hàng.
- Dịch tiêu đề cột và nội dung chữ trong ô; giữ nguyên số liệu và công thức `$...$` trong ô.

### 2.4. Tham chiếu chéo (Cross-references) — quy ước `[[headword|nhãn Việt]]`
- Trong nguồn gốc thường có tham chiếu dạng `*inflation`, `See consumer price index`, `See also real wage`.
- Khi dịch sang tiếng Việt (`viMd`), **nên** dùng cú pháp liên kết tường minh:
  `[[english headword|nhãn tiếng Việt]]`
  Ví dụ:
  - Nguồn EN: `Usually measured by the *consumer price index. See also *real wage.`
  - Bản VI: `Thường được đo bằng [[consumer price index|chỉ số giá tiêu dùng]]. Xem thêm [[real wage|tiền lương thực tế]].`
- Bộ build (`_tools/build-dict.mjs`) sẽ tự động chuyển `[[consumer price index|chỉ số giá tiêu dùng]]` thành thẻ `<a class="xref" href="#e0001" data-id="e0001">chỉ số giá tiêu dùng</a>` bấm nhảy thẳng tới mục từ đích!
- Nếu thuật ngữ đích không tồn tại trong danh sách headword của sách, bộ build tự động bỏ ngoặc và giữ lại chữ `nhãn tiếng Việt` sạch sẽ (không hiện dấu `[[ ]]` ra web).

---

## 3. Quy trình kiểm duyệt chất lượng (Pilot trước, hàng loạt sau)

1. **Lập Glossary trước**: Chạy `npm run batch:glossary` để trích các thuật ngữ cốt lõi / được tham chiếu nhiều nhất, rà và điền bản dịch chuẩn vào `data/glossary.json` (30–100 thuật ngữ trọng tâm).
2. **Dịch thử Pilot 15–25 mục đầu**:
   - Đọc kỹ các mục có công thức, bảng, ảnh, tham chiếu chéo.
   - Chỉnh `translation.styleNote` trong `dict.config.json` và bổ sung `data/glossary.json` nếu phát hiện thuật ngữ dịch chưa nhất quán.
3. **Dịch toàn bộ theo lô (resumable)**:
   - Mỗi lô 10–25 mục từ; luôn lưu vào `data/bilingual.jsonl` ngay sau mỗi lô.
4. **Kiểm tra tự động sau khi dịch**:
   - `npm run build-dict` → kiểm tra stats (`katexErrors=0`, `missingImages=0`, `emptyVI=0`, `longViNoMarks=0`).
   - `npm run check` → bắt buộc `PASS` 3/3 nhóm trước khi build web.
