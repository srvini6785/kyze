import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { Buffer } from 'node:buffer'
import { handleTeamApi } from './team.js'
import { searchCatalog } from './catalog.js'
import { listRequests, createRequest, changeRequest, rateRequest, transaction } from './requests.js'
import { paymentsEnabled, authenticateWebhook, checkout, refresh, webhook } from './asaas.js'

const derive = promisify(scrypt)
const digest = value => createHash('sha256').update(value).digest('hex')
const fail = (status, message) => { throw Object.assign(new Error(message), {status}) }
const field = (data,key,min,max) => {
  const value = typeof data[key] === 'string' ? data[key].trim() : ''
  if (value.length < min || value.length > max) fail(400,'Confira o campo '+key+'.')
  return value
}
const onlyKeys=(data,allowed)=>{
  if(Object.keys(data||{}).some(key=>!allowed.includes(key)))fail(400,'Dados inválidos para esta operação.')
}
const rateLimit=(db,key,client,now,maximum)=>{
  const hash=digest(key+':'+String(client||'unknown'))
  const row=db.prepare('INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN expires<=? THEN 1 ELSE count+1 END,expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING count').get(hash,now+600000,now,now)
  if(row.count>maximum)fail(429,'Muitas solicitações. Aguarde alguns minutos e tente novamente.')
}
const integer = (value,max) => {
  if (!Number.isSafeInteger(value) || value < 1 || value > max) fail(400,'Valor fora do intervalo.')
  return value
}
const catalog = `SELECT s.id,s.title,s.description,s.category,s.price,s.days,u.name FROM services s JOIN professionals p ON p.user_id=s.user_id JOIN users u ON u.id=s.user_id WHERE s.status='published' AND p.status='approved'`

export async function handleApi(request, db, origin, client, env=process.env) {
  const url = new URL(request.url)
  const path = url.pathname
  const method = request.method
  const securityFlag = origin.startsWith('https://') ? '; Secure' : ''
  const headers = new Headers({
    'Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff',
    'X-Frame-Options':'DENY',
    'Referrer-Policy':'strict-origin-when-cross-origin',
    'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy':"default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'"
  })
  if(origin.startsWith('https://'))headers.set('Strict-Transport-Security','max-age=31536000')
  const json = (data, status=200) => Response.json(data, {status, headers})
  const activeCategories=()=>db.prepare('SELECT name FROM category_catalog WHERE active=1 ORDER BY sort_order,name').all().map(item=>item.name)
  try {
    if(method==='GET' && path==='/healthz'){db.prepare('SELECT 1').get();return json({ok:true})}
    const now = Date.now()
    const cookie = /(?:^|;\s*)kyze=([0-9a-f]{64})(?:;|$)/.exec(request.headers.get('cookie') || '')
    const token = digest(cookie?.[1] || '')
    const user = db.prepare('SELECT u.id,u.name,u.email FROM sessions JOIN users u ON u.id=user_id WHERE token=? AND expires>?').get(token, now)
    let data = {}
    if (method==='POST') {
      if(path==='/api/asaas/webhook')authenticateWebhook(request.headers.get('asaas-access-token'))
      if (request.headers.has('origin') && request.headers.get('origin') !== origin) fail(403,'Origem inválida.')
      if (path!=='/api/asaas/webhook' && request.headers.get('sec-fetch-site')==='cross-site') fail(403,'Origem inválida.')
      if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') fail(415,'Envie JSON.')
      let size=0; const chunks=[]
      for await (const chunk of request.body || []) { size+=chunk.length; if(size>(path==='/api/asaas/webhook'?262144:32768)) fail(413,'Conteúdo muito grande.'); chunks.push(chunk) }
      try { data=JSON.parse(Buffer.concat(chunks).toString()) } catch { fail(400,'JSON inválido.') }
      if (!data || typeof data!=='object' || Array.isArray(data)) fail(400,'Dados inválidos.')
    }
    if(method==='POST' && path==='/api/asaas/webhook')return json(await webhook(db,data))
    if(path.startsWith('/api/team/')){
      const response=await handleTeamApi({request,method,path,data,db,user,authToken:token,origin,client,now,env,headers})
      if(response)return json(response.body,response.status||200)
    }
    if(method==='GET' && path==='/api/categories')return json({categories:activeCategories()})
    if(method==='GET' && path==='/api/service'){
      const service=db.prepare(catalog+' AND s.id=?').get(integer(Number(url.searchParams.get('id')),2147483647))
      if(!service)fail(404,'Serviço indisponível.')
      const reviews=db.prepare("SELECT a.stars,a.body FROM ratings a JOIN requests r ON r.id=a.request WHERE r.service=? AND r.status='completed' AND r.payment='paid' ORDER BY a.created DESC LIMIT 50").all(service.id)
      const owned=Boolean(user && db.prepare('SELECT 1 FROM services WHERE id=? AND user_id=?').get(service.id,user.id))
      return json({service,reviews,owned})
    }
    if (method==='GET' && path==='/api/catalog') {
      return json({categories:activeCategories(),...searchCatalog(db,url.searchParams)})
    }
    if (method==='POST' && ['/api/auth/register','/api/auth/login','/api/auth/recover'].includes(path)) {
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
        if(!db.prepare('SELECT 1 FROM users WHERE id=? AND password=?').get(account.id,account.password))fail(401,'A senha mudou. Entre novamente.')
      }
      const raw=randomBytes(32).toString('hex')
      db.prepare('DELETE FROM sessions WHERE expires<=? OR token=?').run(now,token)
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(raw),account.id,now+86400000)
      headers.set('Set-Cookie','kyze='+raw+'; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400'+securityFlag)
      return json({ok:true})
    }
    if(method==='GET' && path==='/api/me') return json({user:user||null})
    if(!user) fail(401,'Entre na sua conta.')
    const id=user.id
    if(method==='GET' && path==='/api/favorite-ids'){
      return json({favorites:db.prepare('SELECT service_id AS id FROM favorites WHERE user_id=?').all(id)})
    }
    if(method==='POST' && path==='/api/logout-others'){
      const removed=db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>? AND expires>?').run(id,token,now).changes
      return json({removed})
    }
    if(method==='GET' && path==='/api/session-count'){
      return json({others:db.prepare('SELECT count(*) AS n FROM sessions WHERE user_id=? AND token<>? AND expires>?').get(id,token,now).n})
    }
    if(method==='POST' && ['/api/recovery-code','/api/change-password'].includes(path)){
      const key=digest('recovery-code/'+id)
      const attempts=db.prepare('INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN expires<=? THEN 1 ELSE count+1 END, expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING count').get(key,now+600000,now,now)
      if(attempts.count>8)fail(429,'Aguarde dez minutos antes de tentar novamente.')
      const account=db.prepare('SELECT password FROM users WHERE id=?').get(id)
      const [salt,hash]=account.password.split('.')
      if(typeof data.password!=='string'||data.password.length>128||!timingSafeEqual(await derive(data.password,salt,64),Buffer.from(hash,'hex')))fail(403,'Senha incorreta.')
      let replacement
      if(path==='/api/change-password'){
        if(typeof data.newPassword!=='string'||data.newPassword.length<12||data.newPassword.length>128||data.newPassword===data.password)fail(400,'Escolha uma nova senha diferente da atual, com 12 a 128 caracteres.')
        const salt=randomBytes(16).toString('hex')
        replacement=salt+'.'+(await derive(data.newPassword,salt,64)).toString('hex')
      }
      if(!db.prepare('SELECT 1 FROM sessions JOIN users ON users.id=user_id WHERE token=? AND expires>? AND password=?').get(token,Date.now(),account.password))fail(401,'Entre novamente.')
      if(replacement){
        const raw=randomBytes(32).toString('hex')
        transaction(db,()=>{
          db.prepare('UPDATE users SET password=? WHERE id=?').run(replacement,id)
          db.prepare('DELETE FROM recovery WHERE user_id=?').run(id)
          db.prepare('DELETE FROM sessions WHERE user_id=?').run(id)
          db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(raw),id,Date.now()+86400000)
        })
        headers.set('Set-Cookie','kyze='+raw+'; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400'+securityFlag)
        return json({ok:true})
      }
      const code=randomBytes(28).toString('hex')
      db.prepare('INSERT OR REPLACE INTO recovery VALUES(?,?)').run(id,digest(code))
      return json({code})
    }
    if(method==='POST' && path==='/api/submit-service'){
      onlyKeys(data,['id'])
      rateLimit(db,'submit-service:'+id,client,now,20)
      const service=integer(data.id,2147483647)
      transaction(db,()=>{
        const result=db.prepare("INSERT INTO service_reviews(service_id) SELECT id FROM services WHERE id=? AND user_id=? AND status='draft' ON CONFLICT DO NOTHING").run(service,id)
        if(!result.changes)fail(409,'Anúncio indisponível para envio.')
        db.prepare("INSERT INTO service_review_state(service_id,professional,state,note,updated) VALUES(?,?,'pending','',CURRENT_TIMESTAMP) ON CONFLICT(service_id) DO UPDATE SET professional=excluded.professional,state='pending',note='',updated=CURRENT_TIMESTAMP").run(service,id)
      })
      return json({ok:true,status:'pending'})
    }
    if(method==='GET' && path==='/api/orders')return json({...listRequests(db,id),paymentsEnabled,sellerShare:Number(process.env.SELLER_SHARE_BPS)||null})
    if(method==='POST' && path==='/api/orders')return json(createRequest(db,id,integer(data.id,2147483647),field(data,'brief',10,4000),data.price,data.days,data.scope,data.title),201)
    if(method==='POST' && path==='/api/order-action')return json(changeRequest(db,id,integer(data.id,2147483647),field(data,'action',1,20),field(data,'note',1,4000),Number(data.share)))
    if(method==='POST' && path==='/api/rate')return json(rateRequest(db,id,integer(data.id,2147483647),integer(data.stars,5),field(data,'body',3,2000)))
    if(method==='POST' && path==='/api/checkout')return json(await checkout(db,id,integer(data.id,2147483647)))
    if(method==='POST' && path==='/api/payment-refresh')return json(await refresh(db,id,integer(data.id,2147483647)))
    if(method==='GET' && path==='/api/conversations') return json(db.prepare(`
      SELECT c.id,s.title,u.name AS participant,substr(last.body,1,90) AS preview,last.created AS updated,
        (SELECT COUNT(*) FROM messages m WHERE m.conversation=c.id AND m.sender<>? AND m.id>coalesce(seen.last_seen,0)) AS unread
      FROM conversations c
      JOIN services s ON s.id=c.service_id JOIN users u ON u.id=CASE WHEN c.buyer=? THEN c.seller ELSE c.buyer END
      LEFT JOIN conversation_reads seen ON seen.conversation=c.id AND seen.reader=?
      LEFT JOIN messages last ON last.id=(SELECT max(m.id) FROM messages m WHERE m.conversation=c.id)
      WHERE c.buyer=? OR c.seller=? ORDER BY last.id DESC,c.id DESC`).all(id,id,id,id,id))
    if(method==='POST' && path==='/api/messages/read'){
      const thread=integer(data.thread,2147483647),last=integer(data.last,Number.MAX_SAFE_INTEGER)
      const result=db.prepare(`INSERT INTO conversation_reads(conversation,reader,last_seen)
        SELECT c.id,?,m.id FROM conversations c JOIN messages m ON m.conversation=c.id
        WHERE c.id=? AND m.id=? AND (c.buyer=? OR c.seller=?)
        ON CONFLICT(conversation,reader) DO UPDATE SET last_seen=max(last_seen,excluded.last_seen)`).run(id,thread,last,id,id)
      if(!result.changes)fail(404,'Mensagem indisponível.')
      return json({ok:true})
    }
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
          const messages=db.prepare('SELECT m.id,u.name,m.body,m.created,m.sender=? AS mine FROM messages m JOIN users u ON u.id=m.sender WHERE conversation=? AND m.id<? ORDER BY m.id DESC LIMIT 51').all(id,thread,integer(before,Number.MAX_SAFE_INTEGER))
        return json({more:messages.length>50,messages:messages.slice(0,50).reverse()})
      }
      db.prepare('INSERT INTO messages(conversation,sender,body) VALUES(?,?,?)').run(thread,id,field(data,'body',1,4000))
      return json({ok:true},201)
    }
    if(method==='POST' && path==='/api/logout') {
      db.prepare('DELETE FROM sessions WHERE token=?').run(token)
      headers.set('Set-Cookie','kyze=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'+securityFlag)
      return json({ok:true})
    }
    if(method==='GET' && path==='/api/panel'){
      const view=url.searchParams.get('view')||'all'
      if(!['all','painel','profissional','atendimento'].includes(view))fail(400,'Área inválida.')
      const panel={}
      if(view==='all'||view==='painel'||view==='profissional'){
        panel.profile=db.prepare('SELECT bio,status FROM professionals WHERE user_id=?').get(id)||null
      }
      if(view==='all'||view==='profissional'){
        panel.services=db.prepare('SELECT s.*,v.submitted,r.state AS reviewState,r.note AS reviewNote FROM services s LEFT JOIN service_reviews v ON v.service_id=s.id LEFT JOIN service_review_state r ON r.service_id=s.id WHERE s.user_id=? ORDER BY s.id DESC').all(id)
      }
      if(view==='all'||view==='painel'){
        panel.favorites=db.prepare(catalog+' AND s.id IN (SELECT service_id FROM favorites WHERE user_id=?)').all(id)
      }
      if(view==='all'||view==='atendimento'){
        panel.tickets=db.prepare('SELECT id,subject,status FROM tickets WHERE user_id=? ORDER BY id DESC').all(id)
        panel.replies=db.prepare('SELECT r.*,s.reply AS staff FROM replies r JOIN tickets t ON t.id=r.ticket_id LEFT JOIN staff_replies s ON s.reply=r.id WHERE t.user_id=? ORDER BY r.id').all(id)
      }
      return json(panel)
    }
    if(method==='POST' && path==='/api/professional') {
      const bio=field(data,'bio',20,2000)
      db.prepare('INSERT INTO professionals(user_id,bio) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET bio=excluded.bio').run(id,bio)
      return json({ok:true})
    }
    if(method==='POST' && path==='/api/services') {
      onlyKeys(data,['id','title','description','category','price','days'])
      rateLimit(db,'services:'+id,client,now,40)
      if(!db.prepare('SELECT 1 FROM professionals WHERE user_id=?').get(id)) fail(403,'Preencha seu perfil profissional.')
      if(!activeCategories().includes(data.category)) fail(400,'Categoria inválida.')
      const values=[field(data,'title',5,100),field(data,'description',20,4000),data.category,integer(data.price,100000000),integer(data.days,365)]
      if(data.id) {
        if(!db.prepare("UPDATE services SET title=?,description=?,category=?,price=?,days=? WHERE id=? AND user_id=? AND status='draft' AND id NOT IN (SELECT service_id FROM service_reviews)").run(...values,integer(data.id,2147483647),id).changes) fail(409,'Rascunho indisponível para edição.')
      } else db.prepare('INSERT INTO services(title,description,category,price,days,user_id) VALUES(?,?,?,?,?,?)').run(...values,id)
      return json({ok:true})
    }
    if(method==='POST' && path==='/api/service-action') {
      if(Object.keys(data).some(key=>!['id','action'].includes(key)))fail(400,'Dados inválidos para esta operação.')
      const service=integer(data.id,2147483647)
      const action=field(data,'action',4,16)
      if(!['pause','republish','duplicate','delete'].includes(action))fail(400,'Operação de anúncio inválida.')
      const key=digest('service-action/'+id+'/'+client)
      const attempt=db.prepare('INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN expires<=? THEN 1 ELSE count+1 END, expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING count').get(key,now+600000,now,now)
      if(attempt.count>40)fail(429,'Muitas alterações de anúncio. Aguarde alguns minutos e tente novamente.')
      const owned=db.prepare('SELECT id,user_id,title,description,category,price,days,status FROM services WHERE id=? AND user_id=?').get(service,id)
      if(!owned)fail(404,'Anúncio indisponível para esta conta.')
      if(action==='pause'){
        transaction(db,()=>{
          const active=db.prepare("SELECT 1 FROM requests WHERE service=? AND status IN ('requested','awaiting_payment','in_progress','revision_requested','delivered','disputed') LIMIT 1").get(service)
          if(active)fail(409,'Este anúncio possui uma contratação em andamento. Finalize-a antes de pausar.')
          const changed=db.prepare("UPDATE services SET status='archived' WHERE id=? AND user_id=? AND status='published'").run(service,id)
          if(!changed.changes)fail(409,'Somente anúncios publicados podem ser pausados.')
        })
        return json({ok:true,status:'archived'})
      }
      if(action==='republish'){
        if(!db.prepare("SELECT 1 FROM professionals WHERE user_id=? AND status='approved'").get(id))fail(403,'Seu perfil profissional precisa estar aprovado para republicar.')
        const changed=db.prepare("UPDATE services SET status='published' WHERE id=? AND user_id=? AND status='archived'").run(service,id)
        if(!changed.changes)fail(409,'Somente anúncios pausados podem ser republicados.')
        return json({ok:true,status:'published'})
      }
      if(action==='duplicate'){
        const copy=db.prepare("INSERT INTO services(user_id,title,description,category,price,days,status) SELECT user_id,title,description,category,price,days,'draft' FROM services WHERE id=? AND user_id=? RETURNING id").get(service,id)
        if(!copy)fail(404,'Anúncio indisponível para duplicação.')
        return json({ok:true,id:copy.id,status:'draft'},201)
      }
      transaction(db,()=>{
        const removable=db.prepare("SELECT 1 FROM services WHERE id=? AND user_id=? AND status IN ('draft','archived') AND NOT EXISTS(SELECT 1 FROM service_reviews WHERE service_id=services.id) AND NOT EXISTS(SELECT 1 FROM requests WHERE service=services.id) AND NOT EXISTS(SELECT 1 FROM conversations WHERE service_id=services.id)").get(service,id)
        if(!removable)fail(409,'Este anúncio está publicado, em análise ou tem conversas/contratações vinculadas.')
        db.prepare('DELETE FROM favorites WHERE service_id=?').run(service)
        db.prepare('DELETE FROM services WHERE id=? AND user_id=?').run(service,id)
      })
      return json({ok:true,deleted:true})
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
      onlyKeys(data,['subject','body'])
      rateLimit(db,'tickets:create:'+id,client,now,10)
      const subject=field(data,'subject',4,120), body=field(data,'body',5,4000)
      const ticket=transaction(db,()=>{
        const t=db.prepare('INSERT INTO tickets(user_id,subject) VALUES(?,?) RETURNING id').get(id,subject)
        db.prepare('INSERT INTO replies(ticket_id,body) VALUES(?,?)').run(t.id,body)
        db.prepare("INSERT INTO ticket_events(ticket,actor,action,note) VALUES(?,?,'ticket.created','Cliente abriu um chamado')").run(t.id,id)
        return t.id
      })
      return json({ok:true,ticketId:ticket},201)
    }
    if(method==='POST' && path==='/api/reply') {
      onlyKeys(data,['id','body'])
      rateLimit(db,'tickets:reply:'+id,client,now,30)
      const ticket=integer(data.id,2147483647)
      const body=field(data,'body',1,4000)
      transaction(db,()=>{
        const changed=db.prepare("INSERT INTO replies(ticket_id,body) SELECT id,? FROM tickets WHERE id=? AND user_id=? AND status NOT IN ('Encerrado','Resolvido')").run(body,ticket,id)
        if(!changed.changes)fail(404,'Chamado indisponível ou encerrado.')
        const claim=db.prepare('SELECT operator FROM ticket_claims WHERE ticket=?').get(ticket)
        db.prepare("UPDATE tickets SET status=? WHERE id=? AND user_id=?").run(claim?'Em atendimento':'Aberto',ticket,id)
        if(claim)db.prepare('UPDATE ticket_claims SET last_activity=? WHERE ticket=?').run(Date.now(),ticket)
        db.prepare("INSERT INTO ticket_events(ticket,actor,action,note) VALUES(?,?,'customer.reply','Cliente enviou uma mensagem')").run(ticket,id)
      })
      return json({ok:true})
    }
    fail(404,'Recurso indisponível.')
  } catch(error) {
    if(!error.status) console.error(error.name,error.code||'internal')
    return json({error:error.status?error.message:'Erro interno.'},error.status||500)
  }
}
