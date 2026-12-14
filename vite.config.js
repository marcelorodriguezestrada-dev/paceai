import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * En desarrollo (`npm run dev`) sirve las funciones de /api/*.js
 * igual que Vercel, así la IA funciona en local sin `vercel dev`.
 * Las variables sin prefijo VITE_ (ej. GROQ_API_KEY) se leen de .env.local
 * y quedan solo en el servidor.
 */
function devApi(env) {
  return {
    name: 'paceai-dev-api',
    apply: 'serve',
    configureServer(server) {
      for (const [k, v] of Object.entries(env)) {
        if (process.env[k] === undefined) process.env[k] = v
      }
      server.middlewares.use('/api', async (req, res, next) => {
        const name = (req.url || '').split('?')[0].replace(/^\/+|\/+$/g, '')
        if (!/^[a-zA-Z0-9][\w-]*$/.test(name)) return next()
        let mod
        try {
          mod = await server.ssrLoadModule(`/api/${name}.js`)
        } catch {
          return next()
        }
        let raw = ''
        for await (const chunk of req) raw += chunk
        try { req.body = raw ? JSON.parse(raw) : {} } catch { req.body = raw }
        req.query = Object.fromEntries(new URL(req.url, 'http://x').searchParams)
        res.status = (code) => { res.statusCode = code; return res }
        res.json = (obj) => {
          if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(obj))
          return res
        }
        res.send = (body) => {
          if (typeof body === 'object') return res.json(body)
          res.end(String(body)); return res
        }
        try {
          await mod.default(req, res)
        } catch (err) {
          console.error(`[api/${name}]`, err)
          if (!res.writableEnded) res.status(500).json({ error: err.message })
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), devApi(env)],
    server: {
      port: 5173,
      open: true,
    },
    build: {
      outDir: 'dist',
    },
  }
})
