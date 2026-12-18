import { Loader } from '@mantine/core';

export const PageLoader = () => (
  <div role="status" className="traqing-loading-host grid place-content-center">
    <span className="sr-only">読み込み中</span>
    <Loader type="bars" size="xl" />
  </div>
);
