import {test} from 'node:test'
import assert from 'node:assert/strict'
import {renderTeamPage} from '../web/team.js'
import {permissionList} from '../src/team.js'

const helpers={
  back:'<a href="#painel">Minha conta</a>',
  section:title=>'<header>'+title+'</header>',
  icon:name=>'<i>'+name+'</i>',
  esc:value=>String(value??''),
  money:cents=>'R$ '+(cents/100).toFixed(2),
  localDate:value=>String(value),
  form:(action,fields,label)=>'<form data-action="'+action+'">'+fields+'<button>'+label+'</button></form>',
  hidden:(name,value)=>'<input type="hidden" name="'+name+'" value="'+value+'">',
  input:(label,name)=>'<label>'+label+'<input name="'+name+'"></label>',
  area:(label,name)=>'<label>'+label+'<textarea name="'+name+'"></textarea></label>',
  empty:(symbol,title,body,link)=>'<div>'+title+body+link+'</div>',
  buttonLink:(href,label)=>'<a href="'+href+'">'+label+'</a>'
}
const data={
  'team/overview':{role:'admin',permissions:permissionList('admin'),counts:{users:12,professionals:4,pendingProfiles:1,publishedServices:8,pendingServices:1,openTickets:2,disputes:0}},
  'team/operators':{operators:[{id:2,name:'Admin Kyze',role:'admin'}]},
  'team/queue':{profiles:[{id:3,name:'Pessoa profissional',bio:'Perfil de design',status:'pending'}],services:[{id:4,title:'Marca Kyze',description:'Identidade visual',category:'Design',price:10000,days:5,professional:'Pessoa profissional'}],tickets:[{id:5,subject:'Acesso',status:'Aberto',requester:'Pessoa cliente',assignedTo:null}],disputes:[]},
  'team/categories':{categories:[{name:'Design',active:1}]},
  'team/members':{members:[{id:7,name:'Pessoa moderadora',role:'moderator',state:'active',passkeys:1}]},
  'team/audit':{events:[{id:1,action:'staff.invite.create',actorName:'Owner Kyze',created:'2026-12-09 12:00:00',reason:'Convite aprovado',resource:'moderator'}]}
}
async function pageFor(role){
  const calls=[]
  const api=async path=>{calls.push(path);if(!(path in data))throw Error('API inesperada: '+path);return data[path]}
  const html=await renderTeamPage({staff:{userId:2,role,authenticated:true}},new URLSearchParams(),api,{searchResults:[{id:9,name:'Conta alvo',professional:false}]},helpers)
  return {html,calls}
}

test('admin recebe controles de operação e gestão compatíveis com suas permissões',async()=>{
  const {html,calls}=await pageFor('admin')
  assert.match(html,/Painel da equipe/)
  assert.match(html,/Administração/)
  assert.match(html,/Categorias do catálogo/)
  assert.match(html,/Acessos da equipe/)
  assert.match(html,/Trilha de auditoria/)
  assert.ok(html.includes('team/services/decision'))
  assert.ok(html.includes('team/invite'))
  assert.ok(html.includes('team/revoke'))
  assert.ok(calls.includes('team/members'))
})

test('moderador vê somente a fila e não recebe controles administrativos',async()=>{
  data['team/overview'].role='moderator'
  data['team/overview'].permissions=permissionList('moderator')
  const {html,calls}=await pageFor('moderator')
  assert.match(html,/Painel da equipe/)
  assert.match(html,/Moderação/)
  assert.match(html,/Atendimento/)
  assert.match(html,/Fila de chamados/)
  assert.match(html,/Assumir chamado/)
  assert.ok(!['Categorias do catálogo','Acessos da equipe','Trilha de auditoria','team/invite','team/categories'].some(text=>html.includes(text)))
  assert.ok(!calls.includes('team/categories'))
  assert.ok(!calls.includes('team/members'))
})
test('responsável atribuído abre a própria conversa em vez de ser tratado como outro atendente',async()=>{
  const ticket=data['team/queue'].tickets[0]
  const previous={...ticket}
  Object.assign(ticket,{assignedTo:'2',assignedName:'Pessoa moderadora',claimedAt:'2026-12-09 12:00:00',priority:'normal',replyCount:1,lastActivity:Date.now(),created:'2026-12-09 11:00:00'})
  try{
    const {html}=await pageFor('moderator')
    assert.match(html,/Abrir conversa/)
    assert.doesNotMatch(html,/Assumido por outro atendente/)
  }finally{Object.assign(ticket,previous)}
})