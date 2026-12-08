import { handleApi } from './api.js'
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

export class Marketplace {
  constructor(ctx, env) {
    this.env = env
    this.db = openDatabase(ctx.storage)
    installSchema(this.db)
  }

  fetch(request) {
    const origin = this.env.PUBLIC_ORIGIN || new URL(request.url).origin
    return handleApi(request, this.db, origin, request.headers.get('CF-Connecting-IP') || 'unknown')
  }
}

export default {
  async fetch(request, env) {
    const {pathname} = new URL(request.url)
    if (!pathname.startsWith('/api/') && pathname !== '/healthz') return env.ASSETS.fetch(request)
    try {
      const id = env.MARKETPLACE.idFromName('kyze')
      return await env.MARKETPLACE.get(id).fetch(request)
    } catch (error) {
      console.error('Marketplace indisponível', error.name)
      return Response.json({error:'A Kyze está temporariamente indisponível.'}, {
        status:503, headers:{'Cache-Control':'no-store'}
      })
    }
  }
}
