import { useCallback } from 'react';
import { useMessageStampsData } from '@/hooks/useServerData';
import { indexByIdAndName } from '@/utils/indexByIdAndName';

export const useMessageStamps = () => {
  const { data: stamps } = useMessageStampsData();
  const index = stamps && indexByIdAndName(stamps);
  const getStampId = useCallback((name: string) => index?.byName.get(name)?.id, [index]);
  const getStamp = useCallback((id: string) => index?.byId.get(id), [index]);
  return { stamps, getStampId, getStamp };
};
