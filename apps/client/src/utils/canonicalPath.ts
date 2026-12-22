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
  const [root, section, ...segments] = pathname.split('/');
  const canonical = segments.map((segment, i) => {
    if (i >= names.length) return segment.toLowerCase();
    return decode(segment) === names[i] ? segment : encodeURIComponent(names[i]);
  });
  return [root, section.toLowerCase(), ...canonical].join('/');
};
