import { defineConfig } from 'vite';

// `base: './'` lets the same build run from a web host, a file inside Electron, or a mobile web view.
export default defineConfig({
  base: './',
  // The game is always shared, so development borrows the city of a game server on 5179 (npm run online).
  server: { port: 5181, strictPort: true, proxy: { '/play': { target: 'http://localhost:5179', ws: true }, '/status': 'http://localhost:5179', '/api': 'http://localhost:5179', '/photo': 'http://localhost:5179', '/auth': 'http://localhost:5179' } },
  preview: { port: 5180, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
});
