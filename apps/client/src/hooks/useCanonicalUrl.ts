import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { canonicalPath } from '@/utils/canonicalPath';

// ページを開いたまま、URLを正式な表記に置き換える。nameが未取得または存在しない間は何もしない。
// チャンネルのように階層のある名前だけ、配列で渡す。
export const useCanonicalUrl = (name: string | string[] | undefined) => {
  const navigate = useNavigate();
  const { pathname, search, hash, state } = useLocation();
  const canonical = name === undefined ? pathname : canonicalPath(pathname, [name].flat());

  useEffect(() => {
    if (canonical === pathname) return;
    navigate({ pathname: canonical, search, hash }, { replace: true, state });
  }, [canonical, pathname, search, hash, state, navigate]);
};
