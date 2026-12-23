import type { RankingRow, StampRef } from '@/shared/types';
import { Stamp } from './image';
import { SearchBox } from './search';

type Props = {
  // よく使われているもの。届くまでは、countの数だけ場所を取る。
  stamps?: RankingRow[];
  count: number;
  selected?: StampRef;
  onSelect: (stamp: StampRef | undefined) => void;
};

// スタンプを押して、そのスタンプの多い順に並べ替える。もう一度押すと戻る。
export const StampFilter = ({ stamps, count, selected, onSelect }: Props) => {
  const refs = stamps?.flatMap(({ target }) => (target.type === 'stamp' && target.ref ? [target.ref] : []));
  const listed = selected && refs && !refs.some(({ name }) => name === selected.name) ? [selected, ...refs] : refs;
  return (
    <div class="stamp-filter">
      <div class="stamp-choices" role="group" aria-label="スタンプ">
        {listed
          ? listed.map((ref) => {
              const pressed = ref.name === selected?.name;
              return (
                <button
                  key={ref.name}
                  type="button"
                  class="stamp-choice"
                  title={`:${ref.name}:`}
                  aria-pressed={pressed}
                  onClick={() => onSelect(pressed ? undefined : ref)}
                >
                  <Stamp stamp={ref} size={28} />
                </button>
              );
            })
          : Array.from({ length: count }, (_, index) => <span key={index} class="stamp-choice" />)}
      </div>
      <SearchBox type="stamp" onSelect={(hit) => hit.type === 'stamp' && onSelect(hit.ref)} />
    </div>
  );
};
