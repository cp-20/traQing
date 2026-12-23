// 文字の幅を、数字の幅 (1ch) を1として見積もる。チャンネル名は英数字と-と_だけでできている。
const widthOf = (text: string) => {
  let width = 0;
  for (const letter of text) {
    if (/[ijlI]/.test(letter)) width += 0.45;
    else if (/[-/frt]/.test(letter)) width += 0.62;
    else if (/[mwMW]/.test(letter)) width += 1.5;
    else if (/[A-Z#]/.test(letter)) width += 1.2;
    else width += letter > '~' ? 1.8 : 1;
  }
  return width;
};

// 上から順に略していくときの、段階ごとに要る幅。最後の1つは、すべて略した長さ。
export const widthsNeeded = (names: string[], shorts: string[]) =>
  names.map((_, index) => {
    const last = names.length - 1;
    const shown = names.map((name, at) => (at < index && at < last ? (shorts[at] ?? name) : name));
    return widthOf(`#${shown.join('/')}`);
  });

const needed = (width = 0) => ({ '--needed': width.toFixed(1) });

// underは、すぐ近くに書いてある上の階層 (最上位なら空)。その下の名前だけを出す。
type Props = { path: string; short?: string; under?: string };

// 本家と同じく、入りきらないときは上の階層から略す (#te/gr/progress)。
// 略すのは幅が足りないときだけにし、兄弟と区別できる文字数 (short) は残すので、どのチャンネルかが1つに決まる。
// それでも入らなければ、末尾の名前だけにする。
export const ShortenedPath = ({ path, short = '', under }: Props) => {
  const depth = under ? under.split('/').length : 0;
  const names = path.split('/').slice(depth);
  const shorts = short.split('/').slice(depth);
  if (under !== undefined && names.length === 1) return <>{names[0]}</>;
  const widths = widthsNeeded(names, shorts);
  return (
    <span class="shortened-path text-clip" title={`#${path}`} style={needed(widths[0])}>
      <span>
        {under === undefined && '#'}
        {names.length > 1 && (
          <span style={needed(widths.at(-1))}>
            {names.slice(0, -1).map((name, index) => {
              const kept = shorts[index] ?? name;
              return [
                kept,
                name.length > kept.length && (
                  <i key={index} style={needed(widths[index])}>
                    {name.slice(kept.length)}
                  </i>
                ),
                '/',
              ];
            })}
          </span>
        )}
        <bdi>{names.at(-1)}</bdi>
      </span>
    </span>
  );
};
