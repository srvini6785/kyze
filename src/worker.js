import {scheduled as publishScheduled} from './governance.js'
import {publicPath,publicPage} from './seo.js'
import {stagingMedia} from './staging-media.js'
import {removeMedia} from './media-cleanup.js'
import { handleApi } from './api.js'
import { installSearch } from './catalog.js'
import { installSchema } from './schema.js'
import { releaseStaleTicketClaims } from './team.js'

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
  headers.set('Content-Security-Policy', "default-src 'none'; font-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; worker-src 'self'; connect-src 'self'")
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
    if(env.KYZE_ENVIRONMENT==='staging')this.env={...env,MEDIA:stagingMedia(this.db,env.MEDIA)}
  }

  fetch(request) {
    const url=new URL(request.url)
    if(request.method==='POST'&&url.pathname==='/_internal/tickets/release'){
      const requestedAt=Number(url.searchParams.get('at'))
      const now=Number.isSafeInteger(requestedAt)&&requestedAt>0?requestedAt:Date.now()
      const released=releaseStaleTicketClaims(this.db,now)
      publishScheduled(this.db,this.env,now)
      if(this.env.KYZE_ENVIRONMENT==='staging'){
        this.db.exec('CREATE TABLE IF NOT EXISTS cron_status(id INTEGER PRIMARY KEY,ran INTEGER,released INTEGER)')
        this.db.prepare('INSERT OR REPLACE INTO cron_status VALUES(1,?,?)').run(now,released)
      }
      return removeMedia(this.db,this.env.MEDIA).then(()=>Response.json({released}))
    }
    if(url.pathname==='/healthz' && this.env.KYZE_ENVIRONMENT==='staging'){
      const exists=this.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='cron_status'").get()
      return Response.json({ok:true,environment:'staging',cron:exists?this.db.prepare('SELECT ran,released FROM cron_status WHERE id=1').get():null},{headers:{'Cache-Control':'no-store'}})
    }
    const origin = this.env.PUBLIC_ORIGIN || url.origin
    if(request.method==='GET'&&publicPath(url.pathname)){
      return publicPage(this.db,url.pathname,origin,async()=> (await this.env.ASSETS.fetch(new Request(new URL('/',url)))).text(),this.env.KYZE_ENVIRONMENT==='staging')
    }
    return handleApi(request, this.db, origin, request.headers.get('CF-Connecting-IP') || 'unknown', this.env)
  }
}

export default {
  async scheduled(controller,env,ctx) {
    const id=env.MARKETPLACE.idFromName('kyze')
    const at=Number.isSafeInteger(controller.scheduledTime)?controller.scheduledTime:Date.now()
    const target='https://marketplace.internal/_internal/tickets/release?at='+at
    ctx.waitUntil(Promise.resolve(env.MARKETPLACE.get(id).fetch(new Request(target,{method:'POST'}))).then(async response=>{
      if(!response.ok)throw Error('Cron sem resposta')
      else{const result=await response.json();console.log('Limpeza agendada de chamados concluída',result.released)}
    }))
  },
  async fetch(request, env) {
    const url=new URL(request.url)
    if(url.protocol==='http:'&&request.cf&&url.hostname!=='localhost'&&url.hostname!=='127.0.0.1'){
      url.protocol='https:'
      return Response.redirect(url.href,308)
    }
    if(request.cf?.tlsVersion&&request.cf.tlsVersion!=='TLSv1.3'&&!['localhost','127.0.0.1'].includes(url.hostname)){
      return secureResponse(new Response('Conexão TLS 1.3 necessária.',{status:403}),request.url)
    }
    const { pathname } = url
    if (!publicPath(pathname) && !pathname.startsWith('/api/') && pathname !== '/healthz') {
      const asset=secureResponse(await env.ASSETS.fetch(request), request.url)
      if(env.KYZE_ENVIRONMENT==='staging')asset.headers.set('X-Robots-Tag','noindex, nofollow')
      return asset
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
