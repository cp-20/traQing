// 次の描画が終わるまで待つ。操作への反応を先に見せてから、時間のかかる描き直しに移るために使う。
export const painted = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve));
    // 裏にあるタブでは描画が起きない。
    setTimeout(resolve, 100);
  });
