const main = document.querySelector('#main')
const notice = document.querySelector('#notice')
const theme = document.querySelector('#theme')
theme.value = document.documentElement.dataset.theme || 'auto'
theme.onchange = () => {
  document.documentElement.dataset.theme = theme.value
  try { localStorage.setItem('kyze-theme', theme.value) } catch {}
}
document.querySelector('.skip').onclick = event => { event.preventDefault(); main.focus() }

const escapeMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => escapeMap[char])
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const money = cents => currency.format(cents / 100)
const dates = new Intl.DateTimeFormat('pt-BR', {dateStyle:'short', timeStyle:'short'})
const localDate = value => dates.format(new Date(value.replace(' ', 'T') + 'Z'))
const shapes = {
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',
  diagonal:'<path d="M6 18 18 6M6 6h12v12"/>',
  back:'<path d="M19 12H5m6-6-6 6 6 6"/>',
  code:'<path d="m7 7-5 5 5 5m10-10 5 5-5 5m-3-14-4 18"/>',
  design:'<path d="m3 21 3-11 9-7 6 6-7 9-11 3Zm0 0 7-7"/><circle cx="12" cy="12" r="2"/>',
  film:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 8h18M7 4l3 4m3-4 3 4m-6 3 5 3-5 3z"/>',
  sound:'<path d="M3 10v4m4-8v12m5-16v20m5-16v12m4-8v4"/>',
  cube:'<path d="m12 2 9 5v10l-9 5-9-5V7l9-5Zm0 10 9-5m-9 15V12L3 7"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  bag:'<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12c5 3 13 3 18 0"/>',
  chat:'<path d="M21 11a8 8 0 0 1-8 8H8l-5 3 1-6a8 8 0 0 1-1-5 8 8 0 0 1 8-8h2a8 8 0 0 1 8 8Z"/><path d="M8 10h8m-8 4h5"/>',
  heart:'<path d="M20 5c-3-3-7-1-8 1-1-2-5-4-8-1-5 5 2 10 8 15 6-5 13-10 8-15Z"/>',
  support:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="m6 6 3 3m6 6 3 3m0-12-3 3m-6 6-3 3"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>'
}
const icon = name => '<svg class="icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+shapes[name]+'</svg>'
const featured = [
  ['Desenvolvimento de sites','Sites','code'], ['Design gráfico','Design gráfico','design'],
  ['Edição de vídeos','Edição de vídeo','film'], ['Modelagem 3D','Modelagem 3D','cube'],
  ['Produção musical','Produção musical','sound']
]
const profileStatus = {pending:'Aguardando verificação',approved:'Aprovado',suspended:'Suspenso'}
const serviceStatus = {draft:'Rascunho',published:'Publicado',archived:'Arquivado'}
let categories = [], user, panel, version = 0, noticeTimer
function announce(message) {
  clearTimeout(noticeTimer)
  notice.textContent = message
  noticeTimer = setTimeout(() => { notice.textContent = '' }, 7000)
}
async function api(path, body) {
  let response, result
  try {
    response = await fetch('/api/'+path, body ? {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
    } : {})
    result = await response.json()
  } catch {
    throw Error('Não foi possível carregar os dados da Kyze. Tente novamente em instantes.')
  }
  if (!response.ok || !result || typeof result !== 'object') {
    throw Error(result?.error || 'Não foi possível carregar os dados.')
  }
  return result
}
async function loadCatalog(params) {
  try {
    const data = await api('catalog?'+params)
    if (!Array.isArray(data.services) || !Array.isArray(data.categories)) {
      throw Error('Não foi possível ler os serviços da Kyze. Tente novamente em instantes.')
    }
    return data
  } catch (error) {
    return {error:error.message}
  }
}
function routeLink(route, params = {}) {
  const query = new URLSearchParams(Object.entries(params).filter(([,value]) => value !== '' && value != null))
  return '#'+route+(query.size ? '?'+query : '')
}
const options = (selected, entries=categories) => entries.map(c => '<option '+(selected===c?'selected':'')+'>'+esc(c)+'</option>').join('')
const input = (label,name,type='text',extra='') => '<label>'+label+'<input required name="'+name+'" type="'+type+'" '+extra+'></label>'
const area = (label,name,min,max,value='') => '<label>'+label+'<textarea required name="'+name+'" minlength="'+min+'" maxlength="'+max+'">'+esc(value)+'</textarea></label>'
const form = (action,fields,button) => '<form class="fields" data-action="'+action+'">'+fields+'<button>'+button+icon('arrow')+'</button></form>'
const section = (title,action='') => '<div class="section-head"><h2>'+title+'</h2>'+action+'</div>'
const empty = (symbol,title,body='',link='') => '<div class="empty"><span class="empty-icon">'+icon(symbol)+'</span><div><h3>'+title+'</h3>'+(body?'<p>'+body+'</p>':'')+'</div>'+link+'</div>'
const back = '<a class="back" href="#painel">'+icon('back')+'Minha conta</a>'
const buttonLink = (href,label,kind='secondary') => '<a class="button '+kind+'" href="'+esc(href)+'">'+label+'</a>'
const note = value => '<p class="muted">'+value+'</p>'
function hidden(name,value){
  return '<input type="hidden" name="'+name+'" value="'+esc(value)+'">'
}
function servicePage({service:s,reviews}){
  const owned=panel?.services.some(item=>item.id===s.id)
  const details='<section class="surface">'+section('Sobre o serviço')+'<p class="body-copy">'+esc(s.description)+'</p><p class="byline">'+esc(s.name)+' · '+esc(s.category)+'</p></section>'
  let action=buttonLink('#entrar','Entrar para contratar')
  if(owned)action=buttonLink('#profissional','Gerenciar anúncio')
  else if(user)action=form('orders',hidden('id',s.id)+hidden('price',s.price)+hidden('days',s.days)+hidden('scope',s.description)+hidden('title',s.title)+area('O que você precisa?', 'brief',10,4000),'Solicitar contratação')
  return '<a class="back" href="#catalogo">'+icon('back')+'Catálogo</a><h1>'+esc(s.title)+'</h1><div class="workspace">'+details+'<section class="surface">'+section(money(s.price))+'<p>Prazo de entrega: '+s.days+' dia(s) após a confirmação do pagamento.</p>'+action+'</section></div>'+section('Avaliações')+(reviews.length?reviews.map(r=>'<article class="surface"><strong>'+r.stars+' / 5</strong><p>'+esc(r.body)+'</p></article>').join(''):note('Ainda não há avaliações publicadas.'))
}
function recoveryPage(){
  return '<div class="auth-layout"><section class="auth-form"><h1>Recuperar conta</h1>'+form('auth/recover',input('E-mail','email','email','autocomplete="email"')+input('Código de recuperação','code','text','autocomplete="off"')+input('Nova senha','password','password','minlength="12" maxlength="128" autocomplete="new-password"'),'Recuperar acesso')+'</section><div class="auth-art" aria-hidden="true"></div></div>'
}
function securityPage(){
  return back+'<h1>Segurança</h1><section class="surface">'+section('Código de recuperação')+note('Guarde o código fora da Kyze. Ele permite definir uma nova senha e perde a validade após o uso ou a emissão de outro código.')+form('recovery-code',input('Senha atual','password','password','autocomplete="current-password"'),'Gerar código')+'<output class="body-copy" id="recovery-output" hidden></output></section>'
}
const orderStatus={requested:'Aguardando profissional',awaiting_payment:'Aguardando pagamento',in_progress:'Em execução',revision_requested:'Revisão solicitada',delivered:'Entrega em análise',disputed:'Em mediação',completed:'Concluído',cancelled:'Cancelado'}
function orderPage({orders,events,paymentsEnabled,sellerShare}){
  const articles=orders.map(r=>{
    const buyer=r.buyer===user.id
    const key=hidden('id',r.id)
    const change=(action,label,description)=>form('order-action',key+hidden('action',action)+(description?area(description,'note',1,4000):hidden('note',label)),label)
    const controls=[]
    if(!buyer && (r.share||sellerShare))controls.push(note('Sua parcela é de '+((r.share||sellerShare)/100).toLocaleString('pt-BR')+'% do valor líquido após as tarifas do Asaas.'))
    if(r.status==='requested'&&!buyer && paymentsEnabled)controls.push(form('order-action',key+hidden('action','accept')+hidden('note','Condições comerciais aceitas')+hidden('share',sellerShare),'Aceitar solicitação'))
    if(r.status==='requested'&&!buyer && !paymentsEnabled)controls.push(note('Aceite disponível após a configuração do Asaas.'))
    if(['requested','awaiting_payment'].includes(r.status)&&!r.has_checkout)controls.push(change('cancel','Cancelar solicitação','Motivo do cancelamento'))
    if(r.status==='awaiting_payment'&&buyer)controls.push(paymentsEnabled?form('checkout',key,'Pagar pelo Asaas'):note('O checkout aguarda a configuração do Asaas pela Kyze.'))
    if(r.has_checkout)controls.push(form('payment-refresh',key,'Atualizar pagamento'))
    if(r.payment==='paid'){
      if(!buyer&&['revision_requested','in_progress'].includes(r.status))controls.push(change('deliver','Registrar entrega','Entrega e orientações de acesso'))
      if(buyer&&r.status==='delivered')controls.push(change('complete','Aceitar entrega'),change('revise','Solicitar revisão','O que deve ser ajustado?'))
      if(['revision_requested','in_progress','delivered'].includes(r.status))controls.push(change('dispute','Abrir disputa','Descreva o problema'))
      if(buyer&&r.status==='completed'&&!r.stars)controls.push(form('rate',key+'<label>Nota<select name="stars">'+[5,4,3,2,1].map(i=>'<option>'+i+'</option>').join('')+'</select></label>'+area('Avaliação','body',3,2000),'Avaliar serviço'))
    }
    const history=events.filter(e=>e.request===r.id).map(e=>'<article class="bubble"><strong>'+esc(orderStatus[e.status]||e.status)+'</strong><p>'+esc(e.note)+'</p><small>'+esc(localDate(e.created))+'</small></article>').join('')
    return '<details class="surface item"><summary>#'+r.id+' · '+esc(r.title)+' <small>'+esc(orderStatus[r.status])+'</small></summary><p>'+esc(buyer?r.seller_name:r.buyer_name)+' · '+money(r.price)+' · '+r.days+' dia(s)</p>'+section('Escopo contratado')+'<p class="body-copy">'+esc(r.scope)+'</p>'+section('Briefing')+'<p class="body-copy">'+esc(r.brief)+'</p>'+history+controls.join('')+'</details>'
  })
  return back+'<h1>Pedidos</h1>'+(articles.join('')||empty('bag','Você ainda não tem pedidos.','Solicite um serviço pelo catálogo.',buttonLink('#catalogo','Explorar serviços')))
}
function cards(services) {
  return '<div class="service-grid">'+services.map(s => {
    const saved = panel?.favorites.some(f=>f.id===s.id)
    const favorite = user && panel ? '<button class="icon-button" aria-label="'+(saved?'Remover dos favoritos':'Salvar nos favoritos')+'" aria-pressed="'+saved+'" data-favorite="'+s.id+'" data-saved="'+!saved+'">'+icon('heart')+'</button>' : ''
    return '<article class="service-card"><div class="card-top"><span class="pill">'+esc(s.category)+'</span>'+favorite+'</div><h3><a href="#servico?id='+s.id+'">'+esc(s.title)+'</a></h3><p class="body-copy">'+esc(s.description)+'</p><p class="byline">'+esc(s.name)+'</p><div class="price-row"><strong>'+money(s.price)+'</strong><span>'+icon('clock')+s.days+' '+(s.days===1?'dia':'dias')+'</span></div>'+buttonLink('#servico?id='+s.id,'Ver serviço')+(user?'<button class="secondary" data-chat="'+s.id+'">'+icon('chat')+'Conversar</button>':buttonLink('#entrar','Entre para salvar'))+'</article>'
  }).join('')+'</div>'
}
function catalog(cat,params) {
  const entries = cat.categories || (categories.length ? categories : featured.map(([value])=>value))
  const q=params.get('q')||'', category=params.get('category')||''
  const url = updates => esc(routeLink('catalogo',{q,category,...updates}))
  const categoryTile = ([value,label,symbol]) => '<a class="category-tile" href="'+url({category:value})+'" '+(category===value?'aria-current="true"':'')+'>'+icon(symbol)+'<span>'+esc(label)+'</span>'+icon('diagonal')+'</a>'
  const finder = '<form class="finder" data-action="search"><label class="query">'+icon('search')+'<input name="q" aria-label="Buscar serviço ou profissional" type="search" maxlength="120" value="'+esc(q)+'" placeholder="Qual serviço você procura?"></label><label class="category-select"><select aria-label="Categoria" name="category"><option value="">Todas as categorias</option>'+options(category,entries)+'</select></label><button>Buscar '+icon('arrow')+'</button></form>'
  const filtered=Boolean(q||category)
  const resultTitle = filtered?'Resultados da busca':'Serviços disponíveis'
  return '<section class="hero"><div class="hero-content"><h1>Encontre quem<br><em>faz acontecer.</em></h1><p>Encontre profissionais de design, tecnologia e criação para o seu projeto.</p></div></section>'+finder+
    '<section class="categories">'+section('Explore por categoria','<button class="text-button" data-categories aria-expanded="false" aria-controls="all-categories">Ver todas '+icon('arrow')+'</button>')+
    '<div class="category-grid">'+featured.filter(([value])=>entries.includes(value)).map(categoryTile).join('')+'</div><div id="all-categories" class="all-categories" hidden>'+entries.map(c=>'<a href="'+url({category:c})+'">'+esc(c)+'</a>').join('')+'</div></section>'+
    '<section class="listings">'+section(resultTitle,filtered?'<a class="text-button" href="#catalogo">Limpar filtros ×</a>':'')+
    (filtered?'<div class="chips">'+[q,category].filter(Boolean).map(v=>'<span class="pill">'+esc(v)+'</span>').join('')+'</div>':'')+
    (cat.error?empty('support','Não foi possível carregar os serviços.',esc(cat.error),'<button data-refresh>Tentar novamente</button>'):cat.services.length?cards(cat.services):filtered?empty('search','Nenhum serviço encontrado','Tente outro termo ou escolha uma categoria diferente.'):empty('bag','O catálogo aguarda os primeiros serviços.','Ofereça seu trabalho na Kyze e prepare seu primeiro anúncio.',buttonLink('#profissional','Oferecer um serviço '+icon('diagonal'))))+
    '<nav class="pagination" aria-label="Páginas de serviços">'+(cat.page>1?buttonLink(routeLink('catalogo',{q,category,page:cat.page-1}),'Anterior'):'')+(cat.more?buttonLink(routeLink('catalogo',{q,category,page:cat.page+1}),'Próxima página'):'')+'</nav></section>'
}
function auth(register, target) {
  const next = {next:target}
  const email = input('E-mail','email','email','autocomplete="email" placeholder="voce@exemplo.com"')
  const fields = register ? input('Nome público','name','text','autocomplete="nickname" minlength="2" maxlength="60"')+email+input('Senha','password','password','autocomplete="new-password" minlength="12" maxlength="128" aria-describedby="password-help"')+'<small id="password-help">Use pelo menos 12 caracteres.</small>' : email+input('Senha','password','password','autocomplete="current-password"')
  return '<div class="auth-layout"><section class="auth-form"><a class="back" href="#catalogo">'+icon('back')+'Explorar serviços</a><h1>'+(register?'Criar conta':'Entrar na Kyze')+'</h1>'+form(register?'auth/register':'auth/login',fields,register?'Criar minha conta':'Entrar')+'<p>'+(register?'Já tem uma conta?':'Sua primeira vez aqui?')+' <a href="'+esc(routeLink(register?'entrar':'cadastro',next))+'">'+(register?'Entrar':'Criar conta')+'</a></p><p><a href="#recuperar">Recuperar acesso</a></p></section><div class="auth-art" aria-hidden="true"></div></div>'
}
function editor(s={}) {
  return form('services',(s.id?'<input type="hidden" name="id" value="'+s.id+'">':'')+
    input('Título','title','text','minlength="5" maxlength="100" value="'+esc(s.title)+'"')+
    area('Descrição','description',20,4000,s.description)+'<label>Categoria<select name="category">'+options(s.category)+'</select></label><div class="two-fields">'+
    input('Preço (R$)','price','number','step=".01" min=".01" max="1000000" value="'+(s.price?s.price/100:'')+'"')+
    input('Prazo (dias)','days','number','min="1" max="365" value="'+esc(s.days)+'"')+'</div>','Salvar rascunho')
}
function dashboard() {
  const destinations = [
    ['profissional','bag','Área profissional',panel.profile?profileStatus[panel.profile.status]:'Perfil e anúncios'],
    ['mensagens','chat','Mensagens','Conversas sobre serviços'],
    ['pedidos','bag','Pedidos','Contratações e entregas'],
    ['seguranca','support','Segurança','Recuperação de conta'],
    ['atendimento','support','Atendimento','Acompanhar chamados']
  ]
  return '<div class="page-head"><div><p class="context">Minha conta</p><h1>'+esc(user.name)+'</h1></div><button class="secondary" data-logout>Sair</button></div><div class="dashboard-grid">'+destinations.map(([route,symbol,label,desc])=>'<a class="destination" href="#'+route+'">'+icon(symbol)+'<h2>'+label+'</h2><p>'+esc(desc)+'</p>'+icon('diagonal')+'</a>').join('')+'</div>'+section('Favoritos')+(panel.favorites.length?cards(panel.favorites):empty('heart','Seus serviços favoritos ficam aqui.','Use o coração no catálogo para guardar um serviço.',buttonLink('#catalogo','Explorar serviços '+icon('arrow'))))
}
function professional() {
  const p=panel.profile
  return back+'<h1>Área profissional</h1><div class="workspace"><section class="surface">'+section('Perfil profissional',p?'<span class="pill">'+esc(profileStatus[p.status])+'</span>':'')+form('professional',area('Apresentação profissional','bio',20,2000,p?.bio),p?'Salvar apresentação':'Solicitar perfil')+'</section><section class="surface">'+section('Seus anúncios')+(p?note('Os rascunhos ficam privados até a verificação do perfil e a análise do anúncio.')+panel.services.map(s=>'<details class="item"><summary><span>'+esc(s.title)+'</span><small>'+esc(serviceStatus[s.status])+' · '+money(s.price)+'</small></summary>'+(s.submitted?note('Anúncio enviado para análise.'):s.status==='draft'?editor(s)+form('submit-service',hidden('id',s.id),'Enviar para publicação'):'<p>'+esc(s.description)+'</p>')+'</details>').join('')+'<details class="item new-draft" '+(!panel.services.length?'open':'')+'><summary>Novo rascunho</summary>'+editor()+'</details>':empty('bag','Prepare seu perfil','Envie sua apresentação para começar a criar rascunhos.'))+'</section></div>'
}
function support() {
  return back+'<h1>Atendimento</h1><div class="workspace"><section class="surface">'+section('Abrir chamado')+form('tickets',input('Assunto','subject','text','minlength="4" maxlength="120"')+area('Mensagem','body',5,4000),'Enviar chamado')+'</section><section class="surface">'+section('Seus chamados')+(panel.tickets.map(t=>'<details class="item"><summary><span>#'+t.id+' · '+esc(t.subject)+'</span><small>'+esc(t.status)+'</small></summary>'+panel.replies.filter(r=>r.ticket_id===t.id).map(r=>'<div class="bubble"><strong>'+(r.staff?'Equipe Kyze':'Você')+'</strong><p>'+esc(r.body)+'</p><small>'+esc(localDate(r.created))+'</small></div>').join('')+(t.status==='Encerrado'?'':form('reply','<input type="hidden" name="id" value="'+t.id+'">'+area('Complementar chamado','body',1,4000),'Enviar complemento'))+'</details>').join('')||empty('support','Nenhum chamado aberto','Se precisar de ajuda, envie uma mensagem pelo formulário.'))+'</section></div>'
}
function inbox(threads,active,history) {
  const links=threads.map(t=>'<a class="thread" '+(t.id===active?.id?'aria-current="true"':'')+' href="#mensagens?thread='+t.id+'"><strong>'+esc(t.title)+'</strong><small>'+esc(t.participant)+'</small></a>').join('')
  const conversation=active?section(esc(active.title),'<button class="text-button" data-refresh>Atualizar</button>')+note(esc(active.participant))+(history.more?buttonLink(routeLink('mensagens',{thread:active.id,before:history.messages[0].id}),'Mensagens anteriores'):'')+history.messages.map(m=>'<div class="bubble"><strong>'+esc(m.name)+'</strong><p>'+esc(m.body)+'</p><small>'+esc(localDate(m.created))+'</small></div>').join('')+form('messages','<input type="hidden" name="thread" value="'+active.id+'">'+area('Sua mensagem','body',1,4000),'Enviar mensagem'):empty('chat','Selecione uma conversa')
  return back+'<h1>Mensagens</h1>'+(threads.length?'<div class="inbox"><aside class="surface">'+section('Conversas')+links+'</aside><section class="surface">'+conversation+'</section></div>':empty('chat','Você ainda não tem conversas.','Abra um serviço no catálogo para falar com o profissional.',buttonLink('#catalogo','Explorar serviços '+icon('arrow'))))
}
const privateRoutes = ['painel','profissional','atendimento','mensagens','pedidos','seguranca']
const titles = {pedidos:'Pedidos',servico:'Serviço',seguranca:'Segurança',recuperar:'Recuperar conta',catalogo:'Explorar',entrar:'Entrar',cadastro:'Criar conta',painel:'Minha conta',profissional:'Área profissional',atendimento:'Atendimento',mensagens:'Mensagens'}
function locationState(){
  const [route,query=''] = location.hash.slice(1).split('?')
  return {route:Object.hasOwn(titles,route)?route:'catalogo', params:new URLSearchParams(query)}
}
function destination(route,params) {
  if(privateRoutes.includes(route))return route
  return privateRoutes.includes(params.get('next'))?params.get('next'):'painel'
}
async function render() {
  const current=++version
  const {route,params}=locationState()
  main.setAttribute('aria-busy','true')
  try {
    const publicCatalog = route === 'catalogo'
    const session = api('me')
    const [me,cat] = await Promise.all([
      publicCatalog ? session.catch(()=>({user:null})) : session,
      publicCatalog ? loadCatalog(params)
        : route==='profissional' && !categories.length ? api('catalog') : null
    ])
    let account=null
    if(me.user){
      if(publicCatalog) account=await api('panel').catch(()=>null)
      else account=await api('panel')
    }
    if(current!==version)return
    user=me.user; panel=account
    if(cat?.categories)categories=cat.categories
    document.querySelector('#account').textContent=user?'Minha conta':'Entrar'
    document.querySelectorAll('[data-nav]').forEach(a=>{
      if(a.dataset.nav===route)a.setAttribute('aria-current','page')
      else a.removeAttribute('aria-current')
    })
    let content
    if(route==='catalogo') content=catalog(cat,params)
    else if(route==='servico'){
      const details=await api('service?id='+encodeURIComponent(params.get('id')||''))
      if(current!==version)return
      content=servicePage(details)
    }else if(route==='recuperar')content=recoveryPage()
    else if(!user) content=auth(route==='cadastro',destination(route,params))
    else if(route==='seguranca') content=securityPage()
    else if(route==='pedidos'){
      const orders=await api('orders')
      if(current!==version)return
      content=orderPage(orders)
    }
    else if(route==='profissional') content=professional()
    else if(route==='atendimento') content=support()
    else if(route==='mensagens'){
      const threads=await api('conversations')
      const active=threads.find(t=>t.id===Number(params.get('thread')))
      const history=active?await api('messages?'+new URLSearchParams({thread:active.id,before:params.get('before')||Number.MAX_SAFE_INTEGER})):null
      if(current!==version)return
      content=inbox(threads,active,history)
    }else content=dashboard()
    document.title=(route!=='catalogo'&&!user&&route!=='cadastro'?'Entrar':titles[route])+' · Kyze'
    main.dataset.view=route
    main.innerHTML=content
  }catch(error){
    if(current===version)main.innerHTML=empty('support','Não foi possível abrir esta página.',esc(error.message),'<button data-refresh>Tentar novamente</button>')
  }finally{if(current===version)main.removeAttribute('aria-busy')}
}
main.addEventListener('submit',async event=>{
  event.preventDefault()
  const formEl=event.target, action=formEl.dataset.action
  const data=Object.fromEntries(new FormData(formEl))
  if(action==='search'){location.hash=routeLink('catalogo',{q:data.q.trim(),category:data.category});return}
  const button=formEl.querySelector('button')
  button.disabled=true
  try{
    if(data.id)data.id=Number(data.id)
    if(data.thread)data.thread=Number(data.thread)
    if(action==='services'){data.price=Math.round(Number(data.price)*100);data.days=Number(data.days)}
    if(action==='orders'){data.price=Number(data.price);data.days=Number(data.days)}
    if(action==='rate')data.stars=Number(data.stars)
    const result=await api(action,data)
    if(action==='recovery-code'){
      const output=document.querySelector('#recovery-output')
      output.hidden=false
      output.textContent=result.code
      formEl.reset()
      return
    }
    if(action==='checkout'){location.assign(result.url);return}
    if(action==='orders'){location.hash='pedidos';announce('Solicitação enviada ao profissional.');return}
    const {route,params}=locationState()
    const next=action.startsWith('auth/')?'#'+destination(route,params):action==='messages'?routeLink('mensagens',{thread:data.thread}):location.hash
    if(next!==location.hash)location.hash=next
    else await render()
    announce(({'messages':'Mensagem enviada.','tickets':'Chamado aberto.','reply':'Complemento enviado.','services':'Rascunho salvo.','auth/login':'Sessão iniciada.','auth/register':'Conta criada.','submit-service':'Enviado para publicação.','order-action':'Pedido atualizado.','rate':'Avaliação publicada.','auth/recover':'Acesso recuperado.','payment-refresh':'Situação atualizada.'})[action]||'Perfil salvo.')
  }catch(error){announce(error.message)}finally{button.disabled=false}
})
main.addEventListener('click',async event=>{
  const button=event.target.closest('button')
  if(!button)return
  try{
    if(button.hasAttribute('data-categories')){
      const all=document.querySelector('#all-categories')
      all.hidden=!all.hidden
      button.setAttribute('aria-expanded',String(!all.hidden))
      button.innerHTML=(all.hidden?'Ver todas ':'Recolher ')+icon('arrow')
    }else if(button.hasAttribute('data-refresh'))await render()
    else if(button.dataset.chat){const thread=await api('conversations',{service:Number(button.dataset.chat)});location.hash=routeLink('mensagens',{thread:thread.id})}
    else if(button.hasAttribute('data-logout')){await api('logout',{});location.hash='catalogo';announce('Sessão encerrada.')}
    else if(button.dataset.favorite){await api('favorites',{id:Number(button.dataset.favorite),saved:button.dataset.saved==='true'});await render();announce('Favoritos atualizados.')}
  }catch(error){announce(error.message)}
})
window.addEventListener('hashchange',async()=>{
  await render()
  main.focus({preventScroll:true})
  const {route,params}=locationState()
  if(route==='catalogo'&&params.size)document.querySelector('.listings')?.scrollIntoView()
  else window.scrollTo(0,0)
})
render()

