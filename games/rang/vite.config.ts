import { defineConfig } from 'vite';

export default defineConfig({
  // 相对路径：产物可以放在大厅的 /games/<slug>/ 下
  base: './',
  server: { host: true },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1600,
    // 音效、图集都作为独立文件输出，不内联进 JS
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks: { phaser: ['phaser'] },
      },
    },
  },
  test: { environment: 'node' },
});
