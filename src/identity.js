import {randomBytes,createPublicKey,verify} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {fail,hash} from './governance.js'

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
export async function identity({db,env,request,url,headers,now,readBoundedBody}){
  const [,provider,step]=url.pathname.match(/^\/api\/identity\/(apple|google)\/(start|return)$/)||[]
  if(!available(env).includes(provider))fail(404,'Método de acesso indisponível.')
  const redirect=location=>new Response(null,{status:303,headers:new Headers([...headers,['location',location]])})
  const client_id=env[provider.toUpperCase()+'_CLIENT_ID'],client_secret=env[provider.toUpperCase()+'_CLIENT_SECRET']
  const config=providers[provider],redirect_uri=env.PUBLIC_ORIGIN+'/api/identity/'+provider+'/return'
  const setCookie=value=>headers.set('Set-Cookie','kyze_flow='+value+'; HttpOnly; Secure; SameSite=None; Path=/api/; Max-Age=600')
  db.prepare('DELETE FROM oauth_pending WHERE expires<=?').run(now)
  if(step==='start'&&request.method==='GET'){
    const state=random(),nonce=random(),browser=random()
    db.prepare('INSERT INTO oauth_pending(state,provider,nonce,browser,expires) VALUES(?,?,?,?,?)').run(hash(state),provider,nonce,hash(browser),now+600000)
    setCookie(browser)
    return redirect(config.auth+'?'+new URLSearchParams({client_id,redirect_uri,state,nonce,response_type:'code',scope:provider==='google'?'openid email profile':'name email',...(provider==='apple'?{response_mode:'form_post'}:{})}))
  }
  try{
    if(step!=='return'||(provider==='apple'?request.method!=='POST':request.method!=='GET'))throw Error()
    let values=url.searchParams
    if(provider==='apple'){
      if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/x-www-form-urlencoded')throw Error()
      values=new URLSearchParams(new TextDecoder().decode(await readBoundedBody(request,16384)))
    }
    const flow=db.prepare('DELETE FROM oauth_pending WHERE state=? AND provider=? AND browser=? AND expires>? AND subject IS NULL RETURNING nonce').get(hash(values.get('state')||''),provider,hash(cookie(request)||''),now)
    if(!flow||values.has('error')||values.getAll('state').length!==1||values.getAll('code').length!==1||!values.get('code'))throw Error()
    const result=await get(config.token,{method:'POST',body:new URLSearchParams({code:values.get('code'),grant_type:'authorization_code',client_id,client_secret,redirect_uri})})
    const {keys}=await get(config.keys)
    const claims=validateIdentity(result.id_token,keys,provider,client_id,flow.nonce,Date.now())
    const email=[true,'true'].includes(claims.email_verified)&&typeof claims.email==='string'?claims.email.toLowerCase():''
    const browser=random()
    db.prepare('INSERT INTO oauth_pending VALUES(?,?,?,?,?,?,?)').run(random(),provider,flow.nonce,hash(browser),Date.now()+300000,claims.sub,email)
    setCookie(browser)
    return redirect('/#entrar?provedor='+provider)
  }catch{return redirect('/#entrar?erro=provedor')}
}
export function pendingIdentity(db,request,now){
  return db.prepare('SELECT * FROM oauth_pending WHERE browser=? AND expires>? AND subject IS NOT NULL').get(hash(cookie(request)||''),now)
}
