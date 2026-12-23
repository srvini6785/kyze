import {attribute} from './boost.js'
import {createHash} from 'node:crypto'
function reject(status,message) {
  throw Object.assign(new Error(message),{status})
}

export function transaction(db,work) {
  if (db.transactionSync) return db.transactionSync(work)
  db.exec('BEGIN IMMEDIATE')
  try {
    const result=work()
    db.exec('COMMIT')
    return result
  } catch(error) {
    db.exec('ROLLBACK')
    throw error
  }
}

const questionState="SELECT status FROM request_events WHERE request=r.id AND status IN ('info_requested','info_provided') ORDER BY id DESC LIMIT 1"
export function listRequests(db,actor) {
  const orders=db.prepare(`
    SELECT r.*,b.name AS buyer_name,s.name AS seller_name,a.stars,a.body AS rating,t.share,c.details,
      coalesce((${questionState})='info_requested',0) AS needs_info,
      (SELECT coalesce(sum(z.cents),0) FROM refund_receipts z JOIN checkout_attempts a ON a.payment_id=z.payment_id AND a.mode=z.mode WHERE a.request=r.id AND z.state='succeeded') AS refunded_amount,
      (SELECT json_group_array(id) FROM attachments WHERE kind='pedido' AND target=r.id) AS files,
      EXISTS(SELECT 1 FROM checkout_attempts c WHERE c.request=r.id AND c.state NOT IN ('expired','rejected')) AS has_checkout
    FROM requests r JOIN users b ON b.id=r.buyer JOIN users s ON s.id=r.seller
    LEFT JOIN contracts c ON c.request=r.id LEFT JOIN ratings a ON a.request=r.id LEFT JOIN order_terms t ON t.request=r.id WHERE r.buyer=? OR r.seller=? ORDER BY r.id DESC
  `).all(actor,actor)
  const events=db.prepare('SELECT e.* FROM request_events e JOIN requests r ON r.id=e.request WHERE r.buyer=? OR r.seller=? ORDER BY e.id').all(actor,actor)
  return {orders,events}
}

export function createRequest(db,actor,service,brief,expectedPrice,expectedDays,expectedScope,expectedTitle,terms={}) {
  return transaction(db,()=>{
    const s=db.prepare("SELECT s.*,l.info FROM public_services s LEFT JOIN listing_details l ON l.service=s.id JOIN professionals p ON p.user_id=s.user_id WHERE s.id=? AND s.status='published' AND p.status='approved'").get(service)
    if(!s)reject(404,'Serviço indisponível.')
    if(s.user_id===actor)reject(400,'O anúncio pertence à sua conta.')
    const info=JSON.parse(s.info||'{}')
    const index=terms.packageIndex??0
    if(!Number.isSafeInteger(index)||index<0||index>(info.packages?.length||0))reject(400,'Pacote indisponível.')
    if(index){
      const chosen=info.packages[index-1]
      s.price=chosen.price
      s.days=chosen.days
      info.packageName=chosen.name
      info.packageScope=chosen.scope
      info.revisions=String(chosen.revisions)
      if(info.attributes?.['Revisões'])info.attributes['Revisões']=info.revisions
    }
    delete info.packages
    if(s.price!==expectedPrice || s.days!==expectedDays || s.description!==expectedScope || s.title!==expectedTitle)reject(409,'O anúncio mudou. Atualize os detalhes antes de solicitar.')
    if(s.info&&terms.revision!==createHash('sha256').update(s.info).digest('hex'))reject(409,'Os detalhes mudaram. Confira o anúncio novamente.')
    const existing=db.prepare("SELECT id,brief,price,days,scope,title FROM requests WHERE buyer=? AND service=? AND status IN ('requested','awaiting_payment')").get(actor,service)
    if(existing){
      const snapshot=JSON.parse(db.prepare('SELECT details FROM contracts WHERE request=?').get(existing.id)?.details||'{}')
      if(existing.brief!==brief||existing.price!==s.price||existing.days!==s.days||existing.scope!==s.description||existing.title!==s.title||
        (snapshot.packageIndex||0)!==index||(snapshot.ai||'')!==(terms.ai||'')||(snapshot.confidential||'')!==(terms.confidential||''))reject(409,'Você já tem uma solicitação aberta para este serviço. Consulte seus pedidos.')
      return {id:existing.id}
    }
    const documents=terms.accept?.()||[]
    const order=db.prepare("INSERT INTO requests(service,buyer,seller,title,scope,price,days,brief,status) VALUES(?,?,?,?,?,?,?,?,'requested') RETURNING id").get(service,actor,s.user_id,s.title,s.description,s.price,s.days,brief)
    db.prepare("INSERT INTO request_events(request,actor,status,note) VALUES(?,?,'requested','Briefing enviado')").run(order.id,actor)
    const boost=attribute(db,actor,service,order.id,terms,Date.now())
    db.prepare("INSERT INTO contracts VALUES(?,?,?)").run(order.id,JSON.stringify({info,packageIndex:index,documents,ai:terms.ai||'',confidential:terms.confidential||'',boost,share:boost?.share||terms.share||null,currency:'BRL'}),Date.now())
    return order
  })
}

const transitions = {
  accept:{from:['requested'],who:'seller',to:'awaiting_payment'},
  cancel:{from:['requested','awaiting_payment'],who:'either',to:'cancelled'},
  ask_info:{from:['in_progress','revision_requested'],who:'seller',to:'info_requested',paid:true,question:true},
  provide_info:{from:['in_progress','revision_requested'],who:'buyer',to:'info_provided',paid:true,question:true},
  deliver:{from:['in_progress','revision_requested'],who:'seller',to:'delivered',paid:true},
  revise:{from:['delivered'],who:'buyer',to:'revision_requested',paid:true},
  complete:{from:['delivered'],who:'buyer',to:'completed',paid:true},
  dispute:{from:['in_progress','delivered','revision_requested'],who:'either',to:'disputed',paid:true}
}
export function changeRequest(db,actor,id,action,note,acceptedShare,config={}) {
  return transaction(db,()=>{
    const r=db.prepare('SELECT * FROM requests WHERE id=? AND (buyer=? OR seller=?)').get(id,actor,actor)
    if(!r)reject(404,'Pedido indisponível.')
    const rule=Object.hasOwn(transitions,action)?transitions[action]:null
    if(!rule || (rule.who!=='either' && r[rule.who]!==actor))reject(403,'Ação indisponível para sua conta.')
    if(!rule.from.includes(r.status) || (rule.paid && r.payment!=='paid') || (!rule.paid && r.payment!=='pending'))reject(409,'A situação deste pedido mudou.')
    if(rule.question||action==='deliver'){
      const pending=db.prepare("SELECT status FROM request_events WHERE request=? AND status IN ('info_requested','info_provided') ORDER BY id DESC LIMIT 1").get(id)?.status==='info_requested'
      if(pending!==(action==='provide_info'))reject(409,'A solicitação de informações mudou. Atualize o pedido.')
    }
    if(action==='cancel' && db.prepare("SELECT 1 FROM checkout_attempts WHERE request=? AND state NOT IN ('expired','rejected')").get(id))reject(409,'A cobrança está aberta. Aguarde o encerramento na Stripe ou contate o atendimento.')
    if(action==='accept' && !db.prepare("SELECT 1 FROM professionals WHERE user_id=? AND status='approved'").get(actor))reject(403,'Perfil indisponível para aceitar pedidos.')
    if(action==='accept'){
      const wallet=db.prepare('SELECT account FROM stripe_accounts WHERE seller=? AND mode=? AND active=1').get(actor,config.mode||'')
      const recorded=JSON.parse(db.prepare('SELECT details FROM contracts WHERE request=?').get(id)?.details||'{}')
      const share=recorded.boost?recorded.share:config.share
      if(recorded.boost&&recorded.boost.mode!==config.mode)reject(409,'Confira o ambiente do pedido.')
      if(!wallet||!config.enabled||!Number.isInteger(share)||share<1||share>10000)reject(409,'O recebimento precisa ser configurado pela equipe Kyze.')
      if(recorded.share&&recorded.share!==share)reject(409,'Condições diferentes da solicitação. Consulte o atendimento.')
      if(share!==acceptedShare)reject(409,'As condições comerciais mudaram. Atualize o pedido.')
      db.prepare('INSERT INTO order_terms VALUES(?,?,?,?)').run(id,wallet.account,share,config.mode)
    }
    if(!rule.question)db.prepare('UPDATE requests SET status=? WHERE id=?').run(rule.to,id)
    db.prepare('INSERT INTO request_events(request,actor,status,note) VALUES(?,?,?,?)').run(id,actor,rule.to,note)
    return {ok:true}
  })
}
export function rateRequest(db,actor,id,stars,body) {
  const result=db.prepare("INSERT INTO ratings(request,stars,body) SELECT id,?,? FROM requests WHERE id=? AND buyer=? AND status='completed' AND payment='paid' ON CONFLICT(request) DO NOTHING").run(stars,body,id,actor)
  if(!result.changes)reject(409,'Avaliação indisponível para este pedido.')
  return {ok:true}
}
