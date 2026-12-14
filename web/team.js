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
function renderTickets(rows,selected,access,permissions,extras,helpers,state){
  const {esc,form,hidden,area,input,icon,localDate}=helpers
  const currentOperator=String(access?.staff?.userId??'')
  const role=access?.staff?.role||''
  const elevated=['owner','admin','supervisor'].includes(role)
  const statuses=['Aberto','Em atendimento','Aguardando cliente','Resolvido','Encerrado']
  const statusLabels={'Aberto':'Aberto','Em atendimento':'Assumido','Aguardando cliente':'Aguardando cliente','Resolvido':'Resolvido','Encerrado':'Fechado'}
  const rowsMarkup=rows.map(row=>{
    const own=Boolean(currentOperator&&row.assignedTo!=null&&String(row.assignedTo)===currentOperator)
    const canOpen=!row.assignedTo||own||elevated
    const label=row.assignedName?'Com '+row.assignedName:row.assignedTo?'Atendente atribuído':'Na fila'
    const action=own||elevated?'<button type="button" class="ticket-queue__open" data-team-ticket="'+row.id+'" aria-label="Abrir chamado '+row.id+'">Abrir conversa '+icon('arrow')+'</button>':!row.assignedTo?'<button type="button" class="ticket-queue__open" data-team-claim="'+row.id+'" aria-label="Assumir chamado '+row.id+'">Assumir '+icon('arrow')+'</button>':'<span class="ticket-queue__assigned">Com '+esc(row.assignedName||'outro atendente')+'</span>'
    return '<article class="ticket-queue__item" data-ticket-status="'+esc(row.status)+'" data-ticket-search="'+esc((row.subject+' '+row.requester+' #'+row.id).toLocaleLowerCase('pt-BR'))+'"><div class="ticket-queue__item-head"><span class="ticket-queue__id">#'+row.id+'</span><span class="ticket-status ticket-status--'+(row.status==='Aberto'?'open':row.status==='Aguardando cliente'?'waiting':row.status==='Resolvido'?'resolved':row.status==='Encerrado'?'closed':'active')+'">'+esc(statusLabels[row.status]||row.status)+'</span></div><button type="button" class="ticket-queue__subject" data-team-ticket="'+(canOpen?row.id:'')+'" '+(canOpen?'':'disabled')+'>'+esc(row.subject)+'</button><p class="ticket-queue__requester">'+esc(row.requester)+' · '+esc(label)+'</p><div class="ticket-queue__meta"><span class="ticket-priority ticket-priority--'+esc(row.priority||'normal')+'">Prioridade '+esc(row.priority==='high'?'alta':row.priority==='low'?'baixa':'normal')+'</span><span>'+esc(row.replyCount||0)+' mensagens</span></div><small class="ticket-queue__time">Atualizado '+esc(localDate(row.lastActivity?new Date(row.lastActivity).toISOString().slice(0,19).replace('T',' '):row.created||''))+'</small>'+action+'</article>'
  }).join('')
  const count=rows.length
  const queue='<aside class="ticket-queue" aria-label="Fila de chamados"><header class="ticket-queue__head"><div><p class="context">ATENDIMENTO</p><h3>Fila de chamados</h3></div><span class="ticket-queue__count" aria-label="'+count+' chamados">'+count+'</span></header><div class="ticket-queue__filters"><label class="ticket-search"><span class="visually-hidden">Buscar chamado</span>'+icon('search')+'<input type="search" data-ticket-search value="'+esc(state.queueSearch||'')+'" placeholder="Buscar assunto ou cliente" autocomplete="off"></label><label class="ticket-filter"><span class="visually-hidden">Filtrar chamados por status</span><select data-ticket-filter><option value="all" '+((state.queueFilter||'all')==='all'?'selected':'')+'>Todos os status</option>'+statuses.map(status=>'<option value="'+esc(status)+'" '+(state.queueFilter===status?'selected':'')+'>'+esc(statusLabels[status])+'</option>').join('')+'</select></label></div><div class="ticket-queue__list" role="list" aria-label="Chamados">'+(rowsMarkup||'<p class="ticket-queue__empty">Nenhum chamado na fila. A lista será atualizada automaticamente.</p>')+'<p class="ticket-queue__empty ticket-queue__filtered" hidden>Nenhum chamado corresponde a esta busca.</p></div><small class="ticket-queue__refresh">Atualização automática a cada 15 segundos</small></aside>'
  if(!selected)return '<div class="ticket-workspace">'+queue+'<section class="ticket-conversation ticket-conversation--empty"><div><span class="ticket-empty-icon">'+icon('chat')+'</span><h3>Escolha um chamado</h3><p>Assuma um chamado da fila para acessar a conversa, o histórico e as ações de atendimento.</p></div></section></div>'
  const own=Boolean(currentOperator&&selected.assignedTo!=null&&String(selected.assignedTo)===currentOperator)
  const canManage=own||elevated
  const finalized=['Resolvido','Encerrado'].includes(selected.status)
  const statusLabel=statusLabels[selected.status]||selected.status
  const replies=(selected.replies||[]).map(reply=>'<article class="ticket-message '+(reply.staff?'ticket-message--staff':'')+'"><div><strong>'+esc(reply.staff?reply.author||'Equipe Kyze':reply.author||'Cliente')+'</strong><time>'+esc(localDate(reply.created))+'</time></div><p>'+esc(reply.body)+'</p></article>').join('')||'<p class="ticket-history-empty">Ainda não há mensagens neste chamado.</p>'
  const notes=(selected.notes||[]).map(note=>'<article class="ticket-note"><strong>Nota interna · '+esc(note.author)+'</strong><p>'+esc(note.body)+'</p><time>'+esc(localDate(note.created))+'</time></article>').join('')
  const events=(selected.events||[]).map(item=>'<li><span>'+esc(item.note||item.action)+'</span><time>'+esc(localDate(item.created))+'</time></li>').join('')
  const customer='<section class="ticket-customer"><div class="ticket-avatar" aria-hidden="true">'+esc((selected.customer?.name||'?').trim().slice(0,1).toUpperCase())+'</div><div><strong>'+esc(selected.customer?.name||'Cliente')+'</strong><a href="mailto:'+esc(selected.customer?.email||'')+'">'+esc(selected.customer?.email||'')+'</a></div></section>'
  let actions=''
  if(!finalized&&canManage){
    if(own&&permissions.includes('moderation.tickets.reply'))actions+=form('team/tickets/reply',hidden('ticketId',selected.id)+area('Responder ao cliente','body',1,4000),'Enviar resposta '+icon('arrow'))
    if(own&&permissions.includes('moderation.tickets.reply'))actions+=form('team/tickets/note',hidden('ticketId',selected.id)+area('Adicionar nota interna','body',1,4000),'Salvar nota interna '+icon('arrow'))
    if(permissions.includes('moderation.tickets.claim'))actions+='<div class="ticket-actions">'+form('team/tickets/release',hidden('ticketId',selected.id)+input('Motivo para devolver à fila','reason','text','minlength="3" maxlength="300"'),'Devolver à fila '+icon('back'))+form('team/tickets/transfer',hidden('ticketId',selected.id)+'<label><span class="field-label">Transferir para</span><select name="targetUserId" required><option value="">Selecione um atendente</option>'+(extras.operators||[]).map(person=>'<option value="'+person.id+'">'+esc(person.name)+' · '+esc(roleLabels[person.role]||person.role)+'</option>').join('')+'</select></label>'+input('Motivo da transferência','reason','text','minlength="3" maxlength="300"'),'Transferir '+icon('arrow'))+'</div>'
    if(permissions.includes('moderation.tickets.close'))actions+='<div class="ticket-actions">'+form('team/tickets/resolve',hidden('ticketId',selected.id)+input('Resumo da solução','reason','text','minlength="3" maxlength="300"'),'Marcar como resolvido '+icon('arrow'))+form('team/tickets/close',hidden('ticketId',selected.id)+input('Motivo do fechamento','reason','text','minlength="3" maxlength="300"'),'Fechar chamado '+icon('arrow'))+'</div>'
  }else if(!finalized&&!selected.assignedTo&&permissions.includes('moderation.tickets.claim')){
    actions='<button type="button" class="button" data-team-claim="'+selected.id+'">Assumir chamado '+icon('arrow')+'</button>'
  }else if(!finalized&&selected.assignedTo&&!own){
    actions='<p class="ticket-readonly">A conversa está atribuída a '+esc(selected.assignee?.name||'outro atendente')+'. Você pode acompanhar o histórico, mas as ações ficam com quem assumiu.</p>'
  }else actions='<p class="ticket-finalized">Este chamado foi '+esc(statusLabel.toLocaleLowerCase('pt-BR'))+'.</p>'
  const history='<section class="ticket-history" aria-label="Conversa do chamado"><h3>Conversa</h3>'+replies+'</section>'
  const timeline=events?'<details class="ticket-events"><summary>Histórico de ações <span>'+events.split('<li>').length+'</span></summary><ol>'+events+'</ol></details>':''
  const conversation='<section class="ticket-conversation"><header class="ticket-conversation__head"><div><p class="context">CHAMADO #'+selected.id+'</p><h3>'+esc(selected.subject)+'</h3><div class="ticket-detail-badges"><span class="ticket-status ticket-status--'+(selected.status==='Aberto'?'open':selected.status==='Aguardando cliente'?'waiting':selected.status==='Resolvido'?'resolved':selected.status==='Encerrado'?'closed':'active')+'">'+esc(statusLabel)+'</span><span class="ticket-priority ticket-priority--'+esc(selected.priority||'normal')+'">Prioridade '+esc(selected.priority==='high'?'alta':selected.priority==='low'?'baixa':'normal')+'</span></div></div></header>'+customer+history+(notes?'<section class="ticket-internal-notes"><h3>Notas internas</h3>'+notes+'</section>':'')+timeline+'<section class="ticket-actions-panel"><h3>Ações do atendimento</h3>'+actions+'</section></section>'
  return '<div class="ticket-workspace">'+queue+conversation+'</div>'
}function renderDisputes(rows,permissions,helpers){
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
function dashboard(access,overview,queue,extras,helpers,state){
  const {back,icon,esc}=helpers
  const role=overview.role
  const permissions=overview.permissions||[]
  const counts=overview.counts||{users:0,professionals:0,pendingProfiles:0,publishedServices:0,pendingServices:0,openTickets:0,disputes:0}
  const views=[]
  const addView=(id,label,group,symbol,count=null)=>views.push({id,label,group,symbol,count})
  if(permissions.includes('admin.overview'))addView('overview','Visão geral','Painel','grid')
  if(permissions.includes('moderation.profiles.approve')||permissions.includes('moderation.profiles.suspend'))addView('profiles','Perfis profissionais','Moderação','support',queue.profiles?.length||0)
  if(permissions.includes('moderation.services.review'))addView('services','Anúncios','Moderação','bag',queue.services?.length||0)
  if(permissions.includes('moderation.tickets.read'))addView('tickets','Atendimento','Moderação','chat',queue.tickets?.length||0)
  if(permissions.includes('moderation.disputes.read'))addView('disputes','Pedidos em disputa','Moderação','support',queue.disputes?.length||0)
  if(permissions.includes('admin.categories.manage'))addView('categories','Categorias','Catálogo','grid',extras.categories?.length||0)
  if(permissions.includes('team.manage')||permissions.includes('team.invite.moderator'))addView('team','Acessos da equipe','Equipe','support',extras.members?.length||0)
  if(permissions.includes('team.audit.read'))addView('audit','Auditoria','Equipe','clock')
  const current=views.some(item=>item.id===state?.view)?state.view:(views[0]?.id||'overview')
  const page=(id,title,description,body)=>'<section class="team-view" id="team-view-'+id+'" data-team-section="'+id+'" aria-labelledby="team-title-'+id+'"'+(id===current?'':' hidden')+'><header class="team-view__head"><p class="context">KYZE / '+esc(views.find(item=>item.id===id)?.group||'Equipe')+'</p><h2 id="team-title-'+id+'" tabindex="-1">'+title+'</h2><p>'+description+'</p></header><div class="team-view__body">'+body+'</div></section>'
  const stats=[['Contas',counts.users,icon('support')],['Profissionais ativos',counts.professionals,icon('bag')],['Perfis pendentes',counts.pendingProfiles,icon('clock')],['Anúncios publicados',counts.publishedServices,icon('grid')],['Anúncios em análise',counts.pendingServices,icon('clock')],['Chamados abertos',counts.openTickets,icon('chat')],['Pedidos em disputa',counts.disputes,icon('support')]]
  const shortcuts=views.filter(item=>item.id!=='overview').slice(0,4).map(item=>'<button type="button" class="team-shortcut" data-team-view="'+item.id+'">'+icon(item.symbol)+'<span>'+item.label+'</span>'+icon('arrow')+'</button>').join('')
  const overviewBody='<div class="team-stat-grid">'+stats.map(([label,value,symbol])=>'<article class="team-stat-card"><span>'+symbol+label+'</span><strong>'+value+'</strong></article>').join('')+'</div><section class="team-shortcuts"><h3>Acesso rápido</h3><div>'+shortcuts+'</div></section>'
  const profileBody='<div class="team-list">'+renderProfiles(queue.profiles||[],permissions,helpers)+'</div>'
  const serviceBody='<div class="team-list">'+renderServices(queue.services||[],permissions,helpers)+'</div>'
  const ticketBody='<div class="team-list">'+renderTickets(queue.tickets||[],extras.ticket,access,permissions,extras,helpers,state)+'</div>'
  const disputeBody='<div class="team-list">'+renderDisputes(queue.disputes||[],permissions,helpers)+'</div>'
  const categoryBody='<div class="team-management">'+renderCategories(extras.categories||[],helpers)+'</div>'
  const teamBody='<div class="team-management">'+renderMembers(extras.members||[],extras.searchResults||[],extras.lastInvite||'',role,helpers)+'</div>'
  const auditBody='<div class="team-list">'+renderAudit(extras.audit||[],helpers)+'</div>'
  const pages=[
    permissions.includes('admin.overview')?page('overview','Visão geral','Resumo da operação e atalhos para as áreas do painel.',overviewBody):'',
    permissions.includes('moderation.profiles.approve')||permissions.includes('moderation.profiles.suspend')?page('profiles','Perfis profissionais','Revise cadastros e acompanhe os perfis que aguardam análise.',profileBody):'',
    permissions.includes('moderation.services.review')?page('services','Anúncios','Analise os anúncios enviados por profissionais.',serviceBody):'',
    permissions.includes('moderation.tickets.read')?page('tickets','Atendimento','Acompanhe chamados, assuma conversas e responda aos clientes.',ticketBody):'',
    permissions.includes('moderation.disputes.read')?page('disputes','Pedidos em disputa','Consulte pedidos encaminhados para mediação.',disputeBody):'',
    permissions.includes('admin.categories.manage')?page('categories','Categorias do catálogo','Organize as categorias disponíveis na área Explorar.',categoryBody):'',
    permissions.includes('team.manage')||permissions.includes('team.invite.moderator')?page('team','Acessos da equipe','Convide pessoas, consulte permissões e gerencie acessos ativos.',teamBody):'',
    permissions.includes('team.audit.read')?page('audit','Trilha de auditoria','Consulte as ações recentes realizadas pela equipe.',auditBody):''
  ].join('')
  const groups=[]
  views.forEach(item=>{
    let group=groups.find(entry=>entry.label===item.group)
    if(!group){group={label:item.group,items:[]};groups.push(group)}
    group.items.push(item)
  })
  const navigation=groups.map(group=>'<div class="team-nav-group"><p class="team-nav-group__label">'+group.label+'</p>'+group.items.map(item=>'<button type="button" class="team-nav__link'+(item.id===current?' is-active':'')+'" data-team-view="'+item.id+'" aria-controls="team-view-'+item.id+'"'+(item.id===current?' aria-current="page"':'')+'>'+icon(item.symbol)+'<span>'+item.label+'</span>'+(item.count===null?'':'<span class="team-nav__count">'+item.count+'</span>')+'</button>').join('')+'</div>').join('')
  const roleName=esc(roleLabels[role]||'Equipe Kyze')
  const logout=helpers.form('team/logout','','Sair da equipe '+icon('back'))
  return '<div class="team-admin"><aside class="team-sidebar" aria-label="Menu da equipe"><div class="team-sidebar__brand"><img src="/simbolo.png" alt=""><div><strong>Kyze</strong><span>PAINEL DA EQUIPE</span></div></div><nav class="team-nav" aria-label="Navegação do painel">'+navigation+'</nav><div class="team-sidebar__role"><span>Acesso atual</span><strong>'+roleName+'</strong></div></aside><div class="team-content"><header class="team-header"><div class="team-header__copy">'+back+'<p class="context">OPERAÇÃO KYZE</p><h1>Painel da equipe</h1></div><div class="team-header__actions"><span class="team-role">'+roleName+'</span>'+logout+'</div></header>'+pages+'</div></div>'
}

export async function renderTeamPage(access,params,api,state,helpers){
  if(!access?.staff?.authenticated)return renderInvitation(access||{},params,helpers)
  const overview=await api('team/overview')
  const permissions=overview.permissions||[]
  const [queue,categories,members,audit,operators,selectedTicket]=await Promise.all([
    permissions.includes('moderation.queue')?api('team/queue'):Promise.resolve({profiles:[],services:[],tickets:[],disputes:[]}),
    permissions.includes('admin.categories.manage')?api('team/categories').then(value=>value.categories):Promise.resolve([]),
    permissions.includes('team.manage')||permissions.includes('team.invite.moderator')?api('team/members').then(value=>value.members):Promise.resolve([]),
    permissions.includes('team.audit.read')?api('team/audit').then(value=>value.events):Promise.resolve([]),
    permissions.includes('moderation.tickets.claim')?api('team/operators').then(value=>value.operators):Promise.resolve([]),
    state.ticket?.id?api('team/ticket?id='+encodeURIComponent(state.ticket.id)).catch(()=>null):Promise.resolve(null)
  ])
  const extras={categories,members,audit,operators,searchResults:state.searchResults||[],lastInvite:state.lastInvite||'',ticket:selectedTicket||null,queueSearch:state.queueSearch||'',queueFilter:state.queueFilter||'all'}
  return dashboard(access,overview,queue,extras,helpers,state)
}