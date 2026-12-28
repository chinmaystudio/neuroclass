import { buildSync } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

// Same-site static assets, pinned by package-lock. No CDN or compiler API.
export function localRunnerAssets(): Plugin {
  const dir = resolve('public/local-runner/v1');
  return {
    name: 'neuroclass-local-runner-assets',
    configResolved() {
      mkdirSync(dir, { recursive: true });
      for (const filename of ['pyodide.js','pyodide.asm.js','pyodide.asm.wasm','python_stdlib.zip','pyodide-lock.json']) {
        copyFileSync(resolve('node_modules/pyodide', filename), resolve(dir, filename));
      }
      copyFileSync(resolve('frontend/features/coding/localPython.worker.js'), resolve(dir, 'python-worker.js'));
      buildSync({ entryPoints: ['frontend/features/coding/localJavascript.worker.ts'], bundle: true, platform: 'browser', format: 'iife', target: 'es2022', define: {'import.meta.url': 'self.location.href'}, minify: true, outfile: resolve(dir, 'javascript-worker.js'), legalComments: 'eof' });
      // Retain runtime license texts from the pinned packages.
      for (const [pkg, dest] of [['quickjs-emscripten-core','quickjs-license.txt'],['@jitl/quickjs-singlefile-browser-release-sync','quickjs-wasm-license.txt']]) {
        copyFileSync(resolve('node_modules', pkg, 'LICENSE'), resolve(dir, dest));
      }
    },
  };
}
