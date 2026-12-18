import { useCallback } from 'react';
import { useGroupsData } from '@/hooks/useServerData';
import { indexByIdAndName } from '@/utils/indexByIdAndName';

export const useGroups = () => {
  const { data: groups } = useGroupsData();
  const index = groups && indexByIdAndName(groups);
  const getGroup = useCallback((id: string) => index?.byId.get(id), [index]);
  const getGroupId = useCallback((name: string) => index?.byName.get(name)?.id, [index]);
  return { groups, getGroup, getGroupId };
};
