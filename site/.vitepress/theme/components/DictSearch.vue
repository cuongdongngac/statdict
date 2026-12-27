<script setup>
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue';
import {
  search,
  byLetter,
  lettersFor,
  highlight,
  primaryTerm,
  isDualScript,
} from '../lib/dictSearch.mjs';
import { DICT_META } from '../lib/dictMeta.mjs';
import { useI18n } from '../lib/bilingual.mjs';
import Parallel from './Parallel.vue';

const { t, mode } = useI18n();
const srcLang = DICT_META.sourceLang || 'en';
const tgtLang = DICT_META.targetLang || 'vi';
const srcLabel = DICT_META.sourceLangLabel || srcLang.toUpperCase();
const tgtLabel = DICT_META.targetLangLabel || tgtLang.toUpperCase();
const srcAlpha = Array.isArray(DICT_META.sourceAlphabet) ? DICT_META.sourceAlphabet : null;
const tgtAlpha = Array.isArray(DICT_META.targetAlphabet) ? DICT_META.targetAlphabet : null;

const isDualBand = computed(() => {
  const m = DICT_META.letterBandMode || 'auto';
  if (m === 'dual') return true;
  if (m === 'active') return false;
  return isDualScript(srcLang, tgtLang);
});

const entries = ref([]);
const byId = ref(new Map());
const loaded = ref(false);
const q = ref('');
// browseSide tracks which band ('vi' or 'src') is currently driving the letter list.
const browseSide = ref(mode.value);
const letterBySide = ref({ vi: '', src: '' });
const openId = ref('');
const activeIdx = ref(-1);
const browseLimit = ref(200);
const inputEl = ref(null);
const topbarEl = ref(null);
let debounce = null;

const viLetters = computed(() => lettersFor(entries.value, 'vi', tgtLang, tgtAlpha));
const srcLetters = computed(() => lettersFor(entries.value, 'src', srcLang, srcAlpha));

const activeBandSide = computed(() => (isDualBand.value ? browseSide.value : mode.value));
const activeBandLang = computed(() => (activeBandSide.value === 'vi' ? tgtLang : srcLang));
const activeBandAlpha = computed(() => (activeBandSide.value === 'vi' ? tgtAlpha : srcAlpha));
const activeBandLetters = computed(() => (activeBandSide.value === 'vi' ? viLetters.value : srcLetters.value));

const activeLetter = computed(() => {
  const saved = letterBySide.value[activeBandSide.value];
  if (saved && activeBandLetters.value.includes(saved)) return saved;
  return activeBandLetters.value[0] || 'A';
});

const listSide = computed(() => (q.value.trim() ? mode.value : activeBandSide.value));

const results = computed(() => {
  if (!loaded.value) return [];
  if (q.value.trim()) {
    return search(entries.value, q.value, mode.value, 60, mode.value === 'vi' ? tgtLang : srcLang);
  }
  return byLetter(
    entries.value,
    activeBandSide.value,
    activeLetter.value,
    activeBandLang.value,
    activeBandAlpha.value
  ).slice(0, browseLimit.value);
});

const totalForLetter = computed(() => {
  if (q.value.trim() || !loaded.value) return 0;
  return byLetter(
    entries.value,
    activeBandSide.value,
    activeLetter.value,
    activeBandLang.value,
    activeBandAlpha.value
  ).length;
});

const openEntry = computed(() => byId.value.get(openId.value) || null);

function syncUrl() {
  const p = new URLSearchParams();
  if (q.value.trim()) p.set('q', q.value.trim());
  else if (activeLetter.value) {
    p.set('l', activeLetter.value);
    if (isDualBand.value && activeBandSide.value !== mode.value) {
      p.set('ls', activeBandSide.value);
    }
  }
  if (openId.value) p.set('id', openId.value);
  const s = p.toString();
  history.replaceState(null, '', location.pathname + (s ? '?' + s : ''));
}

// Đo chiều cao thanh tìm kiếm để sidebar ghim khít ngay bên dưới.
function syncTopbar() {
  const h = topbarEl.value ? topbarEl.value.offsetHeight : 0;
  if (h > 0) document.documentElement.style.setProperty('--dict-topbar-h', h + 'px');
}

function open(e, scroll = true) {
  openId.value = e.id;
  activeIdx.value = -1;
  syncUrl();
  if (scroll) nextTick(() => {
    document.getElementById('e-' + e.id)?.scrollIntoView({ block: 'start' });
  });
}

// Luôn có mục từ đang mở khi còn kết quả; không cuộn trang khi tự mở.
function ensureOpen() {
  if (!results.value.length) return;
  if (!openId.value || !results.value.some((e) => e.id === openId.value)) {
    open(results.value[0], false);
  }
}

function onInput() {
  activeIdx.value = -1;
  ensureOpen();
  clearTimeout(debounce);
  debounce = setTimeout(syncUrl, 300);
}

function pickLetter(side, L) {
  browseSide.value = side;
  letterBySide.value = { ...letterBySide.value, [side]: L };
  q.value = '';
  activeIdx.value = -1;
  browseLimit.value = 200;
  nextTick(() => {
    if (results.value.length) open(results.value[0], true);
    else { openId.value = ''; syncUrl(); }
  });
}

function onKey(e) {
  if (e.key === 'Escape') { q.value = ''; ensureOpen(); syncUrl(); return; }
  if (e.key === 'Enter') {
    if (activeIdx.value >= 0 && results.value[activeIdx.value]) open(results.value[activeIdx.value]);
    else if (results.value.length) open(results.value[0]);
    return;
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const d = e.key === 'ArrowDown' ? 1 : -1;
    const n = results.value.length;
    if (!n) return;
    activeIdx.value = (activeIdx.value + d + n) % n;
    nextTick(() => {
      document.querySelector('.dict-results li.active')?.scrollIntoView({ block: 'nearest' });
    });
  }
}

function onResultClick(ev) {
  const a = ev.target.closest('a.xref');
  if (a && a.dataset.id) {
    ev.preventDefault();
    const e = byId.value.get(a.dataset.id);
    if (e) open(e);
  }
}

function termHtml(e) { return highlight(primaryTerm(e, listSide.value), q.value); }
function altTerm(e) { return listSide.value === 'vi' ? e.hw : (e.vi || ''); }

onMounted(async () => {
  syncTopbar();
  window.addEventListener('resize', syncTopbar);
  const res = await fetch('/data/entries.json');
  const data = await res.json();
  entries.value = data.entries || [];
  byId.value = new Map(entries.value.map((e) => [e.id, e]));
  loaded.value = true;

  letterBySide.value = {
    vi: viLetters.value[0] || 'A',
    src: srcLetters.value[0] || 'A',
  };

  const p = new URLSearchParams(location.search);
  const lsParam = p.get('ls');
  if (lsParam === 'vi' || lsParam === 'src') {
    browseSide.value = lsParam;
  } else {
    browseSide.value = mode.value;
  }

  if (p.get('q')) {
    q.value = p.get('q');
  } else if (p.get('l')) {
    const lVal = p.get('l').toUpperCase();
    // Auto-detect which band owns the letter from URL if ls wasn't specified
    if (!lsParam && isDualBand.value) {
      if (srcLetters.value.includes(lVal) && !viLetters.value.includes(lVal)) browseSide.value = 'src';
      else if (viLetters.value.includes(lVal) && !srcLetters.value.includes(lVal)) browseSide.value = 'vi';
    }
    const targetList = browseSide.value === 'vi' ? viLetters.value : srcLetters.value;
    if (targetList.includes(lVal)) {
      letterBySide.value = { ...letterBySide.value, [browseSide.value]: lVal };
    }
  }

  const id = p.get('id');
  if (id && byId.value.has(id)) {
    openId.value = id;
    syncUrl();
    nextTick(() => {
      document.getElementById('e-' + id)?.scrollIntoView();
    });
  } else {
    ensureOpen();
    syncUrl();
  }
  nextTick(syncTopbar);
});

onUnmounted(() => {
  window.removeEventListener('resize', syncTopbar);
});

watch(mode, (newMode) => {
  // Gạt ngôn ngữ phải đứng yên tại chỗ: giữ mục đang đọc, giữ vị trí cuộn.
  const y = window.scrollY;
  activeIdx.value = -1;
  browseSide.value = newMode;
  nextTick(() => {
    syncTopbar();
    document.querySelector('.dict-results-wrap')?.scrollTo({ top: 0 });
    requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)));
  });
});
</script>

<template>
  <div class="dict" @click="onResultClick">
    <div ref="topbarEl" class="dict-topbar">
      <div class="dict-row">
        <input ref="inputEl" v-model="q" @input="onInput" @keydown="onKey" type="search"
          :placeholder="t.searchPh" :aria-label="t.navLookup" autocomplete="off" />
      </div>
      <!-- Dual-script mode (e.g. RU-VI): two separate labeled alphabet bands -->
      <div v-if="isDualBand" class="dict-bands">
        <nav class="dict-letters dict-band-row" :aria-label="t.browseLetters + ' (' + tgtLabel + ')'">
          <span class="dict-band-tag" :class="{ on: !q.trim() && activeBandSide === 'vi' }">{{ tgtLabel }}</span>
          <button v-for="L in viLetters" :key="'vi-' + L"
            :class="{ on: !q.trim() && activeBandSide === 'vi' && activeLetter === L }"
            @click="pickLetter('vi', L)">{{ L }}</button>
        </nav>
        <nav class="dict-letters dict-band-row" :aria-label="t.browseLetters + ' (' + srcLabel + ')'">
          <span class="dict-band-tag" :class="{ on: !q.trim() && activeBandSide === 'src' }">{{ srcLabel }}</span>
          <button v-for="L in srcLetters" :key="'src-' + L"
            :class="{ on: !q.trim() && activeBandSide === 'src' && activeLetter === L }"
            @click="pickLetter('src', L)">{{ L }}</button>
        </nav>
      </div>
      <!-- Same-script mode (e.g. EN-VI): single compact band matching active mode -->
      <nav v-else class="dict-letters" :aria-label="t.browseLetters">
        <button v-for="L in activeBandLetters" :key="activeBandSide + '-' + L"
          :class="{ on: !q.trim() && activeLetter === L }"
          @click="pickLetter(activeBandSide, L)">{{ L }}</button>
      </nav>
    </div>
    <div class="dict-layout">
      <aside class="dict-sidebar" :aria-label="t.resultsLabel">
        <p class="dict-status" v-if="loaded">
          <template v-if="q.trim()">{{ t.results(results.length) }}</template>
          <template v-else>{{ t.letterCount(activeLetter, totalForLetter) }}</template>
        </p>
        <p class="dict-status" v-else>{{ t.loading }}</p>
        <div class="dict-results-wrap">
          <ul class="dict-results" v-if="results.length">
            <li v-for="(e, i) in results" :key="e.id" :class="{ active: i === activeIdx, open: e.id === openId }">
              <a :href="'?id=' + e.id" @click.prevent="open(e)" class="dict-hit">
                <span class="dict-hit-term" v-html="termHtml(e)"></span>
                <span class="dict-hit-alt">{{ altTerm(e) }}</span>
              </a>
            </li>
          </ul>
          <button v-if="!q.trim() && totalForLetter > browseLimit" class="dict-more"
            @click="browseLimit += 300">
            {{ t.showMore(totalForLetter - browseLimit) }}
          </button>
          <p v-if="loaded && !results.length" class="dict-status">{{ t.notFound }}</p>
        </div>
      </aside>
      <main class="dict-main">
        <Parallel v-if="openEntry" :entry="openEntry" :key="openEntry.id + mode" />
        <p v-else-if="loaded" class="dict-status">{{ t.pickHint }}</p>
      </main>
    </div>
  </div>
</template>
