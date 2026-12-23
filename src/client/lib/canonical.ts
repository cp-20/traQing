const decode = (segment: string) => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

// /users/CP20/Recap/2024 と ['cp20'] から /users/cp20/recap/2024 を作る。
// エンコードだけの違いでは書き換えず、正しいURLはそのまま返す。
export const canonicalPath = (pathname: string, names: string[]): string => {
  const [root, section = '', ...segments] = pathname.replace(/(?<=.)\/+$/, '').split('/');
  const canonical = segments.map((segment, index) => {
    const name = names[index];
    if (name === undefined) return segment.toLowerCase();
    return decode(segment) === name ? segment : encodeURIComponent(name);
  });
  return [root, section.toLowerCase(), ...canonical].join('/');
};
