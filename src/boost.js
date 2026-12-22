import {randomBytes} from 'node:crypto'

function reject(status,message){throw Object.assign(Error(message),{status})}
const day=86400000
export function installBoost(db){
  const prior=db.prepare("SELECT sql FROM sqlite_schema WHERE name='active_service_exposure' AND type='view'").get()
  if(prior?.sql.includes('SELECT NULL,NULL WHERE 0'))db.exec('DROP VIEW active_service_exposure')
  db.exec(`
    CREATE TABLE IF NOT EXISTS service_boost(
      id INTEGER PRIMARY KEY, service INTEGER REFERENCES services ON DELETE SET NULL,
      seller INTEGER NOT NULL REFERENCES users, plan TEXT NOT NULL CHECK(plan IN ('boost','premium')),
      started INTEGER NOT NULL, ends INTEGER NOT NULL, cancelled INTEGER,
      base INTEGER NOT NULL, share INTEGER NOT NULL CHECK(share>0 AND share<base), window_days INTEGER NOT NULL,
      mode TEXT NOT NULL, CHECK(ends>started));
    CREATE UNIQUE INDEX IF NOT EXISTS one_boost ON service_boost(service) WHERE cancelled IS NULL;
    CREATE VIEW IF NOT EXISTS active_service_exposure AS
      SELECT b.service AS service_id,CASE b.plan WHEN 'premium' THEN 0 ELSE 1 END AS position,
        b.id AS campaign,b.ends FROM service_boost b JOIN public_services s ON s.id=b.service AND s.user_id=b.seller
      WHERE b.cancelled IS NULL AND b.started<=unixepoch('subsec')*1000 AND b.ends>unixepoch('subsec')*1000;
    CREATE TABLE IF NOT EXISTS boost_evidence(
      proof TEXT PRIMARY KEY, buyer INTEGER NOT NULL REFERENCES users,campaign INTEGER NOT NULL REFERENCES service_boost,
      shown INTEGER NOT NULL, clicked INTEGER);
    CREATE INDEX IF NOT EXISTS boost_by_buyer ON boost_evidence(buyer,campaign,clicked);
    CREATE INDEX IF NOT EXISTS boost_cleanup ON boost_evidence(shown) WHERE clicked IS NULL;
    CREATE TABLE IF NOT EXISTS boost_conversion(
      request INTEGER PRIMARY KEY REFERENCES requests,proof TEXT NOT NULL REFERENCES boost_evidence,
      rule TEXT NOT NULL, recorded INTEGER NOT NULL);
    CREATE TRIGGER IF NOT EXISTS stop_boost AFTER UPDATE OF status ON services
      WHEN new.status!='published' BEGIN
      UPDATE service_boost SET cancelled=CAST(unixepoch('subsec')*1000 AS INTEGER)
        WHERE service=new.id AND cancelled IS NULL AND ends>unixepoch('subsec')*1000;
    END;`)
}
export function offers(env,config){
  const base=config.share,days=Number(env.BOOST_WINDOW_DAYS||7)
  if(env.FEATURE_BOOST_ENABLED!=='true'||!config.enabled||!Number.isInteger(days)||days<1||days>30)return []
  return ['boost','premium'].map((plan,i)=>({
    plan,base,days,share:10000-Number(i?env.BOOST_PREMIUM_BPS:env.BOOST_BPS),mode:config.mode
  })).filter(o=>Number.isInteger(o.share)&&o.share>0&&o.share<base)
}
export function manageBoost(db,buyer,data,now,plans){
  if(data.action==='click'){
    if(typeof data.proof!=='string'||!/^[a-f0-9]{48}$/.test(data.proof))reject(400,'Link inválido.')
    const result=db.prepare(`UPDATE boost_evidence SET clicked=? WHERE proof=? AND buyer=? AND clicked IS NULL
      AND shown BETWEEN ? AND ? AND campaign IN (SELECT campaign FROM active_service_exposure)`).run(now,data.proof,buyer,now-900000,now)
    return {ok:!!result.changes}
  }
  const id=data.id
  if(!Number.isSafeInteger(id)||!db.prepare('SELECT 1 FROM services WHERE id=? AND user_id=?').get(id,buyer))reject(404,'Anúncio indisponível.')
  if(data.action==='cancel'){
    if(!Number.isSafeInteger(data.campaign)||!db.prepare('UPDATE service_boost SET cancelled=? WHERE id=? AND seller=? AND service=? AND cancelled IS NULL AND ends>?').run(now,data.campaign,buyer,id,now).changes)reject(409,'Campanha já encerrada ou alterada.')
  }else{
    const plan=plans.find(p=>p.plan===data.plan)
    if(data.action!=='start'||!plan||![1,7,14,30].includes(data.duration)||data.accepted!==true||
      plan.share!==data.share||plan.base!==data.base||plan.days!==data.days||plan.mode!==data.mode)reject(409,'Atualize as condições e confirme o Boost.')
    if(!db.prepare('SELECT 1 FROM public_services WHERE id=? AND user_id=?').get(id,buyer))reject(409,'Publique o anúncio antes de promover.')
    db.prepare('UPDATE service_boost SET cancelled=ends WHERE service=? AND ends<=? AND cancelled IS NULL').run(id,now)
    if(db.prepare('SELECT 1 FROM service_boost WHERE service=? AND cancelled IS NULL').get(id))reject(409,'Este serviço já tem uma campanha.')
    db.prepare('INSERT INTO service_boost(service,seller,plan,started,ends,base,share,window_days,mode) VALUES(?,?,?,?,?,?,?,?,?)').run(id,buyer,plan.plan,now,now+day*data.duration,plan.base,plan.share,plan.days,plan.mode)
  }
  db.prepare("INSERT INTO team_audit(actor,target,action,resource,reason) VALUES(?,?,?,?,?)").run(buyer,buyer,'boost.'+data.action,String(id),'Decisão do titular')
  return {ok:true}
}
export function impressions(db,rows,user,now){
  if(!user||!rows.some(s=>s.featured))return rows
  db.prepare('DELETE FROM boost_evidence WHERE clicked IS NULL AND shown<?').run(now-900000)
  for(const s of rows){
    if(!s.featured||user.id===s.seller)continue
    const proof=randomBytes(24).toString('hex')
    if(db.prepare('INSERT INTO boost_evidence(proof,buyer,campaign,shown) SELECT ?,?,campaign,? FROM active_service_exposure WHERE service_id=? AND campaign=?').run(proof,user.id,now,s.id,s.campaign).changes)s.proof=proof
  }
  return rows
}
export function attribute(db,buyer,service,order,terms,now){
  const click=db.prepare(`SELECT e.proof,e.clicked,b.id campaign,b.share,b.plan,b.window_days days
    FROM active_service_exposure x JOIN service_boost b ON b.id=x.campaign
    JOIN boost_evidence e ON e.campaign=b.id
    WHERE x.service_id=? AND e.buyer=? AND b.base=? AND b.mode=?
      AND e.clicked BETWEEN ?-b.window_days*86400000 AND ?
    ORDER BY e.clicked DESC,e.rowid DESC LIMIT 1`).get(service,buyer,terms.share||0,terms.mode||'',now,now)
  if(!click)return null
  db.prepare('INSERT INTO boost_conversion VALUES(?,?,?,?)').run(order,click.proof,'last-sponsored-click-v1',now)
  delete click.proof
  return {...click,base:terms.share,mode:terms.mode}
}