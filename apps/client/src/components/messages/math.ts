// markdown-it-katexはプラグイン初期化時にこのオブジェクトを保持する。
// 数式を含む投稿を描画する前に、必要な関数だけを登録する。
const math: Partial<Pick<typeof import('katex'), 'renderToString'>> = {};

export const loadMath = async () => {
  math.renderToString = (await import('katex')).renderToString;
  return true;
};

export default math;
