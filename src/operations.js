import {hash,fail,legalAction,missing,active} from './governance.js'
import {taxonomy,clean,normalize} from './discovery.js'
import {transaction} from './requests.js'
import {stripeConfig} from './stripe.js'

const number=v=>{if(!Number.isSafeInteger(+v)||+v<1)fail(400,'Confira o identificador.');return +v}
export function operations({route,method,request,user,staff,db,env,now,data,can,audit}){
  const id=user.id,q=new URL(request.url).searchParams,post=method==='POST'
  const owner=staff.role==='owner'&&can('team.manage')
  const gate=permission=>{if(!can(permission))fail(403,'Operação restrita ao setor responsável.')}
  const page=Math.max(1,Math.min(100000,parseInt(q.get('page'))||1)),offset=(page-1)*25
  const query=clean(q.get('q'),80),filter=clean(q.get('filter'),80)
  const version=row=>hash(JSON.stringify(row))
  const current=row=>{
    if(!row||version(row)!==data.version)fail(409,'Este registro mudou. Atualize a página e confira as alterações antes de salvar.')
  }
  const guarded=(action,work)=>transaction(db,()=>{
    const result=work()
    audit(db,id,null,action,String(result?.id||data.id||data.name||''),clean(data.reason||data.summary||data.action||action,400))
    return result||{ok:true}
  })
  if(route==='legal'){
    if(!owner)fail(403,'Acesso jurídico restrito ao proprietário com gestão de equipe.')
    if(post)return guarded('legal.'+clean(data.action,16),()=>legalAction(db,env,id,data,now))
    const documents=db.prepare(`SELECT id,title,version,slug,category,country,locale,status,author,approver,created,published,effective,summary,renew,
      (SELECT count(*) FROM acceptances WHERE document=d.id) AS accepted FROM documents d ORDER BY slug,version DESC`).all()
    const selected=db.prepare('SELECT * FROM documents WHERE id=?').get(+q.get('id')||1)
    if(!selected)fail(404,'Versão indisponível.')
    const previous=db.prepare('SELECT body,version FROM documents WHERE slug=? AND country=? AND locale=? AND version<? ORDER BY version DESC LIMIT 1').get(selected.slug,selected.country,selected.locale,selected.version)
    const scope=selected.category==='Interno'?"u.id IN(SELECT user_id FROM staff_members WHERE state='active')":selected.slug==='profissional'?'u.id IN(SELECT user_id FROM professionals)':'1'
    const proofs=db.prepare(`SELECT u.id,u.name,a.accepted,a.context FROM users u LEFT JOIN acceptances a ON a.user_id=u.id AND a.document=? WHERE ${scope} AND (?!='pending' OR a.accepted IS NULL) AND instr(lower(u.name),lower(?)) ORDER BY u.id LIMIT 26 OFFSET ?`).all(selected.id,filter,query,offset)
    return {documents,selected,previous,proofs,missing:missing(env),page}
  }
  if(route==='registry'){
    gate('team.users.search')
    return {page,users:db.prepare(`SELECT u.id,u.name,p.status,r.reason,r.until_ms,
      (SELECT count(*) FROM requests WHERE buyer=u.id OR seller=u.id) orders,
      (SELECT count(*) FROM team_audit WHERE target=u.id) actions FROM users u LEFT JOIN professionals p ON p.user_id=u.id
      LEFT JOIN restrictions r ON r.user_id=u.id AND (r.until_ms IS NULL OR r.until_ms>?)
      WHERE (instr(lower(u.name),lower(?)) OR u.id=?) AND (?='' OR (?='restricted' AND r.user_id IS NOT NULL) OR p.status=?)
      ORDER BY u.id DESC LIMIT 26 OFFSET ?`).all(now,query,query,filter,filter,filter,offset)}
  }
  if(route==='measures'&&post){
    if(!owner)fail(403,'Medida restrita ao proprietário.')
    const target=number(data.id),action=clean(data.action),reason=clean(data.reason,400),rule=clean(data.rule),evidence=clean(data.evidence,1500)
    const until=data.until?Date.parse(data.until):null
    const doc=active(db,clean(data.policy))
    if(!doc||!rule||reason.length<8||until!==null&&(!Number.isFinite(until)||until<=now))fail(400,'Confira a regra, o prazo e a justificativa.')
    if(!db.prepare('SELECT 1 FROM users WHERE id=?').get(target)||target===id||db.prepare("SELECT 1 FROM staff_members WHERE user_id=? AND state='active'").get(target))fail(403,'Conta protegida ou inexistente.')
    return transaction(db,()=>{
      const item=Number(data.entity)
      if(action==='restringir'){
        db.prepare('INSERT OR REPLACE INTO restrictions VALUES(?,?,?)').run(target,reason,until)
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(target)
      }else if(action==='reativar')db.prepare('DELETE FROM restrictions WHERE user_id=?').run(target)
      else if(['ocultar anúncio','restaurar anúncio'].includes(action)){
        if(!db.prepare('SELECT 1 FROM services WHERE id=? AND user_id=?').get(item,target))fail(404,'Anúncio indisponível.')
        if(action==='ocultar anúncio')db.prepare("INSERT OR REPLACE INTO hidden_services VALUES(?,?)").run(item,reason)
        else db.prepare("DELETE FROM hidden_services WHERE service=?").run(item)
      }else if(['ocultar avaliação','restaurar avaliação'].includes(action)){
        if(!db.prepare('SELECT 1 FROM requests JOIN ratings ON request=requests.id WHERE request=? AND buyer=?').get(item,target))fail(404,'Avaliação indisponível.')
        if(action==='ocultar avaliação')db.prepare("INSERT OR REPLACE INTO hidden_reviews VALUES(?,?)").run(item,reason)
        else db.prepare("DELETE FROM hidden_reviews WHERE request=?").run(item)
      }else if(!['advertência','correção'].includes(action))fail(400,'Ação inválida.')
      const row=db.prepare(`INSERT INTO cases(creator,kind,category,entity,rule,description,evidence,priority,status,owner,created,due) VALUES(?,'medida',?,?,?,?,?,'normal','aplicada',?,?,?) RETURNING id`).get(target,action,clean(data.entity),doc.slug+' v'+doc.version+' · '+rule,reason,evidence,id,now,until)
      db.prepare("INSERT INTO notices(user_id,kind,label,link,event) VALUES(?,'conta',?,'#privacidade',?)").run(target,'Medida registrada · '+action,'medida'+row.id)
      audit(db,id,target,'account.'+action,'case:'+row.id,reason)
      return row
    })
  }
  if(route==='cases'){
    if(!owner)fail(403,'Acesso restrito à governança.')
    if(!post){
      const cases=db.prepare("SELECT * FROM cases WHERE (?='' OR kind=?) AND (instr(lower(category),lower(?)) OR id=?) ORDER BY status='concluído',id DESC LIMIT 26 OFFSET ?").all(filter,filter,query,query,offset)
      const logs=cases.length?db.prepare('SELECT * FROM case_log WHERE case_id IN ('+cases.map(()=>'?').join(',')+') ORDER BY id').all(...cases.map(c=>c.id)):[]
      return {page,cases:cases.map(r=>({...r,version:version(r)})),logs}
    }
    return transaction(db,()=>{
      const r=db.prepare('SELECT * FROM cases WHERE id=?').get(number(data.id))
      const reason=clean(data.reason,400),status=clean(data.status),priority=clean(data.priority)
      if(!r||r.kind==='medida'||r.status==='concluído'||r.creator===id||!['em análise','aguardando informações','concluído'].includes(status)||reason.length<6||!['normal','alta','urgente'].includes(priority))fail(409,'Revise a situação, o responsável e a resposta.')
      current(r)
      db.prepare('UPDATE cases SET owner=?,status=?,priority=?,result=? WHERE id=?').run(id,status,priority,reason,r.id)
      db.prepare('INSERT INTO case_log(case_id,actor,created,status,note) VALUES(?,?,?,?,?)').run(r.id,id,now,status,reason)
      db.prepare("INSERT INTO notices(user_id,kind,label,link) VALUES(?,'conta',?,'#privacidade')").run(r.creator,'Solicitação #'+r.id+' · '+status)
      audit(db,id,null,'case.update','case:'+r.id,status)
      return {ok:true}
    })
  }
  if(route==='taxonomy'){
    gate('admin.categories.manage')
    if(!post)return {rows:taxonomy(db,true).map(r=>({...r,version:version(r)}))}
    return guarded('category.edit',()=>{
      const name=clean(data.name,64),slug=clean(data.slug,90),parent=clean(data.parent,64)||null
      const attrs=[...new Set(clean(data.attributes,500).split(',').map(k=>k.trim()).filter(Boolean))]
      const rows=taxonomy(db,true)
      if(!rows.some(c=>c.name===name)||!Number.isInteger(+data.position)||+data.position<0||+data.position>9999||normalize(slug).replaceAll(' ','-')!==slug||!slug||rows.some(c=>c.slug===slug&&c.name!==name)||
        parent&&(parent===name||!rows.some(c=>c.name===parent&&!c.parent)||rows.some(c=>c.parent===name))||
        attrs.length>15||attrs.some(k=>!/^[\p{L}\p{N} /-]{1,40}$/u.test(k)))fail(400,'Revise a hierarquia, o endereço curto, a ordem e os atributos.')
      current(rows.find(c=>c.name===name))
      db.prepare('UPDATE category_catalog SET sort_order=? WHERE name=?').run(+data.position,name)
      db.prepare('INSERT INTO category_details VALUES(?,?,?,?,?,?) ON CONFLICT(category) DO UPDATE SET slug=excluded.slug,icon=excluded.icon,description=excluded.description,parent=excluded.parent,attributes=excluded.attributes').run(name,slug,clean(data.icon,30),clean(data.description,500),parent,JSON.stringify(attrs))
    })
  }
  if(route==='ledger'){
    if(!owner)fail(403,'Acesso financeiro restrito.')
    const from=q.get('from')||'1970-01-01',to=q.get('to')||'9999-12-31'
    const mode=stripeConfig(env).mode
    const source=` FROM requests r LEFT JOIN order_terms t ON t.request=r.id LEFT JOIN stripe_transfers s ON s.request=r.id LEFT JOIN payment_net n ON n.request=r.id LEFT JOIN refund_orders f ON f.request=r.id
      LEFT JOIN checkout_attempts a ON a.request=r.id AND a.state='processed' LEFT JOIN stripe_checkout_tax x ON x.ref=a.ref
      LEFT JOIN (SELECT payment_id,mode,sum(cents) amount FROM refund_receipts WHERE state='succeeded' GROUP BY payment_id,mode) z ON z.payment_id=a.payment_id AND z.mode=a.mode
      WHERE (t.mode=? OR t.mode IS NULL) AND date(r.created) BETWEEN date(?) AND date(?) AND (?='' OR r.payment=?)`
    const args=[mode,from,to,filter,filter]
    const totals=db.prepare(`SELECT sum(CASE WHEN payment IN ('paid','refunded','chargeback') THEN price END) gross,
      sum(CASE WHEN payment='pending' AND status='awaiting_payment' THEN price END) pending,
      sum(CASE WHEN payment='refunded' THEN price WHEN z.amount IS NOT NULL THEN z.amount WHEN f.state='confirmed' THEN f.amount END) refunded,sum(CASE WHEN s.remote IS NOT NULL AND payment='paid' THEN n.commission END) revenue,sum(CASE WHEN s.remote IS NOT NULL THEN s.cents END) sent,
      count(*) count ${source}`).get(...args)
    const rows=db.prepare(`SELECT r.id,r.title,r.created,r.status,r.payment,r.price,t.share,n.fee,n.commission,n.net,z.amount AS refunded,f.state AS refund,x.cents AS tax,s.cents AS transfer,s.remote IS NOT NULL AS sent,
      (SELECT reason FROM stripe_holds h WHERE h.payment_id=a.payment_id) hold ${source} ORDER BY r.id DESC LIMIT 26 OFFSET ?`).all(...args,offset)
    return {totals,rows,page,mode,enabled:stripeConfig(env).enabled}
  }
  if(route==='evidence'){
    gate('moderation.disputes.read')
    const r=db.prepare("SELECT r.*,c.details FROM requests r LEFT JOIN contracts c ON c.request=r.id WHERE r.id=? AND r.status='disputed'").get(number(q.get('id')))
    if(!r||[r.buyer,r.seller].includes(id))fail(403,'Mediação indisponível.')
    return {owner,order:r,events:db.prepare('SELECT * FROM request_events WHERE request=? ORDER BY id').all(r.id),payments:db.prepare('SELECT state,created FROM checkout_attempts WHERE request=?').all(r.id),
      messages:db.prepare('SELECT m.id,m.sender,m.body,m.created FROM messages m JOIN conversations c ON m.conversation=c.id WHERE c.service_id=? AND c.buyer=? AND m.created>=? ORDER BY m.id DESC LIMIT 100').all(r.service,r.buyer,r.created),
      files:db.prepare("SELECT id FROM attachments WHERE kind='pedido' AND target=?").all(r.id)}
  }
}
