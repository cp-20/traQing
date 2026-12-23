import { Text } from './label';
import type { ComponentChildren } from 'preact';
import { useHref } from '../lib/app-context';
import { Deferred } from './deferred';
import { Icon, type IconName } from './icon';

type HeadingProps = {
  title: string;
  icon?: IconName;
  // もっと詳しく見られる画面。
  path?: string;
};

export const Heading = ({ title, icon, path }: HeadingProps) => {
  const href = useHref();
  const text = (
    <>
      {icon && <Icon name={icon} />}
      <Text>{title}</Text>
    </>
  );
  return (
    <h2 class="heading">
      {path === undefined ? (
        text
      ) : (
        <a href={href(path)}>
          {text}
          <Icon name="right" size={16} />
        </a>
      )}
    </h2>
  );
};

type Props = HeadingProps & {
  // 見出しの右に置く補足や操作。
  action?: ComponentChildren;
  class?: string;
  children: ComponentChildren;
};

export const Panel = ({ action, class: className = '', children, ...heading }: Props) => (
  <Deferred as="section" class={`panel ${className}`}>
    <header class="panel-header">
      <Heading {...heading} />
      {action}
    </header>
    {children}
  </Deferred>
);
