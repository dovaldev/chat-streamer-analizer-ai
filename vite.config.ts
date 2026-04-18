import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { crx } from '@crxjs/vite-plugin';
import manifest from './manifest.json';
import path from 'path';

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    sourcemap: 'hidden',
    rollupOptions: {
      input: {
        offscreen: path.resolve(__dirname, 'offscreen.html'),
      },
      output: {
        entryFileNames: `assets/[name].js`,
        chunkFileNames: `assets/[name].js`,
        assetFileNames: `assets/[name].[ext]`,
        manualChunks: {
          webllm: ['@mlc-ai/web-llm'],
        },
      },
    },
  },
  plugins: [
    react({
      babel: mode === 'development'
        ? {
            plugins: ['react-dev-locator'],
          }
        : undefined,
    }),
    crx({ manifest }),
  ],
}));
