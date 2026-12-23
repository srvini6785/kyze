import {enqueueRemoval,removeMedia} from './media-cleanup.js'
import {available,identity,pendingIdentity,consumeIdentity,linkedUser,socialOnly} from './identity.js'
import {accessMethods,manageAccess} from './auth-methods.js'
import {accept,manifest,checkUpdates,library,scheduled} from './governance.js'
import {accountApi,dashboardData,restricted,attachments} from './account.js'
import {profileData,listingData,taxonomy,clean} from './discovery.js'
import { createHash, randomBytes } from 'node:crypto'
import {passwordHash,verifyPassword,invalidate,recordChange,remoteReset} from './recovery.js'
import { Buffer } from 'node:buffer'
import { handleTeamApi, allowAttachment } from './team.js'
import {profile as readProfile,saveProfile,decorateServices} from './profiles.js'
import { processImage,SERVICE_IMAGE_LIMIT,SERVICE_IMAGE_COUNT,SERVICE_IMAGE_QUOTA } from './images.js'
import { searchCatalog } from './catalog.js'
import {manageBoost,offers,impressions} from './boost.js'
import { listRequests, createRequest, changeRequest, rateRequest, transaction } from './requests.js'
import { stripeConfig, connect, checkout, webhook } from './stripe.js'

const digest = value => createHash('sha256').update(value).digest('hex')
const fail = (status, message) => { throw Object.assign(new Error(message), {status}) }
const field = (data,key,min,max) => {
  const value = typeof data[key] === 'string' ? data[key].trim() : ''
  if(['name','title','description','bio'].includes(key)&&/[^\p{L}\p{N}\p{M}\p{P}\p{S}\p{Zs}\r\n\t]|[<>]/u.test(value))fail(400,'Use texto simples.')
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
async function readBoundedBody(request,limit){
  const declared=Number(request.headers.get('content-length'))
  if(Number.isSafeInteger(declared)&&declared>limit)fail(413,'O arquivo excede o limite permitido.')
  const reader=request.body?.getReader()
  if(!reader)return new Uint8Array()
  const chunks=[]
  let size=0
  try{
    while(true){
      const {done,value}=await reader.read()
      if(done)break
      size+=value.byteLength
      if(size>limit){await reader.cancel();fail(413,'O arquivo excede o limite permitido.')}
      chunks.push(value)
    }
  }finally{reader.releaseLock()}
  const output=new Uint8Array(size)
  let offset=0
  for(const chunk of chunks){output.set(chunk,offset);offset+=chunk.byteLength}
  return output
}
function imageGroups(db,serviceIds){
  if(!serviceIds.length)return new Map()
  if(serviceIds.length>90){
    const merged=new Map()
    for(let i=0;i<serviceIds.length;i+=90)for(const [id,images] of imageGroups(db,serviceIds.slice(i,i+90)))merged.set(id,images)
    return merged
  }
  const placeholders=serviceIds.map(()=>'?').join(',')
  const rows=db.prepare("SELECT id,service_id AS serviceId,position,content_type AS contentType FROM service_images WHERE state='ready' AND service_id IN ("+placeholders+") ORDER BY service_id,position,id").all(...serviceIds)
  const grouped=new Map()
  for(const row of rows){
    if(!grouped.has(row.serviceId))grouped.set(row.serviceId,[])
    grouped.get(row.serviceId).push({...row,url:'/api/service-images/'+row.id})
  }
  return grouped
}
const integer = (value,max) => {
  if (!Number.isSafeInteger(value) || value < 1 || value > max) fail(400,'Valor fora do intervalo.')
  return value
}
const catalog = `SELECT s.id,s.title,s.description,s.category,s.price,s.days,u.name,s.user_id AS seller,exposure.service_id IS NOT NULL featured FROM public_services s LEFT JOIN active_service_exposure exposure ON exposure.service_id=s.id JOIN professionals p ON p.user_id=s.user_id JOIN users u ON u.id=s.user_id WHERE s.status='published' AND p.status='approved'`

export async function handleApi(request, db, origin, client, env=process.env) {
  const url = new URL(request.url)
  const path = url.pathname
  const method = request.method
  const securityFlag = origin.startsWith('https://') ? '; Secure' : ''
  const requestId=randomBytes(12).toString('hex')
  const headers = new Headers({
    'X-Request-Id':requestId,'X-Robots-Tag':'noindex',
    'Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff',
    'X-Frame-Options':'DENY',
    'Referrer-Policy':'strict-origin-when-cross-origin',
    'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy':"default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'"
  })
  if(origin.startsWith('https://'))headers.set('Strict-Transport-Security','max-age=31536000')
  const json = (data, status=200) => Response.json(data, {status, headers})
  const activeCategories=()=>taxonomy(db).map(c=>c.name)
  try {
    if(method==='GET' && path==='/healthz'){db.prepare('SELECT 1').get();return json({ok:true})}
    const now = Date.now()
    scheduled(db,env,now)
    const cookie = /(?:^|;\s*)kyze=([0-9a-f]{64})(?:;|$)/.exec(request.headers.get('cookie') || '')
    const token = digest(cookie?.[1] || '')
    const user = db.prepare('SELECT u.id,u.name,u.email FROM sessions JOIN users u ON u.id=user_id WHERE token=? AND expires>?').get(token, now)
    if(path.startsWith('/api/identity/')){
      rateLimit(db,'identity',client,now,30)
      return await identity({db,env,request,url,headers,now,readBoundedBody,user,token})
    }
    let data = {}
    let uploadForm=null
    if (method==='POST') {
      if(path==='/api/stripe/webhook')return json(webhook(db,await readBoundedBody(request,524288),request.headers.get('Stripe-Signature'),env))
      if (request.headers.has('origin') && request.headers.get('origin') !== origin) fail(403,'Origem inválida.')
      if (request.headers.get('sec-fetch-site')==='cross-site') fail(403,'Origem inválida.')
      if(path==='/api/service-images'){
        if(request.headers.get('origin')!==origin)fail(403,'Origem inválida.')
        if(!user)fail(401,'Entre na sua conta.')
        rateLimit(db,'media-upload:ip',client,now,80)
        if(request.headers.get('content-type')?.split(';')[0]!=='multipart/form-data')fail(415,'Envie uma imagem JPEG, PNG ou WebP.')
        const bytes=await readBoundedBody(request,SERVICE_IMAGE_LIMIT+65536)
        const requestHeaders=new Headers(request.headers)
        requestHeaders.delete('content-length')
        try{uploadForm=await new Request(request.url,{method:'POST',headers:requestHeaders,body:bytes}).formData()}catch{fail(400,'O formulário da imagem está inválido.')}
      }else{
        if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') fail(415,'Envie JSON.')
        let size=0; const chunks=[]
        for await (const chunk of request.body || []) { size+=chunk.length; if(size>(path==='/api/attachments'?810000:path==='/api/team/legal'?92000:32768)) fail(413,'Conteúdo muito grande.'); chunks.push(chunk) }
        try { data=JSON.parse(Buffer.concat(chunks).toString()) } catch { fail(400,'JSON inválido.') }
        if (!data || typeof data!=='object' || Array.isArray(data)) fail(400,'Dados inválidos.')
      }
    }
    if(path==='/api/owner-reset'&&method==='POST'&&env.OWNER_RESET_GRANT){
      rateLimit(db,'owner-reset',client,now,5)
      onlyKeys(data,['hash'])
      return json(remoteReset(db,request,data,env,now))
    }
    if(user&&method==='POST'&&!db.prepare('SELECT 1 FROM sessions WHERE token=? AND user_id=? AND expires>?').get(token,user.id,Date.now()))fail(401,'Entre novamente.')
    if(user){
      const reset=db.prepare('SELECT MAX(expires) AS expires FROM owner_resets WHERE user_id=? AND must_change_password=1').get(user.id)
      if(reset.expires){
        if(reset.expires<=Date.now())fail(401,'A senha temporária expirou.')
        user.must_change_password=true
        if(!['/api/me','/api/change-password','/api/logout'].includes(path))fail(403,'Troque a senha temporária para continuar.')
      }
    }
    if(user&&restricted(db,user.id)){
      user.restricted=true
      // Keep access to existing obligations, security settings and appeals.
      const reads=['me','privacy','legal','tickets','orders','panel','notices','session-count','attachments','categories','catalog','service','service-images']
      const writes=['logout','cases','case-response','export','tickets','reply','order-note','accept','notices','change-password','recovery-code','session-revoke','logout-others','reopen','preferences','access-cancel']
      const allowed=method==='GET'?reads.includes(path.slice(5)):method==='POST'&&(writes.includes(path.slice(5))||
        path==='/api/access-methods'&&['password','unlink'].includes(data.action)||
        path==='/api/order-action'&&['cancel','deliver','complete','revise','dispute'].includes(data.action))
      if(!allowed)fail(403,'Conta com acesso restrito. Consulte Privacidade para recorrer.')
    }
    const allowed={
      '/api/favorites':['id','saved'],'/api/messages':['thread','body','nonce'],'/api/messages/read':['thread','last'],
      '/api/conversations':['service'],'/api/rate':['id','stars','body'],'/api/professional':['bio','info','signature'],
      '/api/logout':[],'/api/logout-others':[]
    }
    if(method==='POST'&&Object.hasOwn(allowed,path))onlyKeys(data,allowed[path])
    if(user&&method==='POST')rateLimit(db,'mutation:'+user.id,client,now,250)
    if(method==='GET'&&path==='/api/legal'){
      const member=user&&db.prepare("SELECT 1 FROM staff_members WHERE user_id=? AND state='active'").get(user.id)
      return json(library(db,env,user,url.searchParams,Boolean(member)))
    }
    if(method==='GET'&&path==='/api/access-options'){
      const flow=pendingIdentity(db,request,now)
      const providers=available(env)
      const pending=flow&&providers.includes(flow.provider)?{provider:flow.provider,registered:Boolean(linkedUser(db,flow))}:null
      return json({providers,docs:manifest(db,'cadastro'),pending,setup:['development','staging'].includes(env.KYZE_ENVIRONMENT)})
    }
    if(method==='POST'&&path==='/api/access-cancel'){
      onlyKeys(data,[])
      const flow=pendingIdentity(db,request,now,user?token:'')
      if(flow)db.prepare('DELETE FROM oauth_pending WHERE state=?').run(flow.state)
      return json({ok:true})
    }
    const decorate=rows=>decorateServices(db,rows,imageGroups)
    if(method==='GET'&&['/api/catalog','/api/profile','/api/service'].includes(path))rateLimit(db,'browse',client,now,600)
    if(path==='/api/profile'){
      if(method==='GET')return json(readProfile(db,user,url.searchParams.get('username'),decorate,url.searchParams.get('page')))
      if(method==='POST'){
        if(!user)fail(401,'Entre na sua conta.')
        rateLimit(db,'profile',user.id,now,20)
        return json(saveProfile(db,user.id,data))
      }
    }
    if(method==='POST'&&path==='/api/attachments'&&user)rateLimit(db,'attachment',user.id,now,30)
    if(path==='/api/attachments'&&['GET','POST'].includes(method))return await attachments({env,db,user,data,method,url,headers,now,json,allow:row=>allowAttachment(db,request,user,token,now,row)})
    if(user&&['privacy','case-response','export','preferences','notices','session-revoke','reopen','cases','accept','order-note'].includes(path.slice(5))&&path.startsWith('/api/')){
      const response=await accountApi({db,user,token,request,method,path,data,env,now,url,rate:(k,n)=>rateLimit(db,k,client,now,n)})
      if(response)return json(response)
    }
    if(path.startsWith('/api/team/')){
      const response=await handleTeamApi({request,method,path,data,db,user,authToken:token,origin,client,now,env,headers})
      if(response)return json(response.body,response.status||200)
    }
    if(method==='GET' && path==='/api/categories')return json({categories:activeCategories(),facets:taxonomy(db)})
    const imagePath=path.match(/^\/api\/service-images\/([1-9]\d{0,9})$/)
    if(method==='GET'&&imagePath){
      const image=db.prepare("SELECT i.object_key AS objectKey,i.content_type AS contentType,i.size,s.status AS serviceStatus,p.status AS profileStatus,s.user_id AS owner FROM service_images i JOIN services s ON s.id=i.service_id JOIN professionals p ON p.user_id=s.user_id WHERE i.id=? AND i.state='ready'").get(integer(Number(imagePath[1]),2147483647))
      if(!image)fail(404,'Imagem indisponível.')
      const publicImage=image.serviceStatus==='published'&&image.profileStatus==='approved'&&db.prepare('SELECT 1 FROM public_services WHERE id=(SELECT service_id FROM service_images WHERE id=?)').get(+imagePath[1])
      if(!publicImage&&(!user||user.id!==image.owner))fail(404,'Imagem indisponível.')
      if(!env.MEDIA)fail(503,'O armazenamento de imagens está indisponível.')
      const object=await env.MEDIA.get(image.objectKey)
      if(!object)fail(404,'Imagem indisponível.')
      const imageHeaders=new Headers(headers)
      imageHeaders.set('Content-Type',image.contentType)
      imageHeaders.set('Content-Length',String(image.size))
      imageHeaders.set('Content-Disposition','inline; filename="kyze-image"')
      imageHeaders.set('Cross-Origin-Resource-Policy','same-origin')
      imageHeaders.set('Cache-Control',publicImage?'public, max-age=0, must-revalidate':'private, no-store')
      if(object.httpEtag)imageHeaders.set('ETag',object.httpEtag)
      return new Response(object.body,{status:200,headers:imageHeaders})
    }
    if(method==='GET' && path==='/api/service'){
      const service=db.prepare(catalog+' AND s.id=?').get(integer(Number(url.searchParams.get('id')),2147483647))
      if(!service)fail(404,'Serviço indisponível.')
      const reviews=db.prepare("SELECT request,stars,body FROM public_ratings WHERE service=? ORDER BY created DESC LIMIT 50").all(service.id)
      const details=db.prepare("SELECT info FROM listing_details WHERE service=?").get(service.id)?.info
      const profile=db.prepare("SELECT coalesce(json_extract(i.info,'$.bio'),p.bio) bio,CASE WHEN json_extract(i.info,'$.showLocation')=0 THEN json_remove(pp.info,'$.city','$.state','$.region','$.country') ELSE pp.info END info FROM professionals p LEFT JOIN public_profiles pp USING(user_id) LEFT JOIN identities_public i USING(user_id) WHERE p.user_id=?").get(service.seller)
      const pictures=db.prepare("SELECT id,kind FROM attachments WHERE target=? AND kind IN ('foto','capa') AND NOT EXISTS(SELECT 1 FROM identities_public i WHERE i.user_id=attachments.target AND json_extract(i.info,'$.showPictures')=0)").all(service.seller)
      const related=db.prepare(catalog+' AND s.category=? AND s.id<>? ORDER BY s.id DESC LIMIT 3').all(service.category,service.id)
      const owned=Boolean(user && db.prepare('SELECT 1 FROM services WHERE id=? AND user_id=?').get(service.id,user.id))
      const [listing,...others]=decorate([service,...related])
      return json({service:{...listing,info:JSON.parse(details||'{}'),revision:details?digest(details):'',profile:{bio:profile.bio,...JSON.parse(profile.info||'{}'),pictures}},reviews,owned,related:others,docs:manifest(db,'pedido'),saved:!!(user&&db.prepare('SELECT 1 FROM favorites WHERE user_id=? AND service_id=?').get(user.id,service.id))})
    }
    if (method==='GET' && path==='/api/catalog') {
      const result=searchCatalog(db,url.searchParams)
      return json({categories:result.facets.map(c=>c.name),...result,services:impressions(db,decorate(result.services),user,now)})
    }
    function openSession(account){
      const raw=randomBytes(32).toString('hex')
      db.prepare('DELETE FROM sessions WHERE expires<=? OR token=?').run(now,token)
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(raw),account.id,now+86400000)
      const agent=request.headers.get('user-agent')||''
      const device=agent.match(/Edg|Firefox|Chrome|Safari/)?.[0]||'Navegador'
      db.prepare('INSERT INTO session_info VALUES(?,?,?)').run(digest(raw),device,now)
      headers.set('Set-Cookie','kyze='+raw+'; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400'+securityFlag)
      return json({ok:true})
    }
    if(method==='POST'&&path==='/api/auth/social'){
      rateLimit(db,'social',client,now,25)
      if(user)fail(409,'Saia da conta atual antes de entrar com outra identidade.')
      onlyKeys(data,['name','signature'])
      const flow=pendingIdentity(db,request,now)
      if(!flow||!available(env).includes(flow.provider))fail(401,'A confirmação expirou. Entre novamente.')
      return transaction(db,()=>{
        consumeIdentity(db,flow,'login')
        let account=linkedUser(db,flow)
        if(!account){
          if(!flow.email)fail(403,'O provedor não confirmou o e-mail. Use a entrada por e-mail.')
          account=db.prepare('INSERT INTO users(name,email,password) VALUES(?,?,?) ON CONFLICT DO NOTHING RETURNING id').get(field(data,'name',2,60),flow.email,socialOnly)
          if(!account)fail(409,'Use o acesso original da conta e vincule o provedor em Segurança.')
          accept(db,env,account.id,'cadastro',data.signature)
          db.prepare('INSERT INTO oauth_accounts VALUES(?,?,?)').run(flow.provider,flow.subject,account.id)
        }
        if(db.prepare('SELECT 1 FROM owner_resets WHERE user_id=? AND must_change_password=1').get(account.id))fail(403,'Entre com a senha temporária.')
        return openSession(account)
      })
    }
    if (method==='POST' && ['/api/auth/register','/api/auth/login','/api/auth/recover'].includes(path)) {
      const key=digest(path+client)
      db.prepare('DELETE FROM limits WHERE expires<=?').run(now)
      const attempt=db.prepare('INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').get(key,now+600000)
      if(attempt.count>25) fail(429,'Aguarde alguns minutos e tente novamente.')
      const email=field(data,'email',3,254).toLowerCase()
      if(!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400,'E-mail inválido.')
      onlyKeys(data,['email','password','name',...(path.endsWith('/register')?['signature']:[]),...(path.endsWith('/recover')?['code']:[])])
      if('name' in data)field(data,'name',2,60)
      const password=data.password
      if(typeof password!=='string'||!password.length||password.length>128) fail(400,'Senha inválida.')
      let account=db.prepare('SELECT * FROM users WHERE email=?').get(email)
      if(path.endsWith('/recover')){
        const code=digest(field(data,'code',32,128))
        if(password.length<12)fail(400,'Use pelo menos 12 caracteres na nova senha.')
        if(!account||!db.prepare('SELECT 1 FROM recovery JOIN recovery_expiry USING(user_id) WHERE user_id=? AND digest=? AND expires>?').get(account.id,code,now))fail(403,'Dados de recuperação inválidos.')
        const hash=await passwordHash(password)
        transaction(db,()=>{
          if(!db.prepare('DELETE FROM recovery WHERE user_id=? AND digest=?').run(account.id,code).changes)fail(409,'Código já utilizado.')
          db.prepare('UPDATE users SET password=? WHERE id=?').run(hash,account.id)
          invalidate(db,account.id)
        })
      }else if(path.endsWith('/register')) {
        const name=field(data,'name',2,60)
        if(password.length<12) fail(400,'Use ao menos 12 caracteres na senha.')
        const hash=await passwordHash(password)
        account=transaction(db,()=>{
        const row=db.prepare('INSERT INTO users(name,email,password) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING RETURNING id').get(name,email,hash)
        if(!row) fail(409,'Não foi possível cadastrar este e-mail.')
        accept(db,env,row.id,'cadastro',data.signature)
        return row
        })
      } else {
        const subject=digest(email)
        db.prepare('DELETE FROM login_failures WHERE last_attempt<?').run(now-3600000)
        const prior=db.prepare('SELECT blocked_until FROM login_failures WHERE subject=?').get(subject)
        if(prior?.blocked_until>now)fail(429,'Aguarde antes de tentar novamente.')
        const valid=await verifyPassword(password,account?.password)
        const reset=account&&db.prepare('SELECT MAX(expires) AS until FROM owner_resets WHERE user_id=? AND must_change_password=1').get(account.id)
        if(!account||!valid||(reset.until&&reset.until<=Date.now())){
          const failures=db.prepare('INSERT INTO login_failures VALUES(?,1,0,?) ON CONFLICT(subject) DO UPDATE SET failures=failures+1,last_attempt=excluded.last_attempt RETURNING failures').get(subject,now).failures
          if(failures>=5){
            db.prepare('UPDATE login_failures SET blocked_until=? WHERE subject=?').run(Date.now()+Math.min(900000,5000*2**Math.min(8,failures-5)),subject)
            if(account&&failures===5)recordChange(db,account.id,'login.blocked')
          }
          fail(401,'E-mail ou senha incorretos.')
        }
        db.prepare('DELETE FROM login_failures WHERE subject=?').run(subject)
        if(!db.prepare('SELECT 1 FROM users WHERE id=? AND password=?').get(account.id,account.password))fail(401,'A senha mudou. Entre novamente.')
      }
      return openSession(account)
    }
    if(method==='GET' && path==='/api/me'){
      if(!user&&cookie){
        const expired=db.prepare('SELECT 1 FROM sessions WHERE token=? AND expires<=?').get(token,now)
        return json({user:null,session:expired?'expired':'revoked'})
      }
      return json({user:user||null})
    }
    if(!user) fail(401,'Entre na sua conta.')
    const id=user.id
    if(method==='POST'&&path==='/api/boost'){
      onlyKeys(data,data.action==='click'?['action','proof']:data.action==='cancel'?['action','id','campaign']:['action','id','plan','duration','accepted','share','base','days','mode'])
      rateLimit(db,data.action==='click'?'boost-click':'boost-change',id,now,data.action==='click'?100:24)
      return json(transaction(db,()=>manageBoost(db,id,data,now,offers(env,stripeConfig(env)))))
    }
    if(method==='GET' && path==='/api/favorite-ids'){
      return json({settings:JSON.parse(db.prepare('SELECT info FROM preferences WHERE user_id=?').get(id)?.info||'{}'),favorites:db.prepare('SELECT service_id AS id FROM favorites WHERE user_id=?').all(id)})
    }
    if(method==='POST' && path==='/api/logout-others'){
      const removed=db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>? AND expires>?').run(id,token,now).changes
      return json({removed})
    }
    if(method==='GET' && path==='/api/session-count'){
      return json({others:db.prepare('SELECT count(*) AS n FROM sessions WHERE user_id=? AND token<>? AND expires>?').get(id,token,now).n,methods:accessMethods(db,request,user,token,env)})
    }
    if(method==='POST'&&path==='/api/access-methods'){
      rateLimit(db,'access-methods:'+id,client,now,8)
      return await manageAccess({db,request,user,token,data,env,openSession})
    }
    if(method==='POST' && ['/api/recovery-code','/api/change-password'].includes(path)){
      const key=digest('recovery-code/'+id)
      const attempts=db.prepare('INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN expires<=? THEN 1 ELSE count+1 END, expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING count').get(key,now+600000,now,now)
      if(attempts.count>8)fail(429,'Aguarde dez minutos antes de tentar novamente.')
      const account=db.prepare('SELECT password FROM users WHERE id=?').get(id)
      onlyKeys(data,path==='/api/change-password'?['password','newPassword']:['password'])
      if(!await verifyPassword(data.password,account.password))fail(403,'Senha incorreta.')
      let replacement
      if(path==='/api/change-password'){
        if(typeof data.newPassword!=='string'||data.newPassword.length<12||data.newPassword.length>128||data.newPassword===data.password)fail(400,'Escolha uma nova senha diferente da atual, com 12 a 128 caracteres.')
        replacement=await passwordHash(data.newPassword)
      }
      if(!db.prepare('SELECT 1 FROM sessions JOIN users ON users.id=user_id WHERE token=? AND expires>? AND password=?').get(token,Date.now(),account.password))fail(401,'Entre novamente.')
      if(replacement){
        const raw=randomBytes(32).toString('hex')
        transaction(db,()=>{
          db.prepare('UPDATE users SET password=? WHERE id=?').run(replacement,id)
          invalidate(db,id)
          db.prepare('UPDATE owner_resets SET must_change_password=0 WHERE user_id=? AND must_change_password=1').run(id)
          if(user.must_change_password)recordChange(db,id,'owner.password.changed')
          db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(raw),id,Date.now()+86400000)
        })
        headers.set('Set-Cookie','kyze='+raw+'; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400'+securityFlag)
        return json({ok:true})
      }
      const code=randomBytes(28).toString('hex')
      db.prepare('INSERT OR REPLACE INTO recovery VALUES(?,?)').run(id,digest(code))
      db.prepare('INSERT OR REPLACE INTO recovery_expiry VALUES(?,?)').run(id,now+90*86400000)
      return json({code})
    }
    if(method==='POST' && path==='/api/submit-service'){
      checkUpdates(db,id,'cadastro')
      checkUpdates(db,id,'profissional')
      onlyKeys(data,['id'])
      rateLimit(db,'submit-service:'+id,client,now,20)
      const service=integer(data.id,2147483647)
      transaction(db,()=>{
        const draft=db.prepare("SELECT s.category,p.status FROM services s JOIN professionals p ON p.user_id=s.user_id WHERE s.id=? AND s.user_id=? AND s.status='draft'").get(service,id)
        if(!draft)fail(409,'Anúncio indisponível para envio.')
        if(draft.status==='suspended')fail(403,'Seu perfil profissional está suspenso.')
        if(!activeCategories().includes(draft.category))fail(409,'Escolha uma categoria ativa e salve o rascunho antes de enviar.')
        if(db.prepare('SELECT 1 FROM hidden_services WHERE service=?').get(service))fail(409,'Anúncio suspenso. Consulte a medida em Privacidade.')
        const result=db.prepare("INSERT INTO service_reviews(service_id) SELECT id FROM services WHERE id=? AND user_id=? AND status='draft' AND NOT EXISTS(SELECT 1 FROM service_images i WHERE i.service_id=services.id AND i.state='pending') ON CONFLICT DO NOTHING").run(service,id)
        if(!result.changes)fail(409,'Anúncio indisponível para envio.')
        db.prepare("INSERT INTO service_review_state(service_id,professional,state,note,updated) VALUES(?,?,'pending','',CURRENT_TIMESTAMP) ON CONFLICT(service_id) DO UPDATE SET professional=excluded.professional,state='pending',note='',updated=CURRENT_TIMESTAMP").run(service,id)
      })
      return json({ok:true,status:'pending'})
    }
    if(method==='POST'&&path==='/api/orders')onlyKeys(data,['id','brief','price','days','scope','title','revision','packageIndex','ai','confidential','signature'])
    if(method==='POST'&&path==='/api/order-action'){
      onlyKeys(data,['id','action','note','share'])
      if(data.action==='accept'){
        checkUpdates(db,id,'cadastro')
        checkUpdates(db,id,'profissional')
      }
      if(data.action==='accept'&&!Number.isInteger(data.share))fail(400,'Condições de aceite inválidas.')
    }
    if(method==='POST'&&path==='/api/stripe/invoice'){
      onlyKeys(data,['id'])
      const invoice=db.prepare("SELECT i.url FROM stripe_invoices i JOIN requests r ON i.request=r.id WHERE r.id=? AND r.buyer=? AND i.mode=? AND i.status='paid' AND r.payment='paid' AND i.url IS NOT NULL").get(integer(data.id,2147483647),id,stripeConfig(env).mode)
      if(!invoice)fail(404,'Fatura ainda indisponível.')
      return json(invoice)
    }
    if(method==='GET' && path==='/api/orders'){
      const config=stripeConfig(env)
      const connected=Boolean(db.prepare('SELECT 1 FROM stripe_accounts WHERE seller=? AND mode=? AND active=1').get(id,config.mode))
      return json({...listRequests(db,id),paymentsEnabled:config.enabled,sellerShare:config.share||null,connected,testMode:config.mode==='test'})
    }
    if(method==='POST' && path==='/api/orders'){
      checkUpdates(db,id,'cadastro')
      return json(createRequest(db,id,integer(data.id,2147483647),field(data,'brief',10,4000),data.price,data.days,data.scope,data.title,{share:stripeConfig(env).share,mode:stripeConfig(env).mode,revision:data.revision,packageIndex:data.packageIndex,ai:clean(data.ai),confidential:clean(data.confidential,400),accept:()=>accept(db,env,id,'pedido',data.signature)}),201)
    }
    if(method==='POST' && path==='/api/order-action')return json(changeRequest(db,id,integer(data.id,2147483647),field(data,'action',1,20),field(data,'note',1,4000),data.share,stripeConfig(env)))
    if(method==='POST' && path==='/api/rate')return json(rateRequest(db,id,integer(data.id,2147483647),integer(data.stars,5),field(data,'body',3,2000)))
    if(method==='POST' && ['/api/checkout','/api/stripe/connect'].includes(path)){
      rateLimit(db,'stripe:'+id,client,now,15)
      onlyKeys(data,path==='/api/checkout'?['id']:[])
      return json(path==='/api/checkout'?await checkout(db,id,integer(data.id,2147483647),env):await connect(db,user,env))
    }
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
      const seller=db.prepare("SELECT s.user_id FROM public_services s JOIN professionals p ON p.user_id=s.user_id WHERE s.id=? AND s.status='published' AND p.status='approved'").get(service)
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
          const messages=db.prepare(`SELECT m.id,u.name,m.body,m.created,m.sender=? AS mine,(SELECT json_group_array(id) FROM attachments WHERE kind='mensagem' AND target=m.id) files FROM messages m JOIN users u ON u.id=m.sender WHERE conversation=? AND m.id<? ORDER BY m.id DESC LIMIT 51`).all(id,thread,integer(before,Number.MAX_SAFE_INTEGER))
        return json({more:messages.length>50,messages:messages.slice(0,50).reverse()})
      }
      const nonce=clean(data.nonce,64)
      const result=transaction(db,()=>{
        if(nonce){
          const prior=db.prepare('SELECT message AS id FROM message_keys WHERE sender=? AND nonce=?').get(id,nonce)
          if(prior)return prior
        }
        const row=db.prepare('INSERT INTO messages(conversation,sender,body) VALUES(?,?,?) RETURNING id').get(thread,id,field(data,'body',1,4000))
        if(nonce)db.prepare('INSERT INTO message_keys VALUES(?,?,?)').run(id,nonce,row.id)
        return row
      })
      return json({ok:true,...result},201)
    }
    if(method==='POST' && path==='/api/logout') {
      db.prepare('DELETE FROM team_sessions WHERE auth_token=?').run(token)
      db.prepare('DELETE FROM team_challenges WHERE auth_token=?').run(token)
      db.prepare('DELETE FROM sessions WHERE token=?').run(token)
      headers.set('Set-Cookie','kyze=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'+securityFlag)
      return json({ok:true})
    }
    if(method==='GET' && path==='/api/panel'){
      const view=url.searchParams.get('view')||'all'
      if(!['all','painel','profissional','atendimento'].includes(view))fail(400,'Área inválida.')
      const panel={}
      if(view!=='atendimento')Object.assign(panel,dashboardData(db,id))
      if(view==='all'||view==='painel'||view==='profissional'){
        panel.facets=taxonomy(db)
        panel.docs=manifest(db,'profissional')
        panel.info=JSON.parse(db.prepare('SELECT info FROM public_profiles WHERE user_id=?').get(id)?.info||'{}')
        panel.pictures=db.prepare("SELECT id,kind FROM attachments WHERE author=? AND kind IN ('foto','capa')").all(id)
        panel.profile=db.prepare('SELECT bio,status FROM professionals WHERE user_id=?').get(id)||null
      }
      if(view==='all'||view==='profissional'){
        const services=db.prepare('SELECT s.*,(SELECT info FROM listing_details WHERE service=s.id) details,v.submitted,r.state AS reviewState,r.note AS reviewNote FROM services s LEFT JOIN service_reviews v ON v.service_id=s.id LEFT JOIN service_review_state r ON r.service_id=s.id WHERE s.user_id=? ORDER BY s.id DESC').all(id)
        const images=imageGroups(db,services.map(service=>service.id))
        panel.boostPlans=offers(env,stripeConfig(env))
        panel.campaigns=db.prepare('SELECT id,service,plan,ends,share FROM service_boost WHERE seller=? AND cancelled IS NULL AND ends>?').all(id,now)
        panel.services=services.map(service=>({...service,info:JSON.parse(service.details||'{}'),images:images.get(service.id)||[]}))
      }
      if(view==='all'||view==='painel'){
        panel.favorites=db.prepare(catalog+' AND s.id IN (SELECT service_id FROM favorites WHERE user_id=?)').all(id)
      }
      if(view==='all'||view==='atendimento'){
        panel.tickets=db.prepare("SELECT id,subject,status,(SELECT category FROM ticket_meta WHERE ticket=tickets.id) category,(SELECT json_group_array(id) FROM attachments WHERE kind='chamado' AND target=tickets.id) files FROM tickets WHERE user_id=? ORDER BY id DESC").all(id)
        panel.replies=db.prepare('SELECT r.*,s.reply AS staff FROM replies r JOIN tickets t ON t.id=r.ticket_id LEFT JOIN staff_replies s ON s.reply=r.id WHERE t.user_id=? ORDER BY r.id').all(id)
      }
      return json(panel)
    }
    if(method==='POST' && path==='/api/professional') {
      rateLimit(db,'profile',id,now,20)
      const bio=field(data,'bio',20,2000)
      checkUpdates(db,id,'cadastro')
      transaction(db,()=>{
      accept(db,env,id,'profissional',data.signature)
      db.prepare('INSERT INTO professionals(user_id,bio) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET bio=excluded.bio').run(id,bio)
      if(data.info)db.prepare('INSERT INTO public_profiles VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET info=excluded.info').run(id,JSON.stringify(profileData(data.info)))
      })
      return json({ok:true})
    }
    if(method==='POST'&&path==='/api/service-images'){
      if(!env.MEDIA)fail(503,'O armazenamento de imagens ainda não está configurado.')
      rateLimit(db,'media-upload:user:'+id,'account',now,30)
      if(!uploadForm||uploadForm.getAll('serviceId').length!==1||uploadForm.getAll('file').length!==1||uploadForm.getAll('replaceId').length>1||[...uploadForm.keys()].some(key=>!['serviceId','file','replaceId'].includes(key)))fail(400,'Dados de upload inválidos.')
      const formId=name=>{
        const raw=uploadForm.get(name)
        if(typeof raw!=='string'||!/^[1-9]\d{0,9}$/.test(raw))fail(400,'Identificador de imagem inválido.')
        return integer(Number(raw),2147483647)
      }
      const service=formId('serviceId'),replaceId=uploadForm.has('replaceId')?formId('replaceId'):null
      const file=uploadForm.get('file')
      if(!file||typeof file.arrayBuffer!=='function'||!Number.isSafeInteger(file.size)||file.size<1||file.size>SERVICE_IMAGE_LIMIT)fail(413,'Cada imagem deve ter até 8 MB.')
      if(!db.prepare("SELECT 1 FROM services WHERE id=? AND user_id=? AND status='draft'").get(service,id))fail(404,'Rascunho indisponível para receber imagens.')
      const sanitized=await processImage(new Uint8Array(await file.arrayBuffer()),env)
      const key='services/'+service+'/'+randomBytes(24).toString('hex')+'.'+sanitized.extension
      let position=0,previous=null
      const reservation=transaction(db,()=>{
        const owned=db.prepare("SELECT 1 FROM services WHERE id=? AND user_id=? AND status='draft' AND NOT EXISTS(SELECT 1 FROM service_reviews WHERE service_id=services.id)").get(service,id)
        if(!owned)fail(404,'Rascunho indisponível para receber imagens.')
        const count=db.prepare("SELECT (SELECT count(*) FROM service_images WHERE owner=? AND service_id=? AND state IN ('pending','ready')) AS serviceCount,COALESCE(sum(size),0) AS bytes FROM service_images WHERE owner=? AND state IN ('pending','ready')").get(id,service,id)
        if(replaceId){
          previous=db.prepare("SELECT object_key AS objectKey,size,position FROM service_images WHERE id=? AND service_id=? AND owner=? AND state='ready'").get(replaceId,service,id)
          if(!previous)fail(409,'A imagem anterior mudou. Atualize o rascunho.')
        }
        if(count.serviceCount-(previous?1:0)>=SERVICE_IMAGE_COUNT)fail(409,'Cada anúncio pode ter até 6 imagens.')
        if(count.bytes-(previous?.size||0)+sanitized.bytes.byteLength>SERVICE_IMAGE_QUOTA)fail(413,'Você atingiu a cota de 30 MB em imagens.')
        position=previous?.position??db.prepare("SELECT COALESCE(MAX(position),-1)+1 AS next FROM service_images WHERE service_id=? AND state IN ('pending','ready')").get(service).next
        return db.prepare("INSERT INTO service_images(service_id,owner,object_key,content_type,size,position,state,created) VALUES(?,?,?,?,?,?,'pending',?) RETURNING id,position").get(service,id,key,sanitized.contentType,sanitized.bytes.byteLength,position,now)
      })
      let saved=false
      try{
        await env.MEDIA.put(key,sanitized.bytes,{httpMetadata:{contentType:sanitized.contentType,cacheControl:'public, max-age=3600'}})
        saved=true
        transaction(db,()=>{
          // A imagem substituída continua disponível até o armazenamento confirmar a nova.
          if(previous){
            const removed=db.prepare("DELETE FROM service_images WHERE id=? AND service_id=? AND owner=? AND state='ready' AND object_key=?").run(replaceId,service,id,previous.objectKey)
            if(!removed.changes)fail(409,'A imagem anterior mudou. Atualize o rascunho.')
            enqueueRemoval(db,previous.objectKey,now)
          }
          const ready=db.prepare("UPDATE service_images SET state='ready' WHERE id=? AND owner=? AND state='pending' AND EXISTS(SELECT 1 FROM services s WHERE s.id=service_images.service_id AND s.user_id=service_images.owner AND s.status='draft' AND NOT EXISTS(SELECT 1 FROM service_reviews v WHERE v.service_id=s.id))").run(reservation.id,id)
          if(!ready.changes)fail(503,'Não foi possível concluir o armazenamento da imagem.')
        })
      }catch(error){
        transaction(db,()=>{
          db.prepare("DELETE FROM service_images WHERE id=? AND owner=? AND state='pending' AND object_key=?").run(reservation.id,id,key)
          if(saved)enqueueRemoval(db,key,now)
        })
        if(saved)await removeMedia(db,env.MEDIA,[{objectKey:key}])
        if(error.status)throw error
        fail(503,'Não foi possível armazenar a imagem. Tente novamente.')
      }
      if(previous)await removeMedia(db,env.MEDIA,[previous])
      return json({ok:true,image:{id:reservation.id,url:'/api/service-images/'+reservation.id,position:reservation.position,contentType:sanitized.contentType,size:sanitized.bytes.byteLength}},201)
    }
    if(method==='POST'&&path==='/api/service-images/delete'){
      onlyKeys(data,['serviceId','imageId'])
      const service=integer(data.serviceId,2147483647),image=integer(data.imageId,2147483647)
      const removed=transaction(db,()=>{
        const row=db.prepare("SELECT i.object_key AS objectKey FROM service_images i JOIN services s ON s.id=i.service_id WHERE i.id=? AND i.service_id=? AND i.owner=? AND s.user_id=? AND s.status='draft' AND i.state='ready' AND NOT EXISTS(SELECT 1 FROM service_reviews WHERE service_id=s.id)").get(image,service,id,id)
        if(!row)fail(404,'Imagem indisponível neste rascunho.')
        if(!env.MEDIA)fail(503,'O armazenamento de imagens está indisponível.')
        const changed=db.prepare("DELETE FROM service_images WHERE id=? AND service_id=? AND owner=? AND state='ready' AND object_key=?").run(image,service,id,row.objectKey)
        if(!changed.changes)fail(409,'A imagem já está sendo alterada.')
        enqueueRemoval(db,row.objectKey,now)
        return row
      })
      await removeMedia(db,env.MEDIA,[removed])
      return json({ok:true})
    }
    if(method==='POST'&&path==='/api/service-images/reorder'){
      onlyKeys(data,['serviceId','imageIds'])
      const service=integer(data.serviceId,2147483647)
      if(!Array.isArray(data.imageIds)||data.imageIds.length>SERVICE_IMAGE_COUNT||data.imageIds.some(value=>!Number.isSafeInteger(value)||value<1)||new Set(data.imageIds).size!==data.imageIds.length)fail(400,'Ordem de imagens inválida.')
      const rows=db.prepare("SELECT i.id FROM service_images i JOIN services s ON s.id=i.service_id WHERE i.service_id=? AND i.owner=? AND i.state='ready' AND s.user_id=? AND s.status='draft' AND NOT EXISTS(SELECT 1 FROM service_reviews WHERE service_id=s.id) ORDER BY i.position,i.id").all(service,id,id)
      if(rows.length!==data.imageIds.length||rows.some(row=>!data.imageIds.includes(row.id)))fail(409,'A lista de imagens mudou. Atualize o rascunho.')
      transaction(db,()=>data.imageIds.forEach((image,index)=>db.prepare('UPDATE service_images SET position=? WHERE id=? AND service_id=? AND owner=?').run(index,image,service,id)))
      return json({ok:true})
    }
    if(method==='POST' && path==='/api/services') {
      onlyKeys(data,['id','title','description','category','price','days','info'])
      rateLimit(db,'services:'+id,client,now,40)
      if(!db.prepare('SELECT 1 FROM professionals WHERE user_id=?').get(id)) fail(403,'Preencha seu perfil profissional.')
      if(!activeCategories().includes(data.category)) fail(400,'Categoria inválida.')
      const values=[field(data,'title',5,100),field(data,'description',20,4000),data.category,integer(data.price,100000000),integer(data.days,365)]
      const info=data.info?listingData(db,{...data.info,price:data.price,category:data.category}):null
      let serviceId
      transaction(db,()=>{
      if(data.id) {
        serviceId=integer(data.id,2147483647)
        if(!db.prepare("UPDATE services SET title=?,description=?,category=?,price=?,days=? WHERE id=? AND user_id=? AND status='draft' AND id NOT IN (SELECT service_id FROM service_reviews)").run(...values,serviceId,id).changes) fail(409,'Rascunho indisponível para edição.')
      } else serviceId=db.prepare('INSERT INTO services(title,description,category,price,days,user_id) VALUES(?,?,?,?,?,?) RETURNING id').get(...values,id).id
      if(info)db.prepare('INSERT INTO listing_details VALUES(?,?) ON CONFLICT(service) DO UPDATE SET info=excluded.info').run(serviceId,JSON.stringify(info))
      })
      return json({ok:true,id:serviceId})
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
        checkUpdates(db,id,'cadastro')
        checkUpdates(db,id,'profissional')
        if(db.prepare('SELECT 1 FROM hidden_services WHERE service=?').get(service))fail(409,'Anúncio suspenso. Consulte a medida em Privacidade.')
        if(!db.prepare("SELECT 1 FROM professionals WHERE user_id=? AND status='approved'").get(id))fail(403,'Seu perfil profissional precisa estar aprovado para republicar.')
        if(!activeCategories().includes(owned.category))fail(409,'A categoria deste anúncio foi desativada. Duplique o anúncio para alterar a categoria.')
        const changed=db.prepare("UPDATE services SET status='published' WHERE id=? AND user_id=? AND status='archived'").run(service,id)
        if(!changed.changes)fail(409,'Somente anúncios pausados podem ser republicados.')
        return json({ok:true,status:'published'})
      }
      if(action==='duplicate'){
        if(db.prepare("SELECT 1 FROM service_images WHERE service_id=? AND state='pending'").get(service))fail(409,'Aguarde a alteração das imagens antes de duplicar.')
        const sourceImages=db.prepare("SELECT object_key AS objectKey,content_type AS contentType,size,position FROM service_images WHERE service_id=? AND owner=? AND state='ready' ORDER BY position,id").all(service,id)
        if(sourceImages.length&&!env.MEDIA)fail(503,'O armazenamento de imagens está indisponível.')
        const usage=db.prepare("SELECT COALESCE(sum(size),0) AS bytes FROM service_images WHERE owner=? AND state IN ('pending','ready')").get(id).bytes
        if(usage+sourceImages.reduce((sum,image)=>sum+image.size,0)>SERVICE_IMAGE_QUOTA)fail(413,'A cópia excederia sua cota de 30 MB em imagens.')
        let copy
        const copied=[]
        try{
          for(const image of sourceImages){
            const object=await env.MEDIA.get(image.objectKey)
            if(!object)fail(503,'Uma imagem não pôde ser copiada. Tente novamente.')
            const extension=image.contentType==='image/jpeg'?'jpg':image.contentType==='image/png'?'png':'webp'
            const objectKey='services/copies/'+randomBytes(24).toString('hex')+'.'+extension
            await env.MEDIA.put(objectKey,object.body,{httpMetadata:{contentType:image.contentType,cacheControl:'public, max-age=3600'}})
            copied.push({...image,objectKey})
          }
          transaction(db,()=>{
            const current=db.prepare('SELECT user_id,title,description,category,price,days FROM services WHERE id=? AND user_id=?').get(service,id)
            const keys=db.prepare('SELECT object_key FROM service_images WHERE service_id=? AND owner=? ORDER BY position,id').all(service,id)
            if(!current||Object.keys(current).some(k=>owned[k]!==current[k])||keys.length!==sourceImages.length||keys.some((row,i)=>row.object_key!==sourceImages[i].objectKey))fail(409,'O anúncio mudou. Atualize a página antes de duplicar.')
            const total=db.prepare('SELECT COALESCE(sum(size),0) AS bytes FROM service_images WHERE owner=?').get(id).bytes
            if(total+copied.reduce((sum,image)=>sum+image.size,0)>SERVICE_IMAGE_QUOTA)fail(413,'A cópia excederia sua cota de 30 MB em imagens.')
            copy=db.prepare("INSERT INTO services(user_id,title,description,category,price,days,status) SELECT user_id,title,description,category,price,days,'draft' FROM services WHERE id=? AND user_id=? RETURNING id").get(service,id)
            db.prepare('INSERT INTO listing_details SELECT ?,info FROM listing_details WHERE service=?').run(copy.id,service)
            copied.forEach(image=>db.prepare("INSERT INTO service_images(service_id,owner,object_key,content_type,size,position,state,created) VALUES(?,?,?,?,?,?,'ready',?)").run(copy.id,id,image.objectKey,image.contentType,image.size,image.position,now))
          })
        }catch(error){
          transaction(db,()=>copied.forEach(image=>enqueueRemoval(db,image.objectKey,now)))
          await removeMedia(db,env.MEDIA,copied)
          if(error.status)throw error
          fail(503,'Não foi possível duplicar as imagens. Tente novamente.')
        }
        return json({ok:true,id:copy.id,status:'draft'},201)
      }
      const removed=transaction(db,()=>{
        const removable=db.prepare("SELECT 1 FROM services WHERE id=? AND user_id=? AND status IN ('draft','archived') AND NOT EXISTS(SELECT 1 FROM service_reviews WHERE service_id=services.id) AND NOT EXISTS(SELECT 1 FROM requests WHERE service=services.id) AND NOT EXISTS(SELECT 1 FROM conversations WHERE service_id=services.id)").get(service,id)
        if(!removable)fail(409,'Este anúncio está publicado, em análise ou tem conversas/contratações vinculadas.')
        if(db.prepare("SELECT 1 FROM service_images WHERE service_id=? AND state='pending'").get(service))fail(409,'Aguarde a alteração das imagens antes de excluir.')
        const oldImages=db.prepare('SELECT id,object_key AS objectKey FROM service_images WHERE service_id=? AND owner=?').all(service,id)
        if(oldImages.length&&!env.MEDIA)fail(503,'O armazenamento de imagens está indisponível.')
        for(const image of oldImages)enqueueRemoval(db,image.objectKey,now)
        db.prepare('DELETE FROM favorites WHERE service_id=?').run(service)
        db.prepare('DELETE FROM service_review_state WHERE service_id=?').run(service)
        db.prepare('DELETE FROM service_images WHERE service_id=? AND owner=?').run(service,id)
        db.prepare('DELETE FROM services WHERE id=? AND user_id=?').run(service,id)
        return oldImages
      })
      await removeMedia(db,env.MEDIA,removed)
      return json({ok:true,deleted:true})
    }
    if(method==='POST' && path==='/api/favorites') {
      const service=integer(data.id,2147483647)
      if(!db.prepare(catalog+' AND s.id=?').get(service)) fail(404,'Serviço indisponível.')
      if(typeof data.saved!=='boolean')fail(400,'Estado inválido.')
      if(data.saved===true) db.prepare('INSERT OR IGNORE INTO favorites VALUES(?,?)').run(id,service)
      else if(data.saved===false) db.prepare('DELETE FROM favorites WHERE user_id=? AND service_id=?').run(id,service)
      else fail(400,'Seleção inválida.')
      return json({ok:true})
    }
    if(method==='POST' && path==='/api/tickets') {
      onlyKeys(data,['subject','body','category'])
      rateLimit(db,'tickets:create:'+id,client,now,10)
      const subject=field(data,'subject',4,120), body=field(data,'body',5,4000)
      const ticket=transaction(db,()=>{
        const t=db.prepare('INSERT INTO tickets(user_id,subject) VALUES(?,?) RETURNING id').get(id,subject)
        db.prepare('INSERT INTO ticket_meta(ticket,category) VALUES(?,?)').run(t.id,clean(data.category)||'Geral')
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
    if(!error.status||error.status>=500||path==='/api/stripe/webhook')console.error(JSON.stringify({requestId,event:path==='/api/stripe/webhook'?'webhook.failure':'request.failure',status:error.status||500,method}))
    if([401,403,429].includes(error.status))console.warn(JSON.stringify({requestId,event:'access.denied',status:error.status,method,resource:path.split('/')[2]?.slice(0,40)}))
    return json({error:error.status&&error.status<500?error.message:'Erro interno.'},error.status||500)
  }
}
