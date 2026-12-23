import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { formatSeconds } from '@/shared/format';
import type { FileView } from '@/shared/types';
import { useApp } from '../lib/app-context';
import { Icon } from '../ui/icon';
import { rawUrl } from './files';
import { canUsePictureInPicture, openPictureInPicture } from './picture-in-picture';

// 本家と同じく、別の音声を再生したら前の音声を止める。
let playing: HTMLAudioElement | undefined;

const waveformUrl = ({ id, waveform }: FileView) => {
  if (!waveform) return undefined;
  const { width, height } = waveform;
  // WebKitでも、マスクにしたSVGを再生欄の幅に合わせて伸縮させる。
  const view = width && height ? `#svgView(viewBox(0,0,${width},${height});preserveAspectRatio(none))` : '';
  return `${rawUrl(id)}/thumbnail?type=waveform${view}`;
};

type ButtonProps = {
  title: string;
  disabled?: boolean;
  // 使えないときも、場所だけは空けておく。後から現れると、並びが折り返して下がずれる。
  absent?: boolean;
  onClick: () => void;
  children: ComponentChildren;
};

const PlayerButton = ({ title, disabled, absent, onClick, children }: ButtonProps) => (
  <button
    type="button"
    class="audio-button"
    title={title}
    aria-label={title}
    disabled={disabled}
    data-absent={absent || undefined}
    onClick={onClick}
  >
    {children}
  </button>
);

export const AudioPlayer = ({ file }: { file: FileView }) => {
  const { traqOrigin } = useApp();
  const audio = useRef<HTMLAudioElement>(null);
  const closePinP = useRef<(() => void) | undefined>(undefined);
  const [isPlaying, setIsPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [loop, setLoop] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const [pinP, setPinP] = useState(false);
  const [canPinP, setCanPinP] = useState(false);
  const [pointer, setPointer] = useState<number>();
  const waveform = waveformUrl(file);

  const readDuration = (element: HTMLAudioElement) =>
    setDuration(Number.isFinite(element.duration) ? element.duration : 0);
  useEffect(() => {
    setCanPinP(canUsePictureInPicture());
    const element = audio.current;
    // 長さは画面が出てから調べる。HTMLに書くと、音声を読み終えるまで画面の読み込みが終わらない。
    if (element) element.preload = 'metadata';
    return () => {
      closePinP.current?.();
      element?.pause();
      if (playing === element) playing = undefined;
    };
  }, []);

  const toggle = async () => {
    const element = audio.current;
    if (!element) return;
    if (!element.paused) {
      element.pause();
      return;
    }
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
    const icon = file.uploaderIcon ? rawUrl(file.uploaderIcon) : undefined;
    try {
      closePinP.current = await openPictureInPicture(element, icon, () => {
        closePinP.current = undefined;
        setPinP(false);
      });
      // 開くのを待つ間に画面を離れていたら閉じる。
      if (!element.isConnected) closePinP.current?.();
    } catch (error) {
      console.warn('ピクチャーインピクチャーを開けませんでした', error);
    }
  };

  const slider = (
    <input
      type="range"
      aria-label="再生位置"
      aria-valuetext={formatSeconds(time)}
      min={0}
      max={duration || 1}
      step={0.1}
      value={time}
      disabled={duration === 0}
      onInput={(event) => seek(Number(event.currentTarget.value))}
    />
  );
  return (
    <div class="audio">
      <audio
        ref={audio}
        src={rawUrl(file.id)}
        preload="none"
        loop={loop}
        onPlay={(event) => {
          if (playing !== event.currentTarget) playing?.pause();
          playing = event.currentTarget;
          setIsPlaying(true);
        }}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onDurationChange={(event) => readDuration(event.currentTarget)}
        onVolumeChange={(event) => setVolume(event.currentTarget.volume)}
      />
      <div class="audio-header">
        <PlayerButton title={isPlaying ? '一時停止する' : '再生する'} onClick={toggle}>
          <Icon name={isPlaying ? 'pause' : 'play'} size={32} />
        </PlayerButton>
        <a href={`${traqOrigin}/files/${file.id}`} class="audio-title" title={file.name} dir="ltr">
          {file.name}
        </a>
        <div class="audio-tools">
          <span class="audio-time">
            {formatSeconds(time)} / {formatSeconds(duration)}
          </span>
          <input
            type="range"
            aria-label="音量"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onInput={(event) => changeVolume(Number(event.currentTarget.value))}
          />
          <PlayerButton
            title={volume > 0 ? 'ミュートする' : 'ミュートを解除する'}
            onClick={() => changeVolume(volume > 0 ? 0 : 1)}
          >
            <Icon name={volume > 0 ? 'volume' : 'volumeOff'} size={20} />
          </PlayerButton>
          <PlayerButton
            title={loop ? 'ループ再生を無効にする' : 'ループ再生を有効にする'}
            onClick={() => setLoop(!loop)}
          >
            <Icon name={loop ? 'repeat' : 'repeatOff'} size={20} />
          </PlayerButton>
          <PlayerButton title="ピクチャーインピクチャー表示" disabled={pinP} absent={!canPinP} onClick={startPinP}>
            <Icon name="pip" size={20} />
          </PlayerButton>
        </div>
      </div>
      {waveform ? (
        <div
          class="audio-waveform"
          style={{ '--waveform': `url("${waveform}")`, '--played': `${duration ? (time / duration) * 100 : 0}%` }}
          onPointerMove={(event) => setPointer(event.clientX - event.currentTarget.getBoundingClientRect().left)}
          onPointerLeave={() => setPointer(undefined)}
        >
          <div class="audio-played">
            <div />
          </div>
          {pointer !== undefined && <span style={{ transform: `translateX(${pointer}px)` }} />}
          {slider}
        </div>
      ) : (
        <div class="audio-slider">{slider}</div>
      )}
      {unsupported && <div class="audio-error">対応していないファイル形式でした</div>}
    </div>
  );
};
