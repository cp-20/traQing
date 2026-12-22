import { useCallback } from 'react';
import { useGroupsData } from '@/hooks/useServerData';
import { indexByIdAndName } from '@/utils/indexByIdAndName';

export const useGroups = () => {
  const { data: groups } = useGroupsData();
  const index = groups && indexByIdAndName(groups);
  const getGroup = useCallback((id: string) => index?.byId.get(id), [index]);
  return { groups, getGroup };
};
