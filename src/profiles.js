import {fail} from './governance.js'
import {clean} from './discovery.js'
import {transaction} from './requests.js'
import {restricted} from './account.js'

const defaults={bio:'',location:'',links:'',accent:'#58bfff',showLocation:false,showLinks:true,showSales:true,showJoined:true,showPictures:true}
const keys=['username','name',...Object.keys(defaults)]
function parse(data,id){
  if(Object.keys(data).some(k=>!keys.includes(k))||keys.some(k=>typeof data[k]!==typeof (defaults[k]??'')))fail(400,'Confira os campos do perfil.')
  const username=clean(data.username,24).toLowerCase(),name=clean(data.name,60)
  if(!/^[a-z0-9][a-z0-9_]{2,23}$/.test(username)||(/^kyze_\d+$/.test(username)&&username!=='kyze_'+id))fail(400,'Escolha outro usuário com 3 a 24 letras, números ou _.')
  if(!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .’_-]{1,59}$/u.test(name)||!/^#[0-9a-f]{6}$/i.test(data.accent))fail(400,'Revise o nome e a cor.')
  const bio=clean(data.bio,400),location=clean(data.location,80)
  if(!/^[\p{L}\p{M}\p{N}\p{P}\p{S}\p{Zs}\r\n]*$/u.test(bio+location)||/[<>]/.test(bio+location))fail(400,'Use texto simples no perfil.')
  const links=clean(data.links,900).split(/\r?\n/).filter(Boolean)
  if(links.length>3)fail(400,'Use até três links.')
  for(const link of links){
    if(!/^https?:\/\/[^\s<>\\]+$/i.test(link)||!URL.canParse(link)||new URL(link).username||new URL(link).password)fail(400,'Use links HTTP ou HTTPS sem credenciais.')
  }
  return {...data,name,username,bio,location,links:links.join('\n')}
}
export function saveProfile(db,id,data){
  const {username,name,...info}=parse(data,id)
  return transaction(db,()=>{
    if(db.prepare('SELECT 1 FROM identities_public WHERE username=? AND user_id<>?').get(username,id))fail(409,'Este usuário já está em uso.')
    db.prepare('INSERT INTO identities_public VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET username=excluded.username,name=excluded.name,info=excluded.info').run(id,username,name,JSON.stringify(info))
    db.prepare("INSERT INTO team_audit(actor,target,action,resource,reason) VALUES(?,?,'profile.update','profile','Edição pelo titular')").run(id,id)
    return {username}
  })
}
export function profile(db,user,handle,decorate,page){
  const editing=handle===null
  if(editing&&!user)fail(401,'Entre na sua conta.')
  const row=db.prepare("SELECT u.id,coalesce(i.name,u.name) name,coalesce(i.username,'kyze_'||u.id) username,i.info,p.status,p.bio FROM users u LEFT JOIN identities_public i ON i.user_id=u.id LEFT JOIN professionals p ON p.user_id=u.id WHERE "+(editing?'u.id=?':"coalesce(i.username,'kyze_'||u.id)=?")).get(editing?user.id:handle.toLowerCase())
  if(!row||(!editing&&((!row.info&&row.status!=='approved')||restricted(db,row.id))))fail(404,'Perfil indisponível.')
  const {id,name,username}=row
  const out={...defaults,bio:row.status==='approved'?row.bio?.slice(0,400)||'':'',...JSON.parse(row.info||'{}'),name,username}
  out.pictures=editing||out.showPictures?db.prepare("SELECT id,kind FROM attachments WHERE target=? AND kind IN ('foto','capa')").all(id):[]
  if(editing)return out
  if(!out.showLocation)delete out.location
  if(!out.showLinks)delete out.links
  if(out.showJoined)out.joined=db.prepare("SELECT min(accepted) d FROM acceptances WHERE user_id=? AND context='cadastro'").get(id).d
  if(out.showSales)out.sales=db.prepare("SELECT count(*) n FROM requests WHERE seller=? AND status='completed' AND payment='paid'").get(id).n
  out.total=db.prepare('SELECT count(*) n FROM public_services WHERE user_id=?').get(id).n
  out.page=Math.max(1,Math.min(Math.ceil(out.total/24),parseInt(page,10)||1))
  out.services=decorate(db.prepare('SELECT s.id,s.title,s.category,s.description,s.price,s.days,s.user_id seller,x.service_id IS NOT NULL featured FROM public_services s LEFT JOIN active_service_exposure x ON x.service_id=s.id WHERE s.user_id=? ORDER BY x.service_id IS NULL,x.position,s.id DESC LIMIT 24 OFFSET ?').all(id,(out.page-1)*24))
  const source=' FROM public_ratings r JOIN public_services s ON s.id=r.service WHERE s.user_id=?'
  out.count=db.prepare('SELECT count(*) n'+source).get(id).n
  out.reviews=db.prepare('SELECT r.stars,r.body,s.title'+source+' ORDER BY r.created DESC LIMIT 50').all(id)
  return out
}
export function decorateServices(db,rows,groups){
  if(!rows.length)return []
  const ids=[...new Set(rows.map(s=>s.seller))]
  const sellers=db.prepare("SELECT u.id,coalesce(i.username,'kyze_'||u.id) username,coalesce(i.name,u.name) name,CASE WHEN coalesce(json_extract(i.info,'$.showPictures'),1) THEN (SELECT id FROM attachments WHERE target=u.id AND kind='foto' LIMIT 1) END avatar FROM users u LEFT JOIN identities_public i ON i.user_id=u.id WHERE u.id IN ("+ids.map(()=>'?').join(',')+")").all(...ids)
  const images=groups(db,rows.map(s=>s.id))
  return rows.map(s=>{
    const {username,name,avatar}=sellers.find(u=>u.id===s.seller)
    return {...s,username,name,avatar,images:images.get(s.id)||[]}
  })
}
