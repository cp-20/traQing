import {
  IconPictureInPicture,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconRepeat,
  IconRepeatOff,
  IconVolume,
  IconVolumeOff,
} from '@tabler/icons-react';
import { type CSSProperties, type FC, type ReactNode, useEffect, useRef, useState } from 'react';
import type { FileMeta } from '@/hooks/useServerData';
import { useUsers } from '@/hooks/useUsers';
import { formatTime, rawUrl, traqUrl, waveformUrl } from './file';
import { canUsePictureInPicture, openPictureInPicture } from './pictureInPicture';
import './AudioPlayer.css';

// 本家と同じく、別の音声を再生したら前の音声を止める。
let playing: HTMLAudioElement | undefined;

const PlayerButton: FC<{ title: string; disabled: boolean; onClick: () => void; children: ReactNode }> = (props) => (
  <button type="button" aria-label={props.title} className="traq-audio-button" {...props} />
);

export const AudioPlayer: FC<{ meta: FileMeta }> = ({ meta }) => {
  const audio = useRef<HTMLAudioElement>(null);
  const closePinP = useRef<() => void>(undefined);
  const [isPlaying, setIsPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [loop, setLoop] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const [pinP, setPinP] = useState(false);
  const [pointer, setPointer] = useState<number>();
  const { getUserFromId } = useUsers();
  const [playable] = useState(() => document.createElement('audio').canPlayType(meta.mime) !== '');
  const disabled = !playable;
  const waveform = waveformUrl(meta);

  useEffect(() => {
    const element = audio.current;
    return () => {
      closePinP.current?.();
      element?.pause();
      if (playing === element) playing = undefined;
    };
  }, []);

  const toggle = async () => {
    const element = audio.current;
    if (!element) return;
    if (!element.paused) return element.pause();
    try {
      await element.play();
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotSupportedError') setUnsupported(true);
    }
  };
  const seek = (value: number) => {
    if (audio.current) audio.current.currentTime = value;
    setTime(value);
  };
  const changeVolume = (value: number) => {
    if (audio.current) audio.current.volume = value;
  };
  const startPinP = async () => {
    const element = audio.current;
    if (!element) return;
    setPinP(true);
    const icon = meta.uploaderId && getUserFromId(meta.uploaderId)?.iconFileId;
    try {
      closePinP.current = await openPictureInPicture(element, icon ? rawUrl(icon) : undefined, () => {
        closePinP.current = undefined;
        setPinP(false);
      });
      // 開くのを待つ間に画面を離れていたら閉じる。
      if (!element.isConnected) closePinP.current?.();
    } catch (error) {
      console.warn('Failed to open picture-in-picture', error);
    }
  };

  const slider = (
    <input
      type="range"
      aria-label="再生位置"
      aria-valuetext={formatTime(time)}
      min={0}
      max={duration || 1}
      step={0.1}
      value={time}
      disabled={disabled || duration === 0}
      onChange={(event) => seek(Number(event.target.value))}
    />
  );
  return (
    <div className="traq-audio">
      {/* biome-ignore lint/a11y/useMediaCaption: 投稿された音声に字幕はない */}
      <audio
        ref={audio}
        src={playable ? rawUrl(meta.id) : undefined}
        preload="metadata"
        loop={loop}
        onPlay={(event) => {
          if (playing !== event.currentTarget) playing?.pause();
          playing = event.currentTarget;
          setIsPlaying(true);
        }}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onDurationChange={(event) => {
          const next = event.currentTarget.duration;
          setDuration(Number.isFinite(next) ? next : 0);
        }}
        onVolumeChange={(event) => setVolume(event.currentTarget.volume)}
      />
      <div className="traq-audio-header">
        <PlayerButton title={isPlaying ? '一時停止する' : '再生する'} disabled={disabled} onClick={toggle}>
          {isPlaying ? <IconPlayerPauseFilled size={32} /> : <IconPlayerPlayFilled size={32} />}
        </PlayerButton>
        <a href={traqUrl(meta.id)} className="traq-audio-title" title={meta.name} dir="ltr">
          {meta.name}
        </a>
        <div className="traq-audio-tools">
          <span className="traq-audio-time">
            {formatTime(time)} / {formatTime(duration)}
          </span>
          <div className="traq-audio-volume">
            <input
              type="range"
              aria-label="音量"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              disabled={disabled}
              onChange={(event) => changeVolume(Number(event.target.value))}
            />
            <PlayerButton
              title={volume > 0 ? 'ミュートする' : 'ミュートを解除する'}
              disabled={disabled}
              onClick={() => changeVolume(volume > 0 ? 0 : 1)}
            >
              {volume > 0 ? <IconVolume size={20} /> : <IconVolumeOff size={20} />}
            </PlayerButton>
          </div>
          <PlayerButton
            title={loop ? 'ループ再生を無効にする' : 'ループ再生を有効にする'}
            disabled={disabled}
            onClick={() => setLoop(!loop)}
          >
            {loop ? <IconRepeat size={20} /> : <IconRepeatOff size={20} />}
          </PlayerButton>
          {canUsePictureInPicture() && (
            <PlayerButton title="ピクチャーインピクチャー表示" disabled={disabled || pinP} onClick={startPinP}>
              <IconPictureInPicture size={20} />
            </PlayerButton>
          )}
        </div>
      </div>
      {waveform ? (
        <div
          className="traq-audio-waveform"
          style={
            {
              '--waveform': `url("${waveform}")`,
              '--played': `${duration ? (time / duration) * 100 : 0}%`,
            } as CSSProperties
          }
          onPointerMove={(event) => setPointer(event.clientX - event.currentTarget.getBoundingClientRect().left)}
          onPointerLeave={() => setPointer(undefined)}
        >
          <div className="traq-audio-waveform-played">
            <div />
          </div>
          {pointer !== undefined && <span style={{ transform: `translateX(${pointer}px)` }} />}
          {slider}
        </div>
      ) : (
        <div className="traq-audio-slider">{slider}</div>
      )}
      {unsupported && <div className="traq-audio-error">対応していないファイル形式でした</div>}
    </div>
  );
};
