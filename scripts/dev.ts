import { main } from '../src/server/main';
import { buildClient } from './client';

// 画面のコードもサーバーが読み込むため、どのファイルを変えてもここから始め直し、両方が新しくなる。
await buildClient({ production: false });
await main(['serve']);
