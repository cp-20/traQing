import type { Params, QueryName, RawParams } from '@/shared/queries';

export class InvalidParam extends Error {}

type Parse<T> = (value: string | undefined) => T;

const text: Parse<string> = (value) => {
  if (!value || value.length > 2000) throw new InvalidParam();
  return value;
};

const flag: Parse<boolean> = (value) => {
  if (value === undefined || value === '0' || value === 'false') return false;
  if (value === '1' || value === 'true') return true;
  throw new InvalidParam();
};

const integer =
  (min: number, max: number): Parse<number> =>
  (value) => {
    const number = Number(value);
    if (!value || !Number.isInteger(number) || number < min || number > max) throw new InvalidParam();
    return number;
  };

const uuidPattern = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;
export const isUuid = (value: string) => uuidPattern.test(value);
const uuid: Parse<string> = (value) => {
  if (!value || !isUuid(value)) throw new InvalidParam();
  return value;
};

const url: Parse<string> = (value) => {
  const parsed = URL.parse(text(value));
  if (!parsed || !/^https?:$/.test(parsed.protocol)) throw new InvalidParam();
  return text(value);
};

const date: Parse<string> = (value) => {
  const time = Date.parse(text(value));
  if (Number.isNaN(time)) throw new InvalidParam();
  return new Date(time).toISOString();
};

const oneOf =
  <const T extends string>(...choices: T[]): Parse<T> =>
  (value) => {
    if (!choices.includes(value as T)) throw new InvalidParam();
    return value as T;
  };

const optional =
  <T>(parse: Parse<T>): Parse<T | undefined> =>
  (value) =>
    value === undefined ? undefined : parse(value);

type Fields<T> = { [K in keyof Required<T>]: Parse<T[K & keyof T]> };

const filter = { period: text, bots: flag };
const name = optional(text);
const people = { giver: name, receiver: name };
const page = { limit: optional(integer(1, 100)), offset: optional(integer(0, 1_000_000)) };
const year = integer(1000, 9999);

export const rawFields = {
  userId: optional(uuid),
  messageUserId: optional(uuid),
  channelId: optional(uuid),
  stampId: optional(uuid),
  after: optional(date),
  before: optional(date),
  isBot: optional(flag),
  groupBy: optional(oneOf('month', 'day', 'hour', 'user', 'message', 'messageUser', 'channel', 'stamp')),
  orderBy: optional(oneOf('date', 'target', 'count')),
  order: optional(oneOf('asc', 'desc')),
  target: optional(oneOf('count', 'contentSum')),
  limit: optional(integer(1, 1_000_000)),
  offset: optional(integer(0, 1_000_000_000)),
} satisfies Fields<Omit<RawParams, 'kind'>>;

const fields: { [N in QueryName]: Fields<Params<N>> } = {
  me: {},
  overview: filter,
  activity: { ...filter, user: name, channel: name, stamp: name },
  ranking: {
    ...filter,
    ...people,
    ...page,
    user: name,
    channel: name,
    stamp: name,
    group: name,
    under: name,
    kind: oneOf('poster', 'channel', 'giver', 'receiver', 'stampChannel', 'stamp'),
    line: optional(flag),
    sort: optional(oneOf('count', 'rise', 'new')),
  },
  people: {
    ...filter,
    ...page,
    stamp: name,
    under: name,
    kind: oneOf('channel', 'stampChannel', 'stamp'),
    sort: optional(oneOf('count', 'rise', 'new')),
  },
  current: {
    ...page,
    under: name,
    kind: oneOf('members', 'groups', 'taggedUsers', 'tags', 'subscribers'),
  },
  map: {
    ...filter,
    under: name,
    kind: oneOf('channel', 'stampChannel', 'subscribers'),
  },
  crowd: { ...filter, under: name, kind: oneOf('poster', 'giver', 'receiver', 'groups', 'taggedUsers') },
  trend: filter,
  births: filter,
  posts: { ...filter, ...people, ...page, channel: name, stamp: name },
  user: { name: text },
  channel: { name: text },
  stamp: { name: text },
  group: { name: text },
  groups: { ...page, sort: oneOf('mine', 'new', 'size') },
  tags: { ...page, sort: oneOf('size', 'mine'), like: name },
  tagged: { name: text },
  lifetime: { user: name, channel: name, stamp: name },
  message: { id: uuid },
  link: { url },
  search: {
    q: text,
    type: optional(oneOf('user', 'channel', 'stamp', 'group', 'tag')),
    limit: optional(integer(1, 50)),
  },
  subscriptions: { ...filter, ...page, level: optional(integer(0, 2)) },
  recap: { user: text, year },
  recapComparison: { user: text, year },
  recapPosts: { user: text, year, stamp: name },
  raw: { kind: oneOf('messages', 'stamps'), ...rawFields },
  metrics: {
    period: oneOf('15m', '1h', '6h', '24h', '7d', 'all'),
    sort: oneOf('count', 'total', 'average', 'p99'),
    order: oneOf('asc', 'desc'),
    limit: integer(1, 500),
  },
};

export const isQueryName = (value: string): value is QueryName => Object.hasOwn(fields, value);

export const parseFields = <T>(spec: Fields<T>, search: URLSearchParams): T =>
  Object.fromEntries(
    Object.entries<Parse<unknown>>(spec).map(([key, parse]) => [key, parse(search.get(key) ?? undefined)]),
  ) as T;

export const parseParams = <N extends QueryName>(query: N, search: URLSearchParams): Params<N> =>
  parseFields(fields[query] as Fields<Params<N>>, search);
