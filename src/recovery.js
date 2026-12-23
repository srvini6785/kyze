import {createHash,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {Buffer} from 'node:buffer'
import bcrypt from 'bcryptjs'
import {transaction} from './requests.js'

const derive=promisify(scrypt)
const digest=value=>createHash('sha256').update(value).digest('hex')
const fail=(status,message)=>{throw Object.assign(Error(message),{status})}
const format='bcrypt-sha384:'
// Fixed-length input avoids bcrypt's 72-byte truncation for long UTF-8 passwords.
const material=value=>createHash('sha384').update('kyze-password-v1\0').update(value).digest('base64')
export async function passwordHash(value){
  if(typeof value!=='string'||[...value].length<12||value.length>128||!value.trim())fail(400,'Use uma senha de 12 a 128 caracteres.')
  return format+await bcrypt.hash(material(value),12)
}
export async function verifyPassword(password,encoded){
  if(typeof password!=='string'||!password.length||password.length>128)return false
  if(!encoded||encoded==='!external'){
    // Match the work of a regular account without enabling a password for it.
    await bcrypt.compare(material(password),'$2b$12$'+'a'.repeat(53))
    return false
  }
  if(encoded?.startsWith(format))return bcrypt.compare(material(password),encoded.slice(format.length))
  const [salt,hash]=(encoded||'unused.'+'0'.repeat(128)).split('.')
  const actual=await derive(password,salt,64)
  return Boolean(hash&&hash.length===128&&/^[a-f\d]+$/.test(hash)&&timingSafeEqual(actual,Buffer.from(hash,'hex')))
}
export function invalidate(db,id){
  for(const table of ['sessions','recovery','team_sessions','team_challenges']){
    db.prepare('DELETE FROM '+table+' WHERE user_id=?').run(id)
  }
  db.prepare('DELETE FROM team_invites WHERE (target_user=? OR created_by=?) AND used_at IS NULL').run(id,id)
}
export function recordChange(db,id,action){
  db.prepare("INSERT INTO team_audit(actor,target,action,resource,reason) VALUES(?,?,?,'account','Segurança da conta')").run(id,id,action)
}
export function resetOwner(db,encoded,nonce,now=Date.now()){
  if(typeof encoded!=='string'||!/^bcrypt-sha384:\$2[ab]\$12\$[./A-Za-z0-9]{53}$/.test(encoded))fail(400,'Hash inválido.')
  return transaction(db,()=>{
    const owner=db.prepare("SELECT u.id,u.email FROM users u JOIN staff_members m ON u.id=m.user_id WHERE m.role='owner' AND m.state='active'").get()
    if(!owner)fail(409,'Nenhum Owner ativo neste banco.')
    const {id}=owner
    if(db.prepare('SELECT 1 FROM owner_resets WHERE nonce=? OR (user_id=? AND must_change_password=1 AND expires>?)').get(nonce,id,now))fail(409,'Recuperação usada ou ainda válida.')
    db.prepare('INSERT INTO owner_resets(nonce,user_id,must_change_password,expires) VALUES(?,?,1,?)').run(nonce,id,now+1800000)
    db.prepare('UPDATE users SET password=? WHERE id=?').run(encoded,id)
    invalidate(db,id)
    // Private console tokens use arbitrary operator names, so revoke the whole legacy pool.
    db.exec('DELETE FROM console_tokens')
    db.prepare('DELETE FROM login_failures WHERE subject=?').run(digest(owner.email))
    recordChange(db,id,'owner.password.reset')
    return {ok:true}
  })
}
export function remoteReset(db,request,data,env,now){
  const [hash,expires]=(env.OWNER_RESET_GRANT||'').split('.')
  const token=/^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('authorization')||'')?.[1]
  if(!token||!/^https:/.test(request.url)||!/^https:\/\//.test(env.PUBLIC_ORIGIN)||new URL(request.url).origin!==env.PUBLIC_ORIGIN||
    !/^[a-f0-9]{64}$/.test(hash)||!/^\d{13}$/.test(expires)||Number(expires)<=now||Number(expires)>now+900000||
    !timingSafeEqual(Buffer.from(digest(token)),Buffer.from(hash)))fail(403,'Recuperação indisponível.')
  return resetOwner(db,data.hash,hash,now)
}
