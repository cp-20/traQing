import { type FC, type KeyboardEvent, memo, useCallback, useMemo, useState } from 'react';
import { Card } from '@/components/Card';
import { type Activity, formatCount } from './activity';

type Day = Activity['days'][number];
const weekdays = ['日', '月', '火', '水', '木', '金', '土'];
const label = ({ label, weekday, count }: Day) => `${label} (${weekdays[weekday]}) ${formatCount(count)}件`;

const move = (event: KeyboardEvent, index: number) => {
  const offsets = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };
  const offset = offsets[event.key as keyof typeof offsets];
  if (!offset) return;
  event.preventDefault();
  event.currentTarget
    .closest('.recap-calendar')
    ?.querySelector<HTMLButtonElement>(`[data-day="${index + offset}"]`)
    ?.focus();
};

type MonthProps = {
  days: Day[];
  active?: Day;
  selected?: Day;
  tabStop?: Day;
  onSelect: (index: number) => void;
  onHover: (index: number) => void;
};

// 日付をなぞったとき、表示が変わる月だけ更新する。
const Month = memo(({ days, active, selected, tabStop, onSelect, onHover }: MonthProps) => (
  <>
    <span className="recap-month" style={{ gridColumn: `${days[0].week + 1} / span 3` }}>
      {days[0].month + 1}月
    </span>
    {days.map((day) => (
      <button
        type="button"
        key={day.index}
        className="recap-cell"
        style={{ gridColumn: day.week + 1, gridRow: day.weekday + 2 }}
        data-day={day.index}
        data-level={day.level}
        data-active={active === day}
        aria-label={label(day)}
        aria-pressed={selected === day}
        tabIndex={tabStop === day ? 0 : -1}
        onKeyDown={(event) => move(event, day.index)}
        onClick={() => onSelect(day.index)}
        onMouseEnter={() => onHover(day.index)}
        onFocus={() => onSelect(day.index)}
      />
    ))}
  </>
));

export const PostCalendar: FC<{ activity: Activity }> = ({ activity }) => {
  const { days, activeDays, longestStreak, peak } = activity;
  const [selectedIndex, setSelected] = useState<number>();
  const [hoveredIndex, setHovered] = useState<number>();
  const selected = selectedIndex === undefined ? undefined : days[selectedIndex];
  const active = hoveredIndex === undefined ? selected : days[hoveredIndex];
  const tabStop = selected ?? days[0];
  const select = useCallback((index: number) => {
    setHovered(undefined);
    setSelected(index);
  }, []);
  const halves = useMemo(() => {
    const months = Array.from({ length: 12 }, () => [] as Day[]);
    for (const day of days) months[day.month].push(day);
    return [months.slice(0, 6), months.slice(6)];
  }, [days]);

  return (
    <Card className="recap-calendar-card">
      <div className="recap-calendar-summary">
        <h2>投稿カレンダー</h2>
        <dl>
          <div>
            <dt>投稿日数</dt>
            <dd>{activeDays}日</dd>
          </div>
          <div>
            <dt>最長連続</dt>
            <dd>{longestStreak}日</dd>
          </div>
        </dl>
      </div>
      <div className="min-w-0">
        {/* セルの隙間では直前の日を保ち、カレンダー全体を離れたときだけ選択日に戻す。 */}
        <fieldset className="recap-calendar" aria-label="日別の投稿数" onMouseLeave={() => setHovered(undefined)}>
          {halves.map((months, i) => {
            const last = months[5];
            return (
              <div
                className="recap-half"
                key={i}
                style={{ gridTemplateColumns: `repeat(${last[last.length - 1].week + 1}, minmax(0, 1fr))` }}
              >
                {months.map((month) => (
                  <Month
                    key={month[0].month}
                    days={month}
                    active={active?.month === month[0].month ? active : undefined}
                    selected={selected?.month === month[0].month ? selected : undefined}
                    tabStop={tabStop.month === month[0].month ? tabStop : undefined}
                    onSelect={select}
                    onHover={setHovered}
                  />
                ))}
              </div>
            );
          })}
        </fieldset>
        <div className="recap-calendar-footer">
          <span className="tabular-nums">
            <strong className="recap-accent">{label(active ?? days[peak])}</strong>
            {(!active || active.count === days[peak].count) && <span className="recap-muted ml-2">最多</span>}
          </span>
          <span className="recap-muted flex items-center gap-1 text-xs" aria-hidden>
            少ない
            {[0, 1, 2, 3, 4].map((level) => (
              <span key={level} className="recap-cell size-2.5" data-level={level} />
            ))}
            多い
          </span>
        </div>
      </div>
    </Card>
  );
};
