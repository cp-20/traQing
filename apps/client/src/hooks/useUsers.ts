import { useCallback } from 'react';
import { useUsersData } from '@/hooks/useServerData';
import { indexByIdAndName } from '@/utils/indexByIdAndName';

export const useUsers = (enabled = true) => {
  const { data: users } = useUsersData(enabled);
  const index = users && indexByIdAndName(users);
  const getUserFromId = useCallback((id: string) => index?.byId.get(id), [index]);
  const getUserFromName = useCallback((name: string) => index?.byName.get(name), [index]);
  const getUsername = useCallback((id: string) => index?.byId.get(id)?.name ?? '', [index]);
  const getUserId = useCallback((name: string) => index?.byName.get(name)?.id, [index]);
  return { users, getUsername, getUserId, getUserFromId, getUserFromName };
};
