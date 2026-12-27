<script setup>
import { DICT_META } from '../lib/dictMeta.mjs';
import { useBilingualMode } from '../lib/bilingual.mjs';

const { mode, setMode } = useBilingualMode();
const tgtLabel = DICT_META.targetLangLabel || 'VI';
const srcLabel = DICT_META.sourceLangLabel || String(DICT_META.sourceLang || 'EN').toUpperCase();
const srcName = DICT_META.sourceLangNameEn || srcLabel;
</script>

<template>
  <div class="lang-toggle" role="group" aria-label="Ngôn ngữ hiển thị">
    <button :class="{ on: mode === 'vi' }" @click="setMode('vi')" aria-label="Tiếng Việt">{{ tgtLabel }}</button>
    <button :class="{ on: mode === 'src' }" @click="setMode('src')" :aria-label="srcName">{{ srcLabel }}</button>
  </div>
</template>
