import { expect, test } from 'bun:test';
import { createWorld } from '../support/world';

test('テスト用のデータは、作った時刻が違っても、日付のほかは同じになる', () => {
  // 時刻で中身が変わると、一覧の並びが時間帯で変わり、同じコードのテストが通ったり落ちたりする。
  const contents = [0, 5, 11, 17, 23].map((hour) => {
    const now = Date.UTC(2026, 11, 20, hour, 30);
    const { messages } = createWorld({ now, size: 400 });
    expect(messages.every(({ createdAt }) => Date.parse(createdAt) < now)).toBe(true);
    return messages
      .map(({ userId, channelId, stamps }) => [userId, channelId, ...stamps.map(({ stampId }) => stampId)].join())
      .toSorted();
  });
  for (const content of contents) expect(content).toEqual(contents[0] ?? []);
});
