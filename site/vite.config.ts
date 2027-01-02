import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const piPort = process.env.FOX_PI_HTTP_PORT ?? '8100';

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2020',
  },
  server: {
    proxy: {
      '/api': `http://127.0.0.1:${piPort}`,
    },
  },
  preview: {
    proxy: {
      '/api': `http://127.0.0.1:${piPort}`,
    },
  },
});
