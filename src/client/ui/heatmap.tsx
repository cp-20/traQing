import { formatCount } from '@/shared/format';
import { weekdays } from '@/shared/time';
import { usePointed } from '../lib/use-pointed';
import { Peak, Tip, WhilePointed } from './tip';

// 1週間の生活のリズムとして読めるよう、月曜から並べる。
const order = [1, 2, 3, 4, 5, 6, 0];

const nameOf = (slot: number) => `${weekdays[Math.floor(slot / 24)]}曜${slot % 24}時台`;

export const Heatmap = ({ week, label }: { week: number[]; label: string }) => {
  const max = Math.max(...week);
  const peak = week.indexOf(max);
  const { pointed, listeners } = usePointed({ start: peak, length: week.length, across: 1, down: 24 });
  const countOf = (slot: number) => formatCount(week[slot] ?? 0);
  return (
    <div class="heatmap">
      <Peak name={nameOf(peak)} count={max} />
      <div
        class="heatmap-grid"
        role="img"
        aria-label={`${label}の曜日と時刻の分布。最多は${nameOf(peak)}の${countOf(peak)}件`}
        {...listeners}
      >
        {order.map((day) => (
          <div key={day} class="heatmap-row">
            <span>{weekdays[day]}</span>
            {Array.from({ length: 24 }, (_, hour) => {
              const slot = day * 24 + hour;
              const count = week[slot] ?? 0;
              return (
                <i
                  key={hour}
                  data-at={slot}
                  style={count > 0 ? { '--share': Math.max(0.04, count / max).toFixed(2) } : undefined}
                  data-peak={(max > 0 && slot === peak) || undefined}
                />
              );
            })}
          </div>
        ))}
        <div class="heatmap-row heatmap-hours">
          <span />
          {[0, 6, 12, 18].map((hour) => (
            <span key={hour}>{hour}時</span>
          ))}
        </div>
        <WhilePointed by={pointed}>
          {(at) => (
            <Tip
              x={((at % 24) + 0.5) / 24}
              left={`calc(22px + (100% - 22px) * ${((at % 24) + 0.5) / 24})`}
              top={`calc((100% - 20px) * ${order.indexOf(Math.floor(at / 24)) / 7})`}
            >
              <span>{nameOf(at)}</span>
              <strong>{countOf(at)}</strong>
            </Tip>
          )}
        </WhilePointed>
      </div>
    </div>
  );
};
