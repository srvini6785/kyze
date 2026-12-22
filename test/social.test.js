import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,generateKeyPairSync,sign,randomUUID} from 'node:crypto'
import {openStore} from '../src/store.js'
import {handleApi} from '../src/api.js'

const origin='https://kyze.example'
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048})
const key={...publicKey.export({format:'jwk'}),kid:'test',use:'sig'}
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url')
const getCookie=response=>response.headers.get('set-cookie')?.split(';')[0]
const email='social@example.test'
const password='Kyze! '+randomUUID()

async function fixture(t){
  const db=openStore(':memory:')
  t.after(()=>db.close())
  const env={PUBLIC_ORIGIN:origin,GOOGLE_CLIENT_ID:'client-google',GOOGLE_CLIENT_SECRET:'secret-google',APPLE_CLIENT_ID:'client-apple',APPLE_CLIENT_SECRET:'secret-apple'}
  const api=(path,data,cookie='',headers={})=>handleApi(new Request(origin+'/api/'+path,{
    method:data?'POST':'GET',headers:{cookie,origin,'content-type':'application/json',...headers},
    body:data instanceof URLSearchParams?data:data?JSON.stringify(data):undefined
  }),db,origin,'test',env)
  const docs=(await (await api('access-options')).json()).docs
  const signup={name:'Cliente social',signature:docs.map(d=>d.id+'-'+d.digest).join(',')}
  let claims,exchange
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(url.endsWith('/keys')||url.endsWith('/certs'))return Response.json({keys:[key]})
    if(!['https://oauth2.googleapis.com/token','https://appleid.apple.com/auth/token'].includes(url))throw Error('Destino externo não previsto')
    exchange=options.body
    const body=encode({kid:'test',alg:'RS256'})+'.'+encode(claims)
    return Response.json({id_token:body+'.'+sign('RSA-SHA256',Buffer.from(body),privateKey).toString('base64url')})
  })
  async function start({provider='google',purpose='login',cookie='',next='painel',overrides={}}={}){
    const apple=provider==='apple'
    const url='identity/'+provider
    const response=await api(url+'/start?'+new URLSearchParams({purpose,next}),null,cookie)
    assert.equal(response.status,303)
    const params=new URL(response.headers.get('location')).searchParams
    assert.equal(params.get('redirect_uri'),origin+'/api/'+url+'/return')
    assert(!params.has('client_secret'))
    assert.match(response.headers.get('set-cookie'),apple?/SameSite=None/:/SameSite=Lax/)
    const now=Math.floor(Date.now()/1000)
    claims={sub:provider+'-id',iss:apple?'https://appleid.apple.com':'https://accounts.google.com',aud:'client-'+provider,
      nonce:params.get('nonce'),iat:now,exp:now+180,email,email_verified:true,...overrides}
    const callback=(browser=getCookie(response),opts={})=>{
      const values=new URLSearchParams({state:params.get('state'),code:'code',...opts})
      return apple?api(url+'/return',values,browser,{'content-type':'application/x-www-form-urlencoded',origin:'https://appleid.apple.com'}):api(url+'/return?'+values,null,browser)
    }
    return {callback,params}
  }
  async function confirm(opts={}){
    const {callback,params}=await start(opts)
    const response=await callback()
    const location=response.headers.get('location')
    assert.match(location,/#(entrar|seguranca|privacidade)\?provedor=/)
    assert(!location.includes('code='))
    if(opts.provider!=='apple'){
      assert.equal(params.get('code_challenge_method'),'S256')
      assert.equal(params.get('code_challenge'),createHash('sha256').update(exchange.get('code_verifier')).digest('base64url'))
    }
    return {flow:getCookie(response),location,callback}
  }
  return {api,db,signup,start,confirm,env}
}

for(const provider of ['google','apple']){
  test(provider+' cria sem senha, exige aceite e reconhece o identificador mesmo sem novo e-mail',async t=>{
    const {api,db,signup,confirm}=await fixture(t)
    const {flow,location,callback}=await confirm({provider,next:'servico?id=18'})
    assert.match(location,/next=servico%3Fid%3D18/)
    assert.match((await callback()).headers.get('location'),/erro=provedor/)
    assert.equal((await api('auth/social',{name:signup.name},flow)).status,409)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n,0)
    assert.equal((await api('auth/social',{...signup,email},flow)).status,400)
    const created=await api('auth/social',signup,flow)
    assert.equal(created.status,200)
    const session=getCookie(created)
    assert.equal((await (await api('me',null,session)).json()).user.email,email)
    assert.equal((await api('auth/social',signup,flow)).status,401)
    assert.equal((await api('auth/login',{email,password:'!external'})).status,401)
    assert.equal((await api('access-methods',{action:'unlink',provider,password},session)).status,409)
    const again=await confirm({provider,overrides:{email:undefined,email_verified:undefined}})
    assert.equal((await (await api('access-options',null,again.flow)).json()).pending.registered,true)
    const other=await api('auth/social',{},again.flow)
    assert.equal(other.status,200)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n,1)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM staff_members').get().n,0)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM oauth_context').get().n,0)
  })
}

test('vinculação exige senha e a sessão inicial, sem juntar contas pelo e-mail',async t=>{
  const {api,db,signup,confirm}=await fixture(t)
  const account=getCookie(await api('auth/register',{...signup,email,password}))
  const second=getCookie(await api('auth/login',{email,password}))
  const {flow}=await confirm()
  assert.equal((await api('auth/social',signup,flow)).status,409)
  assert.equal(db.prepare('SELECT count(*) n FROM oauth_accounts').get().n,0)
  const link=await confirm({purpose:'link',cookie:account})
  const payload={provider:'google',action:'link',password}
  assert.equal((await api('access-methods',payload,second+'; '+link.flow)).status,403)
  assert.equal((await api('access-methods',{...payload,password:'errada'},account+'; '+link.flow)).status,403)
  const response=await api('access-methods',payload,account+'; '+link.flow)
  assert.equal(response.status,200)
  assert.equal((await api('panel',null,second)).status,401)
  const active=getCookie(response)
  assert.notEqual(active,account)
  assert.deepEqual((await (await api('session-count',null,active)).json()).methods.linked,['google'])
  const unlink=await api('access-methods',{...payload,action:'unlink'},active)
  assert.equal(unlink.status,200)
  assert.equal(db.prepare('SELECT count(*) n FROM oauth_accounts').get().n,0)
  assert.equal((await api('auth/login',{email,password})).status,200)
})

test('confirmações sociais de privacidade e senha são separadas e de uso único',async t=>{
  const {api,signup,confirm}=await fixture(t)
  const {flow}=await confirm()
  const cookie=getCookie(await api('auth/social',signup,flow))
  const payload={action:'password',provider:'google',newPassword:password}
  const wrong=await confirm({purpose:'password',cookie,overrides:{sub:'other'}})
  assert.equal((await api('access-methods',payload,cookie+'; '+wrong.flow)).status,403)
  const privacy=await confirm({purpose:'privacy',cookie})
  const grant=cookie+'; '+privacy.flow
  assert.equal((await api('access-methods',payload,grant)).status,403)
  assert.equal((await api('export',{},grant)).status,200)
  assert.equal((await api('export',{},grant)).status,403)
  const reset=await confirm({purpose:'password',cookie})
  assert.equal((await api('access-methods',payload,cookie+'; '+reset.flow)).status,200)
  assert.equal((await api('panel',null,cookie)).status,401)
  assert.equal((await api('auth/login',{email,password})).status,200)
})

test('navegador, cancelamento, expiração, e-mail e destino são verificados pelo servidor',async t=>{
  const {api,db,signup,start,confirm}=await fixture(t)
  const {callback}=await start()
  assert.match((await callback('')).headers.get('location'),/erro=provedor/)
  assert.match((await callback(undefined,{error:'access_denied'})).headers.get('location'),/erro=provedor/)
  const {location,flow}=await confirm({next:'https://elsewhere.example',overrides:{email_verified:false}})
  assert.equal(location,'/#entrar?provedor=google')
  assert.equal((await api('auth/social',signup,flow)).status,403)
  assert.equal((await api('access-cancel',{},flow)).status,200)
  assert.equal((await api('auth/social',signup,flow)).status,401)
  const expired=await confirm()
  db.exec('UPDATE oauth_pending SET expires=0')
  assert.equal((await api('auth/social',signup,expired.flow)).status,401)
  assert.equal((await api('identity/google/start?purpose=link')).status,401)
})
