import {taxonomy} from './discovery.js'
import {operations} from './operations.js'
import {accept,manifest,checkUpdates} from './governance.js'
import {finances,paySeller,refundDispute,platformBalance} from './stripe.js'
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {transaction} from './requests.js'

const rolePermissions={
  owner:['team.access','team.manage','team.users.search','team.audit.read','admin.overview','admin.categories.manage','moderation.queue','moderation.profiles.approve','moderation.profiles.suspend','moderation.services.review','moderation.tickets.read','moderation.tickets.claim','moderation.tickets.reply','moderation.tickets.close','moderation.disputes.read','moderation.disputes.resume'],
  admin:['team.access','team.invite.moderator','team.revoke.moderator','team.users.search','team.audit.read','admin.overview','admin.categories.manage','moderation.queue','moderation.profiles.approve','moderation.profiles.suspend','moderation.services.review','moderation.tickets.read','moderation.tickets.claim','moderation.tickets.reply','moderation.tickets.close','moderation.disputes.read','moderation.disputes.resume'],
  supervisor:['team.access','team.users.search','team.audit.read','moderation.queue','moderation.profiles.approve','moderation.services.review','moderation.tickets.read','moderation.tickets.claim','moderation.tickets.reply','moderation.tickets.close','moderation.disputes.read','moderation.disputes.resume'],
  moderator:['team.access','moderation.queue','moderation.profiles.approve','moderation.services.review','moderation.tickets.read','moderation.tickets.claim','moderation.tickets.reply','moderation.tickets.close','moderation.disputes.read']
}
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})}
const digest=value=>createHash('sha256').update(value).digest('hex')
const safeMatch=(left,right)=>{
  if(typeof left!=='string'||typeof right!=='string')return false
  return timingSafeEqual(createHash('sha256').update(left).digest(),createHash('sha256').update(right).digest())
}
const text=(value,min,max,label='campo')=>{
  if(typeof value!=='string')fail(400,'Revise '+label+'.')
  const clean=value.trim()
  if(clean.length<min||clean.length>max)fail(400,'Revise '+label+'.')
  return clean
}
const idValue=value=>{
  if(typeof value==='string'&&!/^[1-9]\d{0,9}$/.test(value))fail(400,'Identificador inválido.')
  if(typeof value!=='string'&&typeof value!=='number')fail(400,'Identificador inválido.')
  const id=Number(value)
  if(!Number.isSafeInteger(id)||id<1||id>2147483647)fail(400,'Identificador inválido.')
  return id
}
const onlyKeys=(value,allowed)=>{
  if(Object.keys(value||{}).some(key=>!allowed.includes(key)))fail(400,'Dados inválidos para esta operação.')
}
const ticketClaimTtl=24*60*60*1000
const ticketTimestamp=value=>new Date(value).toISOString().slice(0,19).replace('T',' ')
export function releaseStaleTicketClaims(db,now=Date.now()){
  return transaction(db,()=>{
    const stale=db.prepare("SELECT c.ticket,t.user_id,c.operator FROM ticket_claims c JOIN tickets t ON t.id=c.ticket LEFT JOIN staff_members m ON m.user_id=CAST(c.operator AS INTEGER) WHERE (c.last_activity<=? OR m.state IS NULL OR m.state='revoked') AND t.status NOT IN ('Resolvido','Encerrado')").all(now-ticketClaimTtl)
    let released=0
    for(const row of stale){
      const changed=db.prepare("DELETE FROM ticket_claims WHERE ticket=? AND (last_activity<=? OR NOT EXISTS(SELECT 1 FROM staff_members WHERE user_id=CAST(ticket_claims.operator AS INTEGER) AND state='active'))").run(row.ticket,now-ticketClaimTtl)
      if(!changed.changes)continue
      db.prepare("UPDATE tickets SET status='Aberto' WHERE id=? AND status NOT IN ('Resolvido','Encerrado')").run(row.ticket)
      db.prepare("INSERT INTO ticket_events(ticket,actor,action,note) VALUES(?,NULL,'ticket.auto_release','Atribuição liberada por inatividade')").run(row.ticket)
      released++
    }
    return released
  })
}
const elevatedTicketRoles=new Set(['owner','admin','supervisor'])
const permissionList=role=>rolePermissions[role]||[]
function permissionsFor(staff){
  let grants
  try{grants=JSON.parse(staff.permissions)}catch{return []}
  if(!Array.isArray(grants))return []
  return permissionList(staff.role).filter(p=>grants.includes(p))
}
const hasPermission=(staff,permission)=>permissionsFor(staff).includes(permission)
function canHandleTicket(member){
  const grants=permissionsFor(member)
  return ['team.access','moderation.queue','moderation.tickets.read','moderation.tickets.claim','moderation.tickets.reply'].every(p=>grants.includes(p))
}
const cookieValue=(request,name)=>{
  const match=new RegExp('(?:^|;\\s*)'+name+'=([a-f0-9]{64})(?:;|$)').exec(request.headers.get('cookie')||'')
  return match?.[1]||''
}
const teamCookie=(raw,secure)=>'kyze_staff='+raw+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=900'+(secure?'; Secure':'')
const challengeTtl=5*60*1000
const staffTtl=15*60*1000

function rateLimit(db,key,client,now,maximum=12){
  const hash=digest('team:'+key+':'+String(client||'unknown'))
  const row=db.prepare('INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN expires<=? THEN 1 ELSE count+1 END, expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING count').get(hash,now+600000,now,now)
  if(row.count>maximum)fail(429,'Muitas tentativas. Aguarde alguns minutos e tente novamente.')
}
function audit(db,actor,target,action,resource,reason,result='success'){
  db.prepare('INSERT INTO team_audit(actor,target,action,resource,reason,result) VALUES(?,?,?,?,?,?)').run(actor,target||null,action,resource,String(reason||'').trim().slice(0,300)||'Sem observação.',result)
}
function activeMember(db,userId){
  return db.prepare("SELECT user_id,role,permissions,state FROM staff_members WHERE user_id=? AND state='active'").get(userId)||null
}
function currentStaff(db,request,user,authToken,now){
  if(!user)return null
  const raw=cookieValue(request,'kyze_staff')
  if(!raw)return null
  return db.prepare("SELECT m.user_id,m.role,m.permissions FROM team_sessions s JOIN staff_members m ON m.user_id=s.user_id WHERE s.token_hash=? AND s.user_id=? AND s.auth_token=? AND s.expires>? AND m.state='active'").get(digest(raw),user.id,authToken,now)||null
}
function requireStaff(db,request,user,authToken,now,permission){
  const staff=currentStaff(db,request,user,authToken,now)
  if(!staff)fail(403,'Acesso da equipe indisponível. Entre novamente com sua passkey.')
  if(!hasPermission(staff,'team.access')||(permission&&!hasPermission(staff,permission)))fail(403,'Você não tem permissão para esta operação.')
  return staff
}
function safeTransports(value){
  const allowed=new Set(['ble','cable','hybrid','internal','nfc','smart-card','usb'])
  return Array.isArray(value)?value.filter(item=>typeof item==='string'&&allowed.has(item)).slice(0,8):[]
}
function bootstrapAvailable(db,env){
  const secret=env?.KYZE_OWNER_BOOTSTRAP_TOKEN
  return typeof secret==='string'&&secret.length>=32&&!db.prepare('SELECT 1 FROM staff_members LIMIT 1').get()
}
function rpConfig(origin){
  const parsed=new URL(origin)
  return {rpID:parsed.hostname,expectedRPID:parsed.hostname,expectedOrigin:parsed.origin}
}
function inviteRow(db,token,userId,now){
  if(typeof token!=='string'||token.length<40||token.length>160)return null
  return db.prepare('SELECT token_hash,target_user,role,created_by,expires FROM team_invites WHERE token_hash=? AND target_user=? AND used_at IS NULL AND expires>?').get(digest(token),userId,now)||null
}
function needObject(value){if(!value||typeof value!=='object'||Array.isArray(value))fail(400,'Dados inválidos.');return value}
function verifiedCredential(value){
  needObject(value)
  if(value.type!=='public-key'||typeof value.id!=='string'||value.id.length<16||value.id.length>2048)fail(400,'Passkey inválida.')
  needObject(value.response)
  for(const key of ['clientDataJSON','attestationObject'])if(typeof value.response[key]!=='string'||value.response[key].length>24000)fail(400,'Passkey inválida.')
  return value
}
function verifiedAssertion(value){
  needObject(value)
  if(value.type!=='public-key'||typeof value.id!=='string'||value.id.length<16||value.id.length>2048)fail(400,'Passkey inválida.')
  needObject(value.response)
  for(const key of ['clientDataJSON','authenticatorData','signature'])if(typeof value.response[key]!=='string'||value.response[key].length>12000)fail(400,'Passkey inválida.')
  return value
}

export async function handleTeamApi({request,method,path,data,db,user,authToken,origin,client,now,env,headers}){
  if(!path.startsWith('/api/team/'))return null
  if(!user)fail(401,'Entre na sua conta para acessar a área da equipe.')
  if(!['GET','POST'].includes(method))fail(405,'Método indisponível.')
  if(method==='POST'&&(request.headers.get('origin')!==origin||request.headers.get('sec-fetch-site')==='cross-site'))fail(403,'Origem inválida.')
  const secure=origin.startsWith('https://')
  const route=path.slice('/api/team/'.length)

  if(method==='GET'&&route==='access'){
    const member=activeMember(db,user.id)
    const session=currentStaff(db,request,user,authToken,now)
    const inviteToken=new URL(request.url).searchParams.get('convite')
    if(new URL(request.url).searchParams.has('conduct')&&(member||bootstrapAvailable(db,env)||(inviteToken&&inviteRow(db,inviteToken,user.id,now)))){
      const docs=manifest(db,'equipe')
      const conduct=db.prepare('SELECT body FROM documents WHERE id=?').get(docs[0].id).body
      return {body:{docs,conduct}}
    }
    return {body:{bootstrapAvailable: bootstrapAvailable(db,env),staff:member?{userId:user.id,role:member.role,authenticated:Boolean(session),permissions:permissionsFor(member)}:null}}
  }
  if(method==='POST'&&route==='enroll/options'){
    rateLimit(db,route,client,now,8)
    const bootstrapToken=typeof data.bootstrapToken==='string'?data.bootstrapToken:''
    const inviteToken=typeof data.inviteToken==='string'?data.inviteToken:''
    let purpose,invite=null
    if(bootstrapToken){
      if(!bootstrapAvailable(db,env)||!safeMatch(bootstrapToken,env.KYZE_OWNER_BOOTSTRAP_TOKEN))fail(403,'Credencial de configuração inválida ou expirada.')
      purpose='bootstrap'
    }else{
      invite=inviteRow(db,inviteToken,user.id,now)
      if(!invite)fail(403,'Convite inválido ou expirado para esta conta.')
      purpose='invite'
    }
    const {generateRegistrationOptions}=await import('@simplewebauthn/server')
    const userHandle=randomBytes(32).toString('base64url')
    const {rpID}=rpConfig(origin)
    const options=await generateRegistrationOptions({
      rpName:'Kyze',rpID,userID:Buffer.from(userHandle,'base64url'),userName:user.email,userDisplayName:user.name,
      attestationType:'none',
      authenticatorSelection:{residentKey:'preferred',userVerification:'required',authenticatorAttachment:'platform'}
    })
    db.prepare('DELETE FROM team_challenges WHERE user_id=? AND purpose IN (\'bootstrap\',\'invite\')').run(user.id)
    db.prepare('INSERT INTO team_challenges(user_id,purpose,challenge,user_handle,invite_hash,auth_token,expires) VALUES(?,?,?,?,?,?,?)').run(user.id,purpose,options.challenge,userHandle,invite?.token_hash||null,authToken,now+challengeTtl)
    return {body:options}
  }
  if(method==='POST'&&route==='enroll/verify'){
    rateLimit(db,route,client,now,8)
    const credential=verifiedCredential(data.credential)
    const challenge=db.prepare("SELECT * FROM team_challenges WHERE user_id=? AND purpose IN ('bootstrap','invite') AND auth_token=? AND expires>? ORDER BY expires DESC LIMIT 1").get(user.id,authToken,now)
    if(!challenge)fail(403,'A configuração da passkey expirou. Inicie novamente.')
    if(challenge.purpose==='bootstrap'&&(!bootstrapAvailable(db,env)||!safeMatch(data.bootstrapToken,env.KYZE_OWNER_BOOTSTRAP_TOKEN)))fail(403,'Credencial de configuração inválida ou expirada.')
    const activeInvite=challenge.purpose==='invite'?inviteRow(db,data.inviteToken,user.id,now):null
    if(challenge.purpose==='invite'&&(!activeInvite||activeInvite.token_hash!==challenge.invite_hash))fail(403,'Convite inválido ou expirado para esta conta.')
    const {verifyRegistrationResponse}=await import('@simplewebauthn/server')
    let verification
    try{
      verification=await verifyRegistrationResponse({response:credential,expectedChallenge:challenge.challenge,...rpConfig(origin),requireUserVerification:true})
    }catch{fail(400,'Não foi possível validar a passkey. Tente novamente.')}
    if(!verification.verified||!verification.registrationInfo?.credential)fail(400,'A passkey não confirmou a verificação do dispositivo.')
    const details=verification.registrationInfo
    const registered=details.credential
    const credentialId=registered.id
    const publicKey=Buffer.from(registered.publicKey).toString('base64url')
    const transports=JSON.stringify(safeTransports(credential.response.transports))
    const role=challenge.purpose==='bootstrap'?'owner':activeInvite?.role
    if(!role)fail(403,'Convite inválido ou expirado para esta conta.')
    const raw=randomBytes(32).toString('hex')
    transaction(db,()=>{
      const liveChallenge=db.prepare('DELETE FROM team_challenges WHERE user_id=? AND purpose=? AND challenge=? AND auth_token=? AND expires>?').run(user.id,challenge.purpose,challenge.challenge,authToken,now)
      if(!liveChallenge.changes)fail(409,'A configuração já foi usada. Inicie novamente.')
      let inviter=null
      if(challenge.purpose==='bootstrap'){
        if(!bootstrapAvailable(db,env))fail(409,'A configuração inicial já foi concluída.')
      }else{
        const accepted=db.prepare('UPDATE team_invites SET used_at=CURRENT_TIMESTAMP WHERE token_hash=? AND target_user=? AND used_at IS NULL AND expires>?').run(challenge.invite_hash,user.id,now)
        if(!accepted.changes)fail(409,'O convite já foi usado ou expirou.')
        inviter=db.prepare('SELECT created_by FROM team_invites WHERE token_hash=?').get(challenge.invite_hash)?.created_by||null
      }
      accept(db,env,user.id,'equipe',data.signature)
      const permissions=JSON.stringify(permissionList(role))
      db.prepare("INSERT INTO staff_members(user_id,role,permissions,state,invited_by) VALUES(?,?,?,'active',?)").run(user.id,role,permissions,inviter)
      db.prepare('INSERT INTO staff_credentials(id,user_id,public_key,sign_count,transports) VALUES(?,?,?,?,?)').run(credentialId,user.id,publicKey,registered.counter,transports)
      audit(db,inviter||user.id,user.id,challenge.purpose==='bootstrap'?'owner.bootstrap':'staff.invite.accept',role,challenge.purpose==='bootstrap'?'Owner inicial provisionado':'Convite individual aceito')
      db.prepare('DELETE FROM team_sessions WHERE user_id=? OR expires<=?').run(user.id,now)
      db.prepare('INSERT INTO team_sessions(token_hash,user_id,auth_token,expires) VALUES(?,?,?,?)').run(digest(raw),user.id,authToken,now+staffTtl)
    })
    headers.set('Set-Cookie',teamCookie(raw,secure))
    return {body:{ok:true,role}}
  }
  if(method==='POST'&&route==='auth/options'){
    rateLimit(db,route,client,now,8)
    const member=activeMember(db,user.id)
    const credentials=db.prepare('SELECT id,transports FROM staff_credentials WHERE user_id=?').all(user.id)
    if(!member||!credentials.length)fail(403,'Esta conta não tem um acesso ativo de equipe.')
    const {generateAuthenticationOptions}=await import('@simplewebauthn/server')
    const {rpID}=rpConfig(origin)
    const options=await generateAuthenticationOptions({rpID,userVerification:'required',allowCredentials:credentials.map(item=>({id:item.id,transports:JSON.parse(item.transports)}))})
    db.prepare("DELETE FROM team_challenges WHERE user_id=? AND purpose='login'").run(user.id)
    db.prepare("INSERT INTO team_challenges(user_id,purpose,challenge,user_handle,invite_hash,auth_token,expires) VALUES(?,'login',?,'',NULL,?,?)").run(user.id,options.challenge,authToken,now+challengeTtl)
    return {body:options}
  }
  if(method==='POST'&&route==='auth/verify'){
    rateLimit(db,route,client,now,8)
    const assertion=verifiedAssertion(data.credential)
    const member=activeMember(db,user.id)
    const challenge=db.prepare("SELECT challenge FROM team_challenges WHERE user_id=? AND purpose='login' AND auth_token=? AND expires>?").get(user.id,authToken,now)
    const row=db.prepare('SELECT id,public_key,sign_count,transports FROM staff_credentials WHERE user_id=? AND id=?').get(user.id,assertion.id)
    if(!member||!challenge||!row)fail(403,'Não foi possível autenticar esta conta da equipe.')
    const {verifyAuthenticationResponse}=await import('@simplewebauthn/server')
    let verification
    try{
      verification=await verifyAuthenticationResponse({response:assertion,expectedChallenge:challenge.challenge,...rpConfig(origin),requireUserVerification:true,credential:{id:row.id,publicKey:Buffer.from(row.public_key,'base64url'),counter:row.sign_count,transports:JSON.parse(row.transports)}})
    }catch{fail(401,'Passkey inválida. Tente novamente.')}
    if(!verification.verified)fail(401,'Passkey inválida. Tente novamente.')
    const raw=randomBytes(32).toString('hex')
    transaction(db,()=>{
      const changed=db.prepare("DELETE FROM team_challenges WHERE user_id=? AND purpose='login' AND challenge=? AND auth_token=? AND expires>?").run(user.id,challenge.challenge,authToken,now)
      if(!changed.changes)fail(409,'Esta tentativa de acesso já foi utilizada.')
      const updated=db.prepare('UPDATE staff_credentials SET sign_count=? WHERE user_id=? AND id=? AND sign_count=?').run(verification.authenticationInfo.newCounter,user.id,row.id,row.sign_count)
      if(!updated.changes)fail(409,'A passkey foi usada em outra tentativa. Entre novamente.')
      if(!activeMember(db,user.id))fail(403,'O acesso da equipe foi revogado.')
      db.prepare('DELETE FROM team_sessions WHERE user_id=? OR expires<=?').run(user.id,now)
      db.prepare('INSERT INTO team_sessions(token_hash,user_id,auth_token,expires) VALUES(?,?,?,?)').run(digest(raw),user.id,authToken,now+staffTtl)
      audit(db,user.id,user.id,'staff.login','session','Passkey confirmada')
    })
    headers.set('Set-Cookie',teamCookie(raw,secure))
    return {body:{ok:true,role:member.role}}
  }
  if(method==='POST'&&route==='logout'){
    const raw=cookieValue(request,'kyze_staff')
    if(raw)db.prepare('DELETE FROM team_sessions WHERE token_hash=? AND user_id=?').run(digest(raw),user.id)
    headers.set('Set-Cookie','kyze_staff=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'+(secure?'; Secure':''))
    return {body:{ok:true}}
  }

  const staff=requireStaff(db,request,user,authToken,now)
  const ownerAccess=staff.role==='owner'&&hasPermission(staff,'team.manage')
  if(method==='POST')rateLimit(db,'operation:'+user.id,client,now,120)
  if(method==='POST'&&!['legal','cases'].includes(route))checkUpdates(db,user.id,'equipe')
  const extra=operations({route,method,request,user,staff,db,env,now,data,can:p=>hasPermission(staff,p),audit})
  if(extra)return {body:extra}
  if(route==='balance'&&method==='GET'){
    if(!ownerAccess)fail(403,'Área exclusiva do proprietário.')
    const balance=await platformBalance(env)
    if(requireStaff(db,request,user,authToken,Date.now(),'team.manage').role!=='owner')fail(403,'Acesso indisponível.')
    return {body:balance}
  }
  if(route==='refund'&&method==='POST'){
    if(!ownerAccess)fail(403,'Área exclusiva do proprietário.')
    const reason=text(data.reason,10,400,'motivo do reembolso')
    const result=await refundDispute(db,idValue(data.id),idValue(data.amount),reason,user.id,env,()=>{
      const actor=requireStaff(db,request,user,authToken,Date.now(),'team.manage')
      if(actor.role!=='owner')fail(403,'Acesso indisponível.')
      audit(db,user.id,null,'refund.request',String(data.id),reason)
    })
    return {body:result}
  }
  if(route==='finance'||route==='settings'||route==='transfer'||route==='role'){
    if(!ownerAccess)fail(403,'Área exclusiva do Owner.')
    if(method==='GET'&&route==='finance')return {body:finances(db,env)}
    if(method==='GET'&&route==='settings')return {body:{origin,environment:env.KYZE_ENVIRONMENT||'local',passkey:true}}
    if(method==='POST'&&route==='transfer'){
      onlyKeys(data,['id'])
      rateLimit(db,'transfer:'+user.id,client,now,10)
      const id=idValue(data.id)
      const result=await paySeller(db,id,env,()=>{
        const actor=requireStaff(db,request,user,authToken,Date.now(),'team.manage')
        if(actor.role!=='owner')fail(403,'Área exclusiva do Owner.')
        audit(db,user.id,null,'stripe.transfer.request',String(id),'Repasse confirmado pelo Owner')
      })
      audit(db,user.id,null,'stripe.transfer.success',String(id),'Transferência confirmada pela Stripe')
      return {body:result}
    }
    if(method==='POST'&&route==='role'){
      onlyKeys(data,['userId','role','reason'])
      const target=idValue(data.userId),role=text(data.role,4,12,'cargo'),reason=text(data.reason,3,300,'motivo')
      if(!['admin','supervisor','moderator'].includes(role)||target===user.id)fail(403,'Alteração de cargo proibida.')
      transaction(db,()=>{
        const result=db.prepare("UPDATE staff_members SET role=?,permissions=? WHERE user_id=? AND role NOT IN ('owner',?) AND state='active'").run(role,JSON.stringify(permissionList(role)),target,role)
        if(!result.changes)fail(403,'Alteração de cargo proibida.')
        db.prepare('DELETE FROM team_sessions WHERE user_id=?').run(target)
        db.prepare('DELETE FROM team_challenges WHERE user_id=?').run(target)
        db.prepare('DELETE FROM team_invites WHERE created_by=? AND used_at IS NULL').run(target)
        audit(db,user.id,target,'staff.role.change',role,reason)
      })
      return {body:{ok:true}}
    }
    fail(405,'Método indisponível.')
  }
  if(method==='GET'&&route==='overview'){
    const canReadMetrics=hasPermission(staff,'admin.overview')
    if(!canReadMetrics&&!hasPermission(staff,'moderation.queue'))fail(403,'Você não tem permissão para esta área.')
    let counts=null
    if(canReadMetrics){
      counts={
        users:db.prepare('SELECT count(*) AS n FROM users').get().n,
        professionals:db.prepare("SELECT count(*) AS n FROM professionals WHERE status='approved'").get().n,
        pendingProfiles:db.prepare("SELECT count(*) AS n FROM professionals WHERE status='pending'").get().n,
        publishedServices:db.prepare("SELECT count(*) AS n FROM services WHERE status='published'").get().n,
        pendingServices:db.prepare('SELECT count(*) AS n FROM service_reviews').get().n,
        openTickets:db.prepare("SELECT count(*) AS n FROM tickets WHERE status<>'Encerrado'").get().n,
        disputes:db.prepare("SELECT count(*) AS n FROM requests WHERE status='disputed'").get().n
      }
    }
    return {body:{role:staff.role,permissions:permissionsFor(staff),counts}}
  }
  if(method==='GET'&&route==='queue'){
    if(!hasPermission(staff,'moderation.queue'))fail(403,'Você não tem permissão para abrir a fila.')
    releaseStaleTicketClaims(db,now)
    const operator=String(user.id)
    const allTickets=elevatedTicketRoles.has(staff.role)
    const profiles=db.prepare("SELECT p.user_id AS id,u.name,p.bio,p.status,(SELECT info FROM public_profiles WHERE user_id=p.user_id) info FROM professionals p JOIN users u ON u.id=p.user_id WHERE p.status='pending' ORDER BY p.user_id LIMIT 50").all()
    const services=db.prepare("SELECT s.id,s.title,s.description,s.category,s.price,s.days,u.name AS professional,s.user_id,(SELECT info FROM listing_details WHERE service=s.id) info FROM service_reviews v JOIN services s ON s.id=v.service_id JOIN users u ON u.id=s.user_id ORDER BY v.submitted LIMIT 50").all()
    const ticketScope=allTickets?'1=1':'(c.operator IS NULL OR c.operator=?)'
    const queueSql="SELECT t.id,t.subject,t.status,t.priority,t.created,(SELECT category FROM ticket_meta WHERE ticket=t.id) category,(SELECT max(created) FROM replies WHERE ticket_id=t.id) updated,(SELECT count(*) FROM replies r WHERE r.ticket_id=t.id AND r.id>coalesce((SELECT last_reply FROM ticket_reads WHERE ticket=t.id AND staff=?),0) AND NOT EXISTS(SELECT 1 FROM staff_replies a WHERE a.reply=r.id)) unread,t.user_id AS customerId,u.name AS requester,u.email AS requesterEmail,c.operator AS assignedTo,assigned.name AS assignedName,c.claimed_at AS claimedAt,c.last_activity AS lastActivity,(SELECT count(*) FROM replies r WHERE r.ticket_id=t.id) AS replyCount FROM tickets t JOIN users u ON u.id=t.user_id LEFT JOIN ticket_claims c ON c.ticket=t.id LEFT JOIN users assigned ON assigned.id=CAST(c.operator AS INTEGER) WHERE "+ticketScope+" ORDER BY CASE t.status WHEN 'Aberto' THEN 0 WHEN 'Em atendimento' THEN 1 WHEN 'Aguardando cliente' THEN 2 WHEN 'Resolvido' THEN 3 ELSE 4 END, t.created DESC,t.id DESC LIMIT 100"
    const tickets=db.prepare(queueSql).all(user.id,...(allTickets?[]:[operator]))
    const ticketCounts=db.prepare("SELECT status,count(*) AS count FROM tickets GROUP BY status").all()
    const disputes=db.prepare("SELECT r.id,r.title,r.status,r.payment,r.price,r.created,b.name AS buyer,s.name AS professional FROM requests r JOIN users b ON b.id=r.buyer JOIN users s ON s.id=r.seller WHERE r.status='disputed' AND ? NOT IN(r.buyer,r.seller) ORDER BY r.id LIMIT 50").all(user.id)
    const readTickets=hasPermission(staff,'moderation.tickets.read')
    return {body:{
      profiles:hasPermission(staff,'moderation.profiles.approve')||hasPermission(staff,'moderation.profiles.suspend')?profiles:[],
      services:hasPermission(staff,'moderation.services.review')?services:[],
      tickets:readTickets?tickets:[],ticketCounts:readTickets?ticketCounts:[],
      disputes:hasPermission(staff,'moderation.disputes.read')?disputes:[]
    }}
  }
  if(method==='GET'&&route==='operators'){
    if(!canHandleTicket(staff))fail(403,'Você não tem permissão para transferir chamados.')
    const members=db.prepare("SELECT m.user_id AS id,u.name,m.role,m.permissions FROM staff_members m JOIN users u ON u.id=m.user_id WHERE m.state='active' AND m.user_id<>? ORDER BY u.name").all(user.id)
    return {body:{operators:members.filter(canHandleTicket).map(({id,name,role})=>({id,name,role}))}}
  }
  if(method==='GET'&&route==='ticket'){
    if(!hasPermission(staff,'moderation.tickets.read'))fail(403,'Você não tem permissão para ler chamados.')
    const ticket=idValue(new URL(request.url).searchParams.get('id'))
    const row=db.prepare("SELECT t.id,t.user_id AS customerId ,t.subject,t.status,t.priority,t.created,c.operator AS assignedTo,c.claimed_at AS claimedAt,c.last_activity AS lastActivity,u.name AS customerName,u.email AS customerEmail,operator.name AS assignedName FROM tickets t JOIN users u ON u.id=t.user_id LEFT JOIN ticket_claims c ON c.ticket=t.id LEFT JOIN users operator ON operator.id=CAST(c.operator AS INTEGER) WHERE t.id=?").get(ticket)
    if(!row)fail(404,'Chamado indisponível.')
    if(row.assignedTo&&String(row.assignedTo)!==String(user.id)&&!elevatedTicketRoles.has(staff.role))fail(404,'Chamado indisponível para este acesso.')
    const replies=db.prepare("SELECT r.id,r.body,r.created,CASE WHEN tr.staff_user IS NULL THEN customer.name ELSE staff_user.name END AS author,EXISTS(SELECT 1 FROM staff_replies s WHERE s.reply=r.id) AS staff FROM replies r JOIN tickets t ON t.id=r.ticket_id JOIN users customer ON customer.id=t.user_id LEFT JOIN team_reply_authors tr ON tr.reply=r.id LEFT JOIN users staff_user ON staff_user.id=tr.staff_user WHERE r.ticket_id=? ORDER BY r.id").all(ticket)
    if(replies.length)db.prepare('INSERT INTO ticket_reads VALUES(?,?,?) ON CONFLICT(ticket,staff) DO UPDATE SET last_reply=max(last_reply,excluded.last_reply)').run(ticket,user.id,replies.at(-1).id)
    const notes=db.prepare("SELECT n.id,n.body,n.created,u.name AS author FROM ticket_internal_notes n JOIN users u ON u.id=n.staff_user WHERE n.ticket=? ORDER BY n.id").all(ticket)
    const events=db.prepare("SELECT e.id,e.action,e.note,e.created,e.actor,u.name AS author FROM ticket_events e LEFT JOIN users u ON u.id=e.actor WHERE e.ticket=? ORDER BY e.id").all(ticket)
    const meta=db.prepare('SELECT category FROM ticket_meta WHERE ticket=?').get(ticket)
    const files=db.prepare("SELECT id FROM attachments WHERE kind='chamado' AND target=?").all(ticket)
    const related=elevatedTicketRoles.has(staff.role)?db.prepare('SELECT id,subject,status FROM tickets WHERE user_id=? AND id<>? ORDER BY id DESC LIMIT 5').all(row.customerId,ticket):[]
    return {body:{...row,assignedToMe:String(row.assignedTo)===String(user.id),category:meta?.category,files,related,customer:{id:row.customerId,name:row.customerName,email:row.customerEmail},assignee:row.assignedTo?{id:Number(row.assignedTo),name:row.assignedName,claimedAt:row.claimedAt}:null,replies,notes,events}}
  }
  if(method==='GET'&&route==='categories'){
    if(!hasPermission(staff,'admin.categories.manage'))fail(403,'Você não tem permissão para gerenciar categorias.')
    return {body:{categories:db.prepare('SELECT name,sort_order AS position,active FROM category_catalog ORDER BY sort_order,name').all()}}
  }
  if(method==='GET'&&route==='members'){
    if(!hasPermission(staff,'team.manage')&&!hasPermission(staff,'team.invite.moderator'))fail(403,'Você não tem permissão para administrar a equipe.')
    return {body:{members:db.prepare('SELECT m.user_id AS id,u.name,m.role,m.state,m.created,(SELECT count(*) FROM staff_credentials c WHERE c.user_id=m.user_id) AS passkeys FROM staff_members m JOIN users u ON u.id=m.user_id ORDER BY CASE m.role WHEN \'owner\' THEN 0 WHEN \'admin\' THEN 1 WHEN \'supervisor\' THEN 2 ELSE 3 END,u.name').all()}}
  }
  if(method==='GET'&&route==='users'){
    if(!hasPermission(staff,'team.users.search'))fail(403,'Você não tem permissão para pesquisar contas.')
    const query=text(new URL(request.url).searchParams.get('q')||'',1,80,'busca')
    return {body:{users:db.prepare('SELECT id,name,EXISTS(SELECT 1 FROM professionals p WHERE p.user_id=users.id) AS professional FROM users WHERE instr(lower(name),lower(?))>0 OR CAST(id AS TEXT)=? ORDER BY name LIMIT 20').all(query,query)}}
  }
  if(method==='GET'&&route==='audit'){
    if(!hasPermission(staff,'team.audit.read'))fail(403,'Você não tem permissão para ler a auditoria.')
    const params=new URL(request.url).searchParams
    const q=(params.get('q')||'').slice(0,90),page=Math.max(1,Math.min(100000,parseInt(params.get('page'))||1))
    return {body:{page,events:db.prepare('SELECT a.id,a.actor,a.target,a.action,a.resource,a.reason,a.result,a.created,u.name AS actorName FROM team_audit a JOIN users u ON u.id=a.actor WHERE instr(lower(a.action||a.resource||u.name),lower(?)) OR a.target=? ORDER BY a.id DESC LIMIT 100 OFFSET ?').all(q,q,(page-1)*100)}}
  }
  if(method==='POST'&&route==='categories'){
    if(!hasPermission(staff,'admin.categories.manage'))fail(403,'Você não tem permissão para gerenciar categorias.')
    const action=text(data.action,3,12,'operação')
    const name=text(data.name,2,64,'nome da categoria')
    if(!/^[\p{L}\p{N}][\p{L}\p{N} &(),./+\-]{1,63}$/u.test(name))fail(400,'Use um nome de categoria válido.')
    if(action==='add'){
      transaction(db,()=>{
        const exists=db.prepare('SELECT 1 FROM category_catalog WHERE lower(name)=lower(?)').get(name)
        if(exists)fail(409,'Esta categoria já existe.')
        const next=db.prepare('SELECT COALESCE(MAX(sort_order),-1)+1 AS n FROM category_catalog').get().n
        db.prepare('INSERT INTO category_catalog(name,sort_order,active) VALUES(?,?,1)').run(name,next)
        audit(db,user.id,null,'category.add',name,'Categoria criada')
      })
    }else if(action==='disable'||action==='enable'){
      const active=action==='enable'?1:0
      transaction(db,()=>{
        const changed=db.prepare('UPDATE category_catalog SET active=? WHERE lower(name)=lower(?) AND active<>?').run(active,name,active)
        if(!changed.changes)fail(404,'Categoria indisponível ou sem alteração.')
        audit(db,user.id,null,'category.'+action,name,action==='disable'?'Categoria desativada':'Categoria reativada')
      })
    }else fail(400,'Operação de categoria inválida.')
    return {body:{ok:true}}
  }
  if(method==='POST'&&route==='invite'){
    if(!['admin','owner'].includes(staff.role)||!hasPermission(staff,'team.manage')&&!hasPermission(staff,'team.invite.moderator'))fail(403,'Você não pode convidar esta função.')
    const target=idValue(data.userId)
    if(activeMember(db,target)?.role==='owner'&&staff.role!=='owner')fail(403,'Conta protegida.')
    const role=text(data.role,4,12,'função')
    const reason=text(data.reason||'Convite de equipe',3,300,'justificativa')
    if(!['admin','supervisor','moderator'].includes(role)||((role==='admin'||role==='supervisor')&&staff.role!=='owner')||(role==='moderator'&&!['owner','admin'].includes(staff.role)))fail(403,'Você não pode conceder esta função.')
    if(target===user.id||!db.prepare('SELECT 1 FROM users WHERE id=?').get(target))fail(404,'Conta indisponível.')
    if(db.prepare('SELECT 1 FROM staff_members WHERE user_id=?').get(target))fail(409,'Esta conta já possui ou teve acesso de equipe.')
    if(db.prepare('SELECT 1 FROM team_invites WHERE target_user=? AND used_at IS NULL AND expires>?').get(target,now))fail(409,'Já existe um convite ativo para esta conta.')
    const raw=randomBytes(32).toString('hex')
    const inviteHash=digest(raw)
    transaction(db,()=>{
      db.prepare('INSERT INTO team_invites(token_hash,target_user,role,created_by,expires) VALUES(?,?,?,?,?)').run(inviteHash,target,role,user.id,now+86400000)
      audit(db,user.id,target,'staff.invite.create',role,reason)
    })
    const inviteUrl=origin+'/#equipe?convite='+raw
    return {body:{ok:true,inviteUrl,expires:now+86400000}}
  }
  if(method==='POST'&&route==='revoke'){
    if(!hasPermission(staff,'team.manage')&&!hasPermission(staff,'team.revoke.moderator'))fail(403,'Você não pode revogar acessos.')
    const target=idValue(data.userId)
    if(activeMember(db,target)?.role==='owner'&&staff.role!=='owner')fail(403,'Conta protegida.')
    const reason=text(data.reason,3,300,'justificativa')
    if(target===user.id)fail(403,'Não é possível revogar o próprio acesso.')
    const targetMember=db.prepare('SELECT role,state FROM staff_members WHERE user_id=?').get(target)
    if(!targetMember||targetMember.state!=='active'||targetMember.role==='owner'||(staff.role!=='owner'&&targetMember.role!=='moderator'))fail(403,'Acesso indisponível para esta operação.')
    transaction(db,()=>{
      db.prepare("UPDATE staff_members SET state='revoked' WHERE user_id=? AND state='active'").run(target)
      db.prepare('DELETE FROM team_sessions WHERE user_id=?').run(target)
      db.prepare('DELETE FROM team_challenges WHERE user_id=?').run(target)
      db.prepare('DELETE FROM team_invites WHERE (target_user=? OR created_by=?) AND used_at IS NULL').run(target,target)
      db.prepare('DELETE FROM staff_credentials WHERE user_id=?').run(target)
      audit(db,user.id,target,'staff.access.revoke',targetMember.role,reason)
    })
    return {body:{ok:true}}
  }
  if(method==='POST'&&route==='profiles/approve'){
    if(!hasPermission(staff,'moderation.profiles.approve'))fail(403,'Você não tem permissão para aprovar perfis.')
    const target=idValue(data.userId)
    if(activeMember(db,target)?.role==='owner'&&staff.role!=='owner')fail(403,'Conta protegida.')
    const reference=text(data.kycReference,4,160,'referência externa de verificação')
    const reason=text(data.reason,3,300,'justificativa')
    transaction(db,()=>{
      const changed=db.prepare("UPDATE professionals SET status='approved' WHERE user_id=? AND status='pending'").run(target)
      if(!changed.changes)fail(409,'O perfil não está pendente de aprovação.')
      db.prepare('INSERT INTO kyc_refs(professional,reference) VALUES(?,?) ON CONFLICT(professional) DO UPDATE SET reference=excluded.reference').run(target,reference)
      audit(db,user.id,target,'professional.approve',String(target),reason)
    })
    return {body:{ok:true}}
  }
  if(method==='POST'&&route==='profiles/suspend'){
    if(!hasPermission(staff,'moderation.profiles.suspend'))fail(403,'Você não tem permissão para suspender perfis.')
    const target=idValue(data.userId)
    if(activeMember(db,target)?.role==='owner'&&staff.role!=='owner')fail(403,'Conta protegida.')
    const reason=text(data.reason,3,300,'justificativa')
    transaction(db,()=>{
      const changed=db.prepare("UPDATE professionals SET status='suspended' WHERE user_id=? AND status='approved'").run(target)
      if(!changed.changes)fail(409,'O perfil não está ativo.')
      audit(db,user.id,target,'professional.suspend',String(target),reason)
    })
    return {body:{ok:true}}
  }
  if(method==='POST'&&route==='services/decision'){
    if(!hasPermission(staff,'moderation.services.review'))fail(403,'Você não tem permissão para revisar anúncios.')
    const service=idValue(data.serviceId)
    if(staff.role!=='owner'&&activeMember(db,db.prepare('SELECT user_id FROM services WHERE id=?').get(service)?.user_id||0)?.role==='owner')fail(403,'Conta protegida.')
    const decision=text(data.decision,6,12,'decisão')
    const reason=(data.rule?text(data.rule,2,100,'regra')+' · ':'')+text(data.reason,3,300,'justificativa')
    if(!['publish','return'].includes(decision))fail(400,'Decisão inválida.')
    transaction(db,()=>{
      const pending=db.prepare("SELECT s.user_id,s.category FROM services s JOIN service_reviews v ON v.service_id=s.id WHERE s.id=? AND s.status='draft'").get(service)
      if(!pending)fail(409,'O anúncio não está pendente de análise.')
      if(decision==='publish'){
        if(!taxonomy(db).some(c=>c.name===pending.category))fail(409,'Categoria inativa. Devolva o anúncio para atualização.')
        if(db.prepare('SELECT 1 FROM hidden_services WHERE service=?').get(service))fail(409,'O anúncio está suspenso.')
        if(db.prepare("SELECT 1 FROM service_images WHERE service_id=? AND state='pending'").get(service))fail(409,'Aguarde o envio de todas as imagens.')
        const profile=db.prepare("SELECT 1 FROM professionals WHERE user_id=? AND status='approved'").get(pending.user_id)
        if(!profile||!db.prepare("SELECT 1 FROM kyc_refs WHERE professional=?").get(pending.user_id))fail(409,'O perfil ainda não tem aprovação e referência de verificação.')
        db.prepare("UPDATE services SET status='published' WHERE id=? AND status='draft'").run(service)
      }
      db.prepare("INSERT INTO service_review_state(service_id,professional,state,note,updated) VALUES(?,?,?, ?,CURRENT_TIMESTAMP) ON CONFLICT(service_id) DO UPDATE SET professional=excluded.professional,state=excluded.state,note=excluded.note,updated=CURRENT_TIMESTAMP").run(service,pending.user_id,decision==='publish'?'published':'rejected',reason)
      db.prepare('DELETE FROM service_reviews WHERE service_id=?').run(service)
      audit(db,user.id,pending.user_id,'service.'+decision,String(service),reason)
    })
    return {body:{ok:true}}
  }
  if(method==='POST'&&route==='tickets/manage'){
    if(!hasPermission(staff,'moderation.tickets.close'))fail(403,'Sem permissão.')
    const ticket=idValue(data.ticketId),priority=text(data.priority,3,12)
    if(!['normal','alta','urgente'].includes(priority))fail(400,'Prioridade inválida.')
    transaction(db,()=>{
      if(!db.prepare('UPDATE tickets SET priority=? WHERE id=? AND status NOT IN (\'Resolvido\',\'Encerrado\') AND EXISTS(SELECT 1 FROM ticket_claims WHERE ticket=? AND operator=?)').run(priority,ticket,ticket,String(user.id)).changes)fail(409,'Assuma o chamado primeiro.')
      db.prepare('INSERT INTO ticket_meta(ticket,category) VALUES(?,?) ON CONFLICT(ticket) DO UPDATE SET category=excluded.category').run(ticket,text(data.category,2,60))
      audit(db,user.id,null,'ticket.manage',String(ticket),priority)
    })
    return {body:{ok:true}}
  }
  if(method==='POST'&&route.startsWith('tickets/')){
    const action=route.slice('tickets/'.length)
    const permissions={
      reopen:'moderation.tickets.close',claim:'moderation.tickets.claim',reply:'moderation.tickets.reply',note:'moderation.tickets.reply',
      release:'moderation.tickets.claim',transfer:'moderation.tickets.claim',resolve:'moderation.tickets.close',close:'moderation.tickets.close'
    }
    if(!Object.hasOwn(permissions,action))return null
    if(!hasPermission(staff,'moderation.tickets.read')||!hasPermission(staff,permissions[action]))fail(403,'Você não tem permissão para esta ação.')
    const allowed={
      reopen:['ticketId','reason'],claim:['ticketId'],reply:['ticketId','body'],note:['ticketId','body'],
      release:['ticketId','reason'],transfer:['ticketId','targetUserId','reason'],
      resolve:['ticketId','reason'],close:['ticketId','reason']
    }[action]
    onlyKeys(data,allowed)
    const ticket=idValue(data.ticketId)
    if(action==='reopen'){
      const reason=text(data.reason,3,300)
      return transaction(db,()=>{
        const ticketRow=db.prepare("SELECT t.user_id,c.operator FROM tickets t LEFT JOIN ticket_claims c ON c.ticket=t.id WHERE t.id=? AND t.status IN ('Resolvido','Encerrado')").get(ticket)
        if(!ticketRow||(!elevatedTicketRoles.has(staff.role)&&String(ticketRow.operator)!==String(user.id)))fail(409,'Este chamado não pode ser reaberto por você.')
        db.prepare('DELETE FROM ticket_claims WHERE ticket=?').run(ticket)
        db.prepare("UPDATE tickets SET status='Aberto' WHERE id=?").run(ticket)
        db.prepare("INSERT INTO ticket_events(ticket,actor,action,note) VALUES(?,?,'ticket.reopen',?)").run(ticket,user.id,reason)
        audit(db,user.id,ticketRow.user_id,'ticket.reopen',String(ticket),reason)
        return {body:{ok:true,status:'Aberto'}}
      })
    }
    if(action==='claim'){
      if(!canHandleTicket(staff))fail(403,'Você precisa de acesso à fila e às respostas para assumir um chamado.')
      const result=transaction(db,()=>{
        const target=db.prepare('SELECT id,user_id,status FROM tickets WHERE id=?').get(ticket)
        if(!target)return {status:404,body:{error:'Chamado indisponível.'}}
        const timestamp=ticketTimestamp(now)
        const inserted=db.prepare("INSERT INTO ticket_claims(ticket,operator,claimed_at,last_activity) SELECT id,?,?,? FROM tickets WHERE id=? AND status='Aberto' AND NOT EXISTS(SELECT 1 FROM ticket_claims WHERE ticket=tickets.id) ON CONFLICT(ticket) DO NOTHING").run(String(user.id),timestamp,now,ticket)
        if(inserted.changes){
          const changed=db.prepare("UPDATE tickets SET status='Em atendimento' WHERE id=? AND status='Aberto'").run(ticket)
          if(!changed.changes)fail(409,'Este chamado mudou de estado. Atualize a fila e tente novamente.')
          db.prepare("INSERT INTO ticket_events(ticket,actor,action,note) VALUES(?,?,'ticket.claim','Chamado assumido pela fila')").run(ticket,user.id)
          audit(db,user.id,target.user_id,'ticket.claim',String(ticket),'Chamado assumido pela fila')
          return {body:{ok:true,ticketId:ticket,assignedTo:{id:user.id,name:user.name},claimedAt:timestamp,status:'Em atendimento'}}
        }
        const current=db.prepare("SELECT t.status,c.operator,c.claimed_at,u.name AS assignedName FROM tickets t LEFT JOIN ticket_claims c ON c.ticket=t.id LEFT JOIN users u ON u.id=CAST(c.operator AS INTEGER) WHERE t.id=?").get(ticket)
        if(['Resolvido','Encerrado'].includes(current.status))return {status:409,body:{error:'Chamado finalizado. Atualize a fila.',status:current.status}}
        if(String(current.operator)===String(user.id))return {body:{ok:true,ticketId:ticket,assignedTo:{id:user.id,name:user.name},claimedAt:current.claimed_at,status:current.status,idempotent:true}}
        if(current.operator)return {status:409,body:{error:'Este chamado já foi assumido por '+(current.assignedName||'outro atendente')+'.',assignedTo:{id:Number(current.operator),name:current.assignedName||'Atendente'},claimedAt:current.claimed_at,status:current.status}}
        return {status:409,body:{error:'Este chamado não está mais disponível para assumir.',status:current.status}}
      })
      return result.status?result:{body:result.body}
    }
    const current=db.prepare("SELECT t.user_id,t.status,t.subject,c.operator,c.claimed_at FROM tickets t LEFT JOIN ticket_claims c ON c.ticket=t.id WHERE t.id=?").get(ticket)
    if(!current)fail(404,'Chamado indisponível.')
    const own=String(current.operator)===String(user.id)
    if(!own&&!elevatedTicketRoles.has(staff.role))fail(403,'Assuma o chamado antes de realizar esta ação.')
    if(!current.operator&&action!=='claim')fail(409,'Assuma o chamado antes de realizar esta ação.')
    if((action==='reply'||action==='note')&&!own)fail(403,'Somente o atendente responsável pode responder ou adicionar notas internas. Transfira o chamado primeiro.')
    if(['Encerrado','Resolvido'].includes(current.status)&&!['close'].includes(action))fail(409,'Este chamado já foi finalizado.')
    if(action==='reply'){
      const body=text(data.body,1,4000,'resposta')
      transaction(db,()=>{
        const inserted=db.prepare("INSERT INTO replies(ticket_id,body) SELECT id,? FROM tickets WHERE id=? AND status NOT IN ('Encerrado','Resolvido') AND id IN (SELECT ticket FROM ticket_claims WHERE operator=?) RETURNING id").get(body,ticket,String(user.id))

        if(!inserted)fail(409,'O chamado não está mais atribuído a você ou já foi finalizado.')
        const replyId=inserted.id
        db.prepare('INSERT INTO staff_replies(reply) VALUES(?)').run(replyId)
        db.prepare('INSERT INTO team_reply_authors(reply,staff_user) VALUES(?,?)').run(replyId,user.id)
        db.prepare("UPDATE tickets SET status='Aguardando cliente' WHERE id=?").run(ticket)
        db.prepare('UPDATE ticket_claims SET last_activity=? WHERE ticket=?').run(now,ticket)
        db.prepare("INSERT INTO ticket_events(ticket,actor,action,note) VALUES(?,?,'ticket.reply','Equipe respondeu ao cliente')").run(ticket,user.id)
        audit(db,user.id,current.user_id,'ticket.reply',String(ticket),'Resposta enviada ao cliente')
      })
      return {body:{ok:true,status:'Aguardando cliente'}}
    }
    if(action==='note'){
      const body=text(data.body,1,4000,'nota interna')
      transaction(db,()=>{
        db.prepare('INSERT INTO ticket_internal_notes(ticket,staff_user,body) VALUES(?,?,?)').run(ticket,user.id,body)
        db.prepare('UPDATE ticket_claims SET last_activity=? WHERE ticket=?').run(now,ticket)
        db.prepare("INSERT INTO ticket_events(ticket,actor,action,note) VALUES(?,?,'ticket.note','Nota interna adicionada')").run(ticket,user.id)
        audit(db,user.id,current.user_id,'ticket.note',String(ticket),'Nota interna registrada')
      })
      return {body:{ok:true}}
    }
    if(action==='release'){
      const reason=text(data.reason||'Devolvido à fila',3,300,'motivo')
      transaction(db,()=>{
        const changed=db.prepare('DELETE FROM ticket_claims WHERE ticket=? AND operator=?').run(ticket,current.operator)
        if(!changed.changes)fail(409,'O chamado não está mais atribuído a você.')
        db.prepare("UPDATE tickets SET status='Aberto' WHERE id=? AND status NOT IN ('Resolvido','Encerrado')").run(ticket)
        db.prepare("INSERT INTO ticket_events(ticket,actor,action,note) VALUES(?,?,'ticket.release',?)").run(ticket,user.id,reason)
        audit(db,user.id,current.user_id,'ticket.release',String(ticket),reason)
      })
      return {body:{ok:true,status:'Aberto'}}
    }
    if(action==='transfer'){
      const target=idValue(data.targetUserId)
      const reason=text(data.reason,3,300,'motivo da transferência')
      if(target===user.id)fail(400,'Selecione outro atendente.')
      const recipient=transaction(db,()=>{
        const member=db.prepare("SELECT m.role,m.permissions,u.name FROM staff_members m JOIN users u ON u.id=m.user_id WHERE m.user_id=? AND m.state='active'").get(target)
        if(!member||!canHandleTicket(member))fail(404,'Atendente indisponível para transferência.')
        const changed=db.prepare("UPDATE ticket_claims SET operator=?,claimed_at=?,last_activity=? WHERE ticket=? AND operator=?").run(String(target),ticketTimestamp(now),now,ticket,current.operator)
        if(!changed.changes)fail(409,'A atribuição mudou. Atualize o chamado.')
        db.prepare("UPDATE tickets SET status='Em atendimento' WHERE id=? AND status NOT IN ('Resolvido','Encerrado')").run(ticket)
        db.prepare("INSERT INTO ticket_events(ticket,actor,action,note) VALUES(?,?,'ticket.transfer',?)").run(ticket,user.id,reason)
        audit(db,user.id,target,'ticket.transfer',String(ticket),reason)
        return member
      })
      return {body:{ok:true,status:'Em atendimento',assignedTo:{id:target,name:recipient.name}}}
    }
    if(action==='resolve'||action==='close'){
      const reason=text(data.reason,3,300,'motivo')
      const next=action==='resolve'?'Resolvido':'Encerrado'
      transaction(db,()=>{
        const changed=db.prepare("UPDATE tickets SET status=? WHERE id=? AND status NOT IN ('Encerrado','Resolvido') AND id IN (SELECT ticket FROM ticket_claims WHERE operator=?)").run(next,ticket,String(user.id))
        if(!changed.changes&&!elevatedTicketRoles.has(staff.role))fail(409,'O chamado não está mais atribuído a você ou já foi finalizado.')
        if(!changed.changes){
          const elevated=db.prepare("UPDATE tickets SET status=? WHERE id=? AND status NOT IN ('Encerrado','Resolvido') AND EXISTS(SELECT 1 FROM ticket_claims WHERE ticket=?)").run(next,ticket,ticket)
          if(!elevated.changes)fail(409,'Este chamado já foi finalizado ou está sem atendente.')
        }
        db.prepare("INSERT INTO ticket_events(ticket,actor,action,note) VALUES(?,?,?,?)").run(ticket,user.id,'ticket.'+action,reason)
        audit(db,user.id,current.user_id,'ticket.'+action,String(ticket),reason)
      })
      return {body:{ok:true,status:next}}
    }
  }
  if(method==='POST'&&route==='disputes/resume'){
    if(!hasPermission(staff,'moderation.disputes.resume'))fail(403,'Você não tem permissão para retomar pedidos mediados.')
    const requestId=idValue(data.requestId)
    if(db.prepare('SELECT 1 FROM requests WHERE id=? AND ? IN(buyer,seller)').get(requestId,user.id))fail(403,'Outro integrante da equipe deve analisar este pedido.')
    const reason=text(data.reason,8,4000,'justificativa da decisão')
    transaction(db,()=>{
      const changed=db.prepare("UPDATE requests SET status='in_progress' WHERE id=? AND status='disputed' AND payment='paid' AND NOT EXISTS(SELECT 1 FROM refund_orders f WHERE f.request=requests.id) AND NOT EXISTS(SELECT 1 FROM request_events e WHERE e.request=requests.id AND e.actor IS NULL AND e.status='disputed')").run(requestId)
      if(!changed.changes)fail(409,'Este pedido exige análise financeira ou não está disponível para retomada.')
      db.prepare("INSERT INTO request_events(request,actor,status,note) VALUES(?,?,'in_progress',?)").run(requestId,user.id,reason)
      audit(db,user.id,null,'dispute.resume',String(requestId),reason)
    })
    return {body:{ok:true}}
  }
  return null
}

export {permissionList,hasPermission,digest as staffDigest}
export function allowAttachment(db,request,user,token,now,row){
  const staff=currentStaff(db,request,user,token,now)
  if(!staff||!hasPermission(staff,'team.access'))return false
  if(row.kind==='pedido'&&hasPermission(staff,'moderation.disputes.read'))return !!db.prepare("SELECT 1 FROM requests WHERE id=? AND status='disputed' AND ? NOT IN(buyer,seller)").get(row.target,user.id)
  return row.kind==='chamado'&&hasPermission(staff,'moderation.tickets.read')&&(elevatedTicketRoles.has(staff.role)||!!db.prepare("SELECT 1 FROM ticket_claims WHERE ticket=? AND operator=?").get(row.target,String(user.id)))
}
