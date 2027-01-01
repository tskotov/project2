import { defineConfig } from 'vitest/config';

// In development the page comes from Vite and the game runs on the game server (npm run dev starts both).
// Vite passes the page's WebSocket (/ws) on to the server, so the page only ever talks to its own address.
const serverPort = Number(process.env.PORT ?? 3001);

export default defineConfig({
  server: {
    proxy: {
      '/ws': { target: `ws://127.0.0.1:${serverPort}`, ws: true },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
