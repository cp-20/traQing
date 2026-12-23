import type { EmbedView, FileView, MessageView } from '@/shared/types';

// カードの枠・見出し・スタンプの列。
const frame = 146;
// カードの間と、中身の間。
const between = 24;
const gap = 12;
const line = 24;
// 中身の幅と、1行に収まる全角の文字数。
const width = 460;
const letters = 28;

// 文章の高さの上限 (message.css)。
const textHeight = { alone: 384, withMedia: 216 };

// 1つの投稿に並べる画像と動画の数。
export const shownMedia = 3;

// 縦横比が分からない画像は4:3の枠に収める。
export const ratioOf = ({ thumbnail, vector }: FileView) => {
  const size = thumbnail ?? vector;
  return size?.width && size.height ? size.width / size.height : 4 / 3;
};

// 画像や動画を、縮めずに出すときの大きさ。
// サムネイルは360×480に収まる大きさで作られる。どちらにも届かないものは、元の画像も同じ大きさなので引き伸ばさない。
export const sizeOfMedia = (file: FileView) => {
  const { thumbnail } = file;
  const small = thumbnail?.height && thumbnail.width < 360 && thumbnail.height < 480;
  const height = Math.min(360, small ? thumbnail.height : Infinity);
  return { width: height * ratioOf(file), height };
};

const stack = (heights: number[]) => {
  const shown = heights.filter((height) => height > 0);
  return shown.reduce((total, height) => total + height, Math.max(0, shown.length - 1) * gap);
};

const linesOf = (html: string) => {
  const blocks = html
    .replaceAll('\n', '')
    .replace(/<i class="emoji.*?<\/i>/g, '■■')
    // コードの改行と表の行は、折り返しとは別に1行になる。
    .split(/<\/(?:p|li|h\d|blockquote|tr|pre)>/)
    .map((block) => block.split(/<br[^>]*>/).map((part) => part.replace(/<[^>]+>/g, '').trim()))
    .filter((texts) => texts.some(Boolean));
  // 段落の間は、1行の3分の2ほど空く。
  return blocks.reduce(
    (total, texts) => total + texts.reduce((sum, text) => sum + Math.max(1, Math.ceil(text.length / letters)), 0.7),
    -0.7,
  );
};

const markdown = (html: string) => (html ? linesOf(html) * line : 0);

const isMedia = ({ type }: FileView) => type === 'image' || type === 'video';

const files = (list: FileView[]) => {
  const media = list.filter(isMedia).slice(0, shownMedia);
  if (media.length === 0) return stack(list.map(({ type }) => (type === 'audio' ? 132 : 64)));
  const sizes = media.map(sizeOfMedia);
  // 横に並べて入りきらなければ、同じ比率で縮める。
  const scale = Math.min(1, width / sizes.reduce((total, size) => total + size.width, 0));
  return scale * Math.max(...sizes.map(({ height }) => height));
};

const embed = ({ type, og, pending }: EmbedView) => {
  if (type === 'post') return 160;
  if (og?.type.startsWith('video')) return 340;
  // 取得できなかったリンクは、カードを出さない。
  return og || pending ? 150 : 0;
};

const quote = ({ html, files: list, quotes }: MessageView): number =>
  2 * line + stack([markdown(html), list.some(isMedia) ? 96 : list.length * 32, quoteList(quotes)]);

const quoteList = (quotes: MessageView['quotes']) =>
  stack(quotes.map((item) => (item.state === 'loaded' ? quote(item.message) : 32)));

export const heightOf = (message: MessageView) => {
  const media = message.files.some(isMedia);
  const text = stack([markdown(message.html), quoteList(message.quotes)]);
  return (
    frame +
    stack([
      Math.min(text, media ? textHeight.withMedia : textHeight.alone),
      files(message.files),
      media ? 0 : stack(message.embeds.slice(0, 1).map(embed)),
    ])
  );
};

export type Column = 'left' | 'right';

// 順位の順に、その時点で低いほうの列の下へ置く。
// 描いてから測ると並びが動くので、届いた内容から高さを見積もる。外れても、列の下端が揃わなくなるだけで済む。
export const columnsOf = (messages: MessageView[]): Column[] => {
  const bottom = { left: 0, right: 0 };
  return messages.map((message) => {
    const column = bottom.left <= bottom.right ? 'left' : 'right';
    bottom[column] += heightOf(message) + between;
    return column;
  });
};
