// Intl.NumberFormatは作るだけで10ms以上かかり、最初の操作を待たせるので使わない。
export const formatCount = (value: number) => {
  const [integer = '', fraction] = String(value).split('.');
  const grouped = integer.replace(/\B(?=(\d{3})+$)/g, ',');
  return fraction ? `${grouped}.${fraction}` : grouped;
};

// 軸の目盛りなど、幅の狭い場所に使う。
export const formatCompact = (value: number) => {
  if (value < 10_000) return formatCount(value);
  const [unit, label] = value < 100_000_000 ? [10_000, '万'] : [100_000_000, '億'];
  const scaled = value / unit;
  return `${formatCount(scaled < 10 ? Math.round(scaled * 10) / 10 : Math.round(scaled))}${label}`;
};

export const formatPercent = (rate: number) => {
  const percent = rate * 100;
  // 0.1%に満たないものは「0%」とせず、最初の1桁を出す。
  if (percent !== 0 && Math.abs(percent) < 0.1) {
    const digits = Math.min(20, -Math.floor(Math.log10(Math.abs(percent))));
    return `${percent.toFixed(digits).replace(/0+$/, '')}%`;
  }
  return `${formatCount(Number(percent.toFixed(1)))}%`;
};

export type Change = { direction: 'up' | 'down' | 'flat'; text: string };

// 比べる相手が0件だと割合を出せないため、差の件数を表示する。桁の多い割合は読み取りにくいため、倍数で表す。
export const formatChange = (current: number, previous: number): Change => {
  const diff = current - previous;
  if (diff === 0) return { direction: 'flat', text: '±0' };
  if (previous > 0 && current / previous >= 10) {
    return { direction: 'up', text: `${formatCount(Math.round(current / previous))}倍` };
  }
  const size = Math.abs(diff);
  const rate = size / previous;
  // 縦に並ぶので、「+5.0%」と「+1.2%」のように小数の桁を揃える。
  const percent = rate < 0.001 ? formatPercent(rate) : `${(rate * 100).toFixed(1)}%`;
  return {
    direction: diff > 0 ? 'up' : 'down',
    text: `${diff > 0 ? '+' : '−'}${previous === 0 ? formatCount(size) : percent}`,
  };
};

export const formatBytes = (bytes: number) => {
  const exponent = bytes ? Math.min(3, Math.floor(Math.log10(bytes) / 3)) : 0;
  return `${Math.round((bytes / 1000 ** exponent) * 100) / 100}${['', 'K', 'M', 'G'][exponent]}B`;
};

export const formatSeconds = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
