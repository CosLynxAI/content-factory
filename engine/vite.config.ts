import { defineConfig, type Plugin } from 'vite';
import { readdirSync, realpathSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const root = import.meta.dirname;
const PUBLIC = path.resolve(root, 'public');

// GET /__list?dir=media/scout-2a -> the file names in public/media/scout-2a, in frame order (Footage.load
// reads a frame sequence without being told its length). Only folders inside public/.
function listDir(): Plugin {
  const order = new Intl.Collator('en', { numeric: true }).compare;
  return {
    name: 'list-dir',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/__list?')) return next();
        const dir = new URL(req.url, 'http://x').searchParams.get('dir') ?? '';
        const abs = path.resolve(PUBLIC, dir);
        const rel = path.relative(PUBLIC, abs);
        let files: string[] = [];
        try {
          if (!rel.startsWith('..') && !path.isAbsolute(rel) && statSync(abs).isDirectory()) {
            files = readdirSync(abs).filter((f) => !f.startsWith('.')).sort(order);
          }
        } catch { /* missing: [] */ }
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(files));
      });
    },
  };
}

// GET /__emoji?c=🔥 -> that emoji's Noto SVG (loadEmoji, graphics/screens.ts). The factory's lib/emoji.js (FACTORY_EMOJI,
// set by every render it starts) reads it from the library store's noto-emoji repository, so nothing reaches a network.
function emoji(): Plugin {
  return {
    name: 'emoji',
    configureServer(server) {
      const lib = process.env.FACTORY_EMOJI;
      if (!lib) return;
      const { svg } = createRequire(import.meta.url)(lib);
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/__emoji?')) return next();
        try {
          const text = await svg(new URL(req.url, 'http://x').searchParams.get('c') ?? '');
          res.setHeader('Content-Type', 'image/svg+xml');
          res.end(text);
        } catch (e) {
          res.statusCode = 404;
          res.end((e as Error).message);
        }
      });
    },
  };
}

export default defineConfig({
  root: '.',
  publicDir: 'public',
  // a missing file is a 404, not the index page (media.ts also checks the content type)
  appType: 'mpa',
  // each job's copy of the engine keeps its own dependency cache: two renders at once (or a stale
  // cache from another workspace, through the shared node_modules junction) never share one
  cacheDir: path.join(root, '.vite'),
  plugins: [listDir(), emoji()],
  // ENGINE_NO_HMR=1 (the renderer's own server): no live reload and no file watcher (a render must not
  // reload mid-run when a file changes, and a film in out/ held open by a player would crash the watcher
  // with EBUSY on Windows); the preview watches everything but the renders and caches
  server: {
    port: 5173,
    strictPort: false,
    hmr: process.env.ENGINE_NO_HMR ? false : undefined,
    watch: process.env.ENGINE_NO_HMR ? null : { ignored: ['**/out/**', '**/.vite/**', '**/footage/**'] },
    // a job copy's node_modules is a link to the shared one, outside this root: the files a loader fetches from it at
    // run time (the Draco and Basis decoders) are served only when its real folder is allowed too
    fs: { allow: [root, realpathSync(path.join(root, 'node_modules'))] },
  },
  build: { target: 'esnext', assetsInlineLimit: 0 },
});
