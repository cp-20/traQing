import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: ['src/index.ts'],
  sourcemap: true,
  format: ['esm'],
  dts: {
    resolver: 'tsc',
  },
});
