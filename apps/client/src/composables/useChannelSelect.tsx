import { Popover, ScrollArea, TextInput, type TextInputProps } from '@mantine/core';
import { type FC, useEffect, useMemo, useState } from 'react';
import { ChannelIcon } from '@/components/icons/ChannelIcon';
import { useChannels } from '@/hooks/useChannels';
import { searchChannels } from '@/lib/search';

type Props = {
  reducer: ReturnType<typeof useChannelSelect>;
  textInputProps?: TextInputProps;
};

export const useChannelSelect = () => {
  const [channelId, setChannelId] = useState<string | null>(null);

  return {
    channelId,
    state: { channelId },
    actions: { setChannelId },
  };
};

export const ChannelSelect: FC<Props> = ({ reducer, textInputProps }) => {
  const { setChannelId } = reducer.actions;
  const [keyword, setKeyword] = useState<string>('');
  const [opened, setOpened] = useState(false);
  const { channels, getChannelName, getChannelId } = useChannels(opened || reducer.state.channelId !== null);

  const filteredChannels = useMemo(
    () => (opened && channels ? searchChannels(channels, keyword) : undefined),
    [opened, channels, keyword],
  );
  useEffect(() => {
    if (!opened) setKeyword(reducer.state.channelId ? (getChannelName(reducer.state.channelId) ?? '') : '');
  }, [opened, reducer.state.channelId, getChannelName]);

  return (
    <div>
      <Popover width="target" position="bottom" shadow="sm" opened={opened} onChange={setOpened}>
        <Popover.Target>
          <TextInput
            placeholder="チャンネル名を入力"
            value={keyword}
            onFocus={() => setOpened(true)}
            leftSection={<ChannelIcon />}
            onBlur={(e) => {
              if (e.relatedTarget?.classList.contains('channel-select-button')) return;
              setOpened(false);
              const id = getChannelId(e.target.value);
              if (id) setChannelId(id);
              if (e.target.value === '') setChannelId(null);
            }}
            onChange={(e) => {
              setKeyword(e.target.value);
            }}
            {...textInputProps}
          />
        </Popover.Target>
        <Popover.Dropdown>
          <ScrollArea.Autosize type="scroll" mah={320} className="-my-3 -mx-4">
            {!channels && (
              <div role="status" className="px-4 py-1">
                読み込み中…
              </div>
            )}
            {filteredChannels?.length === 0 && (
              <div className="text-gray-400 px-4 py-1">チャンネルが見つかりません</div>
            )}
            <div className="flex flex-col gap-2 w-full">
              {filteredChannels?.slice(0, 100).map((c) => (
                <button
                  type="button"
                  title={getChannelName(c.id)}
                  key={c.id}
                  onClick={() => {
                    setKeyword(getChannelName(c.id) ?? '');
                    setChannelId(c.id);
                    setOpened(false);
                  }}
                  className="traqing-combobox-option channel-select-button flex items-center gap-2 px-4 py-1"
                >
                  <ChannelIcon className="shrink-0" />
                  <div className="flex flex-col items-start">
                    <span className="text-sm text-nowrap">{getChannelName(c.id)}</span>
                  </div>
                </button>
              ))}
            </div>
          </ScrollArea.Autosize>
        </Popover.Dropdown>
      </Popover>
    </div>
  );
};
