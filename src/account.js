import {verifyPassword} from './recovery.js'
import {accessMethods} from './auth-methods.js'
import {consumeIdentity,linkedUser,pendingIdentity,socialOnly} from './identity.js'
import {accept,fail,manifest,hash,renewalDue} from './governance.js'
import {clean,profileData} from './discovery.js'
import {transaction} from './requests.js'
import {processImage} from './images.js'
import {Buffer} from 'node:buffer'

const settings=(db,id)=>JSON.parse(db.prepare('SELECT info FROM preferences WHERE user_id=?').get(id)?.info||'{}')
const restricted=(db,id)=>db.prepare("SELECT 1 FROM restrictions WHERE user_id=? AND (until_ms IS NULL OR until_ms>?)").get(id,Date.now())
export {restricted}
export function dashboardData(db,id){
  const orders=db.prepare(`SELECT r.id,r.title,r.price,r.status,r.payment,r.created,r.seller=? AS sale,t.cents,t.remote IS NOT NULL AS transferred FROM requests r LEFT JOIN stripe_transfers t ON t.request=r.id WHERE buyer=? OR seller=? ORDER BY r.id DESC LIMIT 10`).all(id,id,id)
  const counts=db.prepare(`SELECT (SELECT count(*) FROM requests WHERE (buyer=? OR seller=?) AND status NOT IN ('completed','cancelled')) active,
    (SELECT count(*) FROM requests WHERE seller=? AND payment='paid') sales,
    (SELECT coalesce(sum(cents),0) FROM stripe_transfers t JOIN requests r ON r.id=t.request WHERE r.seller=? AND t.remote IS NOT NULL) transferred,
    (SELECT count(*) FROM notices WHERE user_id=? AND seen=0) unread`).get(id,id,id,id)
  return {orders,counts,settings:settings(db,id),recent:db.prepare('SELECT label,created,link FROM notices WHERE user_id=? ORDER BY id DESC LIMIT 5').all(id)}
}
function access(db,user,kind,target,write){
  const id=user?.id||0
  if(['foto','capa'].includes(kind))return write?target===id:target===id||db.prepare("SELECT 1 FROM users u LEFT JOIN professionals p ON p.user_id=u.id LEFT JOIN identities_public i ON i.user_id=u.id WHERE u.id=? AND (p.status='approved' OR i.user_id IS NOT NULL) AND coalesce(json_extract(i.info,'$.showPictures'),1)").get(target)&&!restricted(db,target)
  if(!id)return false
  if(kind==='mensagem')return db.prepare('SELECT 1 FROM messages m JOIN conversations c ON c.id=m.conversation WHERE m.id=? AND ? IN (c.buyer,c.seller) AND (m.sender=? OR ?=0)').get(target,id,id,+write)
  if(kind==='pedido')return db.prepare('SELECT 1 FROM requests WHERE id=? AND ? IN (buyer,seller)').get(target,id)
  if(kind==='chamado')return db.prepare('SELECT 1 FROM tickets WHERE id=? AND user_id=?').get(target,id)
  return false
}
export async function attachments({env,db,user,data,method,url,headers,now,json,allow}){
  if(method==='GET'){
    const row=db.prepare('SELECT * FROM attachments WHERE id=?').get(Number(url.searchParams.get('id')))
    if(!row||(!access(db,user,row.kind,row.target,false)&&!allow(row)))fail(404,'Arquivo indisponível.')
    headers.set('Content-Type',row.mime)
    headers.set('Cross-Origin-Resource-Policy','same-origin')
    return new Response(row.bytes,{headers})
  }
  if(!user)fail(401,'Entre novamente.')
  const kind=clean(data.kind),target=Number(data.target)
  if(!Number.isSafeInteger(target)||!access(db,user,kind,target,true))fail(403,'Destino do anexo indisponível.')
  const image=await processImage(Buffer.from(clean(data.image,800000),'base64'),env)
  if(image.bytes.length>512000)fail(413,'A imagem precisa ter menos de 500 KB.')
  return json(transaction(db,()=>{
    if(['foto','capa'].includes(kind))db.prepare('DELETE FROM attachments WHERE kind=? AND author=?').run(kind,user.id)
    if(db.prepare('SELECT coalesce(sum(length(bytes)),0) n FROM attachments WHERE author=?').get(user.id).n+image.bytes.length>20000000)fail(413,'Limite de anexos atingido.')
    return db.prepare('INSERT INTO attachments(author,kind,target,mime,bytes,created) VALUES(?,?,?,?,?,?) RETURNING id').get(user.id,kind,target,image.contentType,image.bytes,now)
  }),201)
}
export async function accountApi({db,user,token,request,method,path,data,env,now,url,rate}){
  const id=user.id
  if(method==='GET'&&path==='/api/privacy'){
    const proofs=db.prepare('SELECT a.*,d.title,d.slug FROM acceptances a JOIN documents d ON a.document=d.id WHERE user_id=? ORDER BY accepted DESC').all(id)
    const contexts=['cadastro']
    if(db.prepare('SELECT 1 FROM professionals WHERE user_id=?').get(id))contexts.push('profissional')
    if(db.prepare("SELECT 1 FROM staff_members WHERE user_id=? AND state='active'").get(id))contexts.push('equipe')
    const pending=contexts.map(context=>({context,docs:manifest(db,context)})).filter(x=>renewalDue(db,id,x.context)||x.docs.some(d=>d.renew&&!proofs.some(a=>a.document===d.id&&a.context===x.context)))
    const cases=db.prepare('SELECT id,kind,category,entity,rule,description,created,status,result,due,parent FROM cases WHERE creator=? ORDER BY id DESC').all(id)
    const sessions=db.prepare(`SELECT s.token,s.expires,i.device,i.created FROM sessions s LEFT JOIN session_info i ON i.token=s.token WHERE s.user_id=? AND s.expires>? ORDER BY s.expires DESC`).all(id,now).map(({token:t,...r})=>({...r,current:t===token,key:hash(t)}))
    const history=db.prepare("SELECT l.case_id,l.created,l.status,l.note,l.actor=c.creator AS mine FROM case_log l JOIN cases c ON c.id=l.case_id WHERE c.creator=? ORDER BY l.id").all(id)
    return {settings:settings(db,id),proofs,cases,history,pending,sessions,methods:accessMethods(db,request,user,token,env)}
  }
  if(method==='GET'&&path==='/api/notices'){
    const before=Number(url.searchParams.get('before'))||Number.MAX_SAFE_INTEGER
    return {items:db.prepare('SELECT id,label,kind,link,created,seen FROM notices WHERE user_id=? AND id<? ORDER BY id DESC LIMIT 40').all(id,before),unread:db.prepare('SELECT count(*) n FROM notices WHERE user_id=? AND seen=0').get(id).n}
  }
  if(method!=='POST')return
  if(path==='/api/notices'){
    db.prepare('UPDATE notices SET seen=1 WHERE user_id=? AND (id=? OR ?=0)').run(id,+data.id,+data.id)
    return {ok:true}
  }
  if(path==='/api/session-revoke'){
    const other=db.prepare('SELECT token FROM sessions WHERE user_id=? AND token<>?').all(id,token).find(t=>hash(t.token)===data.key)
    if(!other)fail(404,'Sessão indisponível.')
    db.prepare('DELETE FROM sessions WHERE token=?').run(other.token)
    return {ok:true}
  }
  if(path==='/api/accept'){
    if(!['cadastro','equipe','profissional'].includes(data.context)||data.context==='equipe'&&!db.prepare("SELECT 1 FROM staff_members WHERE user_id=? AND state='active'").get(id))fail(403,'Aceite indisponível.')
    return transaction(db,()=>({accepted:accept(db,env,id,data.context,data.signature)}))
  }
  if(path==='/api/preferences'){
    const name=clean(data.name,60)
    if(name.length<2)fail(400,'Revise o nome público.')
    const {country,state,region,languages}=profileData(data)
    const info={country,state,region,languages,preference:clean(data.preference,30)}
    for(const k of ['mensagens','atendimento','moderacao','history'])info[k]=data[k]==='on'?'on':'off'
    return transaction(db,()=>{
      if(user.name!==name)db.prepare('UPDATE users SET name=? WHERE id=?').run(name,id)
      db.prepare('INSERT INTO preferences VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET info=excluded.info').run(id,JSON.stringify(info))
      return {ok:true}
    })
  }
  if(path==='/api/case-response'){
    rate('cases:'+id,12)
    const message=clean(data.message,2000)
    if(!Number.isSafeInteger(+data.id)||message.length<6)fail(400,'Detalhe a informação solicitada.')
    return transaction(db,()=>{
      const row=db.prepare("UPDATE cases SET status='em análise' WHERE id=? AND creator=? AND kind!='medida' AND status='aguardando informações' RETURNING id,owner").get(+data.id,id)
      if(!row)fail(409,'Não há pedido de informações pendente para esta conta.')
      db.prepare("INSERT INTO case_log(case_id,actor,created,status,note) VALUES(?,?,?,'em análise',?)").run(row.id,id,now,message)
      db.prepare("INSERT INTO notices(user_id,kind,label,link) SELECT user_id,'equipe',?,'#governanca?tab=cases' FROM staff_members WHERE role='owner' AND state='active'").run('Complemento na solicitação #'+row.id)
      return {ok:true}
    })
  }
  if(path==='/api/cases'||path==='/api/export'){
    rate('cases:'+id,12)
    const kind=clean(data.kind),category=clean(data.category),entity=clean(data.entity),rule=clean(data.rule,200),description=clean(data.description,3000),evidence=clean(data.evidence,1500)
    if(kind==='privacidade'||path==='/api/export'){
      const password=db.prepare('SELECT password FROM users WHERE id=?').get(id).password
      if(password===socialOnly){
        const flow=pendingIdentity(db,request,now,token)
        if(linkedUser(db,flow)?.id!==id||flow.purpose!=='privacy')fail(403,'Confirme novamente sua identidade com o provedor.')
        consumeIdentity(db,flow,'privacy')
      }else if(!await verifyPassword(data.password,password)||!db.prepare('SELECT 1 FROM sessions WHERE user_id=? AND token=? AND expires>?').get(id,token,Date.now()))fail(403,'Confirme a senha atual.')
    }
    if(path==='/api/export')return {account:user,settings:settings(db,id),profile:db.prepare('SELECT bio,status,info FROM professionals LEFT JOIN public_profiles USING(user_id) WHERE user_id=?').get(id),
      orders:db.prepare('SELECT id,title,scope,price,days,brief,status,payment,created FROM requests WHERE buyer=? OR seller=?').all(id,id),
      messages:db.prepare('SELECT body,created FROM messages WHERE sender=?').all(id),acceptances:db.prepare('SELECT * FROM acceptances WHERE user_id=?').all(id),
      cases:db.prepare('SELECT category,description,status,result FROM cases WHERE creator=?').all(id)}
    if(!['privacidade','denuncia','recurso'].includes(kind)||!category||description.length<8)fail(400,'Especifique a categoria e descreva a solicitação.')
    if(kind==='privacidade'&&!['Acesso completo','Exportação','Correção','Anonimização','Eliminação','Exclusão da conta','Portabilidade','Oposição','Revisão','Revogar consentimento'].includes(category))fail(400,'Categoria de privacidade inválida.')
    const parent=kind==='recurso'?Number(data.parent):null
    if(kind==='recurso'&&!db.prepare("SELECT 1 FROM cases WHERE id=? AND creator=? AND kind='medida'").get(parent,id))fail(403,'Medida indisponível.')
    if(kind==='denuncia'&&(!entity||!rule))fail(400,'Indique o conteúdo e a regra.')
    return transaction(db,()=>{
      if(db.prepare("SELECT 1 FROM cases WHERE creator=? AND kind=? AND entity=? AND category=? AND status!='concluído' AND parent IS ?").get(id,kind,entity,category,parent))fail(409,'Já existe uma solicitação aberta para este assunto.')
      const due=kind==='privacidade'&&['Acesso completo','Exportação'].includes(category)?now+15*86400000:null
      const result=db.prepare(`INSERT INTO cases(creator,kind,category,entity,rule,description,evidence,priority,created,due,parent) VALUES(?,?,?,?,?,?,?,?,?,?,?) RETURNING id`).get(id,kind,category,entity,rule,description,evidence,category==='Fraude'?'alta':'normal',now,due,parent)
      db.prepare("INSERT INTO case_log(case_id,actor,created,status,note) VALUES(?,?,?,'aberto','Solicitação registrada')").run(result.id,id,now)
      db.prepare("INSERT INTO notices(user_id,kind,label,link,event) SELECT user_id,'equipe',?,'#governanca?tab=cases',? FROM staff_members WHERE role='owner' AND state='active'").run('Nova solicitação #'+result.id,'c'+result.id)
      return result
    })
  }
  if(path==='/api/reopen'){
    return transaction(db,()=>{
      if(!db.prepare("UPDATE tickets SET status='Aberto' WHERE id=? AND user_id=? AND status IN ('Resolvido','Encerrado')").run(+data.id,id).changes)fail(409,'Este chamado não pode ser reaberto.')
      db.prepare('DELETE FROM ticket_claims WHERE ticket=?').run(+data.id)
      db.prepare("INSERT INTO ticket_events(ticket,actor,action,note) VALUES(?,?,'customer.reopen','Chamado reaberto')").run(+data.id,id)
      return {ok:true}
    })
  }
  if(path==='/api/order-note'){
    const body=clean(data.note,4000)
    if(!body||!db.prepare(`INSERT INTO request_events(request,actor,status,note) SELECT id,?,status,? FROM requests WHERE id=? AND ? IN(buyer,seller) AND status NOT IN ('completed','cancelled')`).run(id,body,+data.id,id).changes)fail(409,'Pedido indisponível para comunicação.')
    return {ok:true}
  }
}
