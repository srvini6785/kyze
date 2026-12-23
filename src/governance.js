import {createHash} from 'node:crypto'
import {drafts} from './policies.js'
import {clean} from './discovery.js'
import {transaction} from './requests.js'

export const fail=(status,message)=>{throw Object.assign(Error(message),{status})}
export const hash=s=>createHash('sha256').update(s).digest('hex')
export const contexts={cadastro:['termos','privacidade'],profissional:['profissional'],pedido:['cliente','comercial','pagamentos','cancelamento'],equipe:['conduta']}
export const required=['KYZE_LEGAL_NAME','KYZE_LEGAL_ID','KYZE_BUSINESS_ADDRESS','KYZE_REPRESENTATIVE','KYZE_SUPPORT_CONTACT','KYZE_PRIVACY_CONTACT','KYZE_CONTROLLER','KYZE_DPO_REVIEW','KYZE_COMMERCIAL_RULES','KYZE_AUTHORIZED_COUNTRIES','KYZE_LEGAL_APPROVAL','SELLER_SHARE_BPS']
export function missing(env){
  return required.filter(k=>!String(env[k]||'').trim()||k==='KYZE_LEGAL_APPROVAL'&&env[k]!=='approved'||k==='SELLER_SHARE_BPS'&&(!Number.isInteger(+env[k])||+env[k]<1||+env[k]>10000)||k==='KYZE_AUTHORIZED_COUNTRIES'&&!env[k].split(',').includes('BR'))
}
export function installGovernance(db){
  db.exec(`CREATE TABLE IF NOT EXISTS documents(id INTEGER PRIMARY KEY,slug TEXT,title TEXT,category TEXT,body TEXT,version INTEGER,
    locale TEXT DEFAULT 'pt-BR',country TEXT DEFAULT 'BR',created INTEGER,published INTEGER,effective INTEGER,
    author INTEGER REFERENCES users,approver INTEGER REFERENCES users,status TEXT,summary TEXT,renew INTEGER,digest TEXT,
    UNIQUE(slug,locale,country,version));
    CREATE INDEX IF NOT EXISTS doc_state ON documents(status,effective);
    CREATE TABLE IF NOT EXISTS acceptances(user_id INTEGER REFERENCES users,document INTEGER REFERENCES documents,context TEXT,
      version INTEGER,locale TEXT,digest TEXT,accepted INTEGER,PRIMARY KEY(user_id,document,context));
    CREATE TABLE IF NOT EXISTS contracts(request INTEGER PRIMARY KEY REFERENCES requests,details TEXT,created INTEGER);
    CREATE TABLE IF NOT EXISTS preferences(user_id INTEGER PRIMARY KEY REFERENCES users,info TEXT);
    CREATE TABLE IF NOT EXISTS notices(id INTEGER PRIMARY KEY,user_id INTEGER REFERENCES users,kind TEXT,label TEXT,link TEXT,event TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP,seen INTEGER DEFAULT 0,UNIQUE(user_id,event));
    CREATE INDEX IF NOT EXISTS inbox_notices ON notices(user_id,seen,id);
    CREATE TABLE IF NOT EXISTS cases(id INTEGER PRIMARY KEY,creator INTEGER REFERENCES users,kind TEXT,category TEXT,entity TEXT,rule TEXT,
      description TEXT,evidence TEXT,priority TEXT,status TEXT DEFAULT 'aberto',owner INTEGER REFERENCES users,created INTEGER,due INTEGER,result TEXT,parent INTEGER REFERENCES cases);
    CREATE TABLE IF NOT EXISTS case_log(id INTEGER PRIMARY KEY,case_id INTEGER REFERENCES cases,actor INTEGER REFERENCES users,created INTEGER,status TEXT,note TEXT);
    CREATE INDEX IF NOT EXISTS cases_owner ON cases(creator,id);
    CREATE TABLE IF NOT EXISTS payment_net(request INTEGER PRIMARY KEY REFERENCES requests,fee INTEGER NOT NULL,net INTEGER NOT NULL,commission INTEGER NOT NULL,recorded INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS refund_orders(request INTEGER PRIMARY KEY REFERENCES requests,amount INTEGER NOT NULL,author INTEGER REFERENCES users,created INTEGER,remote TEXT UNIQUE,state TEXT NOT NULL,reason TEXT);
    CREATE TABLE IF NOT EXISTS message_keys(sender INTEGER REFERENCES users,nonce TEXT,message INTEGER REFERENCES messages,PRIMARY KEY(sender,nonce));
    CREATE TABLE IF NOT EXISTS initial_release(id INTEGER PRIMARY KEY CHECK(id=1),digest TEXT NOT NULL,representative TEXT NOT NULL,approved INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS ticket_reads(ticket INTEGER REFERENCES tickets,staff INTEGER REFERENCES users,last_reply INTEGER,PRIMARY KEY(ticket,staff));
    CREATE TABLE IF NOT EXISTS ticket_meta(ticket INTEGER PRIMARY KEY REFERENCES tickets,category TEXT,last_read INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS recovery_expiry(user_id INTEGER PRIMARY KEY REFERENCES users,expires INTEGER);
    CREATE TABLE IF NOT EXISTS session_info(token TEXT PRIMARY KEY REFERENCES sessions ON DELETE CASCADE,device TEXT,created INTEGER);
    CREATE TABLE IF NOT EXISTS oauth_pending(state TEXT PRIMARY KEY,provider TEXT,nonce TEXT,browser TEXT,expires INTEGER,subject TEXT,email TEXT);
    CREATE INDEX IF NOT EXISTS oauth_expiry ON oauth_pending(expires);
    CREATE INDEX IF NOT EXISTS oauth_browser ON oauth_pending(browser);
    CREATE TABLE IF NOT EXISTS oauth_context(
      state TEXT PRIMARY KEY REFERENCES oauth_pending(state) ON DELETE CASCADE,
      purpose TEXT NOT NULL CHECK(purpose IN ('login','link','password','privacy')),
      binding TEXT NOT NULL,destination TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS oauth_accounts(provider TEXT,subject TEXT,user_id INTEGER REFERENCES users,PRIMARY KEY(provider,subject));
    CREATE INDEX IF NOT EXISTS oauth_user ON oauth_accounts(user_id,provider);
    CREATE TABLE IF NOT EXISTS attachments(id INTEGER PRIMARY KEY,author INTEGER REFERENCES users,kind TEXT,target INTEGER,mime TEXT,bytes BLOB,created INTEGER);
    CREATE INDEX IF NOT EXISTS attachment_target ON attachments(kind,target);
    CREATE TRIGGER IF NOT EXISTS doc_protected BEFORE UPDATE ON documents WHEN old.status IN ('published','replaced','archived','scheduled') AND
      (new.body IS NOT old.body OR new.digest IS NOT old.digest OR new.title IS NOT old.title OR new.version IS NOT old.version OR new.slug IS NOT old.slug OR new.effective IS NOT old.effective OR new.locale IS NOT old.locale OR new.country IS NOT old.country OR new.category IS NOT old.category OR new.summary IS NOT old.summary OR new.renew IS NOT old.renew OR new.author IS NOT old.author OR new.approver IS NOT old.approver OR
      NOT ((old.status='published' AND new.status='replaced' AND old.published IS new.published) OR (old.status='scheduled' AND new.status='published')))
      BEGIN SELECT RAISE(ABORT,'immutable'); END;
    CREATE TRIGGER IF NOT EXISTS doc_keep BEFORE DELETE ON documents BEGIN SELECT RAISE(ABORT,'immutable'); END;
    CREATE TRIGGER IF NOT EXISTS notice_message AFTER INSERT ON messages BEGIN
      INSERT INTO notices(user_id,kind,label,link,event) SELECT CASE WHEN buyer=new.sender THEN seller ELSE buyer END,'mensagens','Nova mensagem','#mensagens?thread='||new.conversation,'m'||new.id FROM conversations WHERE id=new.conversation; END;
    CREATE TRIGGER IF NOT EXISTS notice_order AFTER INSERT ON request_events BEGIN
      INSERT INTO notices(user_id,kind,label,link,event) SELECT u.id,'pedidos',CASE new.status WHEN 'delivered' THEN 'Entrega disponível' WHEN 'revision_requested' THEN 'Revisão solicitada' WHEN 'disputed' THEN 'Disputa aberta' WHEN 'in_progress' THEN 'Pedido em execução' ELSE 'Atualização do pedido' END||' #'||new.request,'#pedidos?id='||new.request,'o'||new.id FROM requests r JOIN users u ON u.id IN(r.buyer,r.seller) WHERE r.id=new.request AND u.id IS NOT new.actor; END;
    CREATE TRIGGER IF NOT EXISTS notice_ticket AFTER INSERT ON ticket_events WHEN new.action NOT LIKE '%note%' BEGIN
      INSERT INTO notices(user_id,kind,label,link,event) SELECT user_id,'atendimento','Atualização no chamado #'||new.ticket,'#atendimento?id='||new.ticket,'t'||new.id FROM tickets WHERE id=new.ticket AND user_id IS NOT new.actor; END;
    CREATE TRIGGER IF NOT EXISTS notice_profile AFTER UPDATE OF status ON professionals WHEN old.status<>new.status BEGIN
      INSERT INTO notices(user_id,kind,label,link,event) VALUES(new.user_id,'moderacao','Sua situação profissional mudou','#profissional',NULL); END;
    CREATE TRIGGER IF NOT EXISTS notice_service AFTER UPDATE OF state ON service_review_state WHEN old.state<>new.state BEGIN
      INSERT INTO notices(user_id,kind,label,link,event) VALUES(new.professional,'moderacao','Análise do anúncio #'||new.service_id,'#profissional',NULL); END;
    CREATE TRIGGER IF NOT EXISTS notice_optional BEFORE INSERT ON notices WHEN new.kind IN ('mensagens','atendimento','moderacao') AND
      EXISTS(SELECT 1 FROM preferences WHERE user_id=new.user_id AND json_extract(info,'$.'||new.kind)='off') BEGIN SELECT RAISE(IGNORE); END;`)
  for(const name of ['acceptances','contracts','case_log','initial_release'])for(const op of ['DELETE','UPDATE'])
    db.exec(`CREATE TRIGGER IF NOT EXISTS immutable_${name}_${op} BEFORE ${op} ON ${name} BEGIN SELECT RAISE(ABORT,'immutable'); END;`)
  if(!db.prepare('SELECT 1 FROM schema_migrations WHERE version=2').get())transaction(db,()=>{
    for(const [slug,title,category,body] of drafts)db.prepare("INSERT INTO documents(slug,title,category,body,version,created,status,summary,renew,digest) VALUES(?,?,?,?,1,?,'draft','Primeira minuta para revisão',1,?)").run(slug,title,category,body,Date.now(),hash(body))
    db.prepare("INSERT OR IGNORE INTO recovery_expiry SELECT user_id,? FROM recovery").run(Date.now()+90*86400000)
    db.exec('INSERT INTO schema_migrations(version) VALUES(2)')
  })
}
export function active(db,slug){
  return db.prepare(`SELECT id,slug,title,version,digest,locale,summary,effective,renew,status FROM documents WHERE slug=? AND country='BR' AND locale='pt-BR' AND (status='published' OR version=1) ORDER BY version DESC LIMIT 1`).get(slug)
}
export function manifest(db,context){
  if(!Object.hasOwn(contexts,context))fail(400,'Contexto de aceite inválido.')
  return contexts[context].map(slug=>active(db,slug))
}
export function accept(db,env,id,context,signature,now=Date.now()){
  const docs=manifest(db,context)
  const production=env.NODE_ENV==='production'||env.KYZE_ENVIRONMENT==='production'||env.STRIPE_MODE==='live'
  if(production&&(missing(env).length||docs.some(d=>d.status!=='published')))fail(503,'As condições desta operação aguardam publicação. Acompanhe em Informações legais.')
  if(signature!==docs.map(d=>d.id+'-'+d.digest).join(','))fail(409,'Confira a versão atual dos documentos e confirme o aceite.')
  for(const d of docs)db.prepare('INSERT OR IGNORE INTO acceptances VALUES(?,?,?,?,?,?,?)').run(id,d.id,context,d.version,d.locale,d.digest,now)
  return docs.map(d=>({id:d.id,digest:d.digest,version:d.version}))
}
export function renewalDue(db,id,context){
  const pending=db.prepare(`SELECT d.id FROM documents d WHERE d.renew=1 AND d.slug IN (${contexts[context].map(()=>'?').join(',')}) AND d.status IN ('published','replaced') AND d.locale='pt-BR' AND d.country='BR' AND d.published IS NOT NULL AND NOT EXISTS(SELECT 1 FROM acceptances a JOIN documents v ON a.document=v.id WHERE a.user_id=? AND v.slug=d.slug AND v.version>=d.version AND v.country=d.country AND v.locale=d.locale AND a.context=?) LIMIT 1`).get(...contexts[context],id,context)
  return Boolean(pending)
}
export function checkUpdates(db,id,context){
  if(renewalDue(db,id,context))fail(409,'Atualize seus aceites em Privacidade antes desta operação.')
}
function publish(db,d,now,actor){
  db.prepare("UPDATE documents SET status='replaced' WHERE slug=? AND locale=? AND country=? AND status='published'").run(d.slug,d.locale,d.country)
  db.prepare("UPDATE documents SET status='published',published=?,effective=? WHERE id=?").run(now,d.effective||now,d.id)
  db.prepare("INSERT INTO team_audit(actor,action,resource,reason) VALUES(?,'legal.publish',?,?)").run(actor,'document:'+d.id,d.summary)
  if(d.renew&&d.country==='BR'&&d.locale==='pt-BR'){
    const filter=d.category==='Interno'?"id IN(SELECT user_id FROM staff_members WHERE state='active')":d.slug==='profissional'?'id IN(SELECT user_id FROM professionals)':'1'
    db.prepare(`INSERT INTO notices(user_id,kind,label,link,event) SELECT id,'termos',?,'#privacidade',? FROM users WHERE ${filter}`).run('Novas condições · '+d.title,'d'+d.id)
  }
}
// The operator must inspect and authorize the exact initial BR bundle outside the app.
// Never turn a guest, the first signup, or an implicit default into an approver.
export function releaseDigest(env,docs=drafts){
  return hash(JSON.stringify({scope:'kyze-initial-br-v1',docs,config:required.filter(k=>k!=='KYZE_LEGAL_APPROVAL').map(k=>[k,String(env[k]||'')])}))
}
export function releaseInitial(db,env,now){
  const token=env.KYZE_INITIAL_RELEASE_SHA256
  if(!token||missing(env).length||db.prepare('SELECT 1 FROM initial_release').get()||db.prepare('SELECT 1 FROM staff_members').get())return
  if(!/^[a-f0-9]{64}$/.test(token)||token!==releaseDigest(env))return
  transaction(db,()=>{
    const rows=db.prepare('SELECT * FROM documents ORDER BY id').all()
    if(rows.length!==drafts.length||rows.some(d=>d.status!=='draft'||d.version!==1||d.country!=='BR'||d.locale!=='pt-BR'||d.digest!==hash(d.body)))return
    if(releaseDigest(env,rows.map(d=>[d.slug,d.title,d.category,d.body]))!==token)return
    db.prepare("INSERT INTO initial_release VALUES(1,?,?,?)").run(token,env.KYZE_REPRESENTATIVE,now)
    // A restricted operator supplies the approval through the deployment configuration.
    db.prepare("UPDATE documents SET status='published',published=?,effective=?,summary='Versão inicial aprovada pela operadora' WHERE status='draft'").run(now,now)
  })
}
export function scheduled(db,env,now){
  if(env.KYZE_INITIAL_RELEASE_SHA256)releaseInitial(db,env,now)
  if(missing(env).length)return
  const due=db.prepare("SELECT * FROM documents WHERE status='scheduled' AND effective<=? ORDER BY effective").all(now)
  if(due.length)transaction(db,()=>{for(const d of due)publish(db,d,now,d.approver)})
}
export function legalAction(db,env,id,data,now){
  const d=db.prepare('SELECT * FROM documents WHERE id=?').get(Number(data.id))
  if(!d)fail(404,'Documento não encontrado.')
  const action=data.action
  if(action==='draft'){
    const body=clean(data.body,22000),summary=clean(data.summary,400),locale=clean(data.locale||d.locale,12),country=clean(data.country||d.country,2)
    if(body.length<60||summary.length<5||!/^[a-z]{2}-[A-Z]{2}$/.test(locale)||!/^[A-Z]{2}$/.test(country))fail(400,'Revise o conteúdo, o resumo, a jurisdição e o idioma.')
    const version=db.prepare('SELECT coalesce(max(version),0)+1 n FROM documents WHERE slug=? AND locale=? AND country=?').get(d.slug,locale,country).n
    return db.prepare("INSERT INTO documents(slug,title,category,body,version,locale,country,created,author,status,summary,renew,digest) VALUES(?,?,?,?,?,?,?,?,?,'draft',?,?,?) RETURNING id").get(d.slug,d.title,d.category,body,version,locale,country,now,id,summary,Number(data.renew==='yes'),hash(body))
  }
  if(action==='publish'&&d.status==='approved'){
    if(missing(env).length)fail(409,'Faltam dados institucionais ou a revisão jurídica.')
    if(db.prepare("SELECT 1 FROM documents WHERE slug=? AND country=? AND locale=? AND (status='scheduled' OR (status='published' AND version>=?))").get(d.slug,d.country,d.locale,d.version))fail(409,'Confira as versões já publicadas ou agendadas.')
    if(data.effective){
      const at=Date.parse(data.effective)
      if(!Number.isFinite(at)||at<=now)fail(400,'Escolha uma data futura.')
      db.prepare("UPDATE documents SET status='scheduled',effective=? WHERE id=?").run(at,d.id)
    }else publish(db,d,now,id)
  }else if(action==='review'&&d.status==='draft')db.prepare("UPDATE documents SET status='review' WHERE id=?").run(d.id)
  else if(action==='approve'&&d.status==='review')db.prepare("UPDATE documents SET status='approved',approver=? WHERE id=?").run(id,d.id)
  else if(action==='archive'&&d.version>1&&['draft','review','approved'].includes(d.status))db.prepare("UPDATE documents SET status='archived' WHERE id=?").run(d.id)
  else fail(409,'Essa etapa não está disponível.')
  return {ok:true}
}
export function library(db,env,user,params,internal=false){
  const slug=params.get('slug')||'termos',vid=Number(params.get('id')||0)
  const member=internal&&user
  const rows=db.prepare(`SELECT id,slug,title,category,version,locale,country,created,published,effective,status,summary,digest,renew FROM documents d
    WHERE (category!='Interno' OR ?) AND country='BR' AND locale='pt-BR' AND (status IN ('published','replaced') OR
    (version=1 AND (NOT EXISTS(SELECT 1 FROM documents n WHERE n.slug=d.slug AND n.status='published' AND n.country=d.country AND n.locale=d.locale)
    OR EXISTS(SELECT 1 FROM acceptances a WHERE a.document=d.id AND a.user_id=?)))) ORDER BY category,title,version DESC`).all(member?1:0,user?.id||0)
  const selected=rows.find(d=>vid?d.id===vid:d.slug===slug)
  if(!selected)fail(404,'Versão indisponível.')
  const {body}=db.prepare('SELECT body FROM documents WHERE id=?').get(selected.id)
  const identity=missing(env).length?null:[env.KYZE_LEGAL_NAME,env.KYZE_LEGAL_ID,env.KYZE_BUSINESS_ADDRESS,env.KYZE_SUPPORT_CONTACT,env.KYZE_PRIVACY_CONTACT,env.KYZE_CONTROLLER]
  return {rows,selected:{...selected,body},identity}
}
