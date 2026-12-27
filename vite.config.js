import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // works from any address, also a sub-folder such as GitHub Pages
  server: { host: 'localhost', strictPort: true, watch: { ignored: ['**/public/film/**', '**/public/stills/**', '**/.preview/**'] } },
  build: {
    target: 'es2022', chunkSizeWarningLimit: 900,
    rollupOptions: {
      // the site, and the 3D watch alone at a fixed address (embed/watch.js) for other pages to load
      input: { index: 'index.html', watch: 'src/embed.js' },
      preserveEntrySignatures: 'exports-only',
      output: { entryFileNames: (chunk) => (chunk.name === 'watch' ? 'embed/watch.js' : 'assets/[name]-[hash].js') },
    },
  },
});