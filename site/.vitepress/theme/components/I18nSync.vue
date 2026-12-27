<script setup>
// Invisible helper: mirrors the VI/SRC mode onto VitePress chrome that lives
// outside our components (nav menu, site title, <title>, <html lang>).
import { watch, onMounted, nextTick } from 'vue';
import { useRoute } from 'vitepress';
import { DICT_META } from '../lib/dictMeta.mjs';
import { useBilingualMode } from '../lib/bilingual.mjs';
import { pick } from '../lib/i18n.mjs';

const { mode } = useBilingualMode();
const route = useRoute();

function setTexts(selector, text) {
  document.querySelectorAll(selector).forEach((el) => { el.textContent = text; });
}

function apply() {
  const t = pick(mode.value);
  document.documentElement.lang = mode.value === 'vi' ? 'vi-VN' : (DICT_META.sourceLang || 'en');
  const page = (route.path || '').includes('guide') ? t.docGuide : t.docLookup;
  document.title = page + ' | ' + t.siteTitle;
  setTexts('.VPNavBarMenuLink[href="/"], .VPNavScreen a[href="/"]', t.navLookup);
  setTexts('.VPNavBarMenuLink[href="/guide"], .VPNavScreen a[href="/guide"]', t.navGuide);
  setTexts('.VPNavBarTitle .title', t.siteTitle);
}

onMounted(() => { apply(); });
watch([mode, () => route.path], () => nextTick(apply));
</script>

<template><span style="display:none" aria-hidden="true"></span></template>
