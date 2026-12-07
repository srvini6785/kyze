import http from 'node:http'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { openStore, categories } from './store.js'
import { listRequests, createRequest, changeRequest, rateRequest, transaction } from './requests.js'
import { paymentsEnabled, authenticateWebhook, checkout, refresh, webhook } from './asaas.js'

const production=process.env.NODE_ENV==='production'
const origin=process.env.PUBLIC_ORIGIN
if(production && (!origin || new URL(origin).protocol!=='https:' || new URL(origin).origin!==origin))throw Error('PUBLIC_ORIGIN deve conter a origem HTTPS, sem barra final.')
const securityFlag=origin?.startsWith('https://')?'; Secure':''

const derive = promisify(scrypt)
const digest = value => createHash('sha256').update(value).digest('hex')
const fail = (status, message) => { throw Object.assign(new Error(message), {status}) }
const field = (data,key,min,max) => {
  const value = typeof data[key] === 'string' ? data[key].trim() : ''
  if (value.length < min || value.length > max) fail(400,'Confira o campo '+key+'.')
  return value
}
const integer = (value,max) => {
  if (!Number.isSafeInteger(value) || value < 1 || value > max) fail(400,'Valor fora do intervalo.')
  return value
}
const assets = new Map([
  ['/fold.jpg',['../web/fold.jpg','image/jpeg']],
  ['/', ['../web/index.html','text/html; charset=utf-8']],
  ['/app.js',['../web/app.js','text/javascript; charset=utf-8']],
  ['/theme.js',['../web/theme.js','text/javascript; charset=utf-8']],
  ['/style.css',['../web/style.css','text/css; charset=utf-8']],
  ['/logo.png',['../logo.png','image/png']], ['/simbolo.png',['../simbolo.png','image/png']]
])
const catalog = `SELECT s.id,s.title,s.description,s.category,s.price,s.days,u.name FROM services s JOIN professionals p ON p.user_id=s.user_id JOIN users u ON u.id=s.user_id WHERE s.status='published' AND p.status='approved'`

export function app(file=process.env.DATABASE_FILE||'data/kyze.sqlite') {
  const db = openStore(file)
  const server = http.createServer(async (req,res) => {
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','same-origin')
    if(production)res.setHeader('Strict-Transport-Security','max-age=31536000')
    res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; form-action 'self'; object-src 'none'; base-uri 'none'")
    const json = (data,status=200) => { res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}); res.end(JSON.stringify(data)) }
    try {
      const url = new URL(req.url,'http://localhost')
      const path = url.pathname
      const method = req.method
      if(method==='GET' && path==='/healthz'){db.prepare('SELECT 1').get();return json({ok:true})}
      if (method==='GET' && assets.has(path)) {
        const [file,type] = assets.get(path)
        const bytes = await readFile(new URL(file,import.meta.url))
        res.writeHead(200,{'Content-Type':type}); res.end(bytes); return
      }
      const now = Date.now()
      const cookie = /(?:^|;\s*)kyze=([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie || '')
      const token = digest(cookie?.[1] || '')
      const user = db.prepare('SELECT u.id,u.name,u.email FROM sessions JOIN users u ON u.id=user_id WHERE token=? AND expires>?').get(token, now)
      let data = {}
      if (method==='POST') {
        if(path==='/api/asaas/webhook')authenticateWebhook(req.headers['asaas-access-token'])
        if (req.headers.origin && req.headers.origin !== (origin||'http://'+req.headers.host)) fail(403,'Origem inválida.')
        if (req.headers['content-type']?.split(';')[0] !== 'application/json') fail(415,'Envie JSON.')
        let size=0; const chunks=[]
        for await (const chunk of req) { size+=chunk.length; if(size>(path==='/api/asaas/webhook'?262144:32768)) fail(413,'Conteúdo muito grande.'); chunks.push(chunk) }
        try { data=JSON.parse(Buffer.concat(chunks).toString()) } catch { fail(400,'JSON inválido.') }
        if (!data || typeof data!=='object' || Array.isArray(data)) fail(400,'Dados inválidos.')
      }
      if(method==='POST' && path==='/api/asaas/webhook')return json(await webhook(db,data))
      if(method==='GET' && path==='/api/service'){
        const service=db.prepare(catalog+' AND s.id=?').get(integer(Number(url.searchParams.get('id')),2147483647))
        if(!service)fail(404,'Serviço indisponível.')
        const reviews=db.prepare("SELECT a.stars,a.body FROM ratings a JOIN requests r ON r.id=a.request WHERE r.service=? AND r.status='completed' AND r.payment='paid' ORDER BY a.created DESC LIMIT 50").all(service.id)
        return json({service,reviews})
      }
      if (method==='GET' && path==='/api/catalog') {
        const q=(url.searchParams.get('q')||'').slice(0,120)
        const cat=url.searchParams.get('category')||''
        const page=Math.max(1,Math.min(100000,parseInt(url.searchParams.get('page'),10)||1))
        const rows=db.prepare(catalog+" AND (instr(lower(s.title || ' ' || u.name),lower(?))>0) AND (?='' OR s.category=?) ORDER BY s.id DESC LIMIT 25 OFFSET ?").all(q,cat,cat,(page-1)*24)
        return json({categories,services:rows.slice(0,24),more:rows.length>24,page})
      }
      if (method==='POST' && ['/api/auth/register','/api/auth/login','/api/auth/recover'].includes(path)) {
        const client=process.env.TRUST_EDGE==='1'?(req.headers['x-kyze-client']||req.socket.remoteAddress):req.socket.remoteAddress
        const key=digest(path+client)
        db.prepare('DELETE FROM limits WHERE expires<=?').run(now)
        const attempt=db.prepare('INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').get(key,now+600000)
        if(attempt.count>25) fail(429,'Aguarde alguns minutos e tente novamente.')
        const email=field(data,'email',3,254).toLowerCase()
        if(!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400,'E-mail inválido.')
        const password=data.password
        if(typeof password!=='string'||!password.length||password.length>128) fail(400,'Senha inválida.')
        let account=db.prepare('SELECT * FROM users WHERE email=?').get(email)
        if(path.endsWith('/recover')){
          const code=digest(field(data,'code',32,128))
          if(password.length<12)fail(400,'Use pelo menos 12 caracteres na nova senha.')
          if(!account||!db.prepare('SELECT 1 FROM recovery WHERE user_id=? AND digest=?').get(account.id,code))fail(403,'Dados de recuperação inválidos.')
          const salt=randomBytes(16).toString('hex'), hash=await derive(password,salt,64)
          transaction(db,()=>{
            if(!db.prepare('DELETE FROM recovery WHERE user_id=? AND digest=?').run(account.id,code).changes)fail(409,'Código já utilizado.')
            db.prepare('UPDATE users SET password=? WHERE id=?').run(salt+'.'+hash.toString('hex'),account.id)
            db.prepare('DELETE FROM sessions WHERE user_id=?').run(account.id)
          })
        }else if(path.endsWith('/register')) {
          const name=field(data,'name',2,60)
          if(password.length<12) fail(400,'Use ao menos 12 caracteres na senha.')
          const salt=randomBytes(16).toString('hex')
          const hash=await derive(password,salt,64)
          const row=db.prepare('INSERT INTO users(name,email,password) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING RETURNING id').get(name,email,salt+'.'+hash.toString('hex'))
          if(!row) fail(409,'Não foi possível cadastrar este e-mail.')
          account=row
        } else {
          const [salt,hash]=(account?.password || 'unused.'+'0'.repeat(128)).split('.')
          const actual=await derive(password,salt,64)
          if(!timingSafeEqual(actual,Buffer.from(hash,'hex')) || !account) fail(401,'E-mail ou senha incorretos.')
        }
        const raw=randomBytes(32).toString('hex')
        db.prepare('DELETE FROM sessions WHERE expires<=? OR token=?').run(now,token)
        db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(raw),account.id,now+86400000)
        res.setHeader('Set-Cookie','kyze='+raw+'; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400'+securityFlag)
        return json({ok:true})
      }
      if(method==='GET' && path==='/api/me') return json({user:user||null})
      if(!user) fail(401,'Entre na sua conta.')
      const id=user.id
      if(method==='POST' && path==='/api/recovery-code'){
        const account=db.prepare('SELECT password FROM users WHERE id=?').get(id)
        const [salt,hash]=account.password.split('.')
        if(typeof data.password!=='string'||data.password.length>128||!timingSafeEqual(await derive(data.password,salt,64),Buffer.from(hash,'hex')))fail(403,'Senha incorreta.')
        const code=randomBytes(28).toString('hex')
        db.prepare('INSERT OR REPLACE INTO recovery VALUES(?,?)').run(id,digest(code))
        return json({code})
      }
      if(method==='POST' && path==='/api/submit-service'){
        const result=db.prepare("INSERT INTO service_reviews(service_id) SELECT id FROM services WHERE id=? AND user_id=? AND status='draft' ON CONFLICT DO NOTHING").run(integer(data.id,2147483647),id)
        if(!result.changes)fail(409,'Anúncio indisponível para envio.')
        return json({ok:true})
      }
      if(method==='GET' && path==='/api/orders')return json({...listRequests(db,id),paymentsEnabled,sellerShare:Number(process.env.SELLER_SHARE_BPS)||null})
      if(method==='POST' && path==='/api/orders')return json(createRequest(db,id,integer(data.id,2147483647),field(data,'brief',10,4000),data.price,data.days,data.scope,data.title),201)
      if(method==='POST' && path==='/api/order-action')return json(changeRequest(db,id,integer(data.id,2147483647),field(data,'action',1,20),field(data,'note',1,4000),Number(data.share)))
      if(method==='POST' && path==='/api/rate')return json(rateRequest(db,id,integer(data.id,2147483647),integer(data.stars,5),field(data,'body',3,2000)))
      if(method==='POST' && path==='/api/checkout')return json(await checkout(db,id,integer(data.id,2147483647)))
      if(method==='POST' && path==='/api/payment-refresh')return json(await refresh(db,id,integer(data.id,2147483647)))
      if(method==='GET' && path==='/api/conversations') return json(db.prepare(`
        SELECT c.id,s.title,u.name AS participant FROM conversations c
        JOIN services s ON s.id=c.service_id JOIN users u ON u.id=CASE WHEN c.buyer=? THEN c.seller ELSE c.buyer END
        WHERE c.buyer=? OR c.seller=? ORDER BY c.id DESC`).all(id,id,id))
      if(method==='POST' && path==='/api/conversations'){
        const service=integer(data.service,2147483647)
        const seller=db.prepare("SELECT s.user_id FROM services s JOIN professionals p ON p.user_id=s.user_id WHERE s.id=? AND s.status='published' AND p.status='approved'").get(service)
        if(!seller) fail(404,'Serviço indisponível.')
        if(seller.user_id===id) fail(400,'Este serviço é seu.')
        db.prepare('INSERT OR IGNORE INTO conversations(service_id,buyer,seller) VALUES(?,?,?)').run(service,id,seller.user_id)
        return json(db.prepare('SELECT id FROM conversations WHERE service_id=? AND buyer=?').get(service,id))
      }
      if(path==='/api/messages' && ['GET','POST'].includes(method)){
        const thread=integer(method==='GET'?Number(url.searchParams.get('thread')):data.thread,2147483647)
        if(!db.prepare('SELECT 1 FROM conversations WHERE id=? AND (buyer=? OR seller=?)').get(thread,id,id)) fail(404,'Conversa indisponível.')
        if(method==='GET'){
          const before=Number(url.searchParams.get('before')||Number.MAX_SAFE_INTEGER)
          const messages=db.prepare('SELECT m.id,u.name,m.body,m.created FROM messages m JOIN users u ON u.id=m.sender WHERE conversation=? AND m.id<? ORDER BY m.id DESC LIMIT 51').all(thread,integer(before,Number.MAX_SAFE_INTEGER))
          return json({more:messages.length>50,messages:messages.slice(0,50).reverse()})
        }
        db.prepare('INSERT INTO messages(conversation,sender,body) VALUES(?,?,?)').run(thread,id,field(data,'body',1,4000))
        return json({ok:true},201)
      }
      if(method==='POST' && path==='/api/logout') {
        db.prepare('DELETE FROM sessions WHERE token=?').run(token)
        res.setHeader('Set-Cookie','kyze=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'+securityFlag)
        return json({ok:true})
      }
      if(method==='GET' && path==='/api/panel') return json({
        profile:db.prepare('SELECT bio,status FROM professionals WHERE user_id=?').get(id)||null,
        services:db.prepare('SELECT s.*,v.submitted FROM services s LEFT JOIN service_reviews v ON v.service_id=s.id WHERE s.user_id=? ORDER BY s.id DESC').all(id),
        favorites:db.prepare(catalog+' AND s.id IN (SELECT service_id FROM favorites WHERE user_id=?)').all(id),
        tickets:db.prepare('SELECT id,subject,status FROM tickets WHERE user_id=? ORDER BY id DESC').all(id),
        replies:db.prepare('SELECT r.*,s.reply AS staff FROM replies r JOIN tickets t ON t.id=r.ticket_id LEFT JOIN staff_replies s ON s.reply=r.id WHERE t.user_id=? ORDER BY r.id').all(id)
      })
      if(method==='POST' && path==='/api/professional') {
        const bio=field(data,'bio',20,2000)
        db.prepare('INSERT INTO professionals(user_id,bio) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET bio=excluded.bio').run(id,bio)
        return json({ok:true})
      }
      if(method==='POST' && path==='/api/services') {
        if(!db.prepare('SELECT 1 FROM professionals WHERE user_id=?').get(id)) fail(403,'Preencha seu perfil profissional.')
        if(!categories.includes(data.category)) fail(400,'Categoria inválida.')
        const values=[field(data,'title',5,100),field(data,'description',20,4000),data.category,integer(data.price,100000000),integer(data.days,365)]
        if(data.id) {
          if(!db.prepare("UPDATE services SET title=?,description=?,category=?,price=?,days=? WHERE id=? AND user_id=? AND status='draft' AND id NOT IN (SELECT service_id FROM service_reviews)").run(...values,integer(data.id,2147483647),id).changes) fail(409,'Rascunho indisponível para edição.')
        } else db.prepare('INSERT INTO services(title,description,category,price,days,user_id) VALUES(?,?,?,?,?,?)').run(...values,id)
        return json({ok:true})
      }
      if(method==='POST' && path==='/api/favorites') {
        const service=integer(data.id,2147483647)
        if(!db.prepare(catalog+' AND s.id=?').get(service)) fail(404,'Serviço indisponível.')
        if(data.saved===true) db.prepare('INSERT OR IGNORE INTO favorites VALUES(?,?)').run(id,service)
        else if(data.saved===false) db.prepare('DELETE FROM favorites WHERE user_id=? AND service_id=?').run(id,service)
        else fail(400,'Seleção inválida.')
        return json({ok:true})
      }
      if(method==='POST' && path==='/api/tickets') {
        const subject=field(data,'subject',4,120), body=field(data,'body',5,4000)
        db.exec('BEGIN IMMEDIATE')
        try {
          const t=db.prepare('INSERT INTO tickets(user_id,subject) VALUES(?,?) RETURNING id').get(id,subject)
          db.prepare('INSERT INTO replies(ticket_id,body) VALUES(?,?)').run(t.id,body)
          db.exec('COMMIT')
        } catch(error) {db.exec('ROLLBACK'); throw error}
        return json({ok:true},201)
      }
      if(method==='POST' && path==='/api/reply') {
        const result=db.prepare("INSERT INTO replies(ticket_id,body) SELECT id,? FROM tickets WHERE id=? AND user_id=? AND status<>'Encerrado'").run(field(data,'body',1,4000),integer(data.id,2147483647),id)
        if(!result.changes) fail(404,'Chamado indisponível.')
        return json({ok:true})
      }
      fail(404,'Recurso indisponível.')
    } catch(error) {
      if(!error.status) console.error(error.name,error.code||'internal')
      if(!res.headersSent) json({error:error.status?error.message:'Erro interno.'},error.status||500)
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
