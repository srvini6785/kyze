import {publicPath,publicPage} from './seo.js'
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { openStore } from './store.js'
import { installSearch } from './catalog.js'
import { handleApi } from './api.js'

const production=process.env.NODE_ENV==='production'
const origin=process.env.PUBLIC_ORIGIN
if(production && (!origin || new URL(origin).protocol!=='https:' || new URL(origin).origin!==origin))throw Error('PUBLIC_ORIGIN deve conter a origem HTTPS, sem barra final.')

const assets = new Map([
  ['/fold.jpg',['../web/fold.jpg','image/jpeg']],
  ['/', ['../web/index.html','text/html; charset=utf-8']],
  ['/pages.js', ['../web/pages.js','text/javascript; charset=utf-8']],
  ['/app.js',['../web/app.js','text/javascript; charset=utf-8']],
  ['/service-images.js',['../web/service-images.js','text/javascript; charset=utf-8']],
  ['/theme.js', ['../web/theme.js','text/javascript; charset=utf-8']],
  ['/orbit-worker.js', ['../web/orbit-worker.js','text/javascript; charset=utf-8']],
  ['/orbit.js', ['../web/orbit.js','text/javascript; charset=utf-8']],
  ['/kyze-word.svg', ['../web/kyze-word.svg','image/svg+xml']],
  ['/crystal-poster.webp', ['../web/crystal-poster.webp','image/webp']],
  ['/motion.js', ['../web/motion.js','text/javascript; charset=utf-8']],
  ['/team.js', ['../web/team.js','text/javascript; charset=utf-8']],
  ['/style.css',['../web/style.css','text/css; charset=utf-8']],
  ['/favicon.png', ['../web/favicon.png','image/png']],
  ['/logo.png',['../logo.png','image/png']], ['/simbolo.png',['../simbolo.png','image/png']]
])

export function app(file=process.env.DATABASE_FILE||'data/kyze.sqlite') {
  const db = openStore(file)
  installSearch(db)
  const environment={...process.env,MEDIA:localMedia(db),async encodeImage(bytes){
    const {default:sharp}=await import('sharp')
    return sharp(bytes,{limitInputPixels:20000000,failOn:'error'}).rotate().resize({width:2400,height:2400,fit:'inside',withoutEnlargement:true}).webp({quality:87}).toBuffer()
  }}
  const server = http.createServer(async (req,res) => {
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()')
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','same-origin')
    if(production)res.setHeader('Strict-Transport-Security','max-age=31536000')
    res.setHeader('Content-Security-Policy',"default-src 'none'; connect-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: blob:; frame-ancestors 'none'; form-action 'self'; object-src 'none'; base-uri 'none'")
    try {
      const url = new URL(req.url, 'http://localhost')
      if(req.method==='GET'&&publicPath(url.pathname)){
        const host=origin||'http://'+req.headers.host
        const result=await publicPage(db,url.pathname,host,()=>readFile(new URL('../web/index.html',import.meta.url),'utf8'),process.env.KYZE_ENVIRONMENT==='staging')
        res.writeHead(result.status,Object.fromEntries(result.headers))
        res.end(Buffer.from(await result.arrayBuffer()))
        return
      }
      if (req.method === 'GET' && assets.has(url.pathname)) {
        const [file,type] = assets.get(url.pathname)
        const bytes = await readFile(new URL(file, import.meta.url))
        res.writeHead(200, {'Content-Type':type,'Cache-Control':'public, max-age=0, must-revalidate'})
        res.end(bytes)
        return
      }
      if(!url.pathname.startsWith('/api/')&&url.pathname!=='/healthz'){
        res.writeHead(404,{'Content-Type':'text/html; charset=utf-8'})
        res.end('<!doctype html><html lang="pt-BR"><title>Kyze</title><h1>404 · Página não encontrada</h1><a href="/">Explorar serviços</a></html>');return
      }
      const init = {method:req.method, headers:req.headers}
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        init.body = req
        init.duplex = 'half'
      }
      const client = process.env.TRUST_EDGE === '1' ? req.headers['x-kyze-client'] || req.socket.remoteAddress : req.socket.remoteAddress
      const result = await handleApi(new Request(url, init), db, origin || 'http://' + req.headers.host, client, environment)
      res.writeHead(result.status, Object.fromEntries(result.headers))
      res.end(Buffer.from(await result.arrayBuffer()))
    } catch (error) {
      console.error(error.name, error.code || 'internal')
      res.writeHead(500, {'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify({error:'Erro interno.'}))
    }
  })
  server.on('close',()=>db.close())
  return server
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const server=app()
  const host=process.env.HOST||(production?'0.0.0.0':'127.0.0.1')
  server.listen(Number(process.env.PORT||3000),host,()=>console.log('Kyze em '+(origin||'http://'+host+':'+server.address().port)))
  for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>server.close())
}

function localMedia(db){
  db.exec('CREATE TABLE IF NOT EXISTS local_media(key TEXT PRIMARY KEY,bytes BLOB NOT NULL)')
  // O armazenamento local compartilha a transação com a fila de limpeza.
  db.exec('BEGIN IMMEDIATE; DELETE FROM local_media WHERE key IN (SELECT object_key FROM media_removals); DELETE FROM media_removals; COMMIT')
  return {
    async get(key){const row=db.prepare('SELECT bytes FROM local_media WHERE key=?').get(key);return row?{body:row.bytes}:null},
    async put(key,bytes){db.prepare('INSERT INTO local_media VALUES(?,?)').run(key,bytes)},
    async delete(key){db.prepare('DELETE FROM local_media WHERE key=?').run(key)}
  }
}
