// 出だしが速く、ゆっくり止まる (EaseOutQuint)。全体の長さが450msでも、350msの時点で動きはほぼ終わっている。
export const easeOut = 'cubic-bezier(0.22, 1, 0.36, 1)';

// 操作してからこれより後に届いた結果は、動かさずに替える (ミリ秒)。
// 手を離してしばらくたってから動き出すと、何が起きたのか分からない。
const prompt = 400;

// 結果を動かしてよい間だけ、data-stillを外す。CSSの動き (data.css) も、この印で止める。
export const watchActions = () => {
  const { dataset } = document.documentElement;
  const settle = () => void (dataset.still = '');
  let timer: ReturnType<typeof setTimeout> | undefined;
  const act = () => {
    clearTimeout(timer);
    delete dataset.still;
    timer = setTimeout(settle, prompt);
  };
  settle();
  for (const type of ['click', 'keydown', 'popstate']) window.addEventListener(type, act, { capture: true });
};

export const isStill = () =>
  'still' in document.documentElement.dataset || matchMedia('(prefers-reduced-motion: reduce)').matches;
