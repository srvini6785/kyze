// Local endurance check. Uses a new in-memory database and no external credentials.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import {performance} from 'node:perf_hooks'

const minutes=Number(process.argv[2]??5)
assert(Number.isInteger(minutes)&&minutes>=1&&minutes<=180,'Informe de 1 a 180 minutos.')
for(const key of Object.keys(process.env)){
  if(/^(KYZE_|GOOGLE_|APPLE_|STRIPE_|PUBLIC_ORIGIN|TRUST_EDGE|OWNER_RESET_GRANT)/.test(key))delete process.env[key]
}
Object.assign(process.env,{NODE_ENV:'test',KYZE_ENVIRONMENT:'test'})
const {app}=await import('../src/server.js')
const server=app(':memory:')
server.listen(0,'127.0.0.1')
await once(server,'listening')
const base='http://127.0.0.1:'+server.address().port+'/api/'
const start=performance.now(),duration=minutes*60000
let requests=0,rounds=0,rotations=0,maximum=0
async function request(path,cookie='',data,expected=200){
  const before=performance.now()
  const response=await fetch(base+path,{
    headers:{cookie,origin:new URL(base).origin,'Content-Type':'application/json'},
    method:data?'POST':'GET',body:JSON.stringify(data),redirect:'error',signal:AbortSignal.timeout(10000)
  })
  const result=await response.json()
  maximum=Math.max(maximum,performance.now()-before)
  requests++
  assert.equal(response.status,expected,path+' retornou '+response.status)
  return {result,cookie:response.headers.get('set-cookie')?.split(';')[0]}
}
try{
  const {docs}=(await request('access-options')).result
  const signature=docs.map(d=>d.id+'-'+d.digest).join(',')
  const accounts=await Promise.all(['Azul','Verde'].map(async name=>{
    const credentials={email:randomUUID()+'@example.test',password:randomUUID()}
    const {cookie}=await request('auth/register','',{...credentials,name,signature})
    assert(cookie)
    return {credentials,cookie,name}
  }))
  const report=()=>console.log(JSON.stringify({minutes:Math.round((performance.now()-start)/600)/100,rounds,requests,rotations,maxMs:Math.round(maximum),heapMB:Math.round(process.memoryUsage().heapUsed/1048576)}))
  for(;;){
    const rotate=rounds%10===0
    await Promise.all(accounts.map(async({credentials,cookie,name})=>{
      const [me,panel,orders]=await Promise.all(['me','panel?view=painel','orders'].map(path=>request(path,cookie)))
      assert.equal(me.result.user.name,name)
      assert.equal(me.result.user.email,credentials.email)
      assert.equal(panel.result.counts.active,0)
      assert.equal(panel.result.favorites.length,0)
      assert(orders.result)
      if(rotate){
        const second=(await request('auth/login','',credentials)).cookie
        assert(second&&second!==cookie)
        assert.equal((await request('session-count',cookie)).result.others,1)
        assert.equal((await request('logout-others',cookie,{})).result.removed,1)
        assert.equal((await request('me',second)).result.user,null)
        await request('panel',second,undefined,401)
        assert.equal((await request('me',cookie)).result.user.name,name)
        rotations++
      }
    }))
    await request('panel','',undefined,401)
    rounds++
    const elapsed=performance.now()-start
    if(rotate||elapsed>=duration)report()
    if(elapsed>=duration)break
    await delay(Math.min(30000,duration-elapsed))
  }
}finally{
  const closed=once(server,'close')
  server.close()
  server.closeAllConnections()
  await closed
}
