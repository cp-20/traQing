import { $ } from 'bun';
import { nextVersion } from './next-version';

// 次に公開するバージョンを `next=1.2.3` の形で出力する。公開するものが変わっていなければ、空にする。
// package.jsonのバージョンを上げればその値を使い、そうでなければ最新のタグのパッチを1つ上げる。
const shipped =
  'src public migrations scripts package.json bun.lock bunfig.toml tsconfig.json Dockerfile .dockerignore';

const { version } = await Bun.file('package.json').json();
const tags = (await $`git tag --merged HEAD`.text()).split('\n');
const { next, latest } = nextVersion(version, tags);
const changed =
  !latest || (await $`git diff --quiet ${latest} HEAD -- ${shipped.split(' ')}`.nothrow().quiet()).exitCode !== 0;
console.log(`next=${changed ? next : ''}`);
