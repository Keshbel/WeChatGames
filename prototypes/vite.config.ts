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
        shardRicochet: resolve(__dirname, 'shard-ricochet.html'),
        tileBastion: resolve(__dirname, 'tile-bastion.html'),
        deepBore: resolve(__dirname, 'deep-bore.html'),
        pulseSweep: resolve(__dirname, 'pulse-sweep.html'),
        flailArena: resolve(__dirname, 'flail-arena.html'),
        skyLeviathan: resolve(__dirname, 'sky-leviathan.html'),
        hammerDuel: resolve(__dirname, 'hammer-duel.html'),
      },
    },
  },
});
