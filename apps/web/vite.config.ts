// Author: yunnuo <ymz@ebox.vip>
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { featureBuild } from '../../scripts/build-features.mjs';
import { zodAnnotationCompat } from '../../scripts/vite-zod-annotations.mjs';

const features = featureBuild();
const apiURL = process.env.UNICORE_API_URL ?? 'http://127.0.0.1:3000';
function administratorEntry(): Plugin {
  return {
    name: 'administrator-entry',
    configureServer(server) {
      server.middlewares.use(async (request, _response, next) => {
        const pathname = request.url?.split('?')[0];
        if (request.method === 'GET' && pathname && !pathname.includes('.') && !pathname.startsWith('/api/')) {
          try {
            const response = await fetch(`${apiURL}/api/v1/admin/bootstrap`, { signal: AbortSignal.timeout(1500) });
            if (response.ok) {
              const adminPath: string = bootstrapPath(await response.json());
              // History routing: serve the administrator entry for the prefix and any deep link under it.
              if (adminPath && (pathname === adminPath || pathname.startsWith(`${adminPath}/`))) request.url = '/admin.html';
            }
          } catch { /* The shared shell reports API startup and connection failures. */ }
        }
        next();
      });
    },
  };
}
function bootstrapPath(payload: unknown): string {
  const path = (payload as { data?: { admin_path?: string } })?.data?.admin_path;
  return typeof path === 'string' && path.startsWith('/') ? path.replace(/\/$/, '') : '';
}
function manualChunks(id: string): string | undefined {
  if (!id.includes('node_modules') && !id.includes('/packages/contracts/')) return undefined;
  if (id.includes('/node_modules/react-dom/') || id.includes('/node_modules/react/')) return 'vendor-react';
  if (id.includes('/node_modules/@tanstack/')) return 'vendor-tanstack';
  if (id.includes('/node_modules/@radix-ui/')) return 'vendor-radix';
  // Let Rollup separate the lazy picker glyphs from icons shared by the shell.
  if (/\/node_modules\/(?:recharts|victory-vendor|d3-[^/]+|decimal\.js-light|es-toolkit|eventemitter3|react-redux|@reduxjs\/toolkit|redux|redux-thunk|reselect|immer)\//.test(id)) return 'vendor-charts';
  if (id.includes('/packages/contracts/') || id.includes('/node_modules/zod/')) return 'vendor-contracts';
  return undefined;
}
export default defineConfig({
  plugins: [react(), tailwindcss(), zodAnnotationCompat(), features.plugin, administratorEntry()], define: { ...features.define, 'import.meta.env.UNICORE_DESKTOP': 'false' },
  // Scan both HTML entries and lazy shared pages before serving the first module.
  // This prevents post-login routes from changing Vite's optimizer hash mid-session.
  optimizeDeps: { entries: ['index.html', 'admin.html', '../../packages/web-ui/src/**/*.tsx'] },
  // Runtime images and the instance manifest belong to the API server too.
  // Falling through to Vite's SPA fallback returns HTML with status 200 for an image.
  server: { port: Number(process.env.DEV_WEB_PORT ?? '5173'), strictPort: true, proxy: { '^/api(?:/|$)': apiURL, '/openapi.json': apiURL, '/docs/api': apiURL, '/brand-assets': apiURL, '/site.webmanifest': apiURL } },
  build: { rollupOptions: { input: { client: 'index.html', administrator: 'admin.html' }, output: { manualChunks } }, outDir: 'static', emptyOutDir: false },
});
