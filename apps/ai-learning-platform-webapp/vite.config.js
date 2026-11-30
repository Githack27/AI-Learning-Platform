import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    watch: {
      usePolling: process.env.VITE_USE_POLLING === 'true',
      interval: 300,
    },
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET || 'http://127.0.0.1:3000',
        configure(proxy) {
          proxy.on('proxyReq', (proxyRequest, request) => {
            proxyRequest.setHeader(
              'X-Forwarded-For',
              request.socket.remoteAddress || '127.0.0.1',
            )
            proxyRequest.setHeader(
              'X-Forwarded-Proto',
              request.socket.encrypted ? 'https' : 'http',
            )
          })
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    clearMocks: true,
  },
})
