import { Text } from './label';
import type { TargetedEvent } from 'preact';
import { useContext, useLayoutEffect, useState } from 'preact/hooks';
import {
  firstYear,
  type Period,
  parsePeriod,
  periodDays,
  periodFromDays,
  periodLabel,
  presets,
  shiftPeriod,
} from '@/shared/period';
import { civil, dayFrom, dayOf, formatClock, formatShortDay, isoDay, parseIsoDay } from '@/shared/time';
import { ChosenFilter, useApp } from '../lib/app-context';
import { usePopover } from '../lib/use-popover';
import { Icon } from './icon';

const presetLabels: Record<string, string> = {
  '24h': '24時間',
  '7d': '7日間',
  '30d': '30日間',
  '90d': '90日間',
  '365d': '1年間',
  all: '全期間',
};

const PeriodPanel = ({ period, onSelect }: { period: Period; onSelect: (period: Period) => void }) => {
  const { syncedAt } = useApp();
  const today = dayOf(syncedAt);
  const now = civil(today);
  const days = periodDays(period, today);
  const [year, setYear] = useState(civil(days.last).year);
  const [custom, setCustom] = useState({ first: isoDay(days.first), last: isoDay(days.last) });
  const customPeriod = () => {
    const first = parseIsoDay(custom.first);
    const last = parseIsoDay(custom.last);
    if (first === undefined || last === undefined) return undefined;
    return parsePeriod(periodFromDays(Math.min(first, last), Math.max(first, last)));
  };
  const choice = (value: Period, label: string, disabled = false) => (
    <button
      key={value}
      type="button"
      class="choice"
      aria-pressed={value === period}
      disabled={disabled}
      onClick={() => onSelect(value)}
    >
      <Text>{label}</Text>
    </button>
  );
  const date = (key: 'first' | 'last', label: string) => (
    <input
      type="date"
      aria-label={label}
      value={custom[key]}
      min={`${firstYear}-01-01`}
      max={isoDay(today)}
      onInput={(event) => setCustom({ ...custom, [key]: event.currentTarget.value })}
    />
  );
  return (
    <div class="period-panel" role="dialog" aria-label="期間を選ぶ">
      <div class="period-presets">{presets.map((preset) => choice(preset, presetLabels[preset] ?? preset))}</div>
      <div class="period-year">
        <button
          type="button"
          class="icon-button"
          aria-label="前の年"
          disabled={year <= firstYear}
          onClick={() => setYear(year - 1)}
        >
          <Icon name="left" />
        </button>
        {choice(String(year) as Period, `${year}年`)}
        <button
          type="button"
          class="icon-button"
          aria-label="次の年"
          disabled={year >= now.year}
          onClick={() => setYear(year + 1)}
        >
          <Icon name="right" />
        </button>
      </div>
      <div class="period-months">
        {Array.from({ length: 12 }, (_, month) =>
          choice(
            isoDay(dayFrom(year, month + 1, 1)).slice(0, 7) as Period,
            `${month + 1}月`,
            dayFrom(year, month + 1, 1) > today,
          ),
        )}
      </div>
      <form
        class="period-custom"
        onSubmit={(event) => {
          event.preventDefault();
          const next = customPeriod();
          if (next) onSelect(next);
        }}
      >
        {date('first', '開始日')}
        <span>〜</span>
        {date('last', '終了日')}
        <button type="submit" class="button" disabled={!customPeriod()}>
          表示
        </button>
      </form>
    </div>
  );
};

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

// 期間とBotの扱いは、どの画面でもここだけで変える。
export const FilterBar = () => {
  const { filter: applied, setFilter, syncedAt } = useApp();
  const filter = useContext(ChosenFilter) ?? applied;
  const { open, setOpen, root } = usePopover<HTMLDivElement>();
  const previous = shiftPeriod(filter.period, -1, syncedAt);
  const next = shiftPeriod(filter.period, 1, syncedAt);
  const select = (period: Period) => {
    setOpen(false);
    setFilter({ ...filter, period });
  };

  // 続けて押されても取りこぼさないよう、描画と同時に登録し直す。
  useLayoutEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
      if (event.key === '[' && previous) select(previous);
      if (event.key === ']' && next) select(next);
      if (event.key === 'b') setFilter({ ...filter, bots: !filter.bots });
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  });

  const toggle = (event: TargetedEvent<HTMLInputElement>) =>
    setFilter({ ...filter, bots: event.currentTarget.checked });

  return (
    <div class="filter-bar" role="group" aria-label="集計の条件">
      <div class="period" ref={root}>
        <button
          type="button"
          class="icon-button"
          aria-label="前の期間"
          aria-keyshortcuts="["
          disabled={!previous}
          onClick={() => previous && select(previous)}
        >
          <Icon name="left" />
        </button>
        <button
          type="button"
          class="period-button"
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => setOpen(!open)}
        >
          <Icon name="calendar" size={16} />
          <Text>{periodLabel(filter.period)}</Text>
          <Icon name="down" size={14} />
        </button>
        <button
          type="button"
          class="icon-button"
          aria-label="次の期間"
          aria-keyshortcuts="]"
          disabled={!next}
          onClick={() => next && select(next)}
        >
          <Icon name="right" />
        </button>
        {open && <PeriodPanel period={filter.period} onSelect={select} />}
      </div>
      <label class="switch" title="Botを含める (b)">
        <Icon name="robot" size={20} />
        <span class="text" aria-hidden="true">
          Bot
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Botを含める"
          aria-keyshortcuts="b"
          checked={filter.bots}
          onChange={toggle}
        />
      </label>
      <span class="synced" title={`${formatShortDay(dayOf(syncedAt))} ${formatClock(syncedAt)}までの投稿`}>
        <Text>{formatClock(syncedAt)}時点</Text>
      </span>
    </div>
  );
};
