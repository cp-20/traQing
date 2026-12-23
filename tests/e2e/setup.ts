import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';

// サーバーを起動し、準備ができたという出力を待つ。
// 接続を試して待つPlaywrightのwebServerは、待ち受けのないポートへの接続が返ってこない環境 (WSLなど) で止まる。
export default async () => {
  const server = spawn('bun', ['tests/e2e/serve.ts'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const lines: string[] = [];
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`サーバーが起動しませんでした\n${lines.join('\n')}`)), 60_000);
    createInterface(server.stdout).on('line', (line) => {
      lines.push(line);
      if (!line.includes('準備ができました')) return;
      clearTimeout(timer);
      resolve();
    });
    server.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`サーバーが ${code} で終了しました\n${lines.join('\n')}`));
    });
  });
  return async () => {
    server.kill('SIGTERM');
    await once(server, 'exit');
  };
};
