import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { allRoutes } from '../src/client/routes';
import type { Manifest } from '../src/server/http/assets';

const out = 'dist/client';

type Metafile = { outputs: Record<string, { entryPoint?: string; imports: { path: string; kind: string }[] }> };

const check = (result: Bun.BuildOutput) => {
  if (!result.success) throw new AggregateError(result.logs, '画面をビルドできませんでした');
  return result;
};

const buildScripts = async (production: boolean): Promise<Manifest> => {
  const result = check(
    await Bun.build({
      entrypoints: ['src/client/main.tsx'],
      outdir: `${out}/public/assets`,
      splitting: true,
      minify: production,
      metafile: true,
      naming: { entry: '[name]-[hash].[ext]', chunk: '[name]-[hash].[ext]' },
      define: { 'process.env.NODE_ENV': production ? '"production"' : '"development"' },
    }),
  );
  const { outputs } = result.metafile as unknown as Metafile;
  const byName = new Map(Object.entries(outputs).map(([path, output]) => [path.replace(/^\.\//, ''), output]));
  const url = (path: string) => `/assets/${path.replace(/^\.\//, '')}`;
  // 画面のスクリプトが読み込むものを、たどれる限り集める。1つずつ順番に読み込む待ち時間をなくす。
  const collect = (path: string, seen = new Set<string>()): string[] => {
    const name = path.replace(/^\.\//, '');
    if (seen.has(name)) return [];
    seen.add(name);
    const imports = byName.get(name)?.imports.filter(({ kind }) => kind === 'import-statement') ?? [];
    return [url(name), ...imports.flatMap((item) => collect(item.path, seen))];
  };
  const find = (source: string) => {
    const found = [...byName].find(([, output]) => output.entryPoint?.endsWith(source));
    if (!found) throw new Error(`${source} のビルド結果が見つかりません`);
    return found[0];
  };
  const entry = find('src/client/main.tsx');
  const common = collect(entry);
  return {
    entry: url(entry),
    pages: Object.fromEntries(
      allRoutes.map(({ file }) => [file, [...new Set([...common, ...collect(find(`src/client/pages/${file}.tsx`))])]]),
    ),
  };
};

const buildStyle = async (production: boolean) => {
  const result = check(await Bun.build({ entrypoints: ['src/client/styles/index.css'], minify: production }));
  return (await result.outputs[0]?.text()) ?? '';
};

const copyMathStyle = () => {
  const source = `${import.meta.dir}/../node_modules/katex/dist`;
  mkdirSync(`${out}/public/assets/katex/fonts`, { recursive: true });
  // HTMLに埋め込んでも使えるよう、フォントの場所を絶対パスにする。
  const style = readFileSync(`${source}/katex.min.css`, 'utf8').replaceAll('url(fonts/', 'url(/assets/katex/fonts/');
  writeFileSync(`${out}/public/assets/katex/katex.min.css`, style);
  for (const name of readdirSync(`${source}/fonts`).filter((name) => name.endsWith('.woff2'))) {
    cpSync(`${source}/fonts/${name}`, `${out}/public/assets/katex/fonts/${name}`);
  }
};

const compressAll = () => {
  for (const entry of readdirSync(`${out}/public`, { recursive: true, withFileTypes: true })) {
    const file = `${entry.parentPath}/${entry.name}`;
    if (!entry.isFile() || !/\.(js|css|svg|webmanifest)$/.test(file)) continue;
    const body = readFileSync(file);
    writeFileSync(`${file}.br`, brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }));
    writeFileSync(`${file}.gz`, gzipSync(body, { level: 9 }));
  }
};

export const buildClient = async ({ production }: { production: boolean }) => {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(`${out}/public`, { recursive: true });
  cpSync('public', `${out}/public`, { recursive: true });
  copyMathStyle();
  const [manifest, style] = await Promise.all([buildScripts(production), buildStyle(production)]);
  writeFileSync(`${out}/manifest.json`, JSON.stringify(manifest));
  writeFileSync(`${out}/style.css`, style);
  if (production) compressAll();
  return { manifest, style };
};
