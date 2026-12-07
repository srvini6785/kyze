import {randomUUID,createHash,timingSafeEqual} from 'node:crypto'
import {transaction} from './requests.js'

const mode=process.env.ASAAS_ENV
const production=mode==='production'
const base=production?'https://api.asaas.com/v3':'https://api-sandbox.asaas.com/v3'
const portal=production?'https://asaas.com':'https://sandbox.asaas.com'
const share=Number(process.env.SELLER_SHARE_BPS)
const webhookSecret=process.env.ASAAS_WEBHOOK_TOKEN||''
export const paymentsEnabled=Boolean(['sandbox','production'].includes(mode) && process.env.ASAAS_API_KEY && webhookSecret.length>=32 && process.env.PUBLIC_ORIGIN?.startsWith('https://') && Number.isInteger(share) && share>0 && share<=10000 && (!production||process.env.ASAAS_ESCROW_CONFIRMED==='yes'))
const checkoutUrl=id=>portal+'/checkoutSession/show?id='+encodeURIComponent(id)
const remoteId=id=>typeof id==='string'&&/^[a-z\d_-]{1,100}$/i.test(id)
function fail(status,message){throw Object.assign(new Error(message),{status})}
export function authenticateWebhook(token){
  const digest=value=>createHash('sha256').update(value).digest()
  if(!paymentsEnabled||typeof token!=='string'||!timingSafeEqual(digest(webhookSecret),digest(token)))fail(403,'Notificação não autorizada.')
}
async function provider(path,body){
  let res
  try{res=await fetch(base+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(12000),headers:{'content-type':'application/json','access_token':process.env.ASAAS_API_KEY,'user-agent':'Kyze/1.0'},body:body?JSON.stringify(body):undefined})}
  catch{fail(503,'Asaas indisponível. Aguarde a conciliação.')}
  if(!res.ok){
    const error=Object.assign(new Error('O Asaas recusou ou adiou esta operação.'),{status:502,providerStatus:res.status})
    throw error
  }
  return res.json()
}
export async function checkout(db,buyer,id){
  if(!paymentsEnabled)fail(503,'Pagamentos aguardam configuração do Asaas.')
  const order=db.prepare("SELECT r.*,t.wallet,t.share FROM requests r JOIN professionals p ON p.user_id=r.seller JOIN order_terms t ON t.request=r.id JOIN seller_wallets w ON w.seller=r.seller AND w.wallet=t.wallet WHERE r.id=? AND r.buyer=? AND t.mode=? AND r.status='awaiting_payment' AND r.payment='pending' AND p.status='approved'").get(id,buyer,mode)
  if(!order||!order.wallet)fail(409,'Este pedido ainda não está habilitado para pagamento.')
  const previous=db.prepare("SELECT * FROM checkout_attempts WHERE request=? AND state NOT IN ('expired','rejected')").get(id)
  if(previous){
    if(previous.remote&&previous.mode===mode&&previous.state==='open')return {url:checkoutUrl(previous.remote)}
    fail(409,'Cobrança em conciliação. Atualize a situação do pedido.')
  }
  const ref=randomUUID()
  db.prepare("INSERT INTO checkout_attempts(ref,request,wallet,share,mode,state) VALUES(?,?,?,?,?,'creating')").run(ref,id,order.wallet,order.share,mode)
  const back=process.env.PUBLIC_ORIGIN+'/#pedidos'
  try{
    const result=await provider('/checkouts',{externalReference:ref,minutesToExpire:60,billingTypes:['PIX','CREDIT_CARD'],chargeTypes:['DETACHED'],callback:{successUrl:back,cancelUrl:back,expiredUrl:back},items:[{name:order.title,quantity:1,value:order.price/100}],splits:[{walletId:order.wallet,percentualValue:order.share/100}]})
    if(!remoteId(result.id))fail(502,'Resposta de checkout incompleta.')
    db.prepare("UPDATE checkout_attempts SET remote=?,state=CASE WHEN state='creating' THEN 'open' ELSE state END WHERE ref=?").run(result.id,ref)
    return {url:checkoutUrl(result.id)}
  } catch(error){
    if([400,401,403,422].includes(error.providerStatus))db.prepare("UPDATE checkout_attempts SET state='rejected' WHERE ref=? AND state='creating'").run(ref)
    throw error
  }
}
const inFlight=new Map()
async function sync(db,attempt,kind){
  if(!attempt?.remote||attempt.mode!==mode)return
  const key=attempt.ref
  // Serialize reads and writes for a checkout, even when webhook deliveries overlap.
  const previous=inFlight.get(key)||Promise.resolve()
  const job=previous.catch(()=>{}).then(async()=>{
    const list=await provider('/payments?checkoutSession='+encodeURIComponent(attempt.remote)+'&limit=2')
    if(!Array.isArray(list.data)||list.hasMore||list.data.length>1)fail(409,'Cobrança requer conciliação manual.')
    const p=list.data[0]?await provider('/payments/'+encodeURIComponent(list.data[0].id)):null
    transaction(db,()=>{
      const r=db.prepare('SELECT * FROM requests WHERE id=?').get(attempt.request)
      if(!p){
        if(['CHECKOUT_EXPIRED','CHECKOUT_CANCELED'].includes(kind))db.prepare("UPDATE checkout_attempts SET state='expired' WHERE ref=? AND payment_id IS NULL AND state IN ('creating','open')").run(key)
        if(kind==='CHECKOUT_PAID')fail(503,'Aguardando cobrança do checkout.')
        return
      }
      if(!remoteId(p.id)||p.id!==list.data[0].id||Math.round(p.value*100)!==r.price)fail(409,'Valor divergente no provedor.')
      const existing=db.prepare('SELECT payment_id FROM checkout_attempts WHERE ref=?').get(key)
      if(existing.payment_id && existing.payment_id!==p.id)fail(409,'Identificador de cobrança divergente.')
      db.prepare('UPDATE checkout_attempts SET payment_id=? WHERE ref=?').run(p.id,key)
      let payment,status
      if(p.status==='REFUNDED'){payment='refunded';status='cancelled'}
      else if(['CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE','AWAITING_CHARGEBACK_REVERSAL','REFUND_REQUESTED','REFUND_IN_PROGRESS'].includes(p.status)||p.status==='PARTIALLY_REFUNDED'){
        payment=p.status.startsWith('CHARGEBACK')?'chargeback':r.payment
        status='disputed'
      }else if(['CONFIRMED','RECEIVED'].includes(p.status)&&r.payment==='pending'&&r.status==='awaiting_payment'){
        if(!p.split?.some(s=>s.walletId===attempt.wallet && Number(s.percentualValue)===attempt.share/100))fail(409,'Divisão divergente no Asaas.')
        payment='paid';status='in_progress'
      }else return
      if(payment===r.payment&&status===r.status)return
      if(r.payment==='refunded')return
      db.prepare('UPDATE requests SET payment=?,status=? WHERE id=?').run(payment,status,r.id)
      db.prepare("UPDATE checkout_attempts SET state='processed' WHERE ref=?").run(key)
      db.prepare('INSERT INTO request_events(request,status,note) VALUES(?,?,?)').run(r.id,status,'Asaas · '+p.status)
      // One immutable row represents both equal legs of a gross receipt or reversal.
      if(payment==='paid'&&r.payment==='pending')db.prepare('INSERT OR IGNORE INTO journal(request,source,debit,credit,cents) VALUES(?,?,?,?,?)').run(r.id,p.id+'/received','asaas','pedido',r.price)
      if(payment==='refunded'&&db.prepare('SELECT 1 FROM journal WHERE source=?').get(p.id+'/received'))db.prepare('INSERT OR IGNORE INTO journal(request,source,debit,credit,cents) VALUES(?,?,?,?,?)').run(r.id,p.id+'/refunded','pedido','asaas',r.price)
    })
  })
  inFlight.set(key,job)
  try{await job}finally{if(inFlight.get(key)===job)inFlight.delete(key)}
}
export async function refresh(db,user,id){
  if(!paymentsEnabled)fail(503,'Pagamentos aguardam configuração.')
  const a=db.prepare("SELECT a.* FROM checkout_attempts a JOIN requests r ON r.id=a.request WHERE r.id=? AND (r.buyer=? OR r.seller=?) AND a.mode=? AND a.state NOT IN ('expired','rejected') ORDER BY a.created DESC LIMIT 1").get(id,user,user,mode)
  if(!a)fail(404,'Cobrança indisponível.')
  await sync(db,a)
  return {ok:true}
}
export async function webhook(db,event){
  if(typeof event.id!=='string'||event.id.length>250||typeof event.event!=='string')fail(400,'Evento inválido.')
  if(db.prepare('SELECT 1 FROM gateway_events WHERE event=?').get(event.id))return {ok:true}
  let a
  if(event.checkout && remoteId(event.checkout.id)){
    a=db.prepare('SELECT * FROM checkout_attempts WHERE (remote=? OR ref=?) AND mode=?').get(event.checkout.id,event.checkout.externalReference??'',mode)
    if(a&&!a.remote){
      if(event.checkout.externalReference!==a.ref)fail(409,'Sessão divergente.')
      db.prepare("UPDATE checkout_attempts SET remote=?,state='open' WHERE ref=? AND remote IS NULL").run(event.checkout.id,a.ref)
      a.remote=event.checkout.id
    }
    if(a&&a.remote!==event.checkout.id)fail(409,'Sessão divergente.')
  }else if(remoteId(event.payment?.id)){
    a=db.prepare('SELECT * FROM checkout_attempts WHERE (payment_id=? OR remote=?) AND mode=?').get(event.payment.id,event.payment.checkoutSession??'',mode)
    // A payment webhook may arrive before CHECKOUT_PAID links the charge. The latter reads the live payment.
  }
  if(a)await sync(db,a,event.event)
  db.prepare('INSERT OR IGNORE INTO gateway_events(event,kind) VALUES(?,?)').run(event.id,event.event)
  return {ok:true}
}
