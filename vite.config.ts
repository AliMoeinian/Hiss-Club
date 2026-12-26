import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'preview-public-routes',
      configurePreviewServer(server) {
        const rules = readFileSync('public/_headers', 'utf8')
          .split('/p/*')[0]
          .trim()
          .split(/\r?\n/)
          .slice(1);
        const paths = new Set([
          '',
          'welcome',
          ...Object.keys(JSON.parse(readFileSync('src/publicPages.json', 'utf8'))),
        ]);
        server.middlewares.use((request, response, next) => {
          for (const line of rules) {
            const separator = line.indexOf(':');
            if (separator > 0)
              response.setHeader(line.slice(0, separator).trim(), line.slice(separator + 1).trim());
          }
          const path = new URL(request.url || '/', 'http://localhost').pathname;
          if (path.startsWith('/assets/'))
            response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          if (!paths.has(path.replace(/^\/|\/$/g, '')) && !path.includes('.')) {
            response.statusCode = 404;
            response.setHeader('Content-Type', 'text/html; charset=utf-8');
            response.setHeader('X-Robots-Tag', 'noindex, nofollow');
            response.end(readFileSync('dist/404.html'));
            return;
          }
          next();
        });
      },
    },
  ],
  build: {
    assetsInlineLimit: 0,
  },
  server: {
    port: 5173,
    host: true,
  },
});
