import { Text } from '../ui/label';
import { useHref, useTitle } from '../lib/app-context';
import { Icon } from '../ui/icon';

type Props = { title?: string };

export const NotFound = ({ title = 'ページが見つかりません' }: Props) => {
  const href = useHref();
  useTitle(title, 404);
  return (
    <div class="blank">
      <h1>{title}</h1>
      <a class="button" href={href('/')}>
        <Icon name="dashboard" />
        <Text>ダッシュボード</Text>
      </a>
    </div>
  );
};

export default () => <NotFound />;
