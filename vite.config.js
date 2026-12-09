import { defineConfig, loadEnv } from 'vite';

// Extra hostnames for remote/cloud previews, e.g. VITE_ALLOWED_HOSTS=abc.style.dev
const extraHosts = (process.env.VITE_ALLOWED_HOSTS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/** Serves /api/ask and /api/scan from `npm run dev` / `npm run preview`, the same code Vercel runs. */
function localApi(env) {
  for (const k of Object.keys(env)) if (/^(ANTHROPIC_|GEMINI_|GOOGLE_API_KEY|AI_PROVIDER)/.test(k)) process.env[k] = env[k];

  const readJson = (req) => new Promise((resolve) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 4_000_000) { req.destroy(); resolve(null); } else chunks.push(c);
    });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}')); } catch { resolve(null); } });
    req.on('error', () => resolve(null));
  });

  const mount = (server) => {
    for (const [route, fn] of [['/api/ask', 'handleAsk'], ['/api/scan', 'handleScan']]) {
      server.middlewares.use(route, async (req, res) => {
        const core = await import('./api/_core.js');
        const body = req.method === 'POST' ? await readJson(req) : {};
        if (body === null) return core.respond(res, { status: 400, body: { code: 'bad_request', error: 'Invalid JSON.' } });
        core.respond(res, await core[fn](req.method, body, core.clientIp(req)));
      });
    }
  };

  return { name: 'holohand-local-api', configureServer: mount, configurePreviewServer: mount };
}

export default defineConfig(({ mode }) => ({
  plugins: [localApi(loadEnv(mode, process.cwd(), ''))],
  server: {
    port: 5173,
    host: true,
    strictPort: false,
    allowedHosts: extraHosts.length ? extraHosts : undefined,
  },
  preview: { port: 4173, host: true, allowedHosts: extraHosts.length ? extraHosts : undefined },
  build: { target: 'es2020', assetsInlineLimit: 0 },
}));
