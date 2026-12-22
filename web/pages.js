const dates=n=>n?new Date(n).toLocaleString('pt-BR'):'Sem data definida'
const status={draft:'Minuta',review:'Em revisão',approved:'Aprovado',scheduled:'Agendado',published:'Publicado',replaced:'Substituído',archived:'Arquivado',paid:'Pago',pending:'Pendente',refunded:'Reembolsado',chargeback:'Em contestação'}
const help=[
  ['Sobre a Kyze','A Kyze reúne clientes e profissionais independentes para contratar serviços digitais. Você pode conhecer o trabalho de um profissional e conversar antes de decidir.'],
  ['Nossa proposta','Compare o que está incluído, quanto custa e em quanto tempo será entregue. Mantenha as decisões, arquivos e entregas junto do pedido.'],
  ['Como contratar','Pesquise pelo resultado desejado. Compare prazos, requisitos, portfólio e licenças. Escreva o briefing e envie a solicitação. Aguarde o aceite e pague pelo checkout do pedido quando disponível.'],
  ['Como vender','Crie sua conta e complete a área profissional. Informe especialidades e onde atende, prepare um rascunho e envie à análise. Configure o recebimento pela Stripe antes de aceitar pedidos.'],
  ['Como funciona a entrega?','Confira a linha do tempo em Pedidos. Verifique o material antes de aceitar. Se precisar de ajustes, descreva o que diverge do combinado.'],
  ['Posso cancelar?','Antes da cobrança, use a ação disponível no pedido. Se já pagou ou precisa exercer um direito, abra um chamado com o número do pedido. Em execução também é possível abrir disputa.'],
  ['Segurança e confiança','Ignore links de cobrança enviados por mensagem. Mantenha seu código de recuperação em local seguro. Para denunciar abuso, informe apenas o necessário e não encaminhe senhas.'],
  ['Transparência e contato','Consulte as políticas, a versão e a vigência na Central jurídica. Use Atendimento para acompanhar pedidos de ajuda e Privacidade para solicitar acesso ou exclusão de dados.']
]
export async function page(route,params,h){
  const {api,user,esc,back,form,hidden,optional,selectField:select,input,area,check,acceptance,buttonLink:link,geo,money,localDate,detailsList:details,legalLink,filesUI,routeLink}=h
  const box=(title,body)=>`<section class="surface stack"><h2>${esc(title)}</h2>${body}</section>`
  const fold=(title,body,open=false)=>`<details class="item" ${open?'open':''}><summary>${esc(title)}</summary>${body}</details>`
  const list=(rows,fn)=>rows.map(fn).join('')||'<p class="muted">Sem registros nesta seleção.</p>'
  const go=(changes={})=>esc(routeLink(route,{...Object.fromEntries(params),...changes}))
  const nav=(page,rows,size=25)=>`<nav class="actions-row">${page>1?'<a href="'+go({page:page-1})+'">← Anterior</a>':''}${rows.length>size?'<a href="'+go({page:page+1})+'">Próxima →</a>':''}</nav>`
  const browser=(fields,section,extra='')=>form('browse',hidden('route',route)+hidden('tab',section)+extra+fields,'Filtrar')
  const filter=(scope,filters,extra='')=>browser(optional('Pesquisar','q',params.get('q'))+select('Filtro','filter',filters,params.get('filter'),'Todos'),scope,extra)
  if(route==='sobre'||route==='ajuda')return `<article class="reading"><p class="context">KYZE / GUIA</p><h1>${route==='sobre'?'Sobre a Kyze':'Central de ajuda'}</h1>
    <nav class="actions-row">${link('#catalogo','Explorar serviços')}${link('#profissional','Vender na Kyze')}${link('#atendimento','Contato')}</nav>
    ${route==='sobre'?'<p>'+help[0][1]+'</p>'+help.slice(1,4).map(([k,v])=>'<h2>'+k+'</h2><p>'+v+'</p>').join('')+link('#ajuda','Perguntas frequentes'):
      '<h2>Perguntas frequentes</h2>'+help.slice(2).map(([k,v])=>fold(k,'<p>'+v+'</p>')).join('')+
      '<h2>Precisa de ajuda com um pedido?</h2><p>Abra o pedido para revisar o escopo e as mensagens. Para falar com a equipe, informe o número do pedido e descreva o ocorrido. Nunca envie senhas nem códigos de recuperação.</p>'+link('#pedidos','Consultar pedidos')}
    <nav class="actions-row">${link('#legal','Informações legais')}${link('#privacidade','Central de privacidade')}${link('#denuncia','Fazer denúncia')}</nav></article>`
  if(route==='legal'){
    const {rows,selected:d,identity}=await api('legal?'+params)
    const sections=d.body.split(/\n(?=[^\n]{1,72}\n)/).map(s=>s.split('\n'))
    const latest=rows.filter((r,i)=>rows.findIndex(x=>x.slug===r.slug)===i)
    const index=[...new Set(latest.map(r=>r.category))].map(c=>'<h3>'+esc(c)+'</h3>'+latest.filter(r=>r.category===c).map(r=>`<a class="policy-link" href="#legal?slug=${esc(r.slug)}" ${d.slug===r.slug?'aria-current="page"':''}>${esc(r.title)}</a>`).join('')).join('')
    return `<p class="context">KYZE / CENTRAL JURÍDICA</p><div class="legal-grid"><aside class="surface"><label>Pesquisar documentos<input type="search" data-filter=".policy-link"></label>${index}</aside>
      <article class="reading policy"><h1>${esc(d.title)}</h1>
      <p>${status[d.status]} · v${d.version} · ${esc(d.locale)}</p>
      <small>Atualização em ${dates(d.created)} · Vigência ${dates(d.effective)}</small>
      ${!d.published?'<p class="warning">Minuta para revisão jurídica. Ainda sem publicação definitiva.</p>':''}
      ${identity?'<p>'+identity.map(esc).join(' · ')+'</p>':''}
      <div class="no-print"><button data-print>Imprimir ou salvar em PDF</button>
      ${fold('Histórico de versões',rows.filter(r=>r.slug===d.slug).map(r=>`<p><a href="#legal?id=${r.id}">v${r.version} · ${status[r.status]}</a> · ${esc(r.summary)}</p>`).join(''))}
      <h2>Neste documento</h2>${sections.map(([t],i)=>`<a href="#legal?id=${d.id}&amp;section=${i+1}">${i+1}. ${esc(t)}</a>`).join('<br>')}</div>
      ${sections.map(([title,...lines],i)=>`<section><h2 data-clause id="clause-${i+1}">${i+1}. ${esc(title)}</h2>${lines.map(l=>'<p>'+esc(l)+'</p>').join('')}</section>`).join('')}
      <nav class="actions-row no-print">${link('#denuncia','Denúncias')}${link('#privacidade','Dados e aceites')}${link('#atendimento','Atendimento')}</nav></article></div>`
  }
  if(route==='avisos'){
    const {items,unread}=await api('notices?'+params)
    return back+'<h1>Notificações</h1>'+box(unread+' não lidas',(unread?form('notices',hidden('id',0),'Marcar todas como lidas'):'')+(items.length?items.map(n=>`<article class="notice-row"><a href="${esc(n.link)}">${esc(n.label)}</a> <small>${esc(localDate(n.created))} · ${n.seen?'Lida':'Nova'}</small>${n.seen?'':form('notices',hidden('id',n.id),'Marcar como lida')}</article>`).join(''):'<p>Suas próximas atualizações aparecerão aqui.</p>')+(items.length===40?link('#avisos?before='+items.at(-1).id,'Mais antigas'):''))
  }
  if(route==='denuncia')return back+'<h1>Registrar denúncia</h1>'+box('O que aconteceu?',form('cases',hidden('kind','denuncia')+select('Categoria','category',['Usuário','Profissional','Anúncio','Mensagem','Avaliação','Fraude','Propriedade intelectual','Serviço proibido','Abuso','Privacidade'],params.get('category'),null)+input('Conteúdo e identificador','entity','text','maxlength="120" value="'+esc(params.get('entity'))+'"')+input('Regra ou direito afetado','rule')+area('Descrição','description',8,3000)+optional('Evidências ou referência do pedido','evidence')+'<p>Informe apenas o necessário. Consulte as '+legalLink('comunidade','diretrizes')+' e a '+legalLink('autoral','política de propriedade intelectual')+'.</p>','Enviar denúncia'))
  if(route==='privacidade'){
    const {settings:v,proofs,pending,cases,history=[],sessions,methods}=await api('privacy')
    const social=methods?.local===false
    const confirmed=methods?.confirmation?.purpose==='privacy'&&methods.confirmation.confirmed
    const password=social?'<p>Identidade confirmada para uma operação.</p>':input('Senha atual','password','password','autocomplete="current-password"')
    const recheck=social?methods.linked.filter(p=>methods.providers.includes(p)).map(p=>link('/api/identity/'+p+'/start?purpose=privacy','Confirmar com '+(p==='google'?'Google':'Apple'))).join(''):''
    const preferences=form('preferences',input('Nome público','name','text','maxlength="60" value="'+esc(user.name)+'"')+geo(v)+select('Preferência por profissionais','preference',['nacional','internacional'],v.preference,'Sem preferência')+
      ['mensagens','atendimento','moderacao'].map((k,i)=>check('Avisos de '+['mensagens','atendimento','moderação'][i],k,v[k]!=='off')).join('')+
      '<h3>Armazenamento opcional</h3>'+check('Guardar pesquisas neste navegador','history',v.history==='on')+
      '<small>Você pode personalizar a opção acima. '+legalLink('cookies','Ver política de cookies')+'</small><div class="actions-row"><button class="secondary" type="button" data-privacy-choice="allow">Aceitar todos</button><button type="button" class="secondary" data-privacy-choice="reject">Rejeitar opcionais</button></div>','Salvar preferências')
    return back+'<h1>Privacidade e dados</h1><div class="workspace"><div class="stack">'+box('Dados e preferências','<p>'+esc(user.email)+'</p>'+preferences)+
      box('Seus direitos',social&&!confirmed?'<p>Confirme sua identidade para baixar os dados ou registrar uma solicitação de privacidade.</p>'+(recheck||link('#atendimento','Solicitar ajuda')):form('export',password,'Baixar meus dados em JSON')+form('cases',hidden('kind','privacidade')+select('Solicitação','category',['Acesso completo','Exportação','Correção','Anonimização','Eliminação','Exclusão da conta','Portabilidade','Oposição','Revisão','Revogar consentimento'],null,null)+area('O que você solicita?','description',8,3000)+password,'Registrar solicitação'))+'</div><div class="stack">'+
      box('Documentos e aceites',pending.map(p=>form('accept',hidden('context',p.context)+p.docs.map(d=>'<p>'+esc(d.summary)+' · '+dates(d.effective)+'</p>').join('')+acceptance(p.docs),'Confirmar leitura e aceite')).join('')+list(proofs,p=>`<p><a href="#legal?id=${p.document}">${esc(p.title)} · v${p.version}</a><br><small>${dates(p.accepted)} · ${esc(p.context)}</small></p>`))+
      box('Solicitações e medidas',link('#denuncia','Fazer denúncia')+list(cases,r=>fold('#'+r.id+' · '+r.category+' · '+r.status,details([['Registrada',dates(r.created)],['Prazo',r.due?dates(r.due):''],['Regra',r.rule],['Descrição',r.description]])+
        history.filter(log=>log.case_id===r.id).map(log=>'<p><strong>'+(log.mine?'Você':'Equipe Kyze')+'</strong> · '+dates(log.created)+'<br>'+esc(log.note)+'</p>').join('')+
        (r.status==='aguardando informações'?form('case-response',hidden('id',r.id)+area('Informações solicitadas','message',6,2000),'Enviar complemento'):'')+
        (r.kind==='medida'?form('cases',hidden('kind','recurso')+hidden('category','Revisão')+hidden('parent',r.id)+area('Motivo do recurso','description',8,3000)+optional('Evidência','evidence'),'Solicitar revisão'):''))))+
      box('Sessões',list(sessions,s=>'<p>'+esc(s.device||'Dispositivo anterior')+' · expira em '+dates(s.expires)+'</p>'+(s.current?'<strong>Sessão atual</strong>':form('session-revoke',hidden('key',s.key),'Encerrar sessão')))+link('#seguranca','Gerenciar senha'))+'</div></div>'
  }
  const tab=params.get('tab')||'legal'
  const tabs={legal:'Documentos',cases:'Solicitações',registry:'Contas',taxonomy:'Categorias',ledger:'Financeiro',audit:'Auditoria',evidence:'Mediação'}
  const {staff}=await api('team/access')
  const can=p=>staff?.authenticated&&staff.permissions?.includes(p)
  const allowed={legal:can('team.manage'),cases:can('team.manage'),ledger:can('team.manage'),registry:can('team.users.search'),taxonomy:can('admin.categories.manage'),audit:can('team.audit.read'),evidence:can('moderation.disputes.read')}
  const header=`<a class="back" href="#equipe">← Equipe</a><h1>Jurídico e governança</h1><nav class="actions-row">${Object.entries(tabs).filter(([k])=>k!=='evidence'&&allowed[k]).map(([k,v])=>link('#governanca?tab='+k,v,k===tab?'':'secondary')).join('')}</nav>`
  if(!Object.hasOwn(tabs,tab))throw Error('Área indisponível.')
  const res=await api('team/'+tab+'?'+params)
  const key=id=>hidden('id',id)
  if(tab==='legal'){
    const {documents,selected:d,previous,proofs,missing,page}=res
    const stages={draft:['review','Enviar à revisão'],review:['approve','Aprovar versão'],approved:['publish','Publicar ou agendar']}
    const step=stages[d.status]
    return header+'<div class="legal-grid"><aside class="surface"><label>Localizar versão<input data-filter=".policy-link"></label>'+documents.map(r=>`<a class="policy-link" href="#governanca?id=${r.id}" ${r.id===d.id?'aria-current="page"':''}>${esc(r.title)} · v${r.version} · ${status[r.status]} · ${r.accepted} aceites</a>`).join('')+'</aside><div class="stack">'+
      box(d.title+' · v'+d.version,details([['Situação',status[d.status]],['Resumo',d.summary],['Autor',d.author||'Minuta inicial'],['Aprovação',d.approver],['Vigência',dates(d.effective)]])+
      (missing.length?fold('Pendências de publicação','<p>'+missing.map(esc).join(' · ')+'</p>'):'')+
      (step?form('team/legal',key(d.id)+hidden('action',step[0])+(step[0]==='publish'?optional('Agendamento opcional','effective','','type="datetime-local"'):''),step[1]):'')+
      (d.version>1&&step?form('team/legal',key(d.id)+hidden('action','archive'),'Arquivar minuta'):'')+
      form('team/legal',key(d.id)+hidden('action','draft')+'<label>Nova versão<textarea data-document required rows="14" name="body" maxlength="22000">'+esc(d.body)+'</textarea></label>'+optional('Idioma','locale',d.locale)+optional('Jurisdição','country',d.country)+area('Resumo das alterações','summary',5,400)+check('Exigir novo aceite','renew'),'Criar nova versão')+
      fold('Prévia e comparação','<div class="compare"><p>'+esc(previous?.body||d.body)+'</p><p data-proof>'+esc(d.body)+'</p></div>'))+
      box('Relatório de aceites',filter('legal',[['pending','Pendentes']],key(d.id))+list(proofs.slice(0,25),a=>'<p>#'+a.id+' · '+esc(a.name)+' · '+(a.accepted?dates(a.accepted):'Pendente')+'</p>')+nav(page,proofs))+'</div></div>'
  }
  if(tab==='cases')return header+box('Privacidade, denúncias e recursos',filter(tab,['denuncia','privacidade','recurso','medida'])+list(res.cases.slice(0,25),r=>fold('#'+r.id+' · '+r.category+' · '+r.status,details([['Assunto',r.entity],['Regra',r.rule],['Solicitante',r.creator],['Responsável',r.owner],['Prazo',dates(r.due)],['Descrição',r.description],['Evidências',r.evidence],['Medida de origem',r.parent]])+res.logs.filter(l=>l.case_id===r.id).map(l=>'<p>'+dates(l.created)+' · '+esc(l.note)+'</p>').join('')+(r.kind==='medida'||r.status==='concluído'?'':form('team/cases',key(r.id)+hidden('version',r.version)+select('Situação','status',['em análise','aguardando informações','concluído'],r.status,null)+select('Prioridade','priority',['normal','alta','urgente'],r.priority,null)+area('Resposta ao solicitante','reason',6,400),'Assumir e registrar resposta'))))+nav(res.page,res.cases))
  if(tab==='registry')return header+box('Contas e medidas',filter(tab,[['restricted','Restritas'],['approved','Aprovadas'],['pending','Pendentes'],['suspended','Suspensas']])+list(res.users.slice(0,25),r=>fold('#'+r.id+' · '+r.name+(r.reason?' · Restrita':''),details([['Pedidos',r.orders],['Ações',r.actions],['Motivo',r.reason]])+link('#governanca?tab=audit&q='+r.id,'Ver histórico')+(allowed.legal?form('team/measures',key(r.id)+select('Medida','action',['advertência','correção','restringir','reativar','ocultar anúncio','restaurar anúncio','ocultar avaliação','restaurar avaliação'],null,null)+optional('ID do anúncio ou avaliação','entity')+select('Política','policy',['comunidade','proibidos','autoral','avaliacoes','fraude','moderacao'],null,null)+input('Cláusula','rule')+area('Justificativa','reason',8,400)+optional('Evidências','evidence')+optional('Término da restrição','until','','type="datetime-local"'),'Aplicar medida'):'')))+nav(res.page,res.users))
  if(tab==='taxonomy')return header+box('Organização do catálogo',filter(tab,[['active','Ativas'],['inactive','Inativas']])+list(res.rows.filter(r=>(!params.get('filter')||Boolean(r.active)===(params.get('filter')==='active'))&&r.name.toLocaleLowerCase('pt-BR').includes((params.get('q')||'').trim().toLocaleLowerCase('pt-BR'))),r=>'<div class="taxonomy-row">'+fold(r.name+' · '+(r.active?'Ativa':'Inativa')+' · '+r.linked+' publicados',form('team/taxonomy',hidden('name',r.name)+hidden('version',r.version)+optional('Slug','slug',r.slug)+optional('Ícone','icon',r.icon)+optional('Descrição','description',r.description)+select('Categoria principal','parent',res.rows.filter(t=>t.name!==r.name&&!t.parent).map(t=>t.name),r.parent,'Raiz')+optional('Ordem','position',r.position,'type="number" min="0"')+optional('Atributos separados por vírgula','attributes',r.attributes.join(', ')),'Salvar categoria'))+'</div>'))
  if(tab==='audit')return header+box('Histórico de ações',browser(optional('Operação, alvo ou autor','q',params.get('q')),tab)+list(res.events,r=>fold(r.action+' · '+r.actorName+' · '+localDate(r.created),details([['Recurso',r.resource],['Alvo',r.target],['Motivo',r.reason],['Resultado',r.result]])))+nav(res.page,res.events,99))
  if(tab==='evidence')return header+box('Pedido #'+res.order.id,details([['Escopo',res.order.scope],['Briefing',res.order.brief],['Valor',money(res.order.price)],['Pagamento',status[res.order.payment]]])+filesUI(res.files)+(res.owner&&res.order.payment==='paid'?fold('Solicitar reembolso à Stripe',form('team/refund',key(res.order.id)+input('Valor em centavos','amount','number','min="1" max="'+res.order.price+'"')+area('Motivo da decisão','reason',10,400),'Enviar solicitação de reembolso')):'')+list([...res.events,...res.payments,...res.messages],r=>'<p>'+esc(localDate(r.created))+' · '+esc(r.note||r.state||r.body)+'</p>'))
  if(tab==='ledger'){
    const t=res.totals
    let balance=''
    if(res.enabled&&params.has('saldo')){
      try{
        const b=await api('team/balance')
        balance=details([['Disponível em BRL',money(b.available)],['Pendente em BRL',money(b.pending)],['Consulta à Stripe',dates(b.at)]])
      }catch{balance='<p role="status">Saldo indisponível. Tente consultar novamente.</p>'}
    }
    if(res.enabled)balance+=link('#governanca?'+new URLSearchParams({...Object.fromEntries(params),saldo:String(Date.now())}),'Consultar saldo da plataforma na Stripe')
    return header+box('Stripe · '+(res.enabled?'Configurada':'Configuração pendente'),balance+browser(optional('Início','from',params.get('from'),'type="date"')+optional('Fim','to',params.get('to'),'type="date"')+select('Pagamento','filter',Object.entries(status).filter(([k])=>['paid','refunded','chargeback','pending'].includes(k)),params.get('filter'),'Todos'),tab)+
      '<div class="metric-row">'+[['Bruto',t.gross],['Aguardando',t.pending],['Repassado',t.sent],['Reembolsos registrados',t.refunded],['Comissões conciliadas',t.revenue]].map(([l,v])=>'<div><small>'+l+'</small><strong>'+money(v||0)+'</strong></div>').join('')+'</div>'+
      list(res.rows.slice(0,25),r=>fold('#'+r.id+' · '+money(r.price)+' · '+status[r.payment],details([['Serviço',r.title],['Data',localDate(r.created)],['Parcela da plataforma sobre o líquido',r.share?(100-r.share/100).toFixed(2)+'%':''],['Tributos',r.tax!=null?money(r.tax):'A conciliar'],['Repasse',r.sent?money(r.transfer):'Sem confirmação'],['Processamento',r.fee!=null?money(r.fee):'A conciliar'],['Comissão',r.commission!=null?money(r.commission):'A conciliar'],['Reembolso confirmado',r.refunded?money(r.refunded):''],['Solicitação de reembolso',r.refund],['Retenção',r.hold]])))+nav(res.page,res.rows))
  }
}
