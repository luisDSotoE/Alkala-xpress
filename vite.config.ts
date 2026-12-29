import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import type { IncomingMessage, ServerResponse } from 'node:http';

function localApiDevPlugin(): Plugin {
  return {
    name: 'alkala-local-api-dev',
    configureServer(server) {
      const env = loadEnv('development', process.cwd(), '');
      for (const [k, v] of Object.entries(env)) {
        if (process.env[k] === undefined) {
          process.env[k] = v;
        }
      }

      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
        const rawUrl = req.url ?? '';
        if (!rawUrl.startsWith('/api/')) {
          next();
          return;
        }

        const parsedUrl = new URL(rawUrl, 'http://localhost:5173');
        const routePath = parsedUrl.pathname.replace(/^\/api\//, '');
        const modulePath = `/api/${routePath}.ts`;

        try {
          const mod = await server.ssrLoadModule(modulePath);
          const handler = mod.default as (
            apiReq: {
              method?: string;
              headers: IncomingMessage['headers'];
              query: Record<string, string>;
              body: unknown;
              socket: IncomingMessage['socket'];
            },
            apiRes: {
              status: (code: number) => unknown;
              setHeader: (name: string, value: string | string[]) => void;
              json: (payload: unknown) => void;
              end: (body?: string) => void;
            }
          ) => Promise<void> | void;

          const chunks: Buffer[] = [];
          let totalBytes = 0;
          for await (const chunk of req) {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            totalBytes += buf.length;
            if (totalBytes > 2 * 1024 * 1024) {
              res.statusCode = 413;
              res.end(JSON.stringify({ error: 'Payload demasiado grande.' }));
              return;
            }
            chunks.push(buf);
          }

          let parsedBody: unknown = undefined;
          if (chunks.length > 0) {
            const text = Buffer.concat(chunks).toString('utf8');
            try {
              parsedBody = JSON.parse(text);
            } catch {
              parsedBody = text;
            }
          }

          const query: Record<string, string> = {};
          parsedUrl.searchParams.forEach((v, k) => {
            query[k] = v;
          });

          const apiRes = {
            status(code: number) {
              res.statusCode = code;
              return apiRes;
            },
            setHeader(name: string, value: string | string[]) {
              res.setHeader(name, value);
            },
            json(payload: unknown) {
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(payload));
            },
            end(body?: string) {
              res.end(body);
            },
          };

          await handler(
            {
              method: req.method,
              headers: req.headers,
              query,
              body: parsedBody,
              socket: req.socket,
            },
            apiRes
          );
        } catch {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Error interno en API local.' }));
        }
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [
    react(),
    localApiDevPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
      manifest: {
        name: 'Alkalá Xpress — Inventario y Cuadre',
        short_name: 'Alkalá Xpress',
        description: 'Inventario, mermas y cuadre de caja para Alkalá, Muelle Turístico y Muelle Abajo',
        theme_color: '#09090b',
        background_color: '#09090b',
        display: 'standalone',
      },
    }),
  ],
  server: {
    port: 5173,
  },
});
