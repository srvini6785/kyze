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

export function listRequests(db,actor) {
  const orders=db.prepare(`
    SELECT r.*,b.name AS buyer_name,s.name AS seller_name,a.stars,a.body AS rating,t.share,
      EXISTS(SELECT 1 FROM checkout_attempts c WHERE c.request=r.id AND c.state NOT IN ('expired','rejected')) AS has_checkout
    FROM requests r JOIN users b ON b.id=r.buyer JOIN users s ON s.id=r.seller
    LEFT JOIN ratings a ON a.request=r.id LEFT JOIN order_terms t ON t.request=r.id WHERE r.buyer=? OR r.seller=? ORDER BY r.id DESC
  `).all(actor,actor)
  const events=db.prepare('SELECT e.* FROM request_events e JOIN requests r ON r.id=e.request WHERE r.buyer=? OR r.seller=? ORDER BY e.id').all(actor,actor)
  return {orders,events}
}

export function createRequest(db,actor,service,brief,expectedPrice,expectedDays,expectedScope,expectedTitle) {
  return transaction(db,()=>{
    const s=db.prepare("SELECT s.* FROM services s JOIN professionals p ON p.user_id=s.user_id WHERE s.id=? AND s.status='published' AND p.status='approved'").get(service)
    if(!s)reject(404,'Serviço indisponível.')
    if(s.user_id===actor)reject(400,'O anúncio pertence à sua conta.')
    if(s.price!==expectedPrice || s.days!==expectedDays || s.description!==expectedScope || s.title!==expectedTitle)reject(409,'O anúncio mudou. Atualize os detalhes antes de solicitar.')
    const existing=db.prepare("SELECT id FROM requests WHERE buyer=? AND service=? AND status IN ('requested','awaiting_payment')").get(actor,service)
    if(existing)return existing
    const order=db.prepare("INSERT INTO requests(service,buyer,seller,title,scope,price,days,brief,status) VALUES(?,?,?,?,?,?,?,?,'requested') RETURNING id").get(service,actor,s.user_id,s.title,s.description,s.price,s.days,brief)
    db.prepare("INSERT INTO request_events(request,actor,status,note) VALUES(?,?,'requested','Briefing enviado')").run(order.id,actor)
    return order
  })
}

const transitions = {
  accept:{from:['requested'],who:'seller',to:'awaiting_payment'},
  cancel:{from:['requested','awaiting_payment'],who:'either',to:'cancelled'},
  deliver:{from:['in_progress','revision_requested'],who:'seller',to:'delivered',paid:true},
  revise:{from:['delivered'],who:'buyer',to:'revision_requested',paid:true},
  complete:{from:['delivered'],who:'buyer',to:'completed',paid:true},
  dispute:{from:['in_progress','delivered','revision_requested'],who:'either',to:'disputed',paid:true}
}
export function changeRequest(db,actor,id,action,note,acceptedShare) {
  return transaction(db,()=>{
    const r=db.prepare('SELECT * FROM requests WHERE id=? AND (buyer=? OR seller=?)').get(id,actor,actor)
    if(!r)reject(404,'Pedido indisponível.')
    const rule=Object.hasOwn(transitions,action)?transitions[action]:null
    if(!rule || (rule.who!=='either' && r[rule.who]!==actor))reject(403,'Ação indisponível para sua conta.')
    if(!rule.from.includes(r.status) || (rule.paid && r.payment!=='paid') || (!rule.paid && r.payment!=='pending'))reject(409,'A situação deste pedido mudou.')
    if(action==='cancel' && db.prepare("SELECT 1 FROM checkout_attempts WHERE request=? AND state NOT IN ('expired','rejected')").get(id))reject(409,'A cobrança está aberta. Aguarde o encerramento no Asaas ou contate o atendimento.')
    if(action==='accept' && !db.prepare("SELECT 1 FROM professionals WHERE user_id=? AND status='approved'").get(actor))reject(403,'Perfil indisponível para aceitar pedidos.')
    if(action==='accept'){
      const wallet=db.prepare('SELECT wallet FROM seller_wallets WHERE seller=?').get(actor)
      const share=Number(process.env.SELLER_SHARE_BPS)
      if(!wallet||!['production','sandbox'].includes(process.env.ASAAS_ENV)||!Number.isInteger(share)||share<1||share>10000)reject(409,'O recebimento precisa ser configurado pela equipe Kyze.')
      if(share!==acceptedShare)reject(409,'As condições comerciais mudaram. Atualize o pedido.')
      db.prepare('INSERT INTO order_terms VALUES(?,?,?,?)').run(id,wallet.wallet,share,process.env.ASAAS_ENV)
    }
    db.prepare('UPDATE requests SET status=? WHERE id=?').run(rule.to,id)
    db.prepare('INSERT INTO request_events(request,actor,status,note) VALUES(?,?,?,?)').run(id,actor,rule.to,note)
    return {ok:true}
  })
}
export function rateRequest(db,actor,id,stars,body) {
  const result=db.prepare("INSERT INTO ratings(request,stars,body) SELECT id,?,? FROM requests WHERE id=? AND buyer=? AND status='completed' AND payment='paid' ON CONFLICT(request) DO NOTHING").run(stars,body,id,actor)
  if(!result.changes)reject(409,'Avaliação indisponível para este pedido.')
  return {ok:true}
}
