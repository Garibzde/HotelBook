import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.HOTELBOOK_API_ORIGIN || 'http://localhost:5000';
  const proxy = { '/api': { target, changeOrigin: true }, '/uploads': { target, changeOrigin: true } };
  return { plugins: [react()], server: { proxy }, preview: { proxy } };
});
