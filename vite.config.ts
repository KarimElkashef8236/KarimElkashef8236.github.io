import { defineConfig, type Plugin } from 'vite';

// Every JS file has to be an entry the page loads with SRI. A split chunk (from a dynamic
// import, say) would be fetched without an integrity check, so it fails the build instead.
// Rolldown's codeSplitting: false would do this too, but it only works with a single input.
export const oneFilePerEntry: Plugin = {
  name: 'one-file-per-entry',
  generateBundle(_options, bundle) {
    for (const file of Object.values(bundle)) {
      if (file.type === 'chunk' && !file.isEntry) {
        this.error(`${file.fileName} is a split chunk; the site only ships entry files.`);
      }
    }
  },
};

// Vite only bundles the browser code and the stylesheet into hashed files. The site build reads
// the manifest, copies those files into dist and links them with SRI.
export default defineConfig({
  publicDir: false,
  plugins: [oneFilePerEntry],
  build: {
    outDir: '.build/client',
    emptyOutDir: true,
    manifest: true,
    // nothing inlined as data: URIs, no preload polyfill, no source maps
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    sourcemap: false,
    rolldownOptions: {
      input: {
        app: 'src/controllers/client/main.ts',
        site: 'src/views/styles/main.css',
      },
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
});
