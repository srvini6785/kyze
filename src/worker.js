import { handleApi } from './api.js'
import { installSearch } from './catalog.js'
import { installSchema } from './schema.js'

// Keep the same synchronous SQL and transaction semantics as the Node API.
function openDatabase(storage) {
  const sql = storage.sql
  return {
    exec: query => sql.exec(query),
    transactionSync: work => storage.transactionSync(work),
    prepare(query) {
      return {
        get: (...args) => sql.exec(query, ...args).toArray()[0],
        all: (...args) => sql.exec(query, ...args).toArray(),
        run(...args) {
          sql.exec(query, ...args)
          return sql.exec('SELECT changes() AS changes').one()
        }
      }
    }
  }
}

function secureResponse(response, requestUrl) {
  const headers = new Headers(response.headers)
  const https = new URL(requestUrl).protocol === 'https:'
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('X-Frame-Options', 'DENY')
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  headers.set('Content-Security-Policy', "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'")
  if (https) headers.set('Strict-Transport-Security', 'max-age=31536000')
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  })
}

export class Marketplace {
  constructor(ctx, env) {
    this.env = env
    this.db = openDatabase(ctx.storage)
    installSchema(this.db)
    installSearch(this.db)
  }

  fetch(request) {
    const origin = this.env.PUBLIC_ORIGIN || new URL(request.url).origin
    return handleApi(request, this.db, origin, request.headers.get('CF-Connecting-IP') || 'unknown', this.env)
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url)
    if (!pathname.startsWith('/api/') && pathname !== '/healthz') {
      return secureResponse(await env.ASSETS.fetch(request), request.url)
    }
    try {
      const id = env.MARKETPLACE.idFromName('kyze')
      const response = await env.MARKETPLACE.get(id).fetch(request)
      return secureResponse(response, request.url)
    } catch (error) {
      console.error('Marketplace indisponível', error.name)
      return secureResponse(Response.json({error:'A Kyze está temporariamente indisponível.'}, {
        status:503,
        headers:{'Cache-Control':'no-store'}
      }), request.url)
    }
  }
}
