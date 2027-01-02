import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const piPort = process.env.FOX_PI_HTTP_PORT ?? '8100';
const devicesPort = process.env.FOX_DEVICES_PORT ?? '8090';
const pi = `http://127.0.0.1:${piPort}`;
const devices = `http://127.0.0.1:${devicesPort}`;

const piPaths = [
  '/api/session',
  '/api/login',
  '/api/logout',
  '/api/settings',
  '/api/lidar',
  '/health',
  '/snapshot',
  '/telem',
  '/drive',
  '/stop',
  '/stop-mode',
  '/jog',
  '/demo',
  '/estop',
  '/pan',
  '/link',
  '/cam',
];

const proxy: Record<string, object> = {
  '/api/devices': devices,
  '/api/device': devices,
  '/ws': { target: pi, ws: true },
};
for (const p of piPaths) proxy[p] = pi;

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2020',
  },
  server: { proxy },
  preview: { proxy },
});
