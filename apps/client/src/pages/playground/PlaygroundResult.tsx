import { Skeleton } from '@mantine/core';
import clsx from 'clsx';
import type { FC, ReactNode } from 'react';
import { Link } from 'react-router';
import { ChannelIcon } from '@/components/icons/ChannelIcon';
import { MessageProvider } from '@/components/messages/MessageProvider';
import { DeferredMessage } from '@/components/messages/TraqMessage';
import { StampImage } from '@/components/StampImage';
import { UserAvatar } from '@/components/UserAvatar';
import { useChannels } from '@/hooks/useChannels';
import { useMessageStamps } from '@/hooks/useMessageStamps';
import { useUsers } from '@/hooks/useUsers';

type RowType = Partial<{
  channel: string;
  user: string;
  messageUser: string;
  message: string;
  stamp: string;
  month: string;
  day: string;
  hour: string;
  count: number;
}>;

type ColumnType = keyof RowType;

const rows: { [K in ColumnType]: string } = {
  channel: 'チャンネル',
  user: 'ユーザー',
  messageUser: '投稿ユーザー',
  message: 'メッセージ',
  stamp: 'スタンプ',
  month: '月',
  day: '日',
  hour: '時',
  count: '件数',
};

const numberColumns: ColumnType[] = ['count'];

type Props<Row extends RowType> = {
  result: Row[];
};

export const PlaygroundResult = <Row extends RowType>({ result }: Props<Row>) => {
  if (result.length === 0) {
    return <div>データがありません</div>;
  }

  const table = (
    <div className="traqing-table-wrap">
      <table className="traqing-table border-collapse w-full table-fixed">
        <thead>
          <tr>
            {Object.entries(rows)
              .filter(([key]) => result[0][key as ColumnType] !== undefined)
              .map(([key, value]) => (
                <th key={key} scope="col" className={clsx('px-4 py-2 text-left', key === 'count' && 'w-20 text-right')}>
                  {value}
                </th>
              ))}
          </tr>
        </thead>
        <tbody>
          {result.map((row, i) => (
            <tr key={i}>
              {Object.entries(rows)
                .filter(([key]) => row[key as ColumnType] !== undefined)
                .map(([key]) => (
                  <td
                    key={key}
                    className={clsx(
                      'px-4 py-2',
                      numberColumns.includes(key as ColumnType) && 'text-right',
                      key === 'count' && 'w-20',
                    )}
                  >
                    {/* biome-ignore lint/style/noNonNullAssertion: Object.entries */}
                    {convertColumn(key as ColumnType, row[key as ColumnType]!)}
                  </td>
                ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return result[0].message ? <MessageProvider>{table}</MessageProvider> : table;
};

const ChannelName: FC<{ channelId: string }> = ({ channelId }) => {
  const { getChannelName } = useChannels();
  const channel = getChannelName(channelId);
  if (channel === undefined) {
    return (
      <div className="flex gap-2 items-center">
        <ChannelIcon className="size-6" />
        <Skeleton w="10rem" h="1.2rem" />
      </div>
    );
  }
  return (
    <Link to={`/channels/${channel}`} className="traqing-link flex group">
      <ChannelIcon className="size-6" />
      <span className="font-medium">{channel}</span>
    </Link>
  );
};

const UserName: FC<{ userId: string }> = ({ userId }) => {
  const { getUserFromId } = useUsers();
  const user = getUserFromId(userId);
  if (user === undefined) {
    return (
      <div className="flex gap-2 items-center">
        <Skeleton w="1.5rem" h="1.5rem" circle />
        <Skeleton w="10rem" h="1.2rem" />
      </div>
    );
  }
  return (
    <Link to={`/users/${encodeURIComponent(user.name)}`} className="traqing-link flex gap-2 items-center group">
      <UserAvatar user={user} className="size-6" />
      <div className="flex flex-col">
        <span className="text-sm font-medium">{user.displayName}</span>
        <span className="text-xs text-gray-400 -my-1">@{user.name}</span>
      </div>
    </Link>
  );
};

const StampName: FC<{ stampId: string }> = ({ stampId }) => {
  const { getStamp } = useMessageStamps();
  const stamp = getStamp(stampId);
  if (stamp === undefined) {
    return (
      <div className="flex gap-2 items-center">
        <Skeleton w="1.5rem" h="1.5rem" />
        <Skeleton w="10rem" h="1.2rem" />
      </div>
    );
  }
  return (
    <Link to={`/stamps/${stamp.name}`} className="traqing-link flex gap-2 items-center group">
      <StampImage stampId={stampId} className="size-6" />
      <span>{stamp.name}</span>
    </Link>
  );
};

const convertColumn = (column: ColumnType, value: string | number): ReactNode => {
  if (column === 'channel') {
    return <ChannelName channelId={value as string} />;
  }
  if (column === 'user' || column === 'messageUser') {
    return <UserName userId={value as string} />;
  }
  if (column === 'stamp') {
    return <StampName stampId={value as string} />;
  }
  if (column === 'message') {
    return <DeferredMessage key={value} messageId={value as string} />;
  }

  return value;
};
