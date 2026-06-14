import {
  type DatabaseLoggerOptions,
  deleteChannelPins,
  deleteChannelSubscriptions,
  deleteTags,
  deleteUserGroupRelations,
  getChannelPins,
  getChannelSubscriptions,
  getLogger,
  getTags,
  getUserGroupRelations,
  insertChannelPins,
  insertChannelSubscriptions,
  insertTags,
  insertUserGroupRelations,
} from '@traq-ing/database';
import { sleep } from 'bun';
import { api } from '@/traQ/api';

const getDiff = <T>(before: T[], after: T[], comp: (a: T, b: T) => boolean) => {
  const added = after.filter((a) => !before.some((b) => comp(a, b)));
  const deleted = before.filter((b) => !after.some((a) => comp(a, b)));
  return { added, deleted };
};

const chunkArray = <T>(array: T[], size = 1000) => {
  const chunks = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
};

export const updateStatistics = async (options: DatabaseLoggerOptions = {}) => {
  const logger = getLogger(options);
  // users
  const userRes = await api.users.getUsers({ 'include-suspended': true });
  if (!userRes.ok) throw new Error('Failed to fetch users');
  const users = userRes.data;
  logger.info(`fetched ${users.length} users`);

  // groups
  const groupRes = await api.groups.getUserGroups();
  if (!groupRes.ok) throw new Error('Failed to fetch groups');
  const groups = groupRes.data;
  const insertedUserGroupRelations = await getUserGroupRelations();
  logger.info(`fetched ${groups.length} groups`);

  const newUserGroupRelations = groups.flatMap((group) =>
    group.members.map((user) => ({
      userId: user.id,
      groupId: group.id,
      isAdmin: group.admins.includes(user.id),
    })),
  );
  const userGroupRelationsDiff = getDiff(
    insertedUserGroupRelations,
    newUserGroupRelations,
    (a, b) => a.userId === b.userId && a.groupId === b.groupId,
  );
  if (userGroupRelationsDiff.added.length > 0) await insertUserGroupRelations(userGroupRelationsDiff.added);
  if (userGroupRelationsDiff.deleted.length > 0) await deleteUserGroupRelations(userGroupRelationsDiff.deleted);

  // tags
  const newTags = [];
  for (const user of users) {
    const res = await api.users.getUser(user.id);
    if (!res.ok) throw new Error('Failed to fetch user');
    const userData = res.data;
    newTags.push(
      ...userData.tags.map((tag) => ({
        userId: user.id,
        name: tag.tag,
      })),
    );
    await sleep(100);
  }
  logger.info(`fetched ${newTags.length} tags`);
  const insertedTags = await getTags();
  const tagsDiff = getDiff(insertedTags, newTags, (a, b) => a.userId === b.userId && a.name === b.name);
  if (tagsDiff.added.length > 0) await insertTags(tagsDiff.added);
  if (tagsDiff.deleted.length > 0) await deleteTags(tagsDiff.deleted);

  // channels
  const channelRes = await api.channels.getChannels();
  if (!channelRes.ok) throw new Error('Failed to fetch channels');
  const channels = channelRes.data.public;
  logger.info(`fetched ${channels.length} channels`);

  // channel subscriptions
  const newChannelSubscriptions = [];
  for (const channel of channels) {
    try {
      const res = await api.channels.getChannelSubscribers(channel.id);
      if (!res.ok) throw new Error('Failed to fetch channel subscriptions');
      const subscriptions = res.data;
      newChannelSubscriptions.push(
        ...subscriptions.map((subscription) => ({
          userId: subscription,
          channelId: channel.id,
        })),
      );
    } catch (err) {
      // 403エラーの場合はスキップ
      logger.info(`failed to fetch channel subscriptions for channel ${channel.id}: ${String(err)}`);
    }
    await sleep(100);
  }
  const insertedChannelSubscriptions = await getChannelSubscriptions();
  const channelSubscriptionsDiff = getDiff(
    insertedChannelSubscriptions,
    newChannelSubscriptions,
    (a, b) => a.userId === b.userId && a.channelId === b.channelId,
  );
  // 一度に大量のデータを挿入するとエラーが発生するため、1000件ずつ挿入する
  for (const chunk of chunkArray(channelSubscriptionsDiff.added)) {
    await insertChannelSubscriptions(chunk);
  }
  if (channelSubscriptionsDiff.deleted.length > 0) await deleteChannelSubscriptions(channelSubscriptionsDiff.deleted);

  // channel pins
  const newChannelPins = [];
  for (const channel of channels) {
    const res = await api.channels.getChannelPins(channel.id);
    if (!res.ok) throw new Error('Failed to fetch channel pins');
    const pins = res.data;
    newChannelPins.push(
      ...pins.map((pin) => ({
        channelId: channel.id,
        messageId: pin.message.id,
      })),
    );
    await sleep(100);
  }
  const insertedChannelPins = await getChannelPins();
  const channelPinsDiff = getDiff(
    insertedChannelPins,
    newChannelPins,
    (a, b) => a.channelId === b.channelId && a.messageId === b.messageId,
  );
  for (const chunk of chunkArray(channelPinsDiff.added)) {
    await insertChannelPins(chunk);
  }
  if (channelPinsDiff.deleted.length > 0) await deleteChannelPins(channelPinsDiff.deleted);
};
