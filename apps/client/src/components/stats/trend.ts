import { IconArrowDownRight, IconArrowRight, IconArrowUpRight } from '@tabler/icons-react';

export const getTrendStyle = (diff: number) => {
  if (diff > 0) return { color: 'green', Icon: IconArrowUpRight };
  if (diff < 0) return { color: 'red', Icon: IconArrowDownRight };
  return { color: 'gray', Icon: IconArrowRight };
};
