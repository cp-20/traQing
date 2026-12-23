import type { ComponentChildren } from 'preact';

// アイコンの隣や、ボタンの中に置く文字。フォントが上下に持つ余白を除き、見えている部分の中央で揃える。
export const Text = ({ children }: { children: ComponentChildren }) => <span class="text">{children}</span>;

// 狭い画面では、アイコンや並びで分かる後ろの部分を省く。shortは残す部分で、「つけたスタンプ」なら「つけた」。
export const Label = ({ text, short }: { text: string; short?: string }) => (
  <Text>
    {short ?? text}
    {short && <span class="wide-only">{text.slice(short.length)}</span>}
  </Text>
);
