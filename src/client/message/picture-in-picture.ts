export const canUsePictureInPicture = () =>
  document.pictureInPictureEnabled && !/^((?!chrome|android).)*safari/i.test(navigator.userAgent);

const drawIcon = async (canvas: HTMLCanvasElement, iconUrl?: string) => {
  const context = canvas.getContext('2d');
  context?.fillRect(0, 0, canvas.width, canvas.height);
  if (!iconUrl) return;
  const image = new Image();
  image.src = iconUrl;
  // アイコンを読めなくても、黒い背景のまま再生を続けられるようにする。
  await image.decode().then(
    () => context?.drawImage(image, 0, 0, canvas.width, canvas.height),
    () => {},
  );
};

// 小窓に出せるのは動画だけなので、投稿者のアイコンを映した動画を作り、再生と停止を音声に伝える。
export const openPictureInPicture = async (
  audio: HTMLAudioElement,
  iconUrl: string | undefined,
  onClose: () => void,
) => {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  await drawIcon(canvas, iconUrl);

  const video = document.createElement('video');
  video.muted = true;
  video.srcObject = canvas.captureStream();
  const setHandlers = (play: (() => void) | null, pause: (() => void) | null) => {
    navigator.mediaSession?.setActionHandler('play', play);
    navigator.mediaSession?.setActionHandler('pause', pause);
  };
  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    audio.removeEventListener('play', onAudioPlay);
    audio.removeEventListener('pause', onAudioPause);
    setHandlers(null, null);
    audio.pause();
    for (const track of (video.srcObject as MediaStream).getTracks()) track.stop();
    video.srcObject = null;
    onClose();
  };
  // 投稿側のボタンで操作したときも、小窓の表示を揃える。
  const onAudioPlay = () => void video.play().catch(() => {});
  const onAudioPause = () => video.pause();

  try {
    await video.play();
    await video.requestPictureInPicture();
    video.addEventListener('play', () => void audio.play().catch(() => {}));
    video.addEventListener('pause', () => audio.pause());
    video.addEventListener('leavepictureinpicture', cleanup);
    audio.addEventListener('play', onAudioPlay);
    audio.addEventListener('pause', onAudioPause);
    setHandlers(
      () => void video.play(),
      () => video.pause(),
    );
    await audio.play();
  } catch (error) {
    if (document.pictureInPictureElement === video) await document.exitPictureInPicture();
    cleanup();
    throw error;
  }
  return () => {
    if (document.pictureInPictureElement === video) void document.exitPictureInPicture();
    cleanup();
  };
};
