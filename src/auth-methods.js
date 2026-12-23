import {available,consumeIdentity,linkedUser,pendingIdentity,socialOnly} from './identity.js'
import {invalidate,passwordHash,recordChange,verifyPassword} from './recovery.js'
import {transaction} from './requests.js'
import {fail} from './governance.js'

export function accessMethods(db,request,user,token,env){
  const local=db.prepare('SELECT password FROM users WHERE id=?').get(user.id).password!==socialOnly
  const linked=db.prepare('SELECT DISTINCT provider FROM oauth_accounts WHERE user_id=?').all(user.id).map(r=>r.provider)
  const flow=pendingIdentity(db,request,Date.now(),token)
  const confirmed=flow&&linkedUser(db,flow)?.id===user.id
  return {
    local,linked,providers:available(env),
    confirmation:flow?{provider:flow.provider,purpose:flow.purpose,confirmed:Boolean(confirmed)}:null
  }
}

// The provider callback alone never changes the login methods of an account.
export async function manageAccess({db,request,user,token,data,env,openSession}){
  const {action,provider}=data
  const id=user.id
  const keys={link:['password'],unlink:['password'],password:['newPassword']}
  if(!Object.hasOwn(keys,action)||!['google','apple'].includes(provider)||
    Object.keys(data).some(k=>!['action','provider',...keys[action]].includes(k)))fail(400,'Método inválido.')
  const {password}=db.prepare('SELECT password FROM users WHERE id=?').get(id)
  const flow=pendingIdentity(db,request,Date.now(),token)
  if(action!=='unlink'&&(!flow||flow.provider!==provider||flow.purpose!==action||!available(env).includes(provider)))
    fail(403,'Confirme sua identidade novamente com o provedor.')
  let replacement
  if(action==='password'){
    if(password!==socialOnly||linkedUser(db,flow)?.id!==id)fail(403,'Use a identidade vinculada a esta conta.')
    replacement=await passwordHash(data.newPassword)
  }else{
    if(password===socialOnly)fail(409,'Defina uma senha antes de alterar os acessos vinculados.')
    if(!await verifyPassword(data.password,password))fail(403,'Senha incorreta.')
  }
  return transaction(db,()=>{
    if(!db.prepare('SELECT 1 FROM sessions JOIN users ON users.id=user_id WHERE token=? AND expires>? AND user_id=? AND password=?').get(token,Date.now(),id,password))fail(401,'Entre novamente.')
    if(action==='link'){
      if(!flow.email)fail(403,'O provedor não confirmou o e-mail.')
      if(linkedUser(db,flow)||db.prepare('SELECT 1 FROM oauth_accounts WHERE user_id=? AND provider=?').get(id,provider))fail(409,'Já existe um vínculo para essa identidade ou provedor.')
      consumeIdentity(db,flow,action)
      db.prepare('INSERT INTO oauth_accounts VALUES(?,?,?)').run(provider,flow.subject,id)
    }else if(action==='unlink'){
      if(!db.prepare('DELETE FROM oauth_accounts WHERE user_id=? AND provider=?').run(id,provider).changes)fail(404,'Vínculo não encontrado.')
    }else{
      consumeIdentity(db,flow,action)
      db.prepare('UPDATE users SET password=? WHERE id=?').run(replacement,id)
    }
    recordChange(db,id,'identity.'+action+'.'+provider)
    invalidate(db,id)
    return openSession(user)
  })
}
