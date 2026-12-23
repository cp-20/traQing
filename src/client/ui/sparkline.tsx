export const Sparkline = ({ line }: { line: number[] }) => {
  const max = Math.max(...line, 1);
  if (line.length < 2) return <span class="sparkline" />;
  const path = line
    .map((value, index) => `${index ? 'L' : 'M'}${index} ${(18 - (value / max) * 16).toFixed(1)}`)
    .join('');
  return (
    <svg class="sparkline" viewBox={`0 0 ${line.length - 1} 20`} preserveAspectRatio="none" aria-hidden="true">
      <path d={path} />
    </svg>
  );
};
