<script setup>
import { useI18n } from '../lib/bilingual.mjs';
import { DICT_META } from '../lib/dictMeta.mjs';
import Parallel from './Parallel.vue';

const { mode } = useI18n();
const s = DICT_META.samples || {};
const srcLabel = DICT_META.sourceLangLabel || String(DICT_META.sourceLang || 'EN').toUpperCase();
const tgtLabel = DICT_META.targetLangLabel || 'VI';
const srcNameVi = DICT_META.sourceLangNameVi || 'ngôn ngữ gốc';
const srcNameEn = DICT_META.sourceLangNameEn || srcLabel;
const countVi = DICT_META.count > 0 ? DICT_META.count.toLocaleString('vi-VN') + ' mục từ' : 'toàn bộ mục từ';
const countSrc = DICT_META.count > 0 ? DICT_META.count.toLocaleString('en-US') + ' entries' : 'all entries';
</script>

<template>
  <div class="guide-content" v-if="mode === 'vi'">
    <h1>Hướng dẫn sử dụng</h1>
    <h2>Tra từ</h2>
    <ul>
      <li>Thanh tìm kiếm ghim cố định trên cùng: gõ vào là kết quả lọc ngay ở <strong>sidebar trái</strong>. Gõ tiếng Việt <strong>không cần dấu</strong> vẫn tìm chính xác.</li>
      <li>Không cần gõ từ đầu: nhập bất kỳ cụm từ nào có trong thuật ngữ hoặc nội dung định nghĩa.</li>
      <li>Bấm một kết quả để đọc ở khung bên phải. Nhấn <strong>Enter</strong> để mở kết quả đầu tiên, <strong>↑/↓</strong> để di chuyển, <strong>Esc</strong> để xóa.</li>
    </ul>
    <h2>Gạt {{ tgtLabel }} | {{ srcLabel }}</h2>
    <p>Nút gạt trên thanh điều hướng vừa đổi ngôn ngữ hiển thị, vừa đảo chiều tìm kiếm:</p>
    <ul>
      <li>Chế độ <strong>{{ tgtLabel }}</strong>: duyệt và tìm theo thuật ngữ tiếng Việt.</li>
      <li>Chế độ <strong>{{ srcLabel }}</strong>: duyệt và tìm theo thuật ngữ {{ srcNameVi }}.</li>
    </ul>
    <h2>Đọc mục từ</h2>
    <p>Mỗi mục từ hiện một ngôn ngữ. Bấm nút <strong>+{{ srcLabel }}/+{{ tgtLabel }}</strong> (hoặc nhấp đúp vào mục từ) để mở ngôn ngữ thứ hai ngay bên dưới. Các tham chiếu gạch chân trong bài bấm là nhảy tới mục từ đó.</p>
    <p>Ví dụ:</p>
    <Parallel
      :enTitle="s.exampleSrcTitle || s.exampleEnTitle || 'inflation'"
      :viTitle="s.exampleViTitle || 'Lạm phát'"
      :en="s.exampleSrcHtml || s.exampleEnHtml || '<p><strong>inflation</strong> A sustained rise in the general price level.</p>'"
      :vi="s.exampleViHtml || '<p><strong>Lạm phát</strong> (inflation). Sự tăng liên tục của mặt bằng giá chung.</p>'"
    />
    <h2>Duyệt theo chữ cái</h2>
    <p>Dải chữ cái dưới ô tra từ liệt kê toàn bộ mục từ theo bảng chữ cái của từng ngôn ngữ (với cặp ngôn ngữ khác hệ chữ như Nga–Việt, 2 dải chữ cái <strong>{{ tgtLabel }}</strong> và <strong>{{ srcLabel }}</strong> hiển thị tách biệt). Địa chỉ trang (<code>?q=</code>, <code>?l=</code> và <code>?id=</code>) giữ nguyên trạng thái tra cứu nên có thể chia sẻ.</p>
    <h2>Dùng ngoại tuyến</h2>
    <p>Bấm nút <strong>Cài app</strong> để cài từ điển như một ứng dụng. Sau lần tải đầu tiên, {{ countVi }}, công thức và hình minh họa đều tra được khi không có mạng.</p>
  </div>
  <div class="guide-content" v-else>
    <h1>User guide</h1>
    <h2>Looking up words</h2>
    <ul>
      <li>The search bar is pinned at the top: as you type, matches filter instantly in the <strong>left sidebar</strong>. Vietnamese can be typed <strong>without diacritics</strong>.</li>
      <li>No need to start at the beginning: type any substring in a headword or definition.</li>
      <li>Click a result to read it in the right pane. Press <strong>Enter</strong> to open the first result, <strong>↑/↓</strong> to move, <strong>Esc</strong> to clear.</li>
    </ul>
    <h2>The {{ tgtLabel }} | {{ srcLabel }} switch</h2>
    <p>The switch in the navigation bar changes both the display language and the search direction:</p>
    <ul>
      <li><strong>{{ tgtLabel }}</strong> mode: browse and search by Vietnamese terms.</li>
      <li><strong>{{ srcLabel }}</strong> mode: browse and search by {{ srcNameEn }} headwords.</li>
    </ul>
    <h2>Reading an entry</h2>
    <p>Each entry shows one language. Click the <strong>+{{ srcLabel }}/+{{ tgtLabel }}</strong> button (or double-click the entry) to open the second language right below. Underlined cross-references jump to their entries.</p>
    <p>Example:</p>
    <Parallel
      :enTitle="s.exampleSrcTitle || s.exampleEnTitle || 'inflation'"
      :viTitle="s.exampleViTitle || 'Lạm phát'"
      :en="s.exampleSrcHtml || s.exampleEnHtml || '<p><strong>inflation</strong> A sustained rise in the general price level.</p>'"
      :vi="s.exampleViHtml || '<p><strong>Lạm phát</strong> (inflation). Sự tăng liên tục của mặt bằng giá chung.</p>'"
    />
    <h2>Browsing by letter</h2>
    <p>The letter strip under the search box lists entries by each language's alphabet (for different-script pairs such as Russian–Vietnamese, separate <strong>{{ tgtLabel }}</strong> and <strong>{{ srcLabel }}</strong> bands are shown). The page URL (<code>?q=</code>, <code>?l=</code> and <code>?id=</code>) keeps the lookup state, so it can be shared.</p>
    <h2>Using offline</h2>
    <p>Click <strong>Install app</strong> to install the dictionary as an app. After the first load, {{ countSrc }}, formulas and figures work without a network connection.</p>
  </div>
</template>
