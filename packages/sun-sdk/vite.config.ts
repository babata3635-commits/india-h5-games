import { defineConfig } from 'vite';

// 产物：dist/sun-sdk.js（ESM）和 dist/sun-sdk.umd.js（<script> 引入，全局变量 SunSDKLib）
export default defineConfig({
  build: {
    lib: {
      entry: 'src/index.ts',
      name: 'SunSDKLib',
      formats: ['es', 'umd'],
      fileName: (format) => (format === 'es' ? 'sun-sdk.js' : 'sun-sdk.umd.js'),
    },
    sourcemap: true,
  },
});
