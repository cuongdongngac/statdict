import { h } from 'vue';
import DefaultTheme from 'vitepress/theme';
import './style.css';
import DictSearch from './components/DictSearch.vue';
import DictHero from './components/DictHero.vue';
import GuideContent from './components/GuideContent.vue';
import Parallel from './components/Parallel.vue';
import LanguageToggle from './components/LanguageToggle.vue';
import PwaInstall from './components/PwaInstall.vue';
import I18nSync from './components/I18nSync.vue';

export default {
  extends: DefaultTheme,
  Layout: () => h(DefaultTheme.Layout, null, {
    'layout-top': () => h(I18nSync),
    'nav-bar-content-after': () => h(LanguageToggle),
    'layout-bottom': () => h(PwaInstall),
  }),
  enhanceApp({ app }) {
    app.component('DictSearch', DictSearch);
    app.component('DictHero', DictHero);
    app.component('GuideContent', GuideContent);
    app.component('Parallel', Parallel);
    if (typeof window !== 'undefined' && import.meta.env.PROD && 'serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      });
    }
  },
};
