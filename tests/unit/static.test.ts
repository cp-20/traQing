import { expect, test } from 'bun:test';

const read = async (pattern: string) =>
  Promise.all(
    (await Array.fromAsync(new Bun.Glob(pattern).scan())).map(
      async (file) => [file, await Bun.file(file).text()] as const,
    ),
  );

const find = (files: (readonly [string, string])[], pattern: RegExp) =>
  files.flatMap(([file, text]) =>
    text
      .split('\n')
      .flatMap((line, index) =>
        pattern.test(line) && !line.includes('/*') ? [`${file}:${index + 1} ${line.trim()}`] : [],
      ),
  );

test('後ろに続く要素で決まる指定を使わない', async () => {
  // HTMLが途中まで届いた段階でも描画されるので、続きが届いたときに配置が変わり、表示がずれる。
  const pattern = /:last-child|:last-of-type|:nth-last|:only-|:empty|auto-fit|:has\((?!input:focus-visible\))/;
  expect(find(await read('src/client/styles/*.css'), pattern)).toEqual([]);
});

test('操作の受け付けを、描画の後まで遅らせない', async () => {
  // useEffectは描画の後に動くので、開いた直後のEscや、続けて打ったキーを取りこぼす。useLayoutEffectを使う。
  const effect = /\buseEffect\(\(\) => \{[\s\S]*?\n {2}\}(?:, \[[^\]]*\])?\);/g;
  const late = /addEventListener\('(?:key|pointer|click|wheel|popstate)|showModal\(/;
  const found = (await read('src/client/**/*.{ts,tsx}')).flatMap(([file, text]) =>
    (text.match(effect) ?? [])
      .filter((body) => late.test(body))
      .map((body) => `${file}: ${body.split('\n')[1]?.trim()}`),
  );
  expect(found).toEqual([]);
});

test('図の中で指しているものを、個別に求めない', async () => {
  // 要素ごとに受け取ると、要素の隙間で「指していない」ことになり、動かすたびに表示がちらつく。usePointedを使う。
  const allowed =
    /lib\/(use-pointed|navigation)\.ts|ui\/(time-chart|deferred|search)\.tsx|message\/(image-viewer|audio-player)\.tsx/;
  const files = (await read('src/client/**/*.{ts,tsx}')).filter(([file]) => !allowed.test(file));
  expect(
    find(files, /\bon(?:Pointer|Mouse)(?:Over|Enter|Leave|Move|Out)\b|'(?:pointer|mouse)(?:over|enter|move)'/),
  ).toEqual([]);
});

test('画面に説明文を書かない', async () => {
  // 名前・数・アイコンで伝わらないなら、説明を足すのではなく見せ方を直す。起きたことの知らせ (〜でした、〜ません) だけは文で書く。
  const sentence = /(?<!ませ|まし)(?:ます|です|ください|ましょう)(?=[。<`'"\s]|$)/;
  const lines = find(await read('src/client/{pages,ui,message}/*.tsx'), sentence).concat(
    find(await read('src/client/{shell,app}.tsx'), sentence),
  );
  expect(
    lines.filter((line) => !/^\S+ (?:\/\/|\{\/\*|\*)/.test(line) && !line.includes('aria-label="読み込んでいます"')),
  ).toEqual([]);
});

test('文字を省くのは、絵だけで誰にでも伝わる切り替えに限る', async () => {
  // アイコンだけの切り替えは、何を選んでいるのかを読み取れなくなりやすい。配色だけに使う。
  const files = (await read('src/client/**/*.tsx')).filter(([file]) => !/ui\/tabs\.tsx$/.test(file));
  expect(find(files, /\biconOnly\b/).filter((line) => !line.includes('options={themes}'))).toEqual([]);
  // 狭い画面で出す名前は、広い画面で出す名前の先頭の部分にする。
  const names = files.flatMap(([, text]) => [...text.matchAll(/label: '([^']+)', short: '([^']+)'/g)]);
  expect(names.length).toBeGreaterThan(3);
  expect(names.filter(([, label = '', short = '']) => !label.startsWith(short) || label === short)).toEqual([]);
});

test('動かすのは、配置を計算し直さないものだけにする', async () => {
  // 色も毎コマ塗り直しになり、触れたときに付けると、離れたものが遅れて消えて見える。
  const allowed = new Set('opacity transform translate scale rotate display overlay'.split(' '));
  const styles = await read('src/client/styles/*.css');
  const found = styles.flatMap(([file, text]) =>
    [...text.matchAll(/transition:([^;]+);/g)].flatMap(([, value = '']) =>
      value
        .replace(/\([^)]*\)/g, '')
        .split(',')
        .map((part) => part.trim().split(/\s+/)[0] ?? '')
        .filter((property) => !allowed.has(property) && !property.endsWith('!important') && property !== 'none')
        .map((property) => `${file}: ${property}`),
    ),
  );
  expect(found).toEqual([]);
  // CSSだけの動きは最初の画面でも始まる。画面をまたぐ動きは、周りごと入れ替わる中で物だけが飛んで見える。
  expect(find(styles, /@keyframes|animation: (?!none)|view-transition/)).toEqual([]);
  const scripts = await read('src/client/**/*.{ts,tsx}');
  expect(find(scripts, /startViewTransition|viewTransitionName/)).toEqual([]);
  // 図の中で指しているものは、隙間で途切れないよう、use-pointed.tsの印だけで見せる。
  expect(find(scripts, /'data-pointed'/).map((line) => line.split(':')[0])).toEqual(['src/client/lib/use-pointed.ts']);
});

test('使わなくなったアイコンを残さない', async () => {
  const text = await Bun.file('src/client/ui/icon.tsx').text();
  const names = [...text.matchAll(/^ {2}(\w+):/gm)].map(([, name = '']) => name);
  const used = (await read('src/client/**/*.{ts,tsx}')).filter(([file]) => !file.endsWith('ui/icon.tsx'));
  expect(names.length).toBeGreaterThan(40);
  expect(names.filter((name) => !used.some(([, body]) => new RegExp(`['"]${name}['"]`).test(body)))).toEqual([]);
});

test('チャンネル名の一部だけを、画面ごとに切り出さない', async () => {
  // 末尾だけを出すと、同じ名前のチャンネル (randomなど) を見分けられない。略し方は、ShortenedPathの1か所で決める。
  const files = (await read('src/client/**/*.{ts,tsx}')).filter(([file]) => !file.endsWith('ui/path.tsx'));
  expect(find(files, /split\('\/'\)(?:\.at\(-1\)|\.pop\(|\.slice\(-)|lastIndexOf\('\/'\)/)).toEqual([]);
});

test('量を、色の濃さだけで表さない', async () => {
  // 濃さの違いは、隣と比べないと読み取れない。量は長さか面積で表し、濃さは添えるだけにする。
  // --share: 棒の高さ。--heat: 地図の増減 (件数は面積)。--level: 1年を眺める暦。
  const files = await read('src/client/**/*.css');
  const shaded = files.flatMap(([, text]) => [
    ...text.matchAll(/color-mix\([^;]*var\(--[\w-]+\) (?:calc\([^;]*?)?var\(--([\w-]+)/g),
  ]);
  expect(shaded.map(([, name]) => name).toSorted()).toEqual(['heat', 'level', 'share']);
});

test('地図の縦横比と、見出しと余白を、サーバーの配置の計算と揃える', async () => {
  // 違っていると、面積が件数と合わなくなる。
  const { mapAspects, mapFrame } = await import('@/server/layout');
  const css = await Bun.file('src/client/styles/lists.css').text();
  const ratios = (selector: string) =>
    [...css.matchAll(new RegExp(`\\.${selector} \\{[^}]*?aspect-ratio: ([\\d.]+)`, 'g'))].map(([, value]) =>
      Number(value),
    );
  expect(ratios('map-roots')).toEqual([mapAspects.wide, mapAspects.narrow]);
  const { label, padding, minWidth, minHeight } = mapFrame;
  expect(css).toContain(`inset: ${label}px ${padding}px ${padding}px;`);
  expect(css).toContain(`@container (width < ${minWidth}px) or (height < ${minHeight}px) {`);
});

test('ユーザーとスタンプの図の寸法を、サーバーの配置の計算と揃える', async () => {
  // 違っていると、上下の間隔が詰まって重なる。届いたときに高さも変わる。
  const { grounds, skies } = await import('@/server/layout');
  const css = await Bun.file('src/client/styles/lists.css').text();
  const [, mobile] = css.split('\n@media (width < 48rem)');
  const [sky, ground] = [skies.wide(true), grounds.wide(30)];
  expect(css).toMatch(new RegExp(`\\.sky \\{[^}]*aspect-ratio: ${sky.width} / ${sky.height};`));
  expect(css).toMatch(new RegExp(`\\.pile \\{[^}]*aspect-ratio: ${ground.width} / ${ground.height};`));
  expect(mobile).toMatch(new RegExp(`\\.sky \\{[^}]*height: ${skies.narrow(true).height}px;`));
  expect(mobile).toMatch(new RegExp(`\\.pile \\{[^}]*height: ${grounds.narrow(30).height}px;`));
});

test('風船と円卓の図の寸法を、サーバーの配置の計算と揃える', async () => {
  const { balloonSkies } = await import('@/server/balloons');
  const { deskWidths, hallMargin } = await import('@/server/desks');
  const { shapes } = await import('@/client/ui/balloons');
  const css = await Bun.file('src/client/styles/lists.css').text();
  const [, mobile] = css.split('\n@media (width < 48rem)');
  const { wide, narrow } = balloonSkies;
  expect(css).toMatch(new RegExp(`\\.balloons \\{[^}]*aspect-ratio: ${wide.width} / ${wide.height};`));
  expect(mobile).toMatch(new RegExp(`\\.balloons \\{[^}]*height: ${narrow.height}px;`));
  // 紐は、下に並べた顔の上の端から出す。
  const hand = ({ height, bottom }: typeof wide) => height - bottom + 8;
  expect(shapes).toEqual({
    wide: { width: wide.width, height: wide.height, hand: hand(wide) },
    narrow: { height: narrow.height, hand: hand(narrow) },
  });
  // 図の幅ごとに、サーバーが渡した位置を選ぶ。
  const steps = (selector: string, name: string) => {
    const [, rules = ''] = new RegExp(`\\n\\.${selector} \\{([\\s\\S]*?)\\n\\}`).exec(css) ?? [];
    return [
      ...rules.matchAll(new RegExp(`@container \\(width >= (\\d+)px\\) \\{[^}]*var\\(--${name}(\\d)\\)`, 'g')),
    ].map(([, width, index]) => [Number(width), Number(index)]);
  };
  const expected = deskWidths.slice(1).map((width, index) => [width, index + 1]);
  expect(steps('desks', 'h')).toEqual(expected);
  expect(steps('desk', 'x')).toEqual(expected);
  expect(steps('desk', 'y')).toEqual(expected);
  const unit = Number(/\n\.desks \{\n {2}--unit: ([\d.]+)px;/.exec(css)?.[1]);
  expect((deskWidths[0] ?? 0) * unit).toBeLessThan(289);
  expect(css).toContain(`inset: calc(var(--unit) * -${hallMargin});`);
});

test('e2eで、押したものが開くのを待たずに、キーやマウスを操作しない', async () => {
  // 混んだ機械では、開く前に操作してしまい、たまに失敗する。間に開いたことの確認を挟む。
  // 性能の計測では、押してからの応答そのものを測るので、待たなくてよい。
  const files = (await read('tests/e2e/*.test.ts')).filter(([file]) => !file.endsWith('performance.test.ts'));
  const hasty = /\.click\([^;]*\);\n\s*await page\.(?:mouse|keyboard)\.[^\n]*/g;
  expect(files.flatMap(([file, text]) => [...text.matchAll(hasty)].map(([found]) => `${file}: ${found}`))).toEqual([]);
});

test('公開するファイルに、実際のデータの規模を書かない', async () => {
  // 部内の活動の量が外から分かってしまう。計測の条件は「全期間」のように、件数を書かずに説明する。
  const patterns = ['*.md', 'docs/**/*.md', 'src/**/*.{ts,tsx,css}', 'tests/{db,e2e,support}/*.ts'];
  const files = (await Promise.all(patterns.map(read))).flat();
  expect(files.length).toBeGreaterThan(100);
  expect(find(files, /\d ?[万億] ?(?:件|人|投稿|個)/)).toEqual([]);
});

test('依存の更新を、待つ日数を揃えたうえで、止めたままにしない', async () => {
  // イメージのダイジェストとロックファイルの更新には公開日時がない。日時を必須にすると、Renovateは永遠に待って取り込まない。
  // 代わりに、ロックファイルに入る間接の依存は、同じ日数だけBunが待つ。
  const renovate = await Bun.file('renovate.json').json();
  const bunfig = Bun.TOML.parse(await Bun.file('bunfig.toml').text()) as { install: { minimumReleaseAge?: number } };
  expect(renovate.minimumReleaseAgeBehaviour).toBe('timestamp-optional');
  expect(renovate.minimumReleaseAge).toBe(`${(bunfig.install.minimumReleaseAge ?? 0) / 86_400} days`);
});
