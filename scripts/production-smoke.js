// Valida o build estático e o Worker em processo, com SQLite e credenciais isolados.
import {readFile,stat} from 'node:fs/promises'
import {DatabaseSync} from 'node:sqlite'
import {performance} from 'node:perf_hooks'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {missing,releaseDigest} from '../src/governance.js'
import worker,{Marketplace} from '../src/worker.js'
const origin='https://local.example.test'
const db=new DatabaseSync(':memory:')
const storage={
  sql:{exec(sql,...args){
    if(!args.length&&/^\s*CREATE/i.test(sql))return db.exec(sql)
    const rows=db.prepare(sql).all(...args)
    return {toArray:()=>rows,one:()=>rows[0]}
  }},
  transactionSync(work){db.exec('BEGIN IMMEDIATE');try{const result=work();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}
}
const env={KYZE_ENVIRONMENT:'production',PUBLIC_ORIGIN:origin,ASSETS:{async fetch(request){
  const path=new URL(request.url).pathname.slice(1)||'index.html'
  if(!/^[\w.-]+$/.test(path))throw Error('Caminho inválido')
  return new Response(await readFile(new URL('../dist/'+path,import.meta.url)))
}},MARKETPLACE:{idFromName:k=>k,get:()=>market}}
const market=new Marketplace({storage},env)
const get=(path,init)=>worker.fetch(new Request(origin+path,init),env)
try{
  for(const name of ['index.html','style.css','app.js','pages.js','team.js','service-images.js','theme.js','motion.js', 'orbit.js', 'orbit-worker.js', 'kyze-word.svg', 'crystal-poster.webp','logo.png','simbolo.png','favicon.png','fold.jpg']){
    const url=new URL('../dist/'+name,import.meta.url)
    assert.ok((await stat(url)).size)
    assert.deepEqual(await readFile(url),await readFile(new URL('../'+(['logo.png','simbolo.png'].includes(name)?'':'web/')+name,import.meta.url)))
  }
  for(const path of ['/','/ajuda','/sobre','/legal','/robots.txt','/sitemap.xml','/healthz','/api/catalog','/api/me','/api/legal']){
    const r=await get(path)
    assert.equal(r.status,200,path)
    assert.match(r.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/)
    assert.ok(r.headers.has('Strict-Transport-Security'))
    if(path.startsWith('/api/'))assert.equal(r.headers.get('cache-control'),'no-store')
  }
  assert.equal((await get('/api/orders')).status,401)
  assert.equal((await get('/api/auth/login',{method:'POST',headers:{Origin:'https://other.example'}})).status,403)
  db.exec("INSERT INTO users VALUES(1,'Teste','local@example.test','x');INSERT INTO professionals VALUES(1,'Teste','approved')")
  storage.transactionSync(()=>{
    for(let n=0;n<96;n++)db.prepare("INSERT INTO services(user_id,title,description,category,price,days,status) VALUES(1,?,'Conteúdo vertical','Edição de vídeos',?,3,'published')").run('Edição de Reels '+n,3000+n)
  })
  const start=performance.now()
  const responses=await Promise.all(Array.from({length:48},(_,i)=>get('/api/catalog?q=tiktok&maxPrice=70&days=4&page='+(1+i%4)).then(r=>r.json())))
  for(const r of responses){assert.equal(r.total,96);assert.equal(r.services.length,24)}
  const elapsedMs=Math.round(performance.now()-start)
  const access=async()=>get('/api/access-options').then(r=>r.json())
  const signature=async()=>(await access()).docs.map(d=>d.id+'-'+d.digest).join(',')
  const user={email:randomUUID()+'@example.test',password:randomUUID(),name:'Conta de laboratório',signature:await signature()}
  const post=(path,fields,cookie='')=>get('/api/'+path,{method:'POST',body:JSON.stringify(fields),headers:{'Content-Type':'application/json',Origin:origin,Cookie:cookie}})
  assert.deepEqual((await access()).providers,[])
  assert.equal((await post('auth/register',user)).status,503)
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n,1)
  // A aprovação abaixo só existe no banco em memória deste ensaio.
  for(const field of missing(env))env[field]='laboratório isolado'
  Object.assign(env,{SELLER_SHARE_BPS:'8800',KYZE_LEGAL_APPROVAL:'approved',KYZE_AUTHORIZED_COUNTRIES:'BR'})
  env.KYZE_INITIAL_RELEASE_SHA256=releaseDigest(env)
  const latest=await signature()
  assert.equal((await post('auth/register',{...user,signature:'versão desatualizada'})).status,409)
  const signup=await post('auth/register',{...user,signature:latest})
  assert.ok(signup.ok,'Cadastro após publicação, HTTP '+signup.status)
  const cookie=signup.headers.get('Set-Cookie')
  for(const flag of ['Secure','HttpOnly','SameSite='])assert.ok(cookie.includes(flag))
  const session=cookie.split(';')[0]
  const me=()=>get('/api/me',{headers:{cookie:session}}).then(r=>r.json())
  assert.equal((await me()).user.email,user.email)
  assert.equal((await get('/api/team/registry',{headers:{cookie:session}})).status,403)
  assert.ok((await post('logout',{},session)).ok)
  assert.equal((await me()).user,null)
  for(const name of ['google','apple']){
    env[name.toUpperCase()+'_CLIENT_ID']=randomUUID()
    env[name.toUpperCase()+'_CLIENT_SECRET']=randomUUID()
    const response=await get('/api/identity/'+name+'/start')
    assert.equal(response.status,303)
    const target=new URL(response.headers.get('Location'))
    assert.equal(target.origin,name==='google'?'https://accounts.google.com':'https://appleid.apple.com')
    assert.equal(target.searchParams.get('redirect_uri'),origin+'/api/identity/'+name+'/return')
    assert.ok(target.searchParams.get('state')&&target.searchParams.get('nonce'))
    assert.ok(response.headers.get('Set-Cookie').includes('Secure'))
  }
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
  console.log(JSON.stringify({assets:16,routes:10,queries:48,elapsedMs,session:'ok',oauthRedirects:2,integrity:'ok',runtime:'Node/SQLite, adaptador Worker'}))
}finally{db.close()}
