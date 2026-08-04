import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  // 部署到 GitHub Pages 用相對路徑，不管放在哪一層子目錄都能正確讀取資源
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false
  },
  server: {
    port: Number(process.env.PORT) || 3000,
    open: !process.env.PORT
  }
});
