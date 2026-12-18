const sizes = [48, 64, 96, 128, 256, 512, 1024];

export const imageSources = (path: string, size: number) => {
  const url = (target: number) => {
    const fit = sizes.find((s) => s >= target) ?? sizes[sizes.length - 1];
    return `https://image-proxy.trap.jp/${path}?format=webp&width=${fit}&height=${fit}`;
  };
  const src = url(size);
  const retina = url(size * 2);
  return { src, srcSet: src === retina ? undefined : `${retina} 2x` };
};
