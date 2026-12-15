import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {transaction} from './requests.js'

function fail(status,message){throw Object.assign(Error(message),{status})}
const validId=(id,prefix)=>typeof id==='string'&&id.startsWith(prefix)&&/^[A-Za-z0-9_]{5,255}$/.test(id)
const reference=obj=>typeof obj==='string'?obj:obj?.id

export function stripeConfig(env){
  const mode=env.STRIPE_MODE??'test',share=Number(env.SELLER_SHARE_BPS)
  const origin=env.PUBLIC_ORIGIN
  let allowed=false
  try{
    const url=new URL(origin)
    allowed=url.origin===origin&&(url.protocol==='https:'||(mode==='test'&&['localhost','127.0.0.1'].includes(url.hostname)&&url.protocol==='http:'))
  }catch{}
  const enabled=Boolean(allowed&&['test','live'].includes(mode)&&
    (mode==='live'?env.KYZE_ENVIRONMENT==='production':env.KYZE_ENVIRONMENT!=='production')&&
    new RegExp('^[sr]k_'+mode+'_[A-Za-z0-9]+$').test(env.STRIPE_SECRET_KEY)&&
    /^whsec_.{16,}$/.test(env.STRIPE_WEBHOOK_SECRET)&&Number.isInteger(share)&&share>0&&share<=10000)
  const taxEnabled=true
  return {mode,share,origin,enabled,taxEnabled}
}

// Keep v1 form encoding and v2 JSON separate. Never follow a redirect with a bearer token.
async function stripe(env,path,params,key){
  if(!stripeConfig(env).enabled)fail(503,'Pagamentos aguardam configuração da Stripe.')
  const v2=path.startsWith('/v2/')
  const headers={'Authorization':'Bearer '+env.STRIPE_SECRET_KEY,'Stripe-Version':'2026-11-18.endive'}
  if(key)headers['Idempotency-Key']=key
  if(params)headers['Content-Type']=v2?'application/json':'application/x-www-form-urlencoded'
  let response,taxUnavailable=false
  try{
    response=await fetch('https://api.stripe.com'+path,{
      method:params?'POST':'GET',headers,redirect:'error',signal:AbortSignal.timeout(12000),
      body:params?(v2?JSON.stringify(params):new URLSearchParams(params)):undefined
    })
    if(response.ok)return await response.json()
    const issue=(await response.json()).error
    taxUnavailable=issue?.param==='automatic_tax'||/stripe tax.*(not supported|unavailable)/i.test(issue?.message||'')
  }catch{}
  const error=Object.assign(Error(taxUnavailable?'O cálculo de impostos está indisponível. Contate a equipe Kyze.':'Não foi possível concluir a operação na Stripe. Tente novamente.'),{status:502,remoteStatus:response?.status})
  throw error
}
export async function connect(db,user,env){
  const {mode,origin}=stripeConfig(env)
  if(!db.prepare("SELECT 1 FROM professionals WHERE user_id=? AND status='approved'").get(user.id))fail(403,'É necessário um perfil profissional aprovado.')
  let account=db.prepare('SELECT account FROM stripe_accounts WHERE seller=? AND mode=?').get(user.id,mode)?.account
  if(!account){
    const created=await stripe(env,'/v2/core/accounts',{
      contact_email:user.email,dashboard:'express',identity:{country:'br'},
      defaults:{currency:'brl',responsibilities:{fees_collector:'application',losses_collector:'application'}},
      configuration:{recipient:{capabilities:{stripe_balance:{stripe_transfers:{requested:true}}}}},
      metadata:{kyze_seller:String(user.id)}
    },'kyze-account-'+mode+'-'+user.id)
    if(!validId(created.id,'acct_'))fail(502,'Resposta incompleta da Stripe.')
    db.prepare('INSERT OR IGNORE INTO stripe_accounts(seller,mode,account) VALUES(?,?,?)').run(user.id,mode,created.id)
    account=db.prepare('SELECT account FROM stripe_accounts WHERE seller=? AND mode=?').get(user.id,mode)?.account
  }
  if(!validId(account,'acct_'))fail(409,'Vínculo de recebimento inválido.')
  const details=await stripe(env,'/v2/core/accounts/'+account+'?include[0]=configuration.recipient')
  const active=details.id===account&&details.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers?.status==='active'
  db.prepare('UPDATE stripe_accounts SET active=? WHERE account=? AND seller=?').run(Number(active),account,user.id)
  if(active)return {active:true}
  const back=origin+'/#pedidos?tipo=vendas'
  const link=await stripe(env,'/v2/core/account_links',{account,use_case:{type:'account_onboarding',account_onboarding:{
    configurations:['recipient'],refresh_url:back,return_url:back
  }}},randomUUID())
  return {url:link.url}
}

const sessions=new WeakMap()
export async function checkout(db,buyer,id,env){
  const {enabled,mode,origin}=stripeConfig(env)
  if(!enabled)fail(503,'Pagamentos aguardam configuração da Stripe.')
  if(!sessions.has(db))sessions.set(db,new Map())
  const active=sessions.get(db),key=[buyer,id,mode,origin].join('/')
  if(active.has(key))return active.get(key)
  const pending=openCheckout(db,buyer,id,env)
  active.set(key,pending)
  try{return await pending}finally{active.delete(key)}
}
async function openCheckout(db,buyer,id,env){
  const {mode,enabled,origin,taxEnabled}=stripeConfig(env)
  if(!enabled)fail(503,'Pagamentos aguardam configuração da Stripe.')
  const order=db.prepare(`SELECT r.*,t.wallet,t.share FROM requests r JOIN professionals p ON p.user_id=r.seller
    JOIN order_terms t ON t.request=r.id JOIN stripe_accounts w ON w.seller=r.seller AND w.account=t.wallet AND w.mode=t.mode
    WHERE r.id=? AND r.buyer=? AND t.mode=? AND w.active=1 AND r.status='awaiting_payment' AND r.payment='pending' AND p.status='approved'`).get(id,buyer,mode)
  if(!order)fail(409,'Pedido indisponível para pagamento.')
  const attempt=db.prepare("SELECT * FROM checkout_attempts WHERE request=? AND state NOT IN ('expired','rejected')").get(id)
  if(attempt&&(attempt.mode!==mode||!['open','creating'].includes(attempt.state)))fail(409,'Aguarde a confirmação do pagamento.')
  if(attempt?.remote){
    const current=await stripe(env,'/v1/checkout/sessions/'+attempt.remote)
    if(current.status!=='open'||!current.url)fail(409,'Sessão encerrada. Aguarde a confirmação da Stripe.')
    return {url:current.url}
  }
  if(attempt&&Date.now()-Date.parse(attempt.created.replace(' ','T')+'Z')>23*3600000)fail(409,'Contate a equipe para conciliar este pedido.')
  const ref=attempt?.ref||randomUUID()
  if(!attempt)transaction(db,()=>{
    db.prepare("INSERT INTO checkout_attempts(ref,request,wallet,share,mode,state) VALUES(?,?,?,?,?,'creating')").run(ref,id,order.wallet,order.share,mode)
    db.prepare('INSERT INTO stripe_checkout_tax(ref,enabled) VALUES(?,?)').run(ref,Number(taxEnabled))
  })
  const tax=db.prepare('SELECT enabled FROM stripe_checkout_tax WHERE ref=?').get(ref)
  if(!tax||tax.enabled!==Number(taxEnabled))fail(409,'Configuração fiscal alterada. Concilie a cobrança antes de tentar novamente.')
  const back=origin+'/#pedidos?id='+id
  try{
    const result=await stripe(env,'/v1/checkout/sessions',{
      mode:'payment',integration_identifier:'kyze_checkout_qmexavdk',client_reference_id:ref,
      'automatic_tax[enabled]':taxEnabled,billing_address_collection:'required',
      'line_items[0][price_data][tax_behavior]':'inclusive',
      'line_items[0][price_data][currency]':'brl','line_items[0][price_data][unit_amount]':order.price,
      'line_items[0][price_data][product_data][name]':order.title,'line_items[0][quantity]':1,
      'payment_intent_data[transfer_group]':ref,'metadata[kyze_ref]':ref,
      'invoice_creation[enabled]':true,'invoice_creation[invoice_data][metadata][kyze_ref]':ref,
      success_url:back,cancel_url:back
    },ref)
    if(!validId(result.id,'cs_'+mode+'_')||!result.url)fail(502,'Resposta incompleta da Stripe.')
    db.prepare("UPDATE checkout_attempts SET remote=?,state='open' WHERE ref=? AND state='creating'").run(result.id,ref)
    return {url:result.url}
  }catch(error){
    if([400,401,403,422].includes(error.remoteStatus))db.prepare("UPDATE checkout_attempts SET state='rejected' WHERE ref=? AND state='creating'").run(ref)
    throw error
  }
}

function signedEvent(raw,signature,secret,now){
  if(!/^whsec_.{16,}$/.test(secret))fail(503,'Webhook indisponível.')
  const parts=(signature||'').split(',').map(p=>p.trim())
  const time=parts.find(p=>/^t=\d{10}$/.test(p))?.slice(2)
  if(!time||Math.abs(now/1000-Number(time))>300)fail(400,'Assinatura inválida.')
  const expected=createHmac('sha256',secret).update(time+'.').update(raw).digest()
  if(!parts.some(p=>/^v1=[0-9a-f]{64}$/i.test(p)&&timingSafeEqual(expected,Buffer.from(p.slice(3),'hex'))))fail(400,'Assinatura inválida.')
  try{return JSON.parse(Buffer.from(raw).toString('utf8'))}catch{fail(400,'Evento inválido.')}
}

function settle(db,o,type,mode){
  const ref=o.metadata?.kyze_ref
  if(typeof ref!=='string')return
  const row=db.prepare('SELECT a.*,r.price FROM checkout_attempts a JOIN requests r ON r.id=a.request WHERE ref=? AND a.mode=?').get(ref,mode)
  if(!row)return
  if(o.client_reference_id!==ref||o.mode!=='payment'||!validId(o.id,'cs_'+mode+'_')||(row.remote&&row.remote!==o.id)||
    o.currency!=='brl'||o.amount_total!==row.price)fail(409,'Dados de cobrança divergentes.')
  if(row.state==='processed')return
  if(!['creating','open','pending'].includes(row.state))return
  const pi=reference(o.payment_intent)
  if(type==='checkout.session.expired'||type==='checkout.session.async_payment_failed'){
    db.prepare("UPDATE checkout_attempts SET remote=?,state='expired' WHERE ref=?").run(o.id,ref)
    return
  }
  if(o.payment_status!=='paid'){
    db.prepare("UPDATE checkout_attempts SET remote=?,state='pending' WHERE ref=?").run(o.id,ref)
    return
  }
  if(!validId(pi,'pi_')||o.status!=='complete')fail(409,'Pagamento incompleto.')
  const tax=db.prepare('SELECT enabled FROM stripe_checkout_tax WHERE ref=?').get(ref)
  const cents=o.total_details?.amount_tax
  if(!tax||o.automatic_tax?.enabled!==Boolean(tax.enabled)||(tax.enabled&&o.automatic_tax.status!=='complete')||
    !Number.isSafeInteger(cents)||cents<0||cents>row.price||(!tax.enabled&&cents!==0))fail(409,'Cálculo fiscal incompleto.')
  db.prepare('UPDATE stripe_checkout_tax SET cents=? WHERE ref=?').run(cents,ref)
  const hold=db.prepare('SELECT reason FROM stripe_holds WHERE payment_id=?').get(pi)
  const status=hold?'disputed':'in_progress'
  const changed=db.prepare("UPDATE requests SET payment='paid',status=? WHERE id=? AND status='awaiting_payment' AND payment='pending'").run(status,row.request)
  if(!changed.changes)fail(409,'Pedido em conciliação.')
  db.prepare("UPDATE checkout_attempts SET remote=?,payment_id=?,state='processed' WHERE ref=?").run(o.id,pi,ref)
  db.prepare('INSERT INTO request_events(request,status,note) VALUES(?,?,?)').run(row.request,status,'Stripe · pagamento confirmado')
  db.prepare("INSERT INTO journal(request,source,debit,credit,cents) VALUES(?,?,'stripe','pedido',?)").run(row.request,pi+'/received',row.price)
  if(hold){
    freeze(db,pi,hold.reason)
    reconcileRefunds(db,pi,mode)
  }
}

function freeze(db,pi,reason){
  if(!validId(pi,'pi_'))return
  const previous=db.prepare('SELECT reason FROM stripe_holds WHERE payment_id=?').get(pi)?.reason
  if(previous==='refunded'||previous==='chargeback'&&reason!=='refunded')reason=previous
  db.prepare("INSERT INTO stripe_holds VALUES(?,?) ON CONFLICT(payment_id) DO UPDATE SET reason=excluded.reason").run(pi,reason)
  const r=db.prepare("SELECT r.* FROM requests r JOIN checkout_attempts c ON c.request=r.id WHERE c.payment_id=?").get(pi)
  if(!r||r.payment==='refunded'||previous===reason&&r.status==='disputed'&&reason!=='refunded'&&(reason!=='chargeback'||r.payment==='chargeback'))return
  const full=reason==='refunded',status=full?'cancelled':'disputed'
  db.prepare('UPDATE requests SET payment=?,status=? WHERE id=?').run(full?'refunded':reason==='chargeback'?'chargeback':r.payment,status,r.id)
  db.prepare('INSERT INTO request_events(request,status,note) VALUES(?,?,?)').run(r.id,status,'Stripe · '+reason)
}

// A cobrança pode anunciar um estorno ainda pendente. A confirmação é por
// Refund com ID próprio e estado succeeded, inclusive se chegar antes do Checkout.
function observeRefund(db,o,mode,created){
  const pi=reference(o.payment_intent)
  if(!validId(pi,'pi_'))return
  if(!validId(o.id,'re_')||o.currency!=='brl'||!Number.isSafeInteger(o.amount)||o.amount<1||
     !['pending','requires_action','succeeded','failed','canceled'].includes(o.status))fail(409,'Dados do estorno divergentes.')
  const old=db.prepare('SELECT * FROM refund_receipts WHERE remote=?').get(o.id)
  if(old){
    if(old.payment_id!==pi||old.mode!==mode||old.cents!==o.amount)fail(409,'Estorno divergente.')
    if(old.updated>created||['failed','canceled'].includes(old.state)||old.state===o.status||
       old.state==='succeeded'&&!['failed','canceled'].includes(o.status))return
  }
  db.prepare(`INSERT INTO refund_receipts VALUES(?,?,?,?,?,?) ON CONFLICT(remote) DO UPDATE SET state=excluded.state,updated=excluded.updated`)
    .run(o.id,pi,mode,o.amount,o.status,created)
  reconcileRefunds(db,pi,mode)
}

function reconcileRefunds(db,pi,mode){
  const receipts=db.prepare('SELECT * FROM refund_receipts WHERE payment_id=? AND mode=?').all(pi,mode)
  if(!receipts.length)return
  const order=db.prepare("SELECT r.* FROM requests r JOIN checkout_attempts a ON a.request=r.id WHERE a.payment_id=? AND a.mode=? AND a.state='processed'").get(pi,mode)
  if(!order){freeze(db,pi,'refund_pending');return}
  const total=receipts.reduce((n,r)=>n+(r.state==='succeeded'?r.cents:0),0)
  if(total>order.price)fail(409,'Estorno maior que a cobrança.')
  // Não repetir lançamentos históricos, inclusive os de versões anteriores.
  const prior=db.prepare(`SELECT coalesce(sum(CASE WHEN credit='stripe' THEN cents ELSE -cents END),0) n FROM journal
    WHERE request=? AND ((credit='stripe' AND debit='pedido') OR (credit='pedido' AND debit='stripe' AND source<>?))`).get(order.id,pi+'/received').n
  if(total!==prior){
    const ref=receipts.map(r=>r.remote+'-'+r.state).sort().join('/')
    db.prepare('INSERT INTO journal(request,source,debit,credit,cents) VALUES(?,?,?,?,?)')
      .run(order.id,pi+'/refund/'+ref,total>prior?'pedido':'stripe',total>prior?'stripe':'pedido',Math.abs(total-prior))
  }
  for(const r of receipts){
    db.prepare("UPDATE refund_orders SET state=? WHERE request=? AND remote=? AND amount=?").run(r.state==='succeeded'?'confirmed':r.state,order.id,r.remote,r.cents)
  }
  if(prior>total){
    db.prepare("UPDATE requests SET payment='paid',status='disputed' WHERE id=?").run(order.id)
    db.prepare("UPDATE stripe_holds SET reason='refund_review' WHERE payment_id=?").run(pi)
    db.prepare("INSERT INTO request_events(request,status,note) VALUES(?,'disputed','Stripe · estorno revertido, requer conciliação')").run(order.id)
    return
  }
  const reason=total===order.price?'refunded':receipts.some(r=>['pending','requires_action'].includes(r.state))?'refund_pending':
    receipts.some(r=>['failed','canceled'].includes(r.state))?'refund_review':total?'partial':'refund_pending'
  freeze(db,pi,reason)
}


export function webhook(db,raw,signature,env,now=Date.now()){
  const event=signedEvent(raw,signature,env.STRIPE_WEBHOOK_SECRET,now)
  const mode=env.STRIPE_MODE??'test',o=event?.data?.object
  if(!['test','live'].includes(mode)||event?.livemode!==(mode==='live')||event.account||
    !validId(event.id,'evt_')||!Number.isSafeInteger(event.created)||typeof event.type!=='string'||!o||typeof o.id!=='string')fail(400,'Evento inválido.')
  const {type,created}=event
  return transaction(db,()=>{
    if(!db.prepare('INSERT OR IGNORE INTO gateway_events(event,kind) VALUES(?,?)').run(event.id,type).changes)return {received:true}
    if(['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.expired','checkout.session.async_payment_failed'].includes(type)){
      settle(db,o,type,mode)
    }else if(['invoice.paid','invoice.payment_failed'].includes(type)){
      const ref=o.metadata?.kyze_ref
      const row=typeof ref==='string'?db.prepare('SELECT request FROM checkout_attempts WHERE ref=? AND mode=?').get(ref,mode):null
      const status=type==='invoice.paid'?'paid':'failed'
      const url=status==='paid'&&typeof o.hosted_invoice_url==='string'&&o.hosted_invoice_url.startsWith('https://invoice.stripe.com/')?o.hosted_invoice_url:null
      const updated=db.prepare(`INSERT INTO stripe_invoices VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,updated=excluded.updated,url=excluded.url
        WHERE stripe_invoices.status!='paid' AND excluded.updated>=stripe_invoices.updated`).run(o.id,mode,row?.request??null,status,created,url)
      const sub=reference(o.parent?.subscription_details?.subscription??o.subscription)
      if(updated.changes&&validId(sub,'sub_'))subscription(db,sub,mode,status==='paid'?'active':'past_due',created)
    }else if(type==='customer.subscription.deleted'){
      subscription(db,o.id,mode,'canceled',created)
    }else if(['refund.created','refund.updated','refund.failed'].includes(type)){
      observeRefund(db,o,mode,created)
    }else if(type==='charge.refunded'){
      const pi=reference(o.payment_intent)
      if(validId(pi,'pi_')){
        if(o.currency&&o.currency!=='brl')fail(409,'Moeda divergente.')
        if(!db.prepare('SELECT 1 FROM stripe_holds WHERE payment_id=?').get(pi))freeze(db,pi,'refund_pending')
        for(const refund of o.refunds?.data||[]){
          if(reference(refund.payment_intent)!==pi)fail(409,'Cobrança divergente.')
          observeRefund(db,refund,mode,created)
        }
      }
    }else if(['charge.dispute.created','charge.dispute.closed','charge.dispute.funds_withdrawn'].includes(type)){
      freeze(db,reference(o.payment_intent),'chargeback')
    }
    return {received:true}
  })
}
function subscription(db,id,mode,status,created){
  db.prepare(`INSERT INTO stripe_subscriptions VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,updated=excluded.updated
    WHERE stripe_subscriptions.status!='canceled' AND (excluded.status='canceled' OR excluded.updated>=stripe_subscriptions.updated)`).run(id,mode,status,created)
}

const due=`SELECT r.id,r.price,a.wallet,a.share,a.payment_id,a.ref,t.remote,t.started,tax.cents AS tax
 FROM requests r JOIN checkout_attempts a ON a.request=r.id JOIN stripe_accounts w ON w.seller=r.seller AND w.account=a.wallet AND w.mode=a.mode
 JOIN stripe_checkout_tax tax ON tax.ref=a.ref AND tax.cents IS NOT NULL
 JOIN professionals p ON p.user_id=r.seller LEFT JOIN stripe_transfers t ON t.request=r.id
 WHERE a.state='processed' AND a.mode=? AND r.payment='paid' AND r.status='completed' AND w.active=1 AND p.status='approved'
 AND NOT EXISTS(SELECT 1 FROM refund_orders WHERE request=r.id)
 AND NOT EXISTS(SELECT 1 FROM stripe_holds h WHERE h.payment_id=a.payment_id)
 AND datetime((SELECT MAX(created) FROM request_events WHERE request=r.id AND status='completed'),'+7 days')<=datetime('now') AND t.remote IS NULL`
export function finances(db,env){
  const {mode,enabled,share,taxEnabled}=stripeConfig(env)
  const transfers=db.prepare(due+' ORDER BY r.id LIMIT 50').all(mode).map(({id,price,started})=>({id,price,started}))
  const recent=db.prepare('SELECT kind,created FROM gateway_events WHERE event LIKE ? ORDER BY rowid DESC LIMIT 10').all('evt_%')
  return {mode,enabled,share,taxEnabled,transfers,recent}
}
export async function paySeller(db,id,env,authorize){
  const {mode}=stripeConfig(env)
  const eligible=()=>db.prepare(due+' AND r.id=?').get(mode,id)
  const a=eligible()
  if(!a)fail(409,'Repasse indisponível.')
  const intent=await stripe(env,'/v1/payment_intents/'+a.payment_id+'?expand[]=latest_charge.balance_transaction')
  const charge=intent.latest_charge,balance=charge?.balance_transaction
  if(intent.id!==a.payment_id||intent.status!=='succeeded'||intent.transfer_group!==a.ref||
     intent.amount_received!==a.price||intent.currency!=='brl'||charge?.disputed!==false||charge.amount_refunded!==0||
    !validId(charge.id,'ch_')||balance?.currency!=='brl'||balance.status!=='available'||!Number.isSafeInteger(balance.net)||balance.net<=0||balance.net>a.price)fail(409,'Saldo ainda não liberado ou valor divergente.')
  const cents=Math.floor((balance.net-a.tax)*a.share/10000)
  transaction(db,()=>{
    authorize()
    if(!eligible()||cents<1)fail(409,'Revise o repasse.')
    db.prepare('INSERT OR IGNORE INTO payment_net VALUES(?,?,?,?,?)').run(id,a.price-balance.net,balance.net-a.tax,balance.net-a.tax-cents,Date.now())
    db.prepare('INSERT OR IGNORE INTO stripe_transfers(request,cents,charge,started) VALUES(?,?,?,?)').run(id,cents,charge.id,Date.now())
    const reserved=db.prepare('SELECT * FROM stripe_transfers WHERE request=?').get(id)
    if(reserved?.charge!==charge.id||reserved.cents!==cents||Date.now()-reserved.started>23*3600000)fail(409,'Repasse pendente de conciliação manual.')
  })
  const result=await stripe(env,'/v1/transfers',{amount:cents,currency:'brl',destination:a.wallet,
    source_transaction:charge.id,transfer_group:a.ref},'kyze-transfer-'+a.ref)
  if(!validId(result.id,'tr_')||result.amount!==cents||result.destination!==a.wallet)fail(502,'Confirme o repasse na Stripe.')
  transaction(db,()=>{
    db.prepare('UPDATE stripe_transfers SET remote=? WHERE request=?').run(result.id,id)
    db.prepare("INSERT OR IGNORE INTO journal(request,source,debit,credit,cents) VALUES(?,?,'pedido','profissional',?)").run(id,result.id+'/transfer',cents)
  })
  return {ok:true}
}

export async function platformBalance(env){
  const {mode}=stripeConfig(env)
  const balance=await stripe(env,'/v1/balance')
  if(balance?.object!=='balance'||balance.livemode!==(mode==='live'))fail(502,'Saldo indisponível para este ambiente.')
  function brl(rows){
    if(!Array.isArray(rows))fail(502,'Saldo indisponível.')
    const amounts=rows.filter(r=>r?.currency==='brl').map(r=>r.amount)
    if(!amounts.every(Number.isSafeInteger))fail(502,'Saldo inválido.')
    return amounts.reduce((sum,n)=>sum+n,0)
  }
  return {available:brl(balance.available),pending:brl(balance.pending),mode,at:Date.now()}
}

export async function refundDispute(db,id,amount,reason,actor,env,authorize){
  const {mode,enabled}=stripeConfig(env)
  if(!enabled)fail(503,'Reembolsos aguardam configuração da Stripe.')
  const row=transaction(db,()=>{
    authorize()
    const order=db.prepare(`SELECT r.price,a.payment_id,a.ref FROM requests r JOIN checkout_attempts a ON a.request=r.id
      WHERE r.id=? AND r.status='disputed' AND r.payment='paid' AND a.state='processed' AND a.mode=?
      AND ? NOT IN(r.buyer,r.seller) AND NOT EXISTS(SELECT 1 FROM stripe_transfers WHERE request=r.id)
      AND NOT EXISTS(SELECT 1 FROM stripe_holds WHERE payment_id=a.payment_id)`).get(id,mode,actor)
    if(!order||!validId(order.payment_id,'pi_')||!Number.isSafeInteger(amount)||amount<1||amount>order.price)fail(409,'Valor ou pedido indisponível para reembolso.')
    db.prepare("INSERT OR IGNORE INTO refund_orders(request,amount,author,created,state,reason) VALUES(?,?,?,?,'sending',?)").run(id,amount,actor,Date.now(),reason)
    const r=db.prepare('SELECT * FROM refund_orders WHERE request=?').get(id)
    if(r.amount!==amount||r.state!=='sending'||Date.now()-r.created>23*3600000)fail(409,'Confira a conciliação antes de outra operação.')
    return order
  })
  const result=await stripe(env,'/v1/refunds',{payment_intent:row.payment_id,amount},'kyze-refund-'+row.ref)
  if(!validId(result.id,'re_')||result.amount!==amount||reference(result.payment_intent)!==row.payment_id||result.currency!=='brl')fail(502,'Reembolso pendente de conciliação.')
  transaction(db,()=>{
    db.prepare("UPDATE refund_orders SET remote=?,state=CASE WHEN state='confirmed' THEN state ELSE ? END WHERE request=?").run(result.id,result.status==='succeeded'?'awaiting_webhook':String(result.status||'pending'),id)
    reconcileRefunds(db,row.payment_id,mode)
    db.prepare("INSERT OR IGNORE INTO team_audit(actor,action,resource,reason) VALUES(?,'refund.response',?,?)").run(actor,String(id),'Resposta recebida. Conferir webhook de reembolso.')
  })
  return {pending:true}
}
