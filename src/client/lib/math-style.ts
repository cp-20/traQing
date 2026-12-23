export const mathStyleId = 'katex';

// 応答のJSONに、数式を含む投稿があるか。
export const hasMath = (json: string) => json.includes('"hasMath":true');

let loading: Promise<void> | undefined;

// 数式用のCSSを、数式を含む投稿が最初に現れたときだけ読み込む。
export const loadMathStyle = () => {
  if (document.querySelector(`style#${mathStyleId}`)) return;
  loading ??= new Promise((resolve) => {
    const link = document.createElement('link');
    link.id = mathStyleId;
    link.rel = 'stylesheet';
    link.href = '/assets/katex/katex.min.css';
    link.addEventListener('load', () => resolve());
    // 届かなくても、投稿は読めるようにする。
    link.addEventListener('error', () => resolve());
    document.head.append(link);
  });
  return loading;
};
