import { Skeleton } from '@mantine/core';
import clsx from 'clsx';
import type { ComponentProps, FC, ReactNode } from 'react';
import { Card } from '@/components/Card';
import { PeriodBadge } from '@/components/PeriodBadge';

export type StatProps = {
  label: ReactNode;
  value: ReactNode;
  valueProps?: ComponentProps<'span'>;
  unit?: ReactNode;
  annotation?: ReactNode;
  periodLabel?: ReactNode;
  periodKind?: 'all' | 'selected';
};

export const Stat: FC<StatProps> = ({
  label,
  value,
  unit,
  annotation,
  valueProps,
  periodLabel,
  periodKind = 'all',
}) => {
  return (
    <Card className="traqing-stat-card h-32">
      <div className="flex h-full flex-col justify-between">
        <div className="traqing-stat-heading flex justify-between items-center gap-1">
          <div className="traqing-stat-label text-sm font-semibold">{label}</div>
          <PeriodBadge kind={periodKind} label={periodLabel} />
        </div>
        <div>
          <span {...valueProps} className={clsx(valueProps?.className, 'traqing-stat-value text-4xl font-semibold')}>
            {value}
          </span>
          {unit && <span>{unit}</span>}
        </div>
        <div className="text-sm mt-1 min-h-5">{annotation}</div>
      </div>
    </Card>
  );
};

export type StatSkeletonProps = Pick<StatProps, 'label' | 'periodLabel' | 'periodKind'>;

export const StatSkeleton: FC<StatSkeletonProps> = (props) => (
  <Stat
    {...props}
    value={
      <span className="h-10 flex items-center">
        <Skeleton component="span" h={28} />
      </span>
    }
    annotation={
      <div className="h-5 flex items-center">
        <Skeleton h={16} />
      </div>
    }
  />
);
