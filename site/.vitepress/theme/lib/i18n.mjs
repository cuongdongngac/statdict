// UI strings, keyed by bilingual mode ('vi' | 'src'). Pure JS (no vue import) so that
// _tools/check-dict.mjs can assert key parity. Driven by dictMeta.mjs.
import { DICT_META } from './dictMeta.mjs';

const countVi = DICT_META.count > 0 ? DICT_META.count.toLocaleString('vi-VN') : '';
const countSrc = DICT_META.count > 0 ? DICT_META.count.toLocaleString('en-US') : '';
const srcLabel = DICT_META.sourceLangLabel || String(DICT_META.sourceLang || 'EN').toUpperCase();
const tgtLabel = DICT_META.targetLangLabel || 'VI';

export const STRINGS = {
  vi: {
    siteTitle: DICT_META.shortTitleVi,
    navLookup: 'Tra từ',
    navGuide: 'Hướng dẫn',
    docLookup: 'Tra từ điển',
    docGuide: 'Hướng dẫn sử dụng',
    heroTitle: DICT_META.titleVi,
    heroTag: countVi
      ? `${countVi} mục từ song ngữ, tra được ngoại tuyến`
      : 'Từ điển chuyên ngành song ngữ, tra được ngoại tuyến',
    searchPh: DICT_META.samples?.searchPhVi || 'Gõ tiếng Việt không dấu hoặc từ gốc để tra…',
    browseLetters: 'Duyệt theo chữ cái',
    resultsLabel: 'Kết quả tra cứu',
    loading: 'Đang tải…',
    results: (n) => n + ' kết quả',
    letterCount: (l, n) => 'Chữ ' + l + ' · ' + n + ' mục',
    showMore: (n) => 'Hiện thêm (' + n + ')',
    notFound: `Không tìm thấy. Thử từ khác hoặc đổi chiều ${tgtLabel}/${srcLabel}.`,
    pickHint: 'Chọn một mục từ trong danh sách để xem nghĩa đầy đủ.',
    peekShow: 'Xem ngôn ngữ thứ hai (hoặc nhấp đúp)',
    peekHide: 'Ẩn ngôn ngữ thứ hai',
    pronounceEn: 'Phát âm tiếng Anh (Anh–Mỹ)',
    pwaInstall: 'Cài app',
    pwaGotIt: 'Đã hiểu',
    pwaTitle: 'Cài từ điển thành app',
    pwaIos: 'Trên iPhone/iPad: bấm nút <strong>Chia sẻ</strong> của Safari, chọn <strong>Thêm vào MH chính</strong>.',
    pwaOther: 'Trên Chrome/Edge: bấm biểu tượng <strong>Cài đặt</strong> trên thanh địa chỉ, hoặc menu ⋮ → <strong>Cài đặt ứng dụng</strong>.',
  },
  src: {
    siteTitle: DICT_META.shortTitleSrc || DICT_META.shortTitleEn || DICT_META.shortTitleVi,
    navLookup: 'Lookup',
    navGuide: 'Guide',
    docLookup: 'Dictionary Lookup',
    docGuide: 'User Guide',
    heroTitle: DICT_META.titleSrc || DICT_META.titleEn || DICT_META.titleVi,
    heroTag: countSrc
      ? `${countSrc} bilingual entries, works offline`
      : 'Bilingual specialist dictionary, works offline',
    searchPh: DICT_META.samples?.searchPhSrc || DICT_META.samples?.searchPhEn || 'Type headword…',
    browseLetters: 'Browse by letter',
    resultsLabel: 'Lookup results',
    loading: 'Loading…',
    results: (n) => n + ' results',
    letterCount: (l, n) => 'Letter ' + l + ' · ' + n + ' entries',
    showMore: (n) => 'Show more (' + n + ')',
    notFound: `No matches. Try another word or switch ${tgtLabel}/${srcLabel}.`,
    pickHint: 'Select an entry from the list to see its full meaning.',
    peekShow: 'Show second language (or double-click)',
    peekHide: 'Hide second language',
    pronounceEn: 'Pronounce (US English)',
    pwaInstall: 'Install app',
    pwaGotIt: 'Got it',
    pwaTitle: 'Install the dictionary as an app',
    pwaIos: 'On iPhone/iPad: tap Safari <strong>Share</strong>, then <strong>Add to Home Screen</strong>.',
    pwaOther: 'On Chrome/Edge: click the <strong>Install</strong> icon in the address bar, or menu ⋮ → <strong>Install app</strong>.',
  },
};

export function pick(mode) {
  return mode === 'vi' ? STRINGS.vi : STRINGS.src;
}
