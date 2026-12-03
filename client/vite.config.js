import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveApiTarget() {
  if (process.env.VITE_API_TARGET) return process.env.VITE_API_TARGET;
  const serverEnvPath = path.resolve(__dirname, '../server/.env');
  try {
    if (fs.existsSync(serverEnvPath)) {
      const match = fs.readFileSync(serverEnvPath, 'utf8').match(/^PORT\s*=\s*(\d+)/m);
      if (match?.[1]) return `http://localhost:${match[1]}`;
    }
  } catch (_e) {}
  return `http://localhost:${process.env.PORT || '5000'}`;
}

const API_PROXY_TARGET = resolveApiTarget();

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'filter-admin-from-public-entry',
      transformIndexHtml(html) {
        // Strip Admin CSS from the public entry HTML so it is loaded strictly on-demand when visiting /admin
        return html.replace(/<link[^>]+rel="stylesheet"[^>]+page-admin-[^>]+>\s*/g, '');
      }
    }
  ],
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-router-dom',
      'gsap',
      'three',
      'lenis',
      'dompurify',
      'marked'
    ]
  },
  esbuild: {
    drop: ['console', 'debugger']
  },
  build: {
    target: 'es2020',
    minify: 'esbuild',
    cssCodeSplit: true,
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
    reportCompressedSize: false,
    assetsInlineLimit: 4096,
    modulePreload: {
      resolveDependencies(filename, deps, { hostId, hostType }) {
        if (hostType === 'html') {
          return deps.filter((dep) => {
            return (
              !dep.includes('Admin') &&
              !dep.includes('page-admin') &&
              !dep.includes('vendor-markdown') &&
              !dep.includes('vendor-three') &&
              !dep.includes('vendor-scrolltrigger') &&
              !dep.includes('vendor-lenis') &&
              !dep.includes('vendor-misc')
            );
          });
        }
        return deps;
      }
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Split vendor libraries into separate chunks
          if (
            id.includes('node_modules/react') ||
            id.includes('node_modules/react-dom') ||
            id.includes('node_modules/react-router') ||
            id.includes('node_modules/@remix-run') ||
            id.includes('node_modules/scheduler')
          ) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/three')) {
            return 'vendor-three';
          }
          if (
            id.includes('node_modules/gsap/ScrollTrigger') ||
            id.includes('node_modules/gsap/dist/ScrollTrigger')
          ) {
            return 'vendor-scrolltrigger';
          }
          if (id.includes('node_modules/gsap')) {
            return 'vendor-gsap';
          }
          if (id.includes('node_modules/lenis')) {
            return 'vendor-lenis';
          }
          if (id.includes('node_modules/marked') || id.includes('node_modules/dompurify')) {
            return 'vendor-markdown';
          }
          if (id.includes('node_modules/')) {
            return 'vendor-misc';
          }
        },
        chunkFileNames: 'assets/[name]-[hash].js',
        entryFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]'
      }
    }
  },
  server: {
    host: true,
    port: 5174,
    proxy: {
      '/api': {
        target: API_PROXY_TARGET,
        changeOrigin: true
      },
      '/uploads': {
        target: API_PROXY_TARGET,
        changeOrigin: true
      }
    }
  },
  preview: {
    host: true,
    port: 4173,
    proxy: {
      '/api': {
        target: API_PROXY_TARGET,
        changeOrigin: true
      },
      '/uploads': {
        target: API_PROXY_TARGET,
        changeOrigin: true
      }
    }
  }
});
