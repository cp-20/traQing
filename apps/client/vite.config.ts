import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// DockerのBunでもViteの設定を読み込めるよう、Node.js固有の解決フックを経由しない。
const highlightLib = dirname(createRequire(import.meta.url).resolve('highlight.js/lib/core'));

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'defer-markdown-renderers',
      apply: 'build',
      enforce: 'pre',
      resolveId(id, importer) {
        // 投稿のパーサーが静的に参照する描画処理を、本文に応じてMessageProviderから用意する。
        if (id === 'highlight.js' && importer?.includes('traq-markdown-it')) {
          return this.resolve('highlight.js/lib/core', importer);
        }
        if (id === 'katex' && (importer?.includes('traq-markdown-it') || importer?.includes('markdown-it-katex'))) {
          return fileURLToPath(new URL('./src/components/messages/math.ts', import.meta.url));
        }
      },
    },
  ],
  build: {
    cssTarget: 'chrome123',
    rolldownOptions: {
      output: {
        codeSplitting: {
          // 多くの画面が使う小さな部品をまとめ、グラフ・日付選択・投稿本文は必要な画面だけで取得する。
          groups: [
            {
              name: 'shared',
              minShareCount: 3,
              test: /[\\/]src[\\/](components[\\/](?!timelines|hours|messages)|hooks|lib[\\/]search|utils)/,
            },
          ],
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
    cors: {
      origin: [
        /localhost(:\d+)?$/,
        /((.+)\.)?trap\.jp$/,
        /((.+)\.)?trap\.show$/,
        /((.+)\.)?trap\.games$/,
        /((.+)\.)?cp20\.dev$/,
      ],
      methods: 'GET, POST, OPTIONS',
      allowedHeaders: 'Content-Type, Cookie',
      // maxAge: 86400,
      credentials: true,
    },
  },
  resolve: {
    tsconfigPaths: true,
    alias: {
      '@tabler/icons-react': '@tabler/icons-react/dist/esm/icons/index.mjs',
      // commonと同じ定義を参照し、ESM版との二重取り込みを防ぐ。
      '@highlight-languages': join(highlightLib, 'languages'),
    },
  },
});
