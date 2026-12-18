import { Button, type ButtonProps, Group, Popover, Radio, Skeleton, Stack } from '@mantine/core';
import { lazy, Suspense, useId, useState } from 'react';

const DatePicker = lazy(() => import('./RangeCalendar'));

export type DateRange = [Date, Date];

export const dateRangeToQuery = (range: DateRange) => ({
  after: range[0],
  before: range[1],
});

const formatDate = (date: Date) => {
  const thisYear = new Date().getFullYear();
  const year = date.getFullYear();
  const month = (date.getMonth() + 1).toString();
  const day = date.getDate().toString();
  return `${year === thisYear ? '' : `${year}/`}${month}/${day}`;
};

export const msInDay = 24 * 60 * 60 * 1000;

export const adjustDate = (range: DateRange): DateRange => {
  const start = new Date(range[0]);
  start.setHours(0, 0, 0, 0);
  const end = new Date(range[1]);
  end.setHours(23, 59, 59, 999);
  return [start, end];
};

export const daysBeforeNow = (days: number) => new Date(Date.now() - msInDay * days);

export const dateRangeKinds = {
  custom: {
    label: 'カスタム',
    getRange: () => null,
  },
  'last-24-hours': {
    label: '過去24時間',
    getRange: () => [daysBeforeNow(1), new Date()],
  },
  yesterday: {
    label: '昨日',
    getRange: () => adjustDate([daysBeforeNow(1), daysBeforeNow(1)]),
  },
  'last-7-days': {
    label: '過去7日間',
    getRange: () => [daysBeforeNow(7), new Date()],
  },
  'last-week': {
    label: '先週',
    getRange: () => adjustDate([daysBeforeNow(new Date().getDay() + 7), daysBeforeNow(new Date().getDay() + 1)]),
  },
  'last-30-days': {
    label: '過去1か月',
    getRange: () => [daysBeforeNow(28), new Date()],
  },
  'last-month': {
    label: '先月',
    getRange: () =>
      adjustDate([
        daysBeforeNow(daysBeforeNow(new Date().getDate()).getDate() + new Date().getDate() - 1),
        daysBeforeNow(new Date().getDate()),
      ]),
  },
  'last-1-year': {
    label: '過去1年間',
    getRange: () => [daysBeforeNow(365), new Date()],
  },
  all: {
    label: '全期間',
    getRange: () => undefined,
  },
} satisfies Record<string, { label: string; getRange: () => DateRange | null | undefined }>;

export type DateRangeType = keyof typeof dateRangeKinds;

const getFallbackRange = (): DateRange => dateRangeKinds['last-7-days'].getRange();

export const useDateRangePicker = (defaultType: DateRangeType, defaultRange?: DateRange) => {
  const id = useId();
  const [opened, setOpened] = useState(false);
  const [type, setType] = useState<DateRangeType>(defaultType);
  const [settingType, setSettingType] = useState<DateRangeType>(defaultType);
  const label = dateRangeKinds[type].label;
  const [value, setValue] = useState<DateRange | undefined>(() => {
    const initial = dateRangeKinds[defaultType].getRange();
    return defaultRange ?? (initial === null ? getFallbackRange() : initial);
  });
  const [settingValue, setSettingValue] = useState<[Date | null, Date | null]>(value ?? [null, null]);

  const actions = {
    setRange: (kind: DateRangeType, custom?: DateRange) => {
      const range = kind === 'custom' ? custom : dateRangeKinds[kind].getRange();
      setType(kind);
      setSettingType(kind);
      setValue(range);
      setSettingValue(range ?? [null, null]);
    },
  };

  const render = (props?: { buttonProps: ButtonProps }) => (
    <Popover
      position="bottom"
      withArrow
      shadow="md"
      opened={opened}
      onChange={setOpened}
      onClose={() => {
        setSettingType(type);
        setSettingValue(value ?? [null, null]);
      }}
    >
      <Popover.Target>
        <Button variant="default" onClick={() => setOpened((o) => !o)} {...props?.buttonProps}>
          <span className="inline-flex gap-2 items-center">
            <span className="text-xs font-bold">{label}</span>
            {value && <span>{`${formatDate(value[0])}～${formatDate(value[1])}`}</span>}
          </span>
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="sm">
          <Group align="flex-start" gap="md">
            <Radio.Group value={settingType} onChange={(v) => setSettingType(v as DateRangeType)}>
              <Stack gap={4} w={128}>
                {Object.entries(dateRangeKinds).map(([key, { label, getRange }]) => (
                  <Radio
                    key={key}
                    id={`date-range-picker${id}${key}`}
                    value={key}
                    label={label}
                    onChange={() => {
                      setSettingType(key as DateRangeType);
                      const range = getRange();
                      if (range) setSettingValue(range);
                    }}
                  />
                ))}
              </Stack>
            </Radio.Group>
            <Suspense fallback={<Skeleton width={252} height={280} />}>
              <DatePicker
                value={settingValue}
                onChange={(v) => {
                  setSettingType('custom');
                  setSettingValue([
                    v[0] ? new Date(`${v[0]} 00:00:00`) : null,
                    v[1] ? new Date(`${v[1]} 00:00:00`) : null,
                  ] as DateRange);
                }}
                type="range"
                allowSingleDateInRange
                firstDayOfWeek={0}
                maxDate={new Date()}
              />
            </Suspense>
          </Group>
          <div className="flex justify-end">
            <Button
              variant="subtle"
              onClick={() => {
                setOpened(false);
                setSettingType(type);
                setSettingValue(value ?? [null, null]);
              }}
            >
              キャンセル
            </Button>
            <Button
              variant="subtle"
              disabled={settingType !== 'all' && !settingValue[0]}
              onClick={() => {
                if (settingType !== 'custom') {
                  setOpened(false);
                  actions.setRange(settingType);
                  return;
                }
                if (!settingValue[0]) return;
                setOpened(false);
                actions.setRange('custom', adjustDate([settingValue[0], settingValue[1] ?? settingValue[0]]));
              }}
            >
              変更
            </Button>
          </div>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );

  return { value, type, actions, render };
};
