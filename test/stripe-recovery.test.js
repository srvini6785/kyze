import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,createHmac,createHash} from 'node:crypto'
import {openStore} from '../src/store.js'
import {handleApi} from '../src/api.js'
import {changeRequest} from '../src/requests.js'
import {stripeConfig,finances,paySeller} from '../src/stripe.js'
import {passwordHash,resetOwner} from '../src/recovery.js'
import {permissionList} from '../src/team.js'

const origin='https://test.kyze.example'
const random=()=>randomBytes(32).toString('hex')
const digest=s=>createHash('sha256').update(s).digest('hex')
function setup(t){
  const db=openStore(':memory:')
  t.after(()=>db.close())
  const env={PUBLIC_ORIGIN:origin,STRIPE_MODE:'test',STRIPE_SECRET_KEY:['sk','test',random()].join('_'),STRIPE_WEBHOOK_SECRET:'whsec_'+random(),SELLER_SHARE_BPS:'9000'}
  const call=(path,data,cookie='',headers={})=>handleApi(new Request(origin+'/api/'+path,{
    method:data?'POST':'GET',headers:{'content-type':'application/json',origin,cookie,...headers},
    body:data?(typeof data==='string'?data:JSON.stringify(data)):undefined}),db,origin,'local',env)
  const account=(id,role)=>{
    db.prepare('INSERT INTO users(id,name,email,password) VALUES(?,?,?,?)').run(id,'User '+id,id+'@example.test','legacy')
    const token=random(),staff=random()
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token),id,Date.now()+60000)
    if(role){
      db.prepare("INSERT INTO staff_members(user_id,role,permissions,state) VALUES(?,?,?,'active')").run(id,role,JSON.stringify(permissionList(role)))
      db.prepare("INSERT INTO team_sessions(token_hash,user_id,auth_token,expires) VALUES(?,?,?,?)").run(digest(staff),id,digest(token),Date.now()+60000)
    }
    return 'kyze='+token+'; kyze_staff='+staff
  }
  return {db,env,call,account}
}
test('Stripe BRL, assinatura do corpo bruto, idempotência, sem liberação pelo redirect e repasse líquido',async t=>{
  const {db,env,call,account}=setup(t)
  const buyer=account(1),seller=account(2)
  db.exec(`INSERT INTO professionals VALUES(2,'Descrição','approved');
    INSERT INTO services(id,user_id,title,description,category,price,days,status) VALUES(1,2,'Vídeo','Edição','Vídeo',10500,2,'published');
    INSERT INTO requests(service,buyer,seller,title,scope,price,days,brief,status) VALUES(1,1,2,'Vídeo','Edição',10500,2,'Projeto','requested')`)
  const calls=[]
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    calls.push([url,init])
    if(url.endsWith('/v2/core/accounts'))return Response.json({id:'acct_sample'})
    if(url.includes('acct_sample?'))return Response.json({id:'acct_sample',configuration:{recipient:{capabilities:{stripe_balance:{stripe_transfers:{status:'active'}}}}}})
    if(url.includes('payment_intents/'))return Response.json({id:'pi_sample',status:'succeeded',currency:'brl',amount_received:10500,transfer_group:ref,latest_charge:{id:'ch_sample',disputed:false,amount_refunded:0,balance_transaction:{net:10000,currency:'brl',status:'available'}}})
    if(url.endsWith('/transfers'))return Response.json({id:'tr_sample',amount:8550,destination:'acct_sample'})
    return Response.json({id:'cs_test_sample',url:'https://checkout.stripe.com/c/pay/cs_test_sample'})
  })
  assert.equal((await call('stripe/connect',{},buyer)).status,403)
  assert.equal((await call('stripe/connect',{},seller)).status,200)
  changeRequest(db,2,1,'accept','Aceito',9000,stripeConfig(env))
  assert.equal((await call('checkout',{id:1,price:1},buyer)).status,400)
  assert.equal((await call('checkout',{id:1},seller)).status,409)
  const {checkout}=await import('../src/stripe.js')
  const [first,second]=await Promise.all([checkout(db,1,1,env),checkout(db,1,1,env)])
  assert.deepEqual(first,second)
  assert.equal(calls.filter(([url])=>url.endsWith('/checkout/sessions')).length,1)
  const params=calls.at(-1)[1].body,ref=params.get('client_reference_id')
  assert.equal(params.get('line_items[0][price_data][unit_amount]'),'10500')
  assert.equal(params.get('invoice_creation[enabled]'),'true')
  assert.equal(params.get('automatic_tax[enabled]'),'true')
  assert.equal(params.get('line_items[0][price_data][tax_behavior]'),'inclusive')
  const status=()=>db.prepare('SELECT status FROM requests').get().status
  assert.equal(status(),'awaiting_payment')
  const now=Math.floor(Date.now()/1000)
  async function event(type,object,id='evt_'+random(),time=now,signatureTime=now){
    const raw=JSON.stringify({id,type,created:time,livemode:false,data:{object}},null,2)
    const v1=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(signatureTime+'.'+raw).digest('hex')
    return (await call('stripe/webhook',raw,'',{'Stripe-Signature':'t='+signatureTime+',v1='+v1})).status
  }
  const session={id:'cs_test_sample',automatic_tax:{enabled:true,status:'complete'},total_details:{amount_tax:500},metadata:{kyze_ref:ref},client_reference_id:ref,mode:'payment',currency:'brl',amount_total:10500,status:'complete',payment_intent:'pi_sample',payment_status:'paid'}
  const type='checkout.session.completed'
  assert.equal((await call('stripe/webhook',session)).status,400)
  assert.equal(await event(type,session,'evt_old',now,now-360),400)
  assert.equal(await event(type,{...session,currency:'usd'}),409)
  assert.equal(await event(type,{...session,automatic_tax:{enabled:false}}),409)
  assert.equal(await event(type,{...session,amount_total:1},'evt_ok'),409)
  assert.equal(await event(type,{...session,payment_status:'unpaid'}),200)
  const invoice={id:'in_sample',hosted_invoice_url:'https://invoice.stripe.com/i/test',metadata:{kyze_ref:ref},subscription:'sub_sample'}
  assert.equal(await event('invoice.payment_failed',invoice),200)
  assert.equal(db.prepare('SELECT status FROM stripe_invoices').get().status,'failed')
  assert.equal(await event('invoice.paid',invoice),200)
  assert.equal(await event('customer.subscription.deleted',{id:'sub_sample'}),200)
  await event('invoice.payment_failed',invoice,'evt_late',now-100)
  assert.equal(db.prepare('SELECT status FROM stripe_subscriptions').get().status,'canceled')
  assert.equal(db.prepare('SELECT status FROM stripe_invoices').get().status,'paid')
  assert.equal(status(),'awaiting_payment')
  for(const id of ['evt_ok','evt_ok','evt_extra'])assert.equal(await event(type,session,id),200)
  assert.equal(status(),'in_progress')
  assert.equal((await call('stripe/invoice',{id:1},buyer)).status,200)
  assert.equal((await call('stripe/invoice',{id:1},seller)).status,404)
  assert.equal(db.prepare('SELECT count(*) n FROM journal').get().n,1)
  changeRequest(db,2,1,'deliver','Pronto')
  changeRequest(db,1,1,'complete','Aceito')
  assert.equal(finances(db,env).transfers.length,0)
  db.exec("UPDATE request_events SET created=datetime('now','-8 days') WHERE status='completed'")
  assert.equal(finances(db,env).transfers.length,1)
  await paySeller(db,1,env,()=>{})
  assert.equal(calls.at(-1)[1].body.get('amount'),'8550')
  await assert.rejects(paySeller(db,1,env,()=>{}))
  await event('charge.refunded',{id:'ch_sample',payment_intent:'pi_sample',amount_refunded:10500,refunded:true})
  assert.equal(status(),'disputed')
  const refund={id:'re_first',payment_intent:'pi_sample',amount:3000,currency:'brl',status:'pending'}
  await event('refund.created',refund)
  const refunded=()=>db.prepare("SELECT coalesce(sum(cents),0) AS n FROM journal WHERE credit='stripe' AND debit='pedido'").get().n
  assert.equal(refunded(),0)
  for(const id of ['evt_one','evt_one','evt_copy'])assert.equal(await event('refund.updated',{...refund,status:'succeeded'},id),200)
  await event('refund.created',refund,'evt_older',now-50)
  assert.equal(refunded(),3000)
  assert.equal(status(),'disputed')
  assert.equal(await event('refund.updated',{...refund,amount:9000,status:'succeeded'}),409)
  assert.equal(refunded(),3000)
  await event('refund.updated',{...refund,id:'re_second',amount:7500,status:'succeeded'})
  assert.equal(refunded(),10500)
  await event('charge.dispute.created',{id:'dp_test',payment_intent:'pi_sample'})
  assert.equal(status(),'cancelled')
  await event(type,session)
  assert.equal(status(),'cancelled')
})
test('recuperação única do Owner revoga tokens e obriga trocar a senha antes do painel',async t=>{
  const {db,call,account}=setup(t)
  const old=account(1,'owner'),temp=random(),nonce=random()
  db.prepare('INSERT INTO recovery VALUES(1,?)').run(random())
  const encoded=await passwordHash(temp)
  resetOwner(db,encoded,nonce)
  assert.throws(()=>resetOwner(db,encoded,nonce))
  for(const table of ['sessions','team_sessions','recovery'])assert.equal(db.prepare('SELECT count(*) n FROM '+table).get().n,0)
  assert.equal((await call('panel',null,old)).status,401)
  const login=await call('auth/login',{email:'1@example.test',password:temp})
  assert.equal(login.status,200)
  const cookie=login.headers.get('set-cookie').split(';')[0]
  assert.equal((await (await call('me',null,cookie)).json()).user.must_change_password,true)
  assert.equal((await call('team/access',null,cookie)).status,403)
  assert.equal((await call('panel',null,cookie)).status,403)
  assert.equal((await call('recovery-code',{password:temp},cookie)).status,403)
  const next=random()
  const changed=await call('change-password',{password:temp,newPassword:next},cookie)
  assert.equal(changed.status,200)
  assert.equal((await call('panel',null,cookie)).status,401)
  assert.equal((await call('panel',null,changed.headers.get('set-cookie').split(';')[0])).status,200)
  assert.equal((await call('auth/login',{email:'1@example.test',password:temp})).status,401)
  assert.equal(db.prepare('SELECT count(*) n FROM team_audit').get().n,2)
  assert.throws(()=>resetOwner(db,encoded,nonce))
})
test('RBAC com sessão elevada, permissões adulteradas e proteção do Owner',async t=>{
  const {db,call,account}=setup(t)
  const owner=account(1,'owner'),admin=account(2,'admin'),mod=account(3,'moderator')
  db.prepare('UPDATE staff_members SET permissions=? WHERE user_id=3').run(JSON.stringify(permissionList('owner')))
  for(const person of [admin,mod]){
    assert.equal((await call('team/finance',null,person)).status,403)
    assert.equal((await call('team/settings',null,person)).status,403)
    assert.equal((await call('team/revoke',{userId:1,reason:'Teste'},person)).status,403)
    assert.equal((await call('team/role',{userId:2,role:'owner',reason:'Teste'},person)).status,403)
  }
  assert.equal((await call('team/members',null,mod)).status,403)
  assert.equal((await call('team/members',null,admin)).status,200)
  assert.equal((await call('team/finance',null,owner)).status,200)
  assert.equal((await call('team/role',{userId:3,role:'admin',reason:'Teste'},owner)).status,200)
  assert.equal((await call('team/overview',null,mod)).status,403)
})

test('a autorização remota não funciona sem segredo e expira após o primeiro uso',async t=>{
  const {db,env,call,account}=setup(t)
  account(1,'owner')
  const key=random(),hash=await passwordHash(random())
  const send=token=>call('owner-reset',{hash},'',{authorization:'Bearer '+token})
  assert.notEqual((await send(key)).status,200)
  env.OWNER_RESET_GRANT=digest(key)+'.'+(Date.now()+120000)
  assert.equal((await send(random())).status,403)
  assert.equal((await send(key)).status,200)
  assert.equal((await send(key)).status,409)
  assert.equal(db.prepare('SELECT count(*) n FROM team_audit').get().n,1)
})
test('limite progressivo e bloqueio de origem cruzada',async t=>{
  const {call,account}=setup(t)
  account(1,'owner')
  const data={email:'1@example.test',password:random()}
  assert.equal((await call('auth/login',data,'',{origin:'https://elsewhere.example'})).status,403)
  for(let i=0;i<5;i++)assert.equal((await call('auth/login',data)).status,401)
  assert.equal((await call('auth/login',data)).status,429)
})
test('modo de teste isolado de produção e sem chave não permite pagamento',t=>{
  const {env}=setup(t)
  assert.equal(stripeConfig(env).enabled,true)
  assert.equal(stripeConfig({...env,KYZE_ENVIRONMENT:'production'}).enabled,false)
  assert.equal(stripeConfig({...env,STRIPE_MODE:'live'}).enabled,false)
  assert.equal(stripeConfig({...env,STRIPE_WEBHOOK_SECRET:''}).enabled,false)
})
