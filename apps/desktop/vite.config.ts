// Author: yunnuo <ymz@ebox.vip>
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { featureBuild } from '../../scripts/build-features.mjs';
import { zodAnnotationCompat } from '../../scripts/vite-zod-annotations.mjs';

const features = featureBuild();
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
export default defineConfig({ plugins: [react(), tailwindcss(), zodAnnotationCompat(), features.plugin], define: { ...features.define, 'import.meta.env.UNICORE_DESKTOP': 'true' }, build: { rollupOptions: { output: { manualChunks } }, outDir: 'static', emptyOutDir: false } });
