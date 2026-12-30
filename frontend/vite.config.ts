/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'path';

// Point the dev server at a running Aurora stack, e.g.
// VITE_API_TARGET=http://127.0.0.1:8190
const apiTarget = process.env.VITE_API_TARGET;
const proxied = ['/api', '/app', '/broadcasting', '/image', '/storage', '/sanctum', '/ohif', '/orthanc'];

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: ['aurora.acumenus.net'],
    proxy: apiTarget
      ? Object.fromEntries(proxied.map((path) => [`^${path}(/|$)`, { target: apiTarget, changeOrigin: false, ws: path === '/app' }]))
      : undefined,
  },
  base: process.env.NODE_ENV === 'production' ? '/build/' : '/',
  build: {
    outDir: 'dist',
    manifest: true,
    // The viewer and application policies allow local fonts only. Serve even
    // tiny Unicode subsets (e.g. Fira Code symbols) as same-origin files.
    assetsInlineLimit: (file) => /\.woff2?$/i.test(file) ? false : undefined,
    rollupOptions: {
      input: resolve(import.meta.dirname, 'index.html'),
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (
            id.includes('/react/') ||
            id.includes('/react-dom/') ||
            id.includes('/react-router') ||
            id.includes('/scheduler/')
          ) {
            return 'vendor-react';
          }
          if (id.includes('/@tanstack/')) {
            return 'vendor-query';
          }
          if (
            id.includes('/recharts/') ||
            id.includes('/d3-') ||
            id.includes('/victory-vendor/') ||
            id.includes('/es-toolkit/')
          ) {
            return 'vendor-charts';
          }
          if (
            id.includes('/react-markdown/') ||
            id.includes('/remark-') ||
            id.includes('/rehype-') ||
            id.includes('/micromark') ||
            id.includes('/mdast-') ||
            id.includes('/hast-') ||
            id.includes('/unist-') ||
            id.includes('/unified/') ||
            id.includes('/vfile')
          ) {
            return 'vendor-markdown';
          }
          if (
            id.includes('/framer-motion/') ||
            id.includes('/motion-dom/') ||
            id.includes('/motion-utils/')
          ) {
            return 'vendor-motion';
          }
          if (id.includes('/laravel-echo/') || id.includes('/pusher-js/')) {
            return 'vendor-realtime';
          }
          if (
            id.includes('/axios/') ||
            id.includes('/zustand/') ||
            id.includes('/zod/')
          ) {
            return 'vendor-core';
          }
          return undefined;
        },
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'json-summary'],
      include: [
        'src/stores/**/*.{ts,tsx}',
        'src/features/genomics/components/**/*.{ts,tsx}',
        'src/features/genomics/hooks/**/*.{ts,tsx}',
        'src/features/genomics/types/**/*.{ts,tsx}',
        'src/features/auth/**/*.{ts,tsx}',
        'src/lib/**/*.{ts,tsx}',
        'src/hooks/**/*.{ts,tsx}',
      ],
      exclude: [
        'src/test/**',
        'src/**/*.d.ts',
        'src/main.tsx',
        'src/vite-env.d.ts',
        'src/features/genomics/pages/**',
        'src/features/genomics/components/UploadDialog.tsx',
        'src/features/genomics/components/VariantExpandedRow.tsx',
        'src/features/genomics/components/GenomicCriteriaPanel.tsx',
        'src/features/genomics/api/**',
        'src/features/genomics/types/**',
        'src/features/auth/components/ChangePasswordModal.tsx',
        'src/hooks/**',
        'src/lib/echo.ts',
        'src/lib/query-client.ts',
      ],
      // Coverage floor is a ratchet: set just below current coverage (measured
      // 2026-06-21 — lines 69.6%, statements 68.3%, branches 62.6%, funcs 51.8%)
      // so CI enforces "don't regress" without forcing a big test-writing push.
      // CI runs `npm test -- --run --coverage`, which fails the build if any
      // metric drops below these. Ratchet these up over time. [W0-T08]
      thresholds: {
        lines: 60,
        statements: 60,
        branches: 55,
        functions: 45,
      },
    },
  },
});
