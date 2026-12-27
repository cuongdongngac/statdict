import { ref, computed } from 'vue';
import { DICT_META } from './dictMeta.mjs';
import { pick } from './i18n.mjs';

const KEY = DICT_META.slug + '-mode';

function readInitialMode() {
  if (typeof localStorage === 'undefined') return 'vi';
  const raw = localStorage.getItem(KEY) || 'vi';
  if (raw === 'vi') return 'vi';
  // Backwards-compatible: accept 'src', 'en', or configured sourceLang as source mode
  if (raw === 'src' || raw === 'en' || raw === DICT_META.sourceLang) return 'src';
  return 'vi';
}

// 'vi': hiển thị tiếng Việt, tra theo thuật ngữ Việt. 'src': hiển thị & tra theo ngôn ngữ gốc.
const mode = ref(readInitialMode());

export function useBilingualMode() {
  function setMode(m) {
    const norm = m === 'vi' ? 'vi' : 'src';
    mode.value = norm;
    try { localStorage.setItem(KEY, norm); } catch { /* private mode */ }
  }
  function toggle() {
    setMode(mode.value === 'vi' ? 'src' : 'vi');
  }
  return { mode, setMode, toggle };
}

export function useI18n() {
  const { mode } = useBilingualMode();
  return { t: computed(() => pick(mode.value)), mode };
}
