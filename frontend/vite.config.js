import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Le proxy rend le front et l'API "same-origin" : cookies SameSite=Strict OK, pas de CORS en dev.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { outDir: '../backend/public', emptyOutDir: false },
  server: { port: 5173, proxy: { '^/api/': 'http://127.0.0.1:8080' } },
});
