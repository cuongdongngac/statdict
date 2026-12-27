import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitepress';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(fs.readFileSync(path.resolve(HERE, '..', '..', 'dict.config.json'), 'utf8'));

export default defineConfig({
  title: cfg.titleVi,
  description: cfg.descriptionVi,
  lang: 'vi-VN',
  appearance: false,
  cleanUrls: true,
  srcExclude: ['**/AGENTS.md', '**/README.md', '**/docs/**'],
  head: [
    ['link', { rel: 'stylesheet', href: '/vendor/katex/katex.min.css' }],
    ['link', { rel: 'manifest', href: '/manifest.webmanifest' }],
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/icons/icon.svg' }],
    ['link', { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/icons/icon-32.png' }],
    ['link', { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png' }],
    ['meta', { name: 'theme-color', content: cfg.brandColor || '#0066cc' }],
  ],
  themeConfig: {
    siteTitle: cfg.shortTitleVi,
    nav: [
      { text: 'Tra từ', link: '/' },
      { text: 'Hướng dẫn', link: '/guide' },
    ],
    outline: false,
  },
});
