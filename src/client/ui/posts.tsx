import type { PostsView } from '@/shared/types';
import { Post, PostSkeleton } from '../message/message';
import { columnsOf } from '../message/columns';
import type { Query } from '../lib/query';
import { Deferred } from './deferred';
import { Empty, Load } from './load';

export const PostList = ({ posts }: { posts: PostsView }) => {
  const columns = columnsOf(posts.rows.map(({ message }) => message));
  return (
    <ol class="posts">
      {posts.rows.map(({ rank, count, message }, index) => (
        <li key={message.id} data-column={columns[index]}>
          <Deferred>
            <Post message={message} rank={rank} count={count} stamp={posts.stamp ?? undefined} />
          </Deferred>
        </li>
      ))}
    </ol>
  );
};

export const PostsSkeleton = ({ count }: { count: number }) => (
  <ol class="posts" aria-hidden="true">
    {Array.from({ length: count }, (_, index) => (
      <li key={index} data-column={index % 2 === 0 ? 'left' : 'right'}>
        <PostSkeleton />
      </li>
    ))}
  </ol>
);

type Props = { query: Query<PostsView>; count: number };

export const Posts = ({ query, count }: Props) => (
  <Load query={query} skeleton={<PostsSkeleton count={count} />}>
    {(posts) => (posts.rows.length === 0 ? <Empty /> : <PostList posts={posts} />)}
  </Load>
);
