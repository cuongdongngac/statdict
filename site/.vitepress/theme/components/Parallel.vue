<script setup>
import { ref, computed, onUnmounted } from 'vue';
import { DICT_META } from '../lib/dictMeta.mjs';
import { useBilingualMode, useI18n } from '../lib/bilingual.mjs';

const INTERACTIVE = 'a, button, input, select, textarea, summary, code, pre, .parallel-toggle, .audio-btn';

const props = defineProps({
  entry: { type: Object, default: null },
  en: { type: String, default: '' },
  vi: { type: String, default: '' },
  enTitle: { type: String, default: '' },
  viTitle: { type: String, default: '' },
});
const { mode } = useBilingualMode();
const { t } = useI18n();
const showSecond = ref(false);
const isPlaying = ref(false);
let activeAudio = null;

const srcLabel = DICT_META.sourceLangLabel || String(DICT_META.sourceLang || 'EN').toUpperCase();
const tgtLabel = DICT_META.targetLangLabel || 'VI';

const srcHtml = computed(() => props.entry ? props.entry.en : props.en);
const viHtml = computed(() => props.entry ? props.entry.viBody : props.vi);
const hw = computed(() => props.entry ? props.entry.hw : props.enTitle);
const viTerm = computed(() => props.entry ? (props.entry.vi || props.entry.hw) : props.viTitle);
const audioSrc = computed(() => (props.entry && props.entry.audio) ? props.entry.audio : '');
const primaryIsVi = computed(() => mode.value === 'vi');
const secondLang = computed(() => primaryIsVi.value ? srcLabel : tgtLabel);
const btnLabel = computed(() => (showSecond.value ? '− ' : '+ ') + secondLang.value);

function toggleSecond() { showSecond.value = !showSecond.value; }
function onDblClick(e) {
  if (e.target && e.target.closest && e.target.closest(INTERACTIVE)) return;
  toggleSecond();
}

function stopAudio() {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
  isPlaying.value = false;
}

function playAudio() {
  if (!audioSrc.value || typeof Audio === 'undefined') return;
  stopAudio();
  const audio = new Audio(audioSrc.value);
  activeAudio = audio;
  isPlaying.value = true;
  audio.addEventListener('ended', () => {
    if (activeAudio === audio) {
      isPlaying.value = false;
      activeAudio = null;
    }
  });
  audio.addEventListener('error', () => {
    if (activeAudio === audio) {
      isPlaying.value = false;
      activeAudio = null;
    }
  });
  audio.play().catch(() => {
    if (activeAudio === audio) {
      isPlaying.value = false;
      activeAudio = null;
    }
  });
}

onUnmounted(stopAudio);
</script>

<template>
  <article class="parallel" @dblclick="onDblClick" :id="entry ? 'e-' + entry.id : undefined">
    <button class="parallel-toggle" :class="{ active: showSecond }" @click.stop="toggleSecond"
      :aria-expanded="showSecond" :title="showSecond ? t.peekHide : t.peekShow">
      {{ btnLabel }}
    </button>
    <header class="parallel-head">
      <h2 class="parallel-term">
        <span>{{ primaryIsVi ? viTerm : hw }}</span>
        <button v-if="!primaryIsVi && audioSrc" type="button" class="audio-btn"
          :class="{ playing: isPlaying }" @click.stop="playAudio"
          :title="t.pronounceEn" :aria-label="t.pronounceEn + ': ' + hw">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none"/>
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>
          </svg>
        </button>
      </h2>
      <span class="parallel-alt">
        <span>{{ primaryIsVi ? hw : viTerm }}</span>
        <button v-if="primaryIsVi && audioSrc" type="button" class="audio-btn audio-btn-sm"
          :class="{ playing: isPlaying }" @click.stop="playAudio"
          :title="t.pronounceEn" :aria-label="t.pronounceEn + ': ' + hw">
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none"/>
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>
          </svg>
        </button>
      </span>
    </header>
    <div class="parallel-body" v-html="primaryIsVi ? viHtml : srcHtml"></div>
    <div v-if="showSecond" class="parallel-second">
      <div class="parallel-second-tag" aria-hidden="true">{{ secondLang }}</div>
      <div class="parallel-body parallel-second-body" v-html="primaryIsVi ? srcHtml : viHtml"></div>
    </div>
  </article>
</template>
