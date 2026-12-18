import type { LanguageFn } from 'highlight.js';
import hljs from 'highlight.js/lib/common';

// traQの自動判定に含まれない大きな辞書は、言語指定があったときだけ読み込む。
// *.js.js はhighlight.jsの古いインポートパス用の互換モジュール。
const languages = import.meta.glob<LanguageFn>(
  [
    '@highlight-languages/*.js',
    '!@highlight-languages/*.js.js',
    '!@highlight-languages/{1c,gauss,gml,isbl,lsl,maxima,mel,sqf,stan,stata}.js',
  ],
  { eager: true, import: 'default' },
);
for (const [file, definition] of Object.entries(languages)) {
  const name = file.slice(file.lastIndexOf('/') + 1, -3);
  if (!hljs.getLanguage(name)) hljs.registerLanguage(name, definition);
}
export default hljs;
