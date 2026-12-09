const roleLabels={owner:'Owner',admin:'Administração',supervisor:'Supervisão',moderator:'Moderação'}
const decodeBase64Url=value=>{
  const normalized=value.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-value.length%4)%4)
  const binary=atob(normalized)
  return Uint8Array.from(binary,char=>char.charCodeAt(0))
}
const encodeBase64Url=value=>{
  const bytes=new Uint8Array(value)
  let binary=''
  for(const byte of bytes)binary+=String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
}
function webAuthnOptions(value){
  const options={...value,challenge:decodeBase64Url(value.challenge)}
  if(value.user)options.user={...value.user,id:decodeBase64Url(value.user.id)}
  for(const name of ['allowCredentials','excludeCredentials'])if(Array.isArray(value[name]))options[name]=value[name].map(item=>({...item,id:decodeBase64Url(item.id)}))
  return options
}
function credentialJson(credential){
  if(!credential)throw Error('A autenticação por passkey foi cancelada.')
  const response=credential.response
  const base={id:credential.id,rawId:encodeBase64Url(credential.rawId),type:credential.type,authenticatorAttachment:credential.authenticatorAttachment,clientExtensionResults:credential.getClientExtensionResults()}
  if(response.attestationObject){
    base.response={clientDataJSON:encodeBase64Url(response.clientDataJSON),attestationObject:encodeBase64Url(response.attestationObject),transports:response.getTransports?.()||[]}
  }else{
    base.response={clientDataJSON:encodeBase64Url(response.clientDataJSON),authenticatorData:encodeBase64Url(response.authenticatorData),signature:encodeBase64Url(response.signature),userHandle:response.userHandle?encodeBase64Url(response.userHandle):null}
  }
  return base
}
function supportsPasskeys(){return Boolean(globalThis.navigator?.credentials&&globalThis.PublicKeyCredential)}
function passkeyError(error){
  if(error?.name==='NotAllowedError')return Error('A configuração da passkey foi cancelada ou expirou. Nenhum acesso foi ativado. Tente novamente no Google Chrome com Windows Hello ou Google Password Manager.')
  if(error?.name==='NotSupportedError')return Error('Este navegador não oferece uma passkey integrada. Use Google Chrome com Google Password Manager ou Windows Hello.')
  return Error('Não foi possível iniciar a passkey integrada. Use Google Chrome com Google Password Manager ou Windows Hello e tente novamente.')
}
export async function authenticateTeam(api){
  if(!supportsPasskeys())throw Error('Este navegador não oferece passkeys. Use Google Chrome com Windows Hello ou Google Password Manager.')
  const options=await api('team/auth/options',{})
  let credential
  try{credential=await navigator.credentials.get({publicKey:webAuthnOptions(options)})}catch(error){throw passkeyError(error)}
  return api('team/auth/verify',{credential:credentialJson(credential)})
}
export async function enrollTeam(api,data){
  if(!supportsPasskeys())throw Error('Este navegador não oferece passkeys. Use Google Chrome com Windows Hello ou Google Password Manager.')
  const inviteToken=String(data.inviteToken||'').trim()
  const bootstrapToken=String(data.bootstrapToken||'').trim()
  const options=await api('team/enroll/options',{inviteToken,bootstrapToken})
  let credential
  try{credential=await navigator.credentials.create({publicKey:webAuthnOptions(options)})}catch(error){throw passkeyError(error)}
  return api('team/enroll/verify',{credential:credentialJson(credential),inviteToken,bootstrapToken})
}function statCard(label,value,icon){return '<article class="surface"><span class="context">'+icon+' '+label+'</span><p class="team-stat">'+value+'</p></article>'}
function textField(label,name,type='text',extra=''){return '<label><span class="field-label">'+label+'</span><input required name="'+name+'" type="'+type+'" '+extra+'></label>'}
function textArea(label,name,min,max){return '<label><span class="field-label">'+label+'</span><textarea required name="'+name+'" minlength="'+min+'" maxlength="'+max+'"></textarea></label>'}
function teamForm(action,fields,label,icon){return '<form class="fields" data-action="'+action+'">'+fields+'<button type="submit">'+label+icon+'</button></form>'}
function renderInvitation(access,params,helpers){
  const {back,empty,form,hidden,input,icon,buttonLink,esc}=helpers
  const invite=params.get('convite')||''
  if(access.staff)return back+'<h1>Área da equipe</h1><section class="surface"><p>Esta conta já possui um acesso da equipe. Entre com a passkey cadastrada.</p><button type="button" class="button" data-team-auth>Continuar com passkey '+icon('arrow')+'</button></section>'
  if(invite){
    return back+'<h1>Aceitar convite da equipe</h1><section class="surface">'+form('team/enroll',hidden('inviteToken',invite)+'<p class="muted">O convite está vinculado à conta Kyze conectada. Cadastre uma passkey integrada ao aparelho, como Windows Hello ou Google Password Manager no Chrome.</p>','Ativar passkey '+icon('arrow'))+'</section>'
  }
  if(access.bootstrapAvailable){
    return back+'<h1>Configurar Owner</h1><section class="surface"><p class="muted">A configuração inicial exige o token temporário e uma passkey integrada ao aparelho, como Windows Hello ou Google Password Manager no Chrome. Não é necessária uma chave USB.</p>'+form('team/enroll',input('Token de configuração','bootstrapToken','password','autocomplete="off" minlength="32" maxlength="256"'),'Configurar acesso '+icon('arrow'))+'</section>'
  }
  return back+'<h1>Área da equipe</h1>'+empty('support','Acesso restrito','Esta conta não possui um convite ativo para a equipe.',buttonLink('#painel','Voltar à minha conta'))
}
function renderProfiles(rows,permissions,helpers){
  const {esc,form,hidden,area,input,icon}=helpers
  if(!rows.length)return '<p class="muted">Nenhum perfil aguardando análise.</p>'
  return rows.map(row=>'<details class="item"><summary>'+esc(row.name)+' <small>#'+row.id+' · '+esc(row.status==='pending'?'Aguardando verificação':row.status)+'</small></summary><p>'+esc(row.bio)+'</p>'+(permissions.includes('moderation.profiles.approve')&&row.status==='pending'?form('team/profiles/approve',hidden('userId',row.id)+input('Referência externa da verificação','kycReference','text','maxlength="160"')+area('Justificativa','reason',3,300),'Aprovar perfil '+icon('arrow')):'')+(permissions.includes('moderation.profiles.suspend')&&row.status==='approved'?form('team/profiles/suspend',hidden('userId',row.id)+area('Motivo da suspensão','reason',3,300),'Suspender perfil '+icon('back')):'')+'</details>').join('')
}
function renderServices(rows,permissions,helpers){
  const {esc,form,hidden,area,icon,money}=helpers
  if(!rows.length)return '<p class="muted">Nenhum anúncio aguardando análise.</p>'
  return rows.map(row=>'<details class="item"><summary>'+esc(row.title)+' <small>#'+row.id+' · '+esc(row.professional)+' · '+esc(row.category)+'</small></summary><p>'+esc(row.description)+'</p><p>'+money(row.price)+' · '+row.days+' dia(s)</p>'+(permissions.includes('moderation.services.review')?'<div class="two-fields">'+form('team/services/decision',hidden('serviceId',row.id)+hidden('decision','publish')+area('Motivo da publicação','reason',3,300),'Publicar '+icon('arrow'))+form('team/services/decision',hidden('serviceId',row.id)+hidden('decision','return')+area('Ajustes necessários','reason',3,300),'Devolver para ajuste '+icon('back'))+'</div>':'')+'</details>').join('')
}
function renderTickets(rows,selected,access,permissions,helpers){
  const {esc,form,hidden,area,icon,localDate}=helpers
  const items=rows.map(row=>'<details class="item" '+(selected?.id===row.id?'open':'')+'><summary>#'+row.id+' · '+esc(row.subject)+' <small>'+esc(row.status)+' · '+esc(row.requester)+'</small></summary>'+(row.assignedTo===String(access.userId)?'<button type="button" class="secondary" data-team-ticket="'+row.id+'">Ler conversa</button>':row.assignedTo?'<p class="muted">Assumido por outro atendente.</p>':'<button type="button" class="secondary" data-team-claim="'+row.id+'">Assumir chamado</button>')+(selected?.id===row.id?'<div class="team-thread">'+selected.replies.map(reply=>'<article class="bubble"><strong>'+esc(reply.staff?'Equipe Kyze':reply.author)+'</strong><p>'+esc(reply.body)+'</p><small>'+esc(localDate(reply.created))+'</small></article>').join('')+(permissions.includes('moderation.tickets.reply')?form('team/tickets/reply',hidden('ticketId',row.id)+area('Resposta ao cliente','body',1,4000),'Enviar resposta '+icon('arrow')):'')+(permissions.includes('moderation.tickets.close')?form('team/tickets/close',hidden('ticketId',row.id)+area('Motivo do encerramento','reason',3,300),'Encerrar chamado '+icon('arrow')):'')+'</div>':'')+'</details>').join('')
  return items||'<p class="muted">Nenhum chamado aguardando atendimento.</p>'
}
function renderDisputes(rows,permissions,helpers){
  const {esc,form,hidden,area,icon,money}=helpers
  if(!rows.length)return '<p class="muted">Nenhum pedido em mediação.</p>'
  return rows.map(row=>'<details class="item"><summary>#'+row.id+' · '+esc(row.title)+' <small>'+esc(row.payment)+' · '+money(row.price)+'</small></summary><p>Cliente: '+esc(row.buyer)+' · Profissional: '+esc(row.professional)+'</p>'+(permissions.includes('moderation.disputes.resume')&&row.payment==='paid'?form('team/disputes/resume',hidden('requestId',row.id)+area('Justificativa da decisão','reason',8,4000),'Retomar execução '+icon('arrow')):'<p class="muted">Ação financeira exige análise separada.</p>')+'</details>').join('')
}
function renderCategories(rows,helpers){
  const {esc,form,input,hidden,icon}=helpers
  const add=form('team/categories',hidden('action','add')+input('Nova categoria','name','text','minlength="2" maxlength="64"'),'Adicionar categoria '+icon('arrow'))
  const list=rows.map(row=>'<article class="item"><strong>'+esc(row.name)+'</strong><small> · '+(row.active?'Ativa':'Desativada')+'</small>'+form('team/categories',hidden('action',row.active?'disable':'enable')+hidden('name',row.name),row.active?'Desativar':'Reativar '+icon('arrow'))+'</article>').join('')
  return add+(list||'<p class="muted">Ainda não há categorias.</p>')
}
function renderMembers(rows,searchResults,lastInvite,role,helpers){
  const {esc,form,input,hidden,icon}=helpers
  const search=form('team/users/search',input('Buscar conta por nome ou ID','query','search','minlength="2" maxlength="80"'),'Buscar '+icon('search'))
  const allowedRoles=role==='owner'?['admin','supervisor','moderator']:['moderator']
  const labels={admin:'Administração',supervisor:'Supervisão',moderator:'Moderação'}
  const found=searchResults.map(person=>'<article class="item"><strong>'+esc(person.name)+'</strong><small> · Conta #'+person.id+(person.professional?' · Profissional':'')+'</small>'+form('team/invite',hidden('userId',person.id)+'<label><span class="field-label">Acesso</span><select name="role" aria-label="Função da equipe">'+allowedRoles.map(item=>'<option value="'+item+'">'+labels[item]+'</option>').join('')+'</select></label>'+input('Justificativa','reason','text','minlength="3" maxlength="300"'),'Criar convite '+icon('arrow'))+'</article>').join('')
  const memberRows=rows.map(person=>'<article class="item"><strong>'+esc(person.name)+'</strong><small> · '+esc(roleLabels[person.role]||person.role)+' · '+esc(person.state)+' · '+person.passkeys+' passkey(s)</small>'+((person.state==='active'&&(role==='owner'||(role==='admin'&&person.role==='moderator')))?form('team/revoke',hidden('userId',person.id)+input('Motivo da revogação','reason','text','minlength="3" maxlength="300"'),'Revogar acesso '+icon('arrow')):'')+'</article>').join('')
  const invite=lastInvite?'<section class="surface"><h3>Convite de uso único</h3><p class="muted">Envie este link somente à pessoa confirmada. Ele expira em 24 horas e só pode ser usado pela conta selecionada.</p><input readonly aria-label="Link temporário do convite" value="'+esc(lastInvite)+'"><button type="button" class="secondary" data-team-copy>Copiar link</button></section>':''
  return search+invite+(found?'<h3>Contas encontradas</h3>'+found:'')+'<h3>Equipe Kyze</h3>'+(memberRows||'<p class="muted">Nenhum membro cadastrado.</p>')
}
function renderAudit(rows,helpers){
  const {esc,localDate}=helpers
  return rows.slice(0,20).map(row=>'<article class="item"><strong>'+esc(row.action)+'</strong><small> · '+esc(row.actorName)+' · '+esc(localDate(row.created))+'</small><p>'+esc(row.reason)+' · '+esc(row.resource)+'</p></article>').join('')||'<p class="muted">A trilha de auditoria ainda está vazia.</p>'
}
function dashboard(access,overview,queue,extras,helpers){
  const {back,section,icon,esc}=helpers
  const role=overview.role
  const permissions=overview.permissions||[]
  const counts=overview.counts||{users:0,professionals:0,pendingProfiles:0,publishedServices:0,pendingServices:0,openTickets:0,disputes:0}
  const stats=[['Contas',counts.users,icon('support')],['Profissionais ativos',counts.professionals,icon('bag')],['Perfis pendentes',counts.pendingProfiles,icon('clock')],['Anúncios publicados',counts.publishedServices,icon('grid')],['Anúncios em análise',counts.pendingServices,icon('clock')],['Chamados abertos',counts.openTickets,icon('support')],['Pedidos em disputa',counts.disputes,icon('support')]]
  const overviewHtml=permissions.includes('admin.overview')?'<div class="dashboard-grid">'+stats.map(([label,value,symbol])=>'<article class="surface"><span class="context">'+symbol+' '+label+'</span><p class="team-stat">'+value+'</p></article>').join('')+'</div>':''
  const moderation=permissions.includes('moderation.queue')?'<section class="surface">'+section('Fila de moderação')+'<h3>Perfis profissionais</h3>'+renderProfiles(queue.profiles,permissions,helpers)+'<h3>Anúncios</h3>'+renderServices(queue.services,permissions,helpers)+'<h3>Atendimento</h3>'+renderTickets(queue.tickets,extras.ticket,access,permissions,helpers)+'<h3>Pedidos em disputa</h3>'+renderDisputes(queue.disputes,permissions,helpers)+'</section>':''
  const admin=permissions.includes('admin.categories.manage')?'<section class="surface">'+section('Categorias do catálogo')+renderCategories(extras.categories,helpers)+'</section>':''
  const team=permissions.includes('team.manage')||permissions.includes('team.invite.moderator')?'<section class="surface">'+section('Acessos da equipe')+renderMembers(extras.members,extras.searchResults,extras.lastInvite,role,helpers)+'</section>':''
  const audit=permissions.includes('team.audit.read')?'<section class="surface">'+section('Trilha de auditoria')+renderAudit(extras.audit,helpers)+'</section>':''
  return back+'<div class="page-head"><div><p class="context">Kyze · Operação</p><h1>Painel '+esc(roleLabels[role]||'da equipe')+'</h1></div>'+helpers.form('team/logout','', 'Sair da equipe '+icon('back'))+'</div>'+overviewHtml+'<div class="workspace">'+moderation+admin+team+audit+'</div>'
}

export async function renderTeamPage(access,params,api,state,helpers){
  if(!access?.staff?.authenticated)return renderInvitation(access||{},params,helpers)
  const overview=await api('team/overview')
  const permissions=overview.permissions||[]
  const [queue,categories,members,audit]=await Promise.all([
    permissions.includes('moderation.queue')?api('team/queue'):Promise.resolve({profiles:[],services:[],tickets:[],disputes:[]}),
    permissions.includes('admin.categories.manage')?api('team/categories').then(value=>value.categories):Promise.resolve([]),
    permissions.includes('team.manage')||permissions.includes('team.invite.moderator')?api('team/members').then(value=>value.members):Promise.resolve([]),
    permissions.includes('team.audit.read')?api('team/audit').then(value=>value.events):Promise.resolve([])
  ])
  const extras={categories,members,audit,searchResults:state.searchResults||[],lastInvite:state.lastInvite||'',ticket:state.ticket||null}
  return dashboard(access,overview,queue,extras,helpers)
}