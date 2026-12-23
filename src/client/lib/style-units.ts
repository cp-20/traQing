import { options } from 'preact';

type Style = Record<string, string | number | null | undefined>;

// 単位のない数値を取るプロパティ。preact/compatと同じ。
const unitless =
  /^(-|f[lo].*[^se]$|g.{5,}[^ps]$|z|o[pr]|(W.{5})?[lL]i.*(t|mp)$|an|(bo|s).{4}Im|sca|m.{6}[ds]|ta|c.*[st]$|wido|ini|asp|fill|st)/;

export const withUnits = (style: Style): Style =>
  Object.fromEntries(
    Object.entries(style).map(([name, value]) => [
      name,
      typeof value === 'number' && !unitless.test(name) ? `${value}px` : value,
    ]),
  );

// サーバーでの描画は数値の長さにpxを補うが、ブラウザで動くPreact 11の本体は補わず、指定が捨てられる。
// 引き継いだ直後は正しく見え、描き直したときだけ崩れるので、ブラウザでも同じように補う。
export const installStyleUnits = () => {
  const previous = options.vnode;
  options.vnode = (vnode) => {
    const props = vnode.props as { style?: unknown };
    if (typeof vnode.type === 'string' && props.style && typeof props.style === 'object') {
      props.style = withUnits(props.style as Style);
    }
    previous?.(vnode);
  };
};
