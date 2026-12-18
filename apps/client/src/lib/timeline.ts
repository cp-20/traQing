// 各日付ごとに全行を再走査せず、集計後に日付順で1回だけ累積する。
export const cumulativeSeries = <T extends { count: number }>(series: T[][], getDate: (row: T) => string) => {
  const dates = new Set<string>();
  const totals = series.map((rows) => {
    const counts = new Map<string, number>();
    for (const row of rows) {
      const date = getDate(row);
      dates.add(date);
      counts.set(date, (counts.get(date) ?? 0) + row.count);
    }
    return counts;
  });
  const labels = [...dates].sort();
  const values = totals.map((counts) => {
    let sum = 0;
    return labels.map((date) => {
      sum += counts.get(date) ?? 0;
      return sum;
    });
  });
  return { labels, values };
};
