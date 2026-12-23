import { expect, test } from 'bun:test';
import { createWorld } from '../support/world';
import { now, prepare } from './setup';

const { env } = await prepare('serve', createWorld({ now, size: 300, days: 60 }));
const { syncMessages } = await import('@/server/sync/messages');
const { readState } = await import('@/server/db/rollup');

// 起動し、画面を出せるようになったら止める。
const boot = async () => {
  await using child = Bun.spawn(['bun', 'src/server/main.ts', 'serve'], {
    env: { ...process.env, ...env, SYNC_INTERVAL_MINUTES: '0', PORT: '0' },
    stdout: 'pipe',
    stderr: 'inherit',
  });
  let output = '';
  for await (const chunk of child.stdout.pipeThrough(new TextDecoderStream())) {
    output += chunk;
    if (output.includes('準備ができました')) break;
  }
  child.kill('SIGTERM');
  await child.exited;
  return output;
};

test('集計は最初の起動でだけ作り、次からは前のものを使う', async () => {
  // 作り直している間は画面を出せない。本番の全期間では数分かかる。
  await syncMessages({ before: now + 1 });
  expect(await readState()).toBeUndefined();
  expect(await boot()).toContain('集計を作ります');
  const state = await readState();
  expect(state).toBeDefined();
  expect(await boot()).not.toContain('集計を作ります');
  expect(await readState()).toEqual(state);
});
