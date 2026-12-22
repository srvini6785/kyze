import {randomBytes,createPublicKey,verify,createHash} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {fail,hash} from './governance.js'
import {transaction} from './requests.js'

const providers={
  google:{issuer:'https://accounts.google.com',auth:'https://accounts.google.com/o/oauth2/v2/auth',token:'https://oauth2.googleapis.com/token',keys:'https://www.googleapis.com/oauth2/v3/certs'},
  apple:{issuer:'https://appleid.apple.com',auth:'https://appleid.apple.com/auth/authorize',token:'https://appleid.apple.com/auth/token',keys:'https://appleid.apple.com/auth/keys'}
}
const random=()=>randomBytes(32).toString('hex')
const cookie=req=>/(?:^|;\s*)kyze_flow=([a-f0-9]{64})(?:;|$)/.exec(req.headers.get('cookie')||'')?.[1]
export function available(env){
  try{
    const url=new URL(env.PUBLIC_ORIGIN)
    if(url.protocol!=='https:'||url.origin!==env.PUBLIC_ORIGIN)return []
  }catch{return []}
  return Object.keys(providers).filter(p=>['ID','SECRET'].every(k=>String(env[p.toUpperCase()+'_CLIENT_'+k]||'').trim()))
}
async function get(url,init={}){
  const res=await fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(8000)})
  if(!res.ok)fail(502,'O provedor não pôde validar o acesso.')
  return res.json()
}
export function validateIdentity(jwt,keys,provider,client,nonce,now){
  const parts=jwt.split('.'),decode=s=>JSON.parse(Buffer.from(s,'base64url').toString())
  const h=decode(parts[0]),claims=decode(parts[1])
  const key=keys.find(k=>k.kid===h.kid&&k.kty==='RSA'&&(!k.use||k.use==='sig'))
  if(parts.length!==3||!key||h.alg!=='RS256'||!verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),createPublicKey({key,format:'jwk'}),Buffer.from(parts[2],'base64url'))||
    (claims.iss!==providers[provider].issuer&&!(provider==='google'&&claims.iss==='accounts.google.com'))||claims.aud!==client||claims.nonce!==nonce||typeof claims.sub!=='string'||!claims.sub||
    !Number.isInteger(claims.exp)||claims.exp*1000<=now||!Number.isInteger(claims.iat)||claims.iat*1000>now+60000||claims.iat>=claims.exp||claims.iat*1000<now-660000||(claims.azp!=null&&claims.azp!==client))fail(403,'Identidade inválida.')
  return claims
}
const verifier=browser=>hash('kyze-pkce:'+browser)
const challenge=browser=>createHash('sha256').update(verifier(browser)).digest('base64url')
export const socialOnly='!external'
function destination(value){
  if(!value)return 'painel'
  if(/^(painel|profissional|atendimento|mensagens|favoritos|privacidade|seguranca|pedidos|avisos|servico\?id=[1-9]\d{0,9})$/.test(value))return value
  return 'painel'
}
function saveFlow(db,{state,provider,nonce,browser,expires,subject=null,email=null,purpose,binding,next}){
  transaction(db,()=>{
    db.prepare('INSERT INTO oauth_pending VALUES(?,?,?,?,?,?,?)').run(state,provider,nonce,hash(browser),expires,subject,email)
    db.prepare('INSERT INTO oauth_context VALUES(?,?,?,?)').run(state,purpose,binding,next)
  })
}
export async function identity({db,env,request,url,headers,now,readBoundedBody,user,token}){
  const [,provider,step]=url.pathname.match(/^\/api\/identity\/(apple|google)\/(start|return)$/)||[]
  if(!available(env).includes(provider))fail(404,'Método de acesso indisponível.')
  const redirect=location=>new Response(null,{status:303,headers:new Headers([...headers,['location',location]])})
  const client_id=env[provider.toUpperCase()+'_CLIENT_ID'],client_secret=env[provider.toUpperCase()+'_CLIENT_SECRET']
  const config=providers[provider],redirect_uri=env.PUBLIC_ORIGIN+'/api/identity/'+provider+'/return'
  const setCookie=(value,ttl=600)=>headers.set('Set-Cookie','kyze_flow='+value+'; HttpOnly; Secure; SameSite='+(provider==='apple'&&ttl===600?'None':'Lax')+'; Path=/api/; Max-Age='+ttl)
  db.prepare('DELETE FROM oauth_pending WHERE expires<=?').run(now)
  if(step==='start'&&request.method==='GET'){
    const purpose=url.searchParams.get('purpose')||'login'
    if(!['login','link','password','privacy'].includes(purpose))fail(400,'Ação de acesso inválida.')
    if(purpose!=='login'&&!user)fail(401,'Entre antes de confirmar sua identidade.')
    if(purpose==='login'&&user)return redirect('/#painel')
    const binding=purpose==='login'?'':hash(token)
    const next=destination(url.searchParams.get('next'))
    const state=random(),nonce=random(),browser=random()
    saveFlow(db,{state:hash(state),provider,nonce,browser,expires:now+600000,purpose,binding,next})
    setCookie(browser)
    const extra=provider==='apple'?{response_mode:'form_post'}:{code_challenge:challenge(browser),code_challenge_method:'S256',prompt:'select_account'}
    return redirect(config.auth+'?'+new URLSearchParams({client_id,redirect_uri,state,nonce,response_type:'code',scope:provider==='google'?'openid email profile':'name email',...extra}))
  }
  let back='entrar'
  try{
    if(step!=='return'||(provider==='apple'?request.method!=='POST':request.method!=='GET'))throw Error()
    let values=url.searchParams
    if(provider==='apple'){
      if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/x-www-form-urlencoded')throw Error()
      values=new URLSearchParams(new TextDecoder().decode(await readBoundedBody(request,16384)))
    }
    const prior=cookie(request)
    if(!prior||values.getAll('state').length!==1)throw Error()
    const flow=transaction(db,()=>{
      const row=db.prepare(`SELECT p.state,nonce,purpose,binding,destination AS next FROM oauth_pending p JOIN oauth_context USING(state)
        WHERE p.state=? AND provider=? AND browser=? AND expires>? AND subject IS NULL`).get(hash(values.get('state')),provider,hash(prior),now)
      if(row)db.prepare('DELETE FROM oauth_pending WHERE state=?').run(row.state)
      return row
    })
    if(!flow)throw Error()
    back=flow.purpose==='login'?'entrar':flow.purpose==='privacy'?'privacidade':'seguranca'
    if(values.has('error')||values.getAll('code').length!==1||!values.get('code'))throw Error()
    const pkce=provider==='google'?{code_verifier:verifier(prior)}:{}
    const result=await get(config.token,{method:'POST',body:new URLSearchParams({code:values.get('code'),grant_type:'authorization_code',client_id,client_secret,redirect_uri,...pkce})})
    const {keys}=await get(config.keys)
    const claims=validateIdentity(result.id_token,keys,provider,client_id,flow.nonce,Date.now())
    const email=[true,'true'].includes(claims.email_verified)&&typeof claims.email==='string'&&claims.email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(claims.email)?claims.email.toLowerCase():''
    const browser=random()
    saveFlow(db,{...flow,state:random(),provider,browser,expires:Date.now()+300000,subject:claims.sub,email})
    setCookie(browser,300)
    return redirect('/#'+back+'?provedor='+provider+(back==='entrar'&&flow.next!=='painel'?'&next='+encodeURIComponent(flow.next):''))
  }catch{return redirect('/#'+back+'?erro=provedor')}
}
export function pendingIdentity(db,request,now,token=''){
  const browser=cookie(request)
  if(!browser)return
  return db.prepare(`SELECT p.*,c.purpose FROM oauth_pending p JOIN oauth_context c USING(state)
    WHERE browser=? AND expires>? AND subject IS NOT NULL AND binding=?`).get(hash(browser),now,token?hash(token):'')
}
export function consumeIdentity(db,flow,purpose){
  if(!flow||flow.purpose!==purpose||!db.prepare('DELETE FROM oauth_pending WHERE state=? AND expires>?').run(flow.state,Date.now()).changes)
    fail(401,'A confirmação expirou. Confirme sua identidade novamente.')
}
export function linkedUser(db,flow){
  return flow&&db.prepare('SELECT user_id AS id FROM oauth_accounts WHERE provider=? AND subject=?').get(flow.provider,flow.subject)
}
