import { type FC, type KeyboardEvent, useRef, useState } from 'react';
import { Card } from '@/components/Card';
import { type Activity, formatCount } from './activity';

const weekdays = ['日', '月', '火', '水', '木', '金', '土'];

export const PostCalendar: FC<{ activity: Activity }> = ({ activity }) => {
  const { days, activeDays, longestStreak, peak } = activity;
  const grid = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(peak);
  const [hovered, setHovered] = useState<number | null>(null);
  const active = days[hovered ?? selected];

  const move = (event: KeyboardEvent, index: number) => {
    const offsets = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };
    const offset = offsets[event.key as keyof typeof offsets];
    if (!offset) return;
    event.preventDefault();
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${index + offset}"]`)?.focus();
  };
  const label = ({ label, weekday, count }: Activity['days'][number]) =>
    `${label} (${weekdays[weekday]}) ${formatCount(count)}件`;

  return (
    <Card>
      <div className="recap-heading">
        <h2>投稿カレンダー</h2>
        <div className="flex flex-wrap gap-x-4 text-sm">
          <span className="flex gap-1">
            投稿日数<strong>{activeDays}日</strong>
          </span>
          <span className="flex gap-1">
            最長連続<strong>{longestStreak}日</strong>
          </span>
        </div>
      </div>
      <div ref={grid} className="recap-calendar">
        {[days.filter((d) => d.month < 6), days.filter((d) => d.month >= 6)].map((half, i) => (
          <div
            className="recap-half"
            key={i}
            style={{ gridTemplateColumns: `repeat(${half[half.length - 1].week + 1}, minmax(0, 1fr))` }}
          >
            {half
              .filter((d) => d.day === 1)
              .map((d) => (
                <span key={d.month} className="recap-month" style={{ gridColumn: `${d.week + 1} / span 3` }}>
                  {d.month + 1}月
                </span>
              ))}
            {half.map((d) => (
              <button
                type="button"
                key={d.index}
                className="recap-cell"
                style={{ gridColumn: d.week + 1, gridRow: d.weekday + 2 }}
                data-day={d.index}
                data-level={Math.ceil(Math.sqrt(d.count / days[peak].count) * 4)}
                data-active={active.index === d.index}
                aria-label={label(d)}
                aria-pressed={selected === d.index}
                tabIndex={selected === d.index ? 0 : -1}
                onKeyDown={(event) => move(event, d.index)}
                onClick={() => setSelected(d.index)}
                onMouseEnter={() => setHovered(d.index)}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => {
                  setHovered(null);
                  setSelected(d.index);
                }}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 flex-wrap mt-3 text-sm">
        <span className="tabular-nums">
          <strong className="recap-accent">{label(active)}</strong>
          {active.count === days[peak].count && <span className="recap-muted ml-2">最多</span>}
        </span>
        <span className="recap-muted flex items-center gap-1 text-xs" aria-hidden>
          少ない
          {[0, 1, 2, 3, 4].map((level) => (
            <span key={level} className="recap-cell size-3" data-level={level} />
          ))}
          多い
        </span>
      </div>
    </Card>
  );
};
