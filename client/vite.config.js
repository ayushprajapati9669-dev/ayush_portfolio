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
      if (match?.[1] && match[1] !== '6000') return `http://127.0.0.1:${match[1]}`;
    }
  } catch (_e) {}
  const envPort = process.env.PORT && process.env.PORT !== '6000' ? process.env.PORT : '5000';
  return `http://127.0.0.1:${envPort}`;
}

const API_PROXY_TARGET = resolveApiTarget();

const STATIC_ASSET_PREFIXES = ['/assets/', '/images/', '/static/', '/fonts/'];
const STATIC_ASSET_EXT_RE = /\.(?:js|mjs|css|map|json|wasm|png|jpe?g|webp|gif|svg|ico|avif|woff2?|ttf|eot|otf|pdf|txt|xml|webmanifest|mp4|webm|mp3|wav)$/i;

function missingStaticAsset404Plugin() {
  const publicDir = path.resolve(__dirname, 'public');
  const distDir = path.resolve(__dirname, 'dist');

  const createMiddleware = (baseDir, isDev) => (req, res, next) => {
    const method = (req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') return next();
    const rawUrl = req.url || '/';
    const pathname = rawUrl.split('?')[0];
    if (
      pathname.startsWith('/api/') ||
      pathname.startsWith('/uploads/') ||
      pathname.startsWith('/@') ||
      pathname.startsWith('/src/') ||
      pathname.startsWith('/node_modules/')
    ) {
      return next();
    }

    const looksLikeStaticAsset =
      STATIC_ASSET_PREFIXES.some((prefix) => pathname.startsWith(prefix)) ||
      STATIC_ASSET_EXT_RE.test(pathname);
    if (!looksLikeStaticAsset) return next();

    const rel = path.normalize(pathname).replace(/^([/\\]+|\.\.[/\\]+)/g, '');
    const candidate = path.resolve(baseDir, rel);
    const existsOnDisk =
      candidate.startsWith(path.resolve(baseDir) + path.sep) &&
      fs.existsSync(candidate) &&
      fs.statSync(candidate).isFile();

    // In Vite dev mode, only block missing public prefixes (/images, /static, /fonts) or non-code static files (.pdf, images, etc.)
    const isViteRuntimeAsset = isDev && (pathname.startsWith('/assets/') || /\.(?:js|mjs|css|map|json)$/i.test(pathname));
    if (!existsOnDisk && !isViteRuntimeAsset) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: `Static asset ${pathname} not found.` }));
      return;
    }
    return next();
  };

  return {
    name: 'missing-static-asset-404',
    configureServer(server) {
      server.middlewares.use(createMiddleware(publicDir, true));
    },
    configurePreviewServer(server) {
      server.middlewares.use(createMiddleware(distDir, false));
    }
  };
}

export default defineConfig({
  plugins: [
    react(),
    missingStaticAsset404Plugin(),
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
              !dep.includes('vendor-sanitize') &&
              !dep.includes('vendor-three') &&
              !dep.includes('vendor-gsap') &&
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
          if (id.includes('node_modules/dompurify')) {
            return 'vendor-sanitize';
          }
          if (id.includes('node_modules/marked')) {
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
