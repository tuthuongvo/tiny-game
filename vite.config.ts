import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: { chunkSizeWarningLimit: 900 },
  plugins: [
    VitePWA({
      // Tự cập nhật service worker khi có bản build mới; game không có dữ liệu chưa lưu cần hỏi người chơi.
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icons/apple-touch-icon.png', 'models/LICENSE.txt'],
      manifest: {
        name: 'Biệt Đội Tí Hon',
        short_name: 'Biệt Đội',
        description: 'Game bắn súng đội hình nhỏ chạy trên trình duyệt.',
        lang: 'vi',
        start_url: '.',
        scope: '.',
        display: 'fullscreen',
        orientation: 'any',
        background_color: '#1d2418',
        theme_color: '#1d2418',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Lưu đệm cả model 3D (khoảng 3 MB) để chơi được khi không có mạng.
        globPatterns: ['**/*.{js,css,html,png,svg,glb,txt}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // Bảng xếp hạng Firestore luôn đi qua mạng, không lưu đệm.
        navigateFallbackDenylist: [/^\/__/],
      },
    }),
  ],
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
