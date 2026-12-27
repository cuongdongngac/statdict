<script setup>
import { useI18n } from '../lib/bilingual.mjs';
const { t } = useI18n();
</script>

<template>
  <div class="dict-hero">
    <h1>{{ t.heroTitle }}</h1>
    <p class="dict-tagline">{{ t.heroTag }}</p>
  </div>
</template>
