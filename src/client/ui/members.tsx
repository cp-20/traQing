import type { UserRef } from '@/shared/types';
import { useHref } from '../lib/app-context';
import { userPath } from '../lib/paths';
import { Icon } from './icon';
import { Avatar } from './image';

export const Members = ({ members, admins = [] }: { members: UserRef[]; admins?: string[] }) => {
  const href = useHref();
  return (
    <ul class="members">
      {members.map((member) => (
        <li key={member.id}>
          <a href={href(userPath(member.name))}>
            <Avatar user={member} size={32} />
            <span class="target-text">
              <bdi>{member.displayName}</bdi>
              <small>@{member.name}</small>
            </span>
            {admins.includes(member.id) && (
              <span class="admin" title="管理者">
                <Icon name="shield" size={16} />
                <span class="sr-only">管理者</span>
              </span>
            )}
          </a>
        </li>
      ))}
    </ul>
  );
};

export const MembersSkeleton = ({ count }: { count: number }) => (
  <ul class="members">
    {Array.from({ length: count }, (_, index) => (
      <li key={index}>
        <span class="member-blank">
          <span class="bone avatar" style={{ width: 32, height: 32 }} />
          <span class="bone" style={{ width: `${56 - ((index * 13) % 25)}%`, height: 14 }} />
        </span>
      </li>
    ))}
  </ul>
);
