// ブラウザの手が空いたときに動かす。空かないままでも、2秒後には動かす。
export const whenIdle = (task: () => void) => {
  if (typeof requestIdleCallback === 'undefined') {
    const timer = setTimeout(task, 200);
    return () => clearTimeout(timer);
  }
  const id = requestIdleCallback(task, { timeout: 2000 });
  return () => cancelIdleCallback(id);
};
