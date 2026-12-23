export const nextVersion = (declared: string, tags: string[]) => {
  const versions = tags.filter((tag) => /^\d+\.\d+\.\d+$/.test(tag)).sort(Bun.semver.order);
  const latest = versions.at(-1);
  if (!latest || Bun.semver.order(declared, latest) > 0) return { latest, next: declared };
  const [major, minor, patch] = latest.split('.').map(Number);
  return { latest, next: `${major}.${minor}.${(patch ?? 0) + 1}` };
};
