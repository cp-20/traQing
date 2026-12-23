import { readdirSync, readFileSync } from 'node:fs';
import { type Encoding, pickEncoding } from './respond';

// scripts/build.tsが作る、画面のファイル一覧。
export type Manifest = {
  // 最初に読み込むスクリプト。
  entry: string;
  // 画面のファイル名ごとの、先に読み込んでおくスクリプト。
  pages: Record<string, string[]>;
};

const directory = 'dist/client';
// 先に時間をかけて圧縮しておけるので、いちばん小さくなるbrを優先する。zstdはその場で圧縮するときだけ使う。
const suffixes = { br: '.br', gzip: '.gz' } satisfies Partial<Record<Encoding, string>>;
const encodings = Object.keys(suffixes) as (keyof typeof suffixes)[];

const loadBuild = () => ({
  manifest: JSON.parse(readFileSync(`${directory}/manifest.json`, 'utf8')) as Manifest,
  style: readFileSync(`${directory}/style.css`, 'utf8'),
  mathStyle: readFileSync(`${directory}/public/assets/katex/katex.min.css`, 'utf8'),
});

let build: ReturnType<typeof loadBuild> | undefined;
export const clientBuild = () => {
  build ??= loadBuild();
  return build;
};

type Asset = {
  body: Uint8Array<ArrayBuffer>;
  type: string;
  encoded: Partial<Record<Encoding, Uint8Array<ArrayBuffer>>>;
};

const isHashed = (path: string) => /-[\da-z]{8}\.\w+$/.test(path);

const serve = (path: string, asset: Asset) => {
  const etag = `"${Bun.hash(asset.body).toString(36)}"`;
  const headers = {
    'Content-Type': asset.type,
    'Cache-Control': isHashed(path)
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=3600, stale-while-revalidate=604800',
    ETag: etag,
    Vary: 'Accept-Encoding',
  };
  return (request: Request) => {
    if (request.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers });
    const encoding = pickEncoding(request, encodings);
    const encoded = encoding && asset.encoded[encoding];
    if (!encoded) return new Response(asset.body, { headers });
    return new Response(encoded, { headers: { ...headers, 'Content-Encoding': encoding } });
  };
};

// 数が少なく合計でも数MBなので、圧縮済みのものも含めて最初にすべてメモリに載せる。
export const assetRoutes = () => {
  const files = readdirSync(`${directory}/public`, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`);
  const known = new Set(files);
  const read = (file: string) => new Uint8Array(readFileSync(file));
  const isEncoded = (file: string) =>
    Object.values(suffixes).some((suffix) => file.endsWith(suffix) && known.has(file.slice(0, -suffix.length)));
  return Object.fromEntries(
    files
      .filter((file) => !isEncoded(file))
      .map((file) => {
        const path = file.slice(`${directory}/public`.length);
        const encoded: Asset['encoded'] = {};
        for (const [encoding, suffix] of Object.entries(suffixes)) {
          if (known.has(`${file}${suffix}`)) encoded[encoding as Encoding] = read(`${file}${suffix}`);
        }
        return [path, { GET: serve(path, { body: read(file), type: Bun.file(file).type, encoded }) }];
      }),
  );
};
