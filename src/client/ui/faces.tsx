import { formatCount } from '@/shared/format';
import type { UserRef } from '@/shared/types';
import { Avatar } from './image';
import { Text } from './label';

// 狭いときに並べる顔の数。CSS (.row-people) で隠す数と揃える。
const narrow = 5;

type Props = { users: UserRef[]; size: number; total?: number };

// 顔を少しずつ重ねて並べる。先頭の人ほど手前に置き、並べきれなかった人数は、顔と同じ丸で最後に置く。
export const Faces = ({ users, size, total = 0 }: Props) => (
  <span class="faces">
    {users.map((user, index) => (
      <span
        key={user.id}
        title={user.displayName}
        // 次の人に重なる側にだけ、隙間を描く。
        data-over={index < users.length - 1 || undefined}
        style={{ zIndex: users.length - index }}
      >
        <Avatar user={user} size={size} />
      </span>
    ))}
    {[users.length, Math.min(narrow, users.length)].map(
      (shown, index) =>
        total > shown && (
          <span key={`+${index}`} class="face-more" data-narrow={index > 0 || undefined}>
            <Text>+{formatCount(total - shown)}</Text>
          </span>
        ),
    )}
  </span>
);
