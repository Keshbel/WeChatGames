import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    minify: 'esbuild',
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        pixi: resolve(__dirname, 'pixi.html'),
        v1Canvas: resolve(__dirname, 'v1-canvas.html'),
        v0Fever: resolve(__dirname, 'v0-fever.html'),
      },
    },
  },
});
