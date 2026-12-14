import {enhanceServiceImageEditor,saveServiceImages} from './service-images.js'

const main = document.querySelector('#main')
const notice = document.querySelector('#notice')
const themeButton = document.querySelector('#theme-toggle')
const themeMedia = window.matchMedia?.('(prefers-color-scheme: dark)') || {matches:false,addEventListener(){}}
const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
let cleanupControls = () => {}
let cleanupImages = () => {}
let teamPollTimer
const appliedTheme = () => {
  const preference = document.documentElement.dataset.theme
  return preference === 'system' ? (themeMedia.matches ? 'dark' : 'light') : preference
}
function updateThemeButton() {
  const dark = appliedTheme() === 'dark'
  if (themeButton?.setAttribute) {
    themeButton.setAttribute('aria-label', dark ? 'Mudar para tema claro' : 'Mudar para tema escuro')
    themeButton.setAttribute('aria-pressed', String(dark))
    themeButton.title = dark ? 'Mudar para tema claro' : 'Mudar para tema escuro'
  }
  document.querySelector('meta[name="theme-color"]').content = dark ? '#0e0c24' : '#f6f6fc'
}
themeButton?.addEventListener('click', () => {
  const next = appliedTheme() === 'dark' ? 'light' : 'dark'
  const apply = () => {
    document.documentElement.dataset.theme = next
    try { localStorage.setItem('kyze-theme', next) } catch {}
    updateThemeButton()
  }
  if (document.startViewTransition && !prefersReducedMotion()) {
    const rect = themeButton.getBoundingClientRect()
    document.documentElement.style.setProperty('--theme-x', (rect.left + rect.width / 2) + 'px')
    document.documentElement.style.setProperty('--theme-y', (rect.top + rect.height / 2) + 'px')
    try { document.startViewTransition(apply) } catch { apply() }
  } else {
    document.documentElement.classList.add('theme-transition')
    apply()
    setTimeout(() => document.documentElement.classList.remove('theme-transition'), 450)
  }
})
themeMedia.addEventListener?.('change', () => {
  if (document.documentElement.dataset.theme === 'system') updateThemeButton()
})
updateThemeButton()
document.addEventListener?.('pointerdown', event => {
  const target = event.target.closest('button:not(.text-button):not(.kyze-select__trigger),a.button')
  if (!target || target.disabled) return
  const rect = target.getBoundingClientRect()
  target.style.setProperty('--ripple-x', (event.clientX - rect.left) + 'px')
  target.style.setProperty('--ripple-y', (event.clientY - rect.top) + 'px')
  target.classList.remove('ripple-active')
  void target.offsetWidth
  target.classList.add('ripple-active')
  setTimeout(() => target.classList.remove('ripple-active'), 600)
})
document.querySelector('.skip').onclick = event => { event.preventDefault(); main.focus() }

const escapeMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => escapeMap[char])
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const money = cents => currency.format(cents / 100)
const dates = new Intl.DateTimeFormat('pt-BR', {dateStyle:'short', timeStyle:'short'})
function trustedCheckoutUrl(value,connect=false){
  const target=new URL(value)
  if(target.origin!==(connect?'https://connect.stripe.com':'https://checkout.stripe.com')||target.username||target.password)throw Error('Link da Stripe inválido.')
  return target.href
}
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
  menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
  bell:'<path d="M18 9a6 6 0 1 0-12 0c0 5-3 6-3 8h18c0-2-3-3-3-8M10 21h4"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>'
}
const icon = name => '<svg class="icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+shapes[name]+'</svg>'
const featured = [
  ['Desenvolvimento de sites','Sites','code'], ['Design gráfico','Design gráfico','design'],
  ['Edição de vídeos','Edição de vídeo','film'], ['Modelagem 3D','Modelagem 3D','cube'],
  ['Produção musical','Produção musical','sound']
]
const profileStatus = {pending:'Aguardando verificação',approved:'Aprovado',suspended:'Suspenso'}
const serviceStatus = {draft:'Rascunho',published:'Publicado',archived:'Pausado',pending:'Em análise',rejected:'Recusado'}
let categories = [], user, panel, teamAccess = {}, teamUiState = {}, version = 0, noticeTimer
let cleanupMotion = () => {}
let selectSequence = 0
function announce(message) {
  clearTimeout(noticeTimer)
  notice.textContent = message
  noticeTimer = setTimeout(() => { notice.textContent = '' }, 7000)
}
async function api(path, body) {
  let response, result
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 12000)
  try {
    response = await fetch('/api/'+path, {
      ...(body ? {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
      } : {}),
      credentials:'same-origin',
      signal:controller.signal
    })
    result = await response.json()
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw Error('A solicitação demorou demais. Verifique sua conexão e tente novamente.')
    }
    throw Error('Não foi possível carregar os dados da Kyze. Tente novamente em instantes.')
  } finally {
    clearTimeout(timeout)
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
const input = (label,name,type='text',extra='') => '<label><span class="field-label">'+label+'</span><input required name="'+name+'" type="'+type+'" '+extra+'></label>'
const area = (label,name,min,max,value='') => '<label><span class="field-label">'+label+'</span><textarea required name="'+name+'" minlength="'+min+'" maxlength="'+max+'">'+esc(value)+'</textarea></label>'
const form = (action,fields,button) => '<form class="fields" data-action="'+action+'">'+fields+'<button type="submit">'+button+icon('arrow')+'</button></form>'
const section = (title,action='') => '<div class="section-head"><h2>'+title+'</h2>'+action+'</div>'
const empty = (symbol,title,body='',link='') => '<div class="empty"><span class="empty-icon">'+icon(symbol)+'</span><div><h3>'+title+'</h3>'+(body?'<p>'+body+'</p>':'')+'</div>'+link+'</div>'
const back = '<a class="back" href="#painel">'+icon('back')+'Minha conta</a>'
const buttonLink = (href,label,kind='secondary') => '<a class="button '+kind+'" href="'+esc(href)+'">'+label+'</a>'
const note = value => '<p class="muted">'+value+'</p>'
function hidden(name,value){
  return '<input type="hidden" name="'+name+'" value="'+esc(value)+'">'
}
function enhanceSelects(root) {
  if (!root?.querySelectorAll) return () => {}
  const controller = new AbortController()
  const signal = controller.signal
  const widgets = []
  root.querySelectorAll('select:not([data-select-enhanced])').forEach(native => {
    const options = [...native.options]
    if (!options.length) return
    const parent = native.parentElement
    const label = native.getAttribute('aria-label') || native.dataset.label || parent.dataset.label || 'Selecionar opção'
    const wrapper = document.createElement('div')
    wrapper.className = 'kyze-select'
    const id = 'kyze-listbox-' + (++selectSequence)
    const trigger = document.createElement('button')
    trigger.type = 'button'
    trigger.className = 'kyze-select__trigger'
    trigger.setAttribute('role', 'combobox')
    trigger.setAttribute('aria-haspopup', 'listbox')
    trigger.setAttribute('aria-expanded', 'false')
    trigger.setAttribute('aria-controls', id)
    trigger.setAttribute('aria-label', label)
    trigger.setAttribute('aria-autocomplete', 'list')
    trigger.disabled = native.disabled
    const value = document.createElement('span')
    value.className = 'kyze-select__value'
    const arrow = document.createElement('span')
    arrow.className = 'kyze-select__arrow'
    arrow.setAttribute('aria-hidden', 'true')
    arrow.textContent = '⌄'
    trigger.append(value, arrow)
    const menu = document.createElement('div')
    menu.className = 'kyze-select__menu'
    const search = document.createElement('input')
    search.type = 'search'
    search.className = 'kyze-select__search'
    search.placeholder = 'Buscar opção…'
    search.setAttribute('aria-label', 'Buscar em ' + label)
    search.autocomplete = 'off'
    search.hidden = options.length <= 8
    const list = document.createElement('div')
    list.className = 'kyze-select__list'
    list.id = id
    list.setAttribute('role', 'listbox')
    list.setAttribute('aria-label', label)
    const rows = options.map((option, optionIndex) => {
      const row = document.createElement('div')
      row.id = id + '-option-' + optionIndex
      row.className = 'kyze-select__option'
      row.dataset.label = option.text.trim()
      row.setAttribute('role', 'option')
      row.setAttribute('aria-selected', String(option.selected))
      row.textContent = option.text
      row.addEventListener('click', () => choose(optionIndex), {signal})
      list.append(row)
      return row
    })
    menu.append(search, list)
    parent.insertBefore(wrapper, native)
    wrapper.append(trigger, menu, native)
    native.classList.add('select-native')
    native.dataset.selectEnhanced = 'true'
    native.setAttribute('aria-hidden', 'true')
    native.tabIndex = -1
    let active = Math.max(0, options.findIndex(option => option.selected))
    let typeahead = ''
    let typeaheadTimer
    function visibleRows() { return rows.filter(row => !row.hidden) }
    function setActive(index) {
      const visible = visibleRows()
      if (!visible.length) { trigger.removeAttribute('aria-activedescendant'); return }
      active = Math.max(0, Math.min(index, rows.indexOf(visible.at(-1))))
      while (rows[active]?.hidden && active < rows.length - 1) active++
      rows.forEach(row => row.classList.remove('is-active'))
      rows[active]?.classList.add('is-active')
      trigger.setAttribute('aria-activedescendant', rows[active]?.id || '')
      rows[active]?.scrollIntoView({block:'nearest'})
    }
    function filter(query) {
      const term = query.trim().toLocaleLowerCase('pt-BR')
      rows.forEach(row => { row.hidden = !row.dataset.label.toLocaleLowerCase('pt-BR').includes(term) })
      const selectedIndex = rows.findIndex(row => row.getAttribute('aria-selected') === 'true' && !row.hidden)
      setActive(selectedIndex >= 0 ? selectedIndex : Math.max(0, rows.findIndex(row => !row.hidden)))
    }
    function close() {
      wrapper.classList.remove('is-open')
      trigger.setAttribute('aria-expanded', 'false')
      trigger.removeAttribute('aria-activedescendant')
    }
    function open() {
      if (trigger.disabled) return
      widgets.forEach(widget => { if (widget.close !== close) widget.close() })
      wrapper.classList.add('is-open')
      trigger.setAttribute('aria-expanded', 'true')
      filter(search.value)
    }
    function choose(index) {
      const option = options[index]
      if (!option || option.disabled) return
      native.value = option.value
      native.dispatchEvent(new Event('change', {bubbles:true}))
      rows.forEach((row, rowIndex) => row.setAttribute('aria-selected', String(rowIndex === index)))
      value.textContent = option.text
      close()
      trigger.focus()
    }
    function move(direction) {
      const visible = visibleRows()
      if (!visible.length) return
      let position = visible.indexOf(rows[active])
      if (position < 0) position = 0
      setActive(rows.indexOf(visible[(position + direction + visible.length) % visible.length]))
    }
    function onKeydown(event) {
      if (event.key === 'Escape') {
        if (wrapper.classList.contains('is-open')) { event.preventDefault(); close(); trigger.focus() }
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        if (!wrapper.classList.contains('is-open')) open()
        else move(event.key === 'ArrowDown' ? 1 : -1)
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault()
        if (!wrapper.classList.contains('is-open')) open()
        const visible = visibleRows()
        if (visible.length) setActive(rows.indexOf(event.key === 'Home' ? visible[0] : visible.at(-1)))
      } else if (event.key === 'Enter') {
        event.preventDefault()
        if (wrapper.classList.contains('is-open')) choose(active)
        else open()
      } else if (event.key === ' ' && event.target !== search) {
        event.preventDefault()
        if (wrapper.classList.contains('is-open')) choose(active)
        else open()
      } else if (event.target === trigger && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        typeahead += event.key.toLocaleLowerCase('pt-BR')
        clearTimeout(typeaheadTimer)
        typeaheadTimer = setTimeout(() => { typeahead = '' }, 700)
        const found = options.findIndex((option, index) => !rows[index].hidden && option.text.trim().toLocaleLowerCase('pt-BR').startsWith(typeahead))
        if (found >= 0) { if (!wrapper.classList.contains('is-open')) open(); setActive(found) }
      }
    }
    trigger.addEventListener('click', () => wrapper.classList.contains('is-open') ? close() : open(), {signal})
    trigger.addEventListener('keydown', onKeydown, {signal})
    search.addEventListener('input', () => filter(search.value), {signal})
    search.addEventListener('keydown', onKeydown, {signal})
    native.addEventListener('change', () => {
      const selected = options.findIndex(option => option.value === native.value)
      value.textContent = options[selected]?.text || ''
      rows.forEach((row, rowIndex) => row.setAttribute('aria-selected', String(rowIndex === selected)))
      setActive(selected)
    }, {signal})
    value.textContent = options[native.selectedIndex]?.text || options[0].text
    widgets.push({wrapper, close})
  })
  document.addEventListener?.('pointerdown', event => {
    widgets.forEach(widget => { if (!widget.wrapper.contains(event.target)) widget.close() })
  }, {signal})
  return () => controller.abort()
}
function servicePage({service:s,reviews,owned}){
  const gallery=s.images?.length?'<div class="service-gallery" aria-label="Galeria do serviço">'+s.images.map((image,index)=>'<a href="'+esc(image.url)+'" target="_blank" rel="noopener"><img src="'+esc(image.url)+'" alt="'+esc(s.title)+' · imagem '+(index+1)+'" loading="lazy" decoding="async"></a>').join('')+'</div>':''
  const details='<section class="surface">'+section('Sobre o serviço')+gallery+'<p class="body-copy">'+esc(s.description)+'</p><p class="byline">'+esc(s.name)+' · '+esc(s.category)+'</p></section>'
  let action=buttonLink(routeLink('entrar',{next:'servico?id='+s.id}),'Entrar para contratar')
  if(owned)action=buttonLink('#profissional','Gerenciar anúncio')
  else if(user)action=form('orders',hidden('id',s.id)+hidden('price',s.price)+hidden('days',s.days)+hidden('scope',s.description)+hidden('title',s.title)+area('O que você precisa?', 'brief',10,4000),'Solicitar contratação')
  return '<a class="back" href="#catalogo">'+icon('back')+'Catálogo</a><h1>'+esc(s.title)+'</h1><div class="workspace">'+details+'<section class="surface">'+section(money(s.price))+'<p>Prazo de entrega: '+s.days+' dia(s) após a confirmação do pagamento.</p>'+action+(user&&!owned?'<button class="secondary contact" data-chat="'+s.id+'">'+icon('chat')+'Falar com o profissional</button>':'')+'</section></div>'+section('Avaliações')+(reviews.length?reviews.map(r=>'<article class="surface"><strong>'+r.stars+' / 5</strong><p>'+esc(r.body)+'</p></article>').join(''):note('Ainda não há avaliações publicadas.'))
}
function recoveryPage(){
  return '<div class="auth-layout"><section class="auth-form"><h1>Recuperar conta</h1>'+form('auth/recover',input('E-mail','email','email','autocomplete="email"')+input('Código de recuperação','code','text','autocomplete="off"')+input('Nova senha','password','password','minlength="12" maxlength="128" autocomplete="new-password"'),'Recuperar acesso')+'</section><div class="auth-art" aria-hidden="true"></div></div>'
}
function securityPage(others){
  const passwordForm=form('change-password',
    input('Senha atual','password','password','autocomplete="current-password"')+
    input('Nova senha','newPassword','password','autocomplete="new-password" minlength="12" maxlength="128"')+
    note('Use pelo menos 12 caracteres. Ao salvar, as outras sessões serão encerradas e o código de recuperação anterior perderá a validade.'),
    'Alterar senha')

  return back+'<h1>Segurança</h1><section class="surface sessions">'+section('Sessões ativas')+note(others?'Outras sessões conectadas: '+others+'.':'Apenas esta sessão está conectada.')+(others?form('logout-others','','Encerrar outras sessões'):'')+'</section><section class="surface sessions">'+section('Alterar senha')+passwordForm+'</section><section class="surface">'+section('Código de recuperação')+note('Guarde o código fora da Kyze. Ele permite definir uma nova senha e perde a validade após o uso ou a emissão de outro código.')+form('recovery-code',input('Senha atual','password','password','autocomplete="current-password"'),'Gerar código')+'<output class="body-copy" id="recovery-output" hidden></output></section>'
}
const orderStatus={requested:'Aguardando profissional',awaiting_payment:'Aguardando pagamento',in_progress:'Em execução',revision_requested:'Revisão solicitada',delivered:'Entrega em análise',disputed:'Em mediação',completed:'Concluído',cancelled:'Cancelado'}
function orderPage({orders,events,paymentsEnabled,sellerShare,connected,testMode}){
  const params=locationState().params
  const filter=params.get('tipo')||'todos'
  const selected=Number(params.get('id'))
  const visible=orders.filter(r=>filter==='compras'?r.buyer===user.id:filter==='vendas'?r.seller===user.id:true)
  const tabs='<nav class="order-tabs" aria-label="Filtrar pedidos">'+[['todos','Todos'],['compras','Minhas compras'],['vendas','Minhas vendas']].map(([value,label])=>'<a href="'+routeLink('pedidos',{tipo:value})+'" '+(value===filter?'aria-current="page"':'')+'>'+label+'</a>').join('')+'</nav>'
  const articles=visible.map(r=>{
    const buyer=r.buyer===user.id
    const key=hidden('id',r.id)
    const change=(action,label,description)=>form('order-action',key+hidden('action',action)+(description?area(description,'note',1,4000):hidden('note',label)),label)
    const controls=[]
    if(!buyer && (r.share||sellerShare))controls.push(note('Sua parcela é de '+((r.share||sellerShare)/100).toLocaleString('pt-BR')+'% do valor líquido após as tarifas da Stripe e os impostos incluídos na venda.'))
    if(r.status==='requested'&&!buyer&&paymentsEnabled&&!connected)controls.push(form('stripe/connect',note('Conecte sua conta e, ao voltar, clique novamente para verificar.'),'Conectar ou verificar Stripe'))
    if(r.status==='requested'&&!buyer && paymentsEnabled&&connected)controls.push(form('order-action',key+hidden('action','accept')+hidden('note','Condições comerciais aceitas')+hidden('share',sellerShare),'Aceitar solicitação'))
    if(r.status==='requested'&&!buyer && !paymentsEnabled)controls.push(note('Aceite disponível após a configuração da Stripe.'))
    if(['requested','awaiting_payment'].includes(r.status)&&!r.has_checkout)controls.push(change('cancel','Cancelar solicitação','Motivo do cancelamento'))
    if(r.status==='awaiting_payment'&&buyer)controls.push(paymentsEnabled?form('checkout',key,'Pagar com Stripe'):note('O checkout aguarda a configuração da Stripe pela Kyze.'))
    if(paymentsEnabled&&testMode&&r.status==='awaiting_payment')controls.push(note('Ambiente de teste · sem cobrança real.'))
    if(r.has_checkout&&r.payment==='pending')controls.push(note('Aguardando confirmação da Stripe. Atualize esta página para conferir.'))
    if(r.payment==='paid'){
      if(buyer)controls.push(form('stripe/invoice',key,'Abrir fatura Stripe'))
      if(!buyer&&['revision_requested','in_progress'].includes(r.status))controls.push(change('deliver','Registrar entrega','Entrega e orientações de acesso'))
      if(buyer&&r.status==='delivered')controls.push(change('complete','Aceitar entrega'),change('revise','Solicitar revisão','O que deve ser ajustado?'))
      if(['revision_requested','in_progress','delivered'].includes(r.status))controls.push(change('dispute','Abrir disputa','Descreva o problema'))
      if(buyer&&r.status==='completed'&&!r.stars)controls.push(form('rate',key+'<div class="field-select"><span>Nota</span><select name="stars" aria-label="Nota">'+[5,4,3,2,1].map(i=>'<option>'+i+'</option>').join('')+'</select></div>'+area('Avaliação','body',3,2000),'Avaliar serviço'))
    }
    const history=events.filter(e=>e.request===r.id).map(e=>'<article class="bubble"><strong>'+esc(orderStatus[e.status]||e.status)+'</strong><p>'+esc(e.note)+'</p><small>'+esc(localDate(e.created))+'</small></article>').join('')
    return '<details class="surface item" '+(r.id===selected?'open':'')+'><summary>#'+r.id+' · '+esc(r.title)+' <small>'+esc(orderStatus[r.status])+'</small></summary><p>'+esc(buyer?r.seller_name:r.buyer_name)+' · '+money(r.price)+' · '+r.days+' dia(s)</p>'+section('Escopo contratado')+'<p class="body-copy">'+esc(r.scope)+'</p>'+section('Briefing')+'<p class="body-copy">'+esc(r.brief)+'</p>'+history+controls.join('')+'</details>'
  })
  return back+'<h1>Pedidos</h1>'+tabs+(articles.join('')||(orders.length?empty('bag','Nenhum pedido nesta seleção.'):empty('bag','Você ainda não tem pedidos.','Solicite um serviço pelo catálogo.',buttonLink('#catalogo','Explorar serviços'))))
}
function cards(services) {
  return '<div class="service-grid">'+services.map(s=>{
    const saved=panel?.favorites.some(f=>f.id===s.id)
    const favorite=user&&panel?'<button class="icon-button" aria-label="'+(saved?'Remover dos favoritos':'Salvar nos favoritos')+'" aria-pressed="'+saved+'" data-favorite="'+s.id+'" data-saved="'+!saved+'">'+icon('heart')+'</button>':''
    const thumbnail=s.images?.[0]?'<img class="service-card__image" src="'+esc(s.images[0].url)+'" alt="" loading="lazy" decoding="async">':''
    return '<article class="service-card">'+thumbnail+'<div class="card-top"><span class="pill">'+esc(s.category)+'</span>'+favorite+'</div><h3><a href="#servico?id='+s.id+'">'+esc(s.title)+'</a></h3><p class="body-copy">'+esc(s.description)+'</p><p class="byline">'+esc(s.name)+'</p><div class="price-row"><strong>'+money(s.price)+'</strong><span>'+icon('clock')+s.days+' '+(s.days===1?'dia':'dias')+'</span></div>'+buttonLink('#servico?id='+s.id,'Ver serviço')+(user?'<button class="secondary" data-chat="'+s.id+'">'+icon('chat')+'Conversar</button>':buttonLink('#entrar','Entre para salvar'))+'</article>'
  }).join('')+'</div>'
}
function catalog(cat,params) {
  const entries = cat.categories || (categories.length ? categories : featured.map(([value])=>value))
  const q=params.get('q')||'', category=params.get('category')||''
  const maxPrice=params.get('maxPrice')||'', days=params.get('days')||'', sort=params.get('sort')||''
  const filters={q,category,maxPrice,days,sort}
  const url = updates => esc(routeLink('catalogo',{...filters,...updates}))
  const ordering=[['','Relevância'],['recent','Mais recentes'],['price','Menor preço'],['fast','Menor prazo']]
  const advanced='<details class="search-settings" '+(maxPrice||days||sort?'open':'')+'><summary>Preço, prazo e ordenação</summary><div class="search-controls"><label>Preço máximo (R$)<input type="number" min="1" max="1000000" name="maxPrice" placeholder="Qualquer valor" value="'+esc(maxPrice)+'"></label><label>Prazo máximo (dias)<input type="number" name="days" min="1" max="365" placeholder="Qualquer prazo" value="'+esc(days)+'"></label><div class="field-select"><span>Ordenar por</span><select name="sort" aria-label="Ordenar por">'+ordering.map(([v,l])=>'<option value="'+v+'" '+(v===sort?'selected':'')+'>'+l+'</option>').join('')+'</select></div></div></details>'
  const categoryTile = ([value,label,symbol]) => '<a class="category-tile" href="'+url({category:value})+'" '+(category===value?'aria-current="true"':'')+'>'+icon(symbol)+'<span>'+esc(label)+'</span>'+icon('diagonal')+'</a>'
  const finder = '<form id="catalog-search" class="finder" data-action="search"><label class="query">'+icon('search')+'<input name="q" aria-label="Buscar serviço ou profissional" type="search" maxlength="120" value="'+esc(q)+'" placeholder="Qual serviço você procura?"></label><div class="category-select"><select aria-label="Categoria" name="category"><option value="">Todas as categorias</option>'+options(category,entries)+'</select></div><button>Buscar '+icon('arrow')+'</button>'+advanced+'</form>'
  const filtered=Boolean(q||category||maxPrice||days||sort)
  const resultTitle = filtered?'Resultados da busca':'Serviços disponíveis'
  return (filtered?'<h1 class="results-title">Pesquisar serviços</h1>':'<section class="hero"><div class="hero-content"><p class="hero-eyebrow"><span aria-hidden="true"></span> KYZE  /  SERVIÇOS DIGITAIS</p><h1>Encontre quem<br><em>faz acontecer.</em></h1><p>Compare serviços, combine a entrega e contrate o freelancer certo para o seu projeto.</p><a class="hero-cta" href="#profissional">Sou profissional '+icon('arrow')+'</a></div><div class="hero-stage" data-motion="off" aria-hidden="true"><div class="hero-stage__object"><span class="hero-orbit hero-orbit--one"></span><span class="hero-orbit hero-orbit--two"></span><div class="hero-glass"><span class="hero-glass__eyebrow">KYZE  /  FREELANCERS</span><div class="hero-mark"><img src="/simbolo.png" alt=""></div><span class="hero-glass__caption">Do briefing<br><strong>à entrega.</strong></span></div><span class="hero-float hero-float--top"><i></i> DESIGN · IDENTIDADE</span><span class="hero-float hero-float--bottom"><i></i> CÓDIGO · CRIAÇÃO</span></div></div></section>')+finder+
    (filtered?'':'<section class="categories">'+section('Explore por categoria','<button class="text-button" data-categories aria-expanded="false" aria-controls="all-categories">Ver todas '+icon('arrow')+'</button>')+
    '<div class="category-grid">'+featured.filter(([value])=>entries.includes(value)).map(categoryTile).join('')+'</div><div id="all-categories" class="all-categories" hidden>'+entries.map(c=>'<a href="'+url({category:c})+'">'+esc(c)+'</a>').join('')+'</div></section>')+
    '<section class="listings">'+section(resultTitle+(cat.error?'':' <span class="result-count">'+cat.total+'</span>'),filtered?'<a class="text-button" href="#catalogo">Limpar filtros ×</a>':'')+
    (filtered?'<div class="chips">'+[q,category,maxPrice?'Até R$ '+maxPrice:'',days?'Até '+days+' dia(s)':''].filter(Boolean).map(v=>'<span class="pill">'+esc(v)+'</span>').join('')+'</div>':'')+
    (cat.error?empty('support','Não foi possível carregar os serviços.',esc(cat.error),'<button data-refresh>Tentar novamente</button>'):cat.services.length?cards(cat.services):filtered?empty('search','Nenhum serviço encontrado','Tente outro termo ou escolha uma categoria diferente.'):empty('bag','O catálogo aguarda os primeiros serviços.','Ofereça seu trabalho na Kyze e prepare seu primeiro anúncio.',buttonLink('#profissional','Oferecer um serviço '+icon('diagonal'))))+
    '<nav class="pagination" aria-label="Páginas de serviços">'+(cat.page>1?buttonLink(routeLink('catalogo',{...filters,page:cat.page-1}),'Anterior'):'')+(cat.more?buttonLink(routeLink('catalogo',{...filters,page:cat.page+1}),'Próxima página'):'')+'</nav></section>'
}
function auth(register, target) {
  const next = {next:target}
  const email = input('E-mail','email','email','autocomplete="email" placeholder="voce@exemplo.com"')
  const fields = register ? input('Nome público','name','text','autocomplete="nickname" minlength="2" maxlength="60"')+email+input('Senha','password','password','autocomplete="new-password" minlength="12" maxlength="128" aria-describedby="password-help"')+'<small id="password-help">Use pelo menos 12 caracteres.</small>' : email+input('Senha','password','password','autocomplete="current-password"')
  return '<div class="auth-layout"><section class="auth-form"><a class="back" href="#catalogo">'+icon('back')+'Explorar serviços</a><h1>'+(register?'Criar conta':'Entrar na Kyze')+'</h1>'+form(register?'auth/register':'auth/login',fields,register?'Criar minha conta':'Entrar')+'<p>'+(register?'Já tem uma conta?':'Sua primeira vez aqui?')+' <a href="'+esc(routeLink(register?'entrar':'cadastro',next))+'">'+(register?'Entrar':'Criar conta')+'</a></p><p><a href="#recuperar">Recuperar acesso</a></p></section><div class="auth-art" aria-hidden="true"></div></div>'
}
function editor(s={}) {
  const images=(s.images||[]).map(image=>'<li class="service-image-thumb" data-image-id="'+Number(image.id)+'"><img src="'+esc(image.url)+'" alt="Imagem do anúncio" loading="lazy"><div><button type="button" class="secondary" data-image-up aria-label="Mover imagem para cima">↑</button><button type="button" class="secondary" data-image-down aria-label="Mover imagem para baixo">↓</button><button type="button" class="secondary" data-image-remove>Remover</button></div></li>').join('')
  const uploader='<section class="service-image-editor" data-image-editor><div class="service-image-heading"><h3>Imagens do serviço</h3><span data-image-count>0 / 6 imagens</span></div><p>Até 6 imagens JPEG, PNG ou WebP. Cada imagem pode ter até 8 MB após a compressão.</p><input class="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" multiple data-image-files aria-label="Escolher imagens do serviço"><div class="service-image-drop" data-image-drop tabindex="0" role="button" aria-label="Solte imagens aqui ou escolha arquivos"><strong>Arraste imagens para esta área</strong><span>Você também pode selecionar arquivos abaixo.</span></div><button type="button" class="secondary" data-image-pick>Escolher imagens</button><ol class="service-image-list" data-image-list aria-label="Imagens selecionadas">'+images+'</ol><p class="upload-progress" data-upload-progress role="status" aria-live="polite" hidden></p></section>'
  return form('services',(s.id?'<input type="hidden" name="id" value="'+s.id+'">':'')+
    input('Título','title','text','minlength="5" maxlength="100" value="'+esc(s.title)+'"')+
    area('Descrição','description',20,4000,s.description)+'<div class="field-select"><span>Categoria</span><select name="category" aria-label="Categoria">'+options(s.category)+'</select></div><div class="two-fields">'+
    input('Preço (R$)','price','number','step=".01" min=".01" max="1000000" value="'+(s.price?s.price/100:'')+'"')+
    input('Prazo (dias)','days','number','min="1" max="365" value="'+esc(s.days)+'"')+'</div>'+uploader,'Salvar rascunho')
}
function dashboard(teamAccess) {
  const destinations = [
    ['profissional','bag','Área profissional',panel.profile?profileStatus[panel.profile.status]:'Perfil e anúncios'],
    ['mensagens','chat','Mensagens','Conversas sobre serviços'],
    ['pedidos','bag','Pedidos','Contratações e entregas'],
    ['seguranca','support','Segurança','Recuperação de conta'],
    ['atendimento','support','Atendimento','Acompanhar chamados']
  ]
  if(teamAccess?.staff) destinations.push(['equipe','support','Painel da equipe','Acessos e operações Kyze'])
  return '<div class="page-head"><div><p class="context">Minha conta</p><h1>'+esc(user.name)+'</h1></div><button class="secondary" data-logout>Sair</button></div><div class="dashboard-grid">'+destinations.map(([route,symbol,label,desc])=>'<a class="destination" href="#'+route+'">'+icon(symbol)+'<h2>'+label+'</h2><p>'+esc(desc)+'</p>'+icon('diagonal')+'</a>').join('')+'</div>'+section('Favoritos')+(panel.favorites.length?cards(panel.favorites):empty('heart','Seus serviços favoritos ficam aqui.','Use o coração no catálogo para guardar um serviço.',buttonLink('#catalogo','Explorar serviços '+icon('arrow'))))
}
function professional() {
  const p=panel.profile
  const serviceActions=s=>{
    const duplicate=form('service-action',hidden('id',s.id)+hidden('action','duplicate'),'Duplicar anúncio')
    if(s.submitted)return note('Em análise. Você verá aqui o resultado da revisão.')+duplicate
    if(s.status==='draft')return (s.reviewState==='rejected'?note('Análise recusada: '+esc(s.reviewNote||'Revise os dados e envie novamente.')):'')+editor(s)+form('submit-service',hidden('id',s.id),'Enviar para publicação')+form('service-action',hidden('id',s.id)+hidden('action','delete'),'Excluir rascunho')+duplicate
    if(s.status==='published')return '<p>'+esc(s.description)+'</p><div class="two-fields">'+form('service-action',hidden('id',s.id)+hidden('action','pause'),'Pausar anúncio')+duplicate+'</div>'
    if(s.status==='archived')return '<p>'+esc(s.description)+'</p><div class="two-fields">'+form('service-action',hidden('id',s.id)+hidden('action','republish'),'Republicar anúncio')+form('service-action',hidden('id',s.id)+hidden('action','delete'),'Excluir anúncio')+duplicate+'</div>'
    return '<p>'+esc(s.description)+'</p>'
  }
  return back+'<h1>Área profissional</h1><div class="workspace"><section class="surface">'+section('Perfil profissional',p?'<span class="pill">'+esc(profileStatus[p.status])+'</span>':'')+form('professional',area('Apresentação profissional','bio',20,2000,p?.bio),p?'Salvar apresentação':'Solicitar perfil')+'</section><section class="surface">'+section('Seus anúncios')+(p?note('Os rascunhos ficam privados até a verificação do perfil e a análise do anúncio.')+panel.services.map(s=>'<details class="item"><summary><span>'+esc(s.title)+'</span><small>'+esc(s.submitted?'Em análise':s.reviewState==='rejected'?'Recusado':serviceStatus[s.status])+' · '+money(s.price)+'</small></summary>'+serviceActions(s)+'</details>').join('')+'<details class="item new-draft" '+(!panel.services.length?'open':'')+'><summary>Novo rascunho</summary>'+editor()+'</details>':empty('bag','Prepare seu perfil','Envie sua apresentação para começar a criar rascunhos.'))+'</section></div>'
}function support() {
  return back+'<h1>Atendimento</h1><div class="workspace"><section class="surface">'+section('Abrir chamado')+form('tickets',input('Assunto','subject','text','minlength="4" maxlength="120"')+area('Mensagem','body',5,4000),'Enviar chamado')+'</section><section class="surface">'+section('Seus chamados')+(panel.tickets.map(t=>'<details class="item"><summary><span>#'+t.id+' · '+esc(t.subject)+'</span><small>'+esc(t.status)+'</small></summary>'+panel.replies.filter(r=>r.ticket_id===t.id).map(r=>'<div class="bubble"><strong>'+(r.staff?'Equipe Kyze':'Você')+'</strong><p>'+esc(r.body)+'</p><small>'+esc(localDate(r.created))+'</small></div>').join('')+(t.status==='Encerrado'?'':form('reply','<input type="hidden" name="id" value="'+t.id+'">'+area('Complementar chamado','body',1,4000),'Enviar complemento'))+'</details>').join('')||empty('support','Nenhum chamado aberto','Se precisar de ajuda, envie uma mensagem pelo formulário.'))+'</section></div>'
}
function inbox(threads,active,history) {
  const unreadLabel=n=>n===1?'1 não lida':n+' não lidas'
  const links=threads.map(t=>'<a class="thread" '+(t.id===active?.id?'aria-current="true"':'')+' href="#mensagens?thread='+t.id+'"><strong>'+esc(t.title)+'</strong><small>'+esc(t.participant)+'</small>'+(t.preview?'<span class="preview">'+esc(t.preview)+'</span>':'')+(t.unread?'<span class="unread">'+unreadLabel(t.unread)+'</span>':'')+'</a>').join('')
  const conversation=active?section(esc(active.title),'<button class="text-button" data-refresh>Atualizar</button>')+note(esc(active.participant))+(locationState().params.has('before')?buttonLink(routeLink('mensagens',{thread:active.id}),'Voltar às recentes'):'')+(history.more?buttonLink(routeLink('mensagens',{thread:active.id,before:history.messages[0].id}),'Mensagens anteriores'):'')+history.messages.map(m=>'<div class="bubble message '+(m.mine?'outgoing':'incoming')+'"><strong>'+(m.mine?'Você':esc(m.name))+'</strong><p>'+esc(m.body)+'</p><small>'+esc(localDate(m.created))+'</small></div>').join('')+form('messages','<input type="hidden" name="thread" value="'+active.id+'">'+area('Sua mensagem','body',1,4000),'Enviar mensagem'):empty('chat','Selecione uma conversa')
  return back+'<h1>Mensagens</h1>'+(threads.length?'<div class="inbox"><aside class="surface">'+section('Conversas')+links+'</aside><section class="surface">'+conversation+'</section></div>':empty('chat','Você ainda não tem conversas.','Abra um serviço no catálogo para falar com o profissional.',buttonLink('#catalogo','Explorar serviços '+icon('arrow'))))
}
const privateRoutes = ['painel','profissional','atendimento','mensagens','pedidos','seguranca','favoritos','equipe']
const titles = {pedidos:'Pedidos',servico:'Serviço',seguranca:'Segurança',recuperar:'Recuperar conta',catalogo:'Explorar',entrar:'Entrar',cadastro:'Criar conta',painel:'Minha conta',profissional:'Área profissional',atendimento:'Atendimento',mensagens:'Mensagens',favoritos:'Favoritos',equipe:'Equipe Kyze'}
function locationState(){
  const [route,query=''] = location.hash.slice(1).split('?')
  return {route:Object.hasOwn(titles,route)?route:'catalogo', params:new URLSearchParams(query)}
}
function destination(route,params) {
  if(route==='equipe'&&/^[a-f0-9]{64}$/.test(params.get('convite')||''))return 'equipe?convite='+params.get('convite')
  if(privateRoutes.includes(route))return route
  const next=params.get('next')||''
  if(/^servico\?id=[1-9]\d{0,9}$/.test(next)||/^equipe\?convite=[a-f0-9]{64}$/.test(next))return next
  return privateRoutes.includes(next)?next:'painel'
}
function filterTeamQueue(){
  const search=(main.querySelector('[data-ticket-search]')?.value||'').trim().toLocaleLowerCase('pt-BR')
  const status=main.querySelector('[data-ticket-filter]')?.value||'all'
  let visible=0
  main.querySelectorAll('.ticket-queue__item').forEach(item=>{
    const show=(!search||item.dataset.ticketSearch.includes(search))&&(status==='all'||item.dataset.ticketStatus===status)
    item.hidden=!show
    if(show)visible++
  })
  const empty=main.querySelector('.ticket-queue__filtered')
  if(empty)empty.hidden=visible!==0
  const count=main.querySelector('.ticket-queue__count')
  if(count){count.textContent=String(visible);count.setAttribute('aria-label',visible+' chamados visíveis')}
}
function scheduleTeamPoll(){
  globalThis.clearTimeout?.(teamPollTimer)
  const {route}=locationState()
  if(route!=='equipe'||!teamAccess?.staff?.authenticated||!teamAccess.staff.permissions?.includes('moderation.queue')||teamUiState.view!=='tickets')return
  teamPollTimer=globalThis.setTimeout(async()=>{
    if(document.hidden){scheduleTeamPoll();return}
    const editing=main.querySelector('.team-admin :focus')
    const hasDraft=[...main.querySelectorAll('.team-admin input:not([type="hidden"]),.team-admin textarea')].some(field=>field.value.trim())
    if(editing||hasDraft){scheduleTeamPoll();return}
    await render()
  },15000)
}
const dock=document.querySelector('#dock')
let canReturn=false
function closeDock(){
  if(!dock?.classList)return
  dock.classList.remove('expanded')
  dock.querySelector('button')?.setAttribute('aria-expanded','false')
}
function navigation(route){
  if(!dock?.classList)return
  const privateArea=user&&privateRoutes.includes(route)&&route!=='equipe'
  const freelancer=route==='profissional'||(route==='pedidos'&&locationState().params.get('tipo')==='vendas')
  const items=privateArea?[
    ['painel','grid','Início'],[freelancer?'pedidos?tipo=vendas':'pedidos?tipo=compras','bag',freelancer?'Vendas':'Compras'],['mensagens','chat','Mensagens'],
    ['profissional','design','Profissional'],['catalogo','search','Explorar'],['favoritos','heart','Favoritos'],['seguranca','user','Segurança'],['atendimento','support','Ajuda']
  ]:[['catalogo','search','Explorar'],['profissional','design','Profissional'],['mensagens','chat','Mensagens'],['painel','user','Conta'],['pedidos','bag','Pedidos'],['atendimento','support','Ajuda']]
  dock.hidden=route==='equipe'||!!user?.must_change_password
  document.documentElement.dataset.panel=privateArea&&!dock.hidden?'true':'false'
  closeDock()
  const link=([path,symbol,label])=>'<a href="#'+path+'" title="'+label+'" '+(route===path.split('?')[0]?'aria-current="page"':'')+'>'+icon(symbol)+'<span>'+label+'</span></a>'
  dock.innerHTML='<div class="dock-core">'+items.slice(0,3).map(link).join('')+'<button type="button" aria-label="Alternar atalhos" aria-expanded="false" aria-controls="dock-more">'+icon('menu')+'<span>Menu</span></button></div><div id="dock-more">'+items.slice(3).map(link).join('')+'</div>'
}
dock?.addEventListener('click',event=>{
  const button=event.target.closest('button')
  if(button)button.setAttribute('aria-expanded',String(dock.classList.toggle('expanded')))
  else closeDock()
})
window.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return
  if(dock?.classList?.contains('expanded')){closeDock();dock.querySelector('button').focus()}
  main.querySelector('.drawer-open .close-admin')?.click()
  main.querySelectorAll('.admin-popup[open]').forEach(detail=>{detail.open=false;detail.querySelector('summary').focus()})
})
window.addEventListener('click',event=>{
  if(!dock?.contains(event.target))closeDock()
  main.querySelectorAll('.admin-popup[open]').forEach(detail=>{if(!detail.contains(event.target))detail.open=false})
})
window.addEventListener('scroll',()=>document.documentElement.classList.toggle('scrolled',window.scrollY>48),{passive:true})
let edge
window.addEventListener('touchstart',event=>{
  const touch=event.touches[0]
  edge=canReturn&&event.touches.length===1&&touch.clientX<20&&document.documentElement.dataset.panel==='true'&&!event.target.closest('input,textarea,select,button,a')?touch:null
},{passive:true})
window.addEventListener('touchcancel',()=>{edge=null})
window.addEventListener('touchend',event=>{
  const point=event.changedTouches[0],start=edge
  edge=null
  if(start&&point.clientX-start.clientX>85&&Math.abs(point.clientY-start.clientY)<45){
    canReturn=false
    window.history.back()
  }
},{passive:true})

async function render() {
  globalThis.clearTimeout?.(teamPollTimer)
  cleanupControls()
  cleanupImages()
  cleanupMotion()
  cleanupMotion = () => {}
  const current=++version
  const {route,params}=locationState()
  main.setAttribute('aria-busy','true')
  try {
    const publicCatalog = route === 'catalogo'
    const session = api('me')
    const [me,cat] = await Promise.all([
      publicCatalog ? session.catch(()=>({user:null})) : session,
      publicCatalog ? loadCatalog(params)
        : route==='profissional' && !categories.length ? api('categories') : null
    ])
    let account=null, access={}
    if(me.user&&!me.user.must_change_password){
      if(publicCatalog) account=await api('favorite-ids').catch(()=>null)
      else if(route==='painel')access=await api('team/access').catch(()=>({}))
      else if(route==='equipe')access=await api('team/access')
      if(!['mensagens','pedidos','seguranca','recuperar','servico','equipe'].includes(route))account=await api('panel?view='+(['profissional','atendimento'].includes(route)?route:'painel'))
    }
    if(current!==version)return
    user=me.user; panel=account; teamAccess=access
    if(cat?.categories)categories=cat.categories
    document.querySelector('#account').textContent=user?'Minha conta':'Entrar'
    document.querySelector('#orders-nav').hidden=!user
    const favoritesLink=document.querySelector('#favorites-nav')
    favoritesLink.hidden=!user
    if(user){
      const count=account?.favorites?.length||0
      favoritesLink.setAttribute('aria-label',count?'Favoritos, '+count+' serviços salvos':'Favoritos')
      favoritesLink.querySelector('.favorite-count').textContent=count>0?String(count):''
    }
    document.querySelectorAll('[data-nav]').forEach(a=>{
      if(a.dataset.nav===route)a.setAttribute('aria-current','page')
      else a.removeAttribute('aria-current')
    })
    let content
    if(user?.must_change_password)content='<section class="surface forced-password"><h1>Crie sua nova senha</h1><p>Para acessar o painel, substitua a senha temporária.</p>'+form('change-password',input('Senha temporária','password','password','autocomplete="current-password"')+input('Nova senha','newPassword','password','minlength="12" maxlength="128" autocomplete="new-password"'),'Salvar e continuar')+'</section>'
    else if(route==='catalogo') content=catalog(cat,params)
    else if(route==='servico'){
      const details=await api('service?id='+encodeURIComponent(params.get('id')||''))
      if(current!==version)return
      content=servicePage(details)
    }else if(route==='recuperar')content=recoveryPage()
    else if(!user) content=auth(route==='cadastro',destination(route,params))
    else if(route==='seguranca'){
      const {others}=await api('session-count')
      if(current!==version)return
      content=securityPage(others)
    }
    else if(route==='pedidos'){
      const orders=await api('orders')
      if(current!==version)return
      content=orderPage(orders)
    }
    else if(route==='favoritos')content=panel.favorites.length?back+'<h1>Favoritos</h1>'+cards(panel.favorites):back+'<h1>Favoritos</h1>'+empty('heart','Seus serviços favoritos ficam aqui.','Use o coração no catálogo para guardar um serviço.',buttonLink('#catalogo','Explorar serviços '+icon('arrow')))
    else if(route==='equipe'){
      const {renderTeamPage}=await import('./team.js')
      content=await renderTeamPage(teamAccess,params,api,teamUiState,{back,section,icon,esc,money,localDate,form,hidden,input,area,empty,buttonLink})
    }
    else if(route==='profissional') content=professional()
    else if(route==='atendimento') content=support()
    else if(route==='mensagens'){
      const threads=await api('conversations')
      const active=threads.find(t=>t.id===Number(params.get('thread')))
      const history=active?await api('messages?'+new URLSearchParams({thread:active.id,before:params.get('before')||Number.MAX_SAFE_INTEGER})):null
      if(current!==version)return
      if(active?.unread && !params.has('before') && history.messages.length){
        await api('messages/read',{thread:active.id,last:history.messages.at(-1).id})
        if(current!==version)return
        active.unread=0
      }
      content=inbox(threads,active,history)
    }else content=dashboard(teamAccess)
    document.title=(privateRoutes.includes(route)&&!user?'Entrar':titles[route])+' · Kyze'
    main.dataset.view=route
    if(route==='profissional'&&panel?.profile?.status==='approved'&&!user.must_change_password){
      content+='<section class="surface"><h2>Recebimentos</h2><p>Conecte sua conta Stripe e volte aqui para verificar o cadastro.</p>'+form('stripe/connect','','Conectar ou verificar Stripe')+'</section>'
    }
    navigation(route)
    main.innerHTML=content
    if(route==='equipe')filterTeamQueue()
    const themeTarget=main.querySelector?.('.team-header__actions')||document.querySelector('.head-actions')
    themeTarget?.prepend?.(themeButton)
    document.documentElement.dataset.teamAdmin=String(route==='equipe'&&Boolean(main.querySelector('.team-admin')))
    const cleanupSelects=enhanceSelects(main)
    cleanupControls=cleanupSelects
    cleanupImages=enhanceServiceImageEditor(main,announce)
    if(main.classList){
      main.classList.remove('page-enter')
      void main.offsetWidth
      main.classList.add('page-enter')
    }
    const heroStage=main.querySelector?.('.hero-stage')
    if(heroStage){
      const {mountHeroScene}=await import('./motion.js')
      if(current!==version)return
      cleanupMotion=mountHeroScene(heroStage)
    }
  }catch(error){
    if(current===version){console.error('Page render failed',error?.name||'Error');document.documentElement.dataset.teamAdmin='false';document.querySelector('.head-actions')?.prepend?.(themeButton);main.innerHTML=empty('support','Não foi possível abrir esta página.','Tente novamente em instantes.','<button data-refresh>Tentar novamente</button>')}
  }finally{if(current===version){main.removeAttribute('aria-busy');scheduleTeamPoll()}}
}
main.addEventListener('submit',async event=>{
  event.preventDefault()
  const formEl=event.target, action=formEl.dataset.action
  const data=Object.fromEntries(new FormData(formEl))
  if(action==='section-search'){
    const query=formEl.querySelector('input').value.trim().toLocaleLowerCase('pt-BR')
    const match=[...main.querySelectorAll('.team-nav__link')].find(el=>el.title.toLocaleLowerCase('pt-BR').includes(query))
    if(!match){announce('Nenhuma seção encontrada.');return}
    match.closest('details').open=true
    match.click()
    return
  }
  if(['team/revoke','team/role','team/transfer','team/profiles/suspend'].includes(action)&&!window.confirm(action==='team/transfer'?'Confirmar repasse do pedido #'+data.id+' ao profissional?':'Confirmar alteração de acesso da conta #'+data.userId+'?'))return
  if(action==='search'){location.hash=routeLink('catalogo',{...data,q:data.q.trim()});return}
  if(formEl.getAttribute('aria-busy')==='true')return
  const button=event.submitter||formEl.querySelector('button:not([type]),button[type=submit]')
  button.disabled=true
  formEl.setAttribute('aria-busy','true')
  announce('Processando…')
  button.disabled=true
  try{
    if(action==='team/enroll'){
      const {enrollTeam}=await import('./team.js')
      await enrollTeam(api,data)
      teamUiState={}
      announce('Acesso da equipe ativado.')
      if(location.hash!=='#equipe')location.hash='#equipe';else await render()
      return
    }
    if(action==='team/users/search'){
      const result=await api('team/users?q='+encodeURIComponent(data.query||''))
      teamUiState.searchResults=result.users
      await render()
      announce('Busca de contas concluída.')
      return
    }
    if(action.startsWith('team/')){
      const result=await api(action,data)
      if(action==='team/invite')teamUiState.lastInvite=result.inviteUrl
      if(['team/tickets/reply','team/tickets/note','team/tickets/transfer','team/tickets/resolve','team/tickets/close'].includes(action)){teamUiState.view='tickets';teamUiState.ticket=await api('team/ticket?id='+encodeURIComponent(data.ticketId))}
      if(action==='team/tickets/release'){teamUiState.view='tickets';teamUiState.ticket=null}
      if(action==='team/logout')teamUiState={}
      await render()
      announce(({
        'team/invite':'Convite criado. Envie o link apenas à pessoa selecionada.',
        'team/logout':'Acesso da equipe encerrado.',
        'team/tickets/reply':'Resposta enviada ao cliente.',
        'team/tickets/note':'Nota interna adicionada.',
        'team/tickets/transfer':'Chamado transferido.',
        'team/tickets/release':'Chamado devolvido à fila.',
        'team/tickets/resolve':'Chamado marcado como resolvido.',
        'team/tickets/close':'Chamado fechado.',
        'team/categories':'Categorias atualizadas.',
        'team/revoke':'Acesso revogado.',
        'team/profiles/approve':'Perfil aprovado.',
        'team/profiles/suspend':'Perfil suspenso.',
        'team/services/decision':'Análise do anúncio concluída.',
        'team/disputes/resume':'Pedido retomado.'
      })[action]||'Operação concluída.')
      return
    }
    if(action==='services'){
      if(data.id)data.id=Number(data.id)
      data.price=Math.round(Number(data.price)*100);data.days=Number(data.days)
      const saved=await api('services',data)
      let idField=formEl.querySelector('[name="id"]')
      if(!idField){idField=document.createElement('input');idField.type='hidden';idField.name='id';formEl.prepend(idField)}
      idField.value=String(saved.id)
      await saveServiceImages(formEl,saved.id,api)
      announce('Rascunho e imagens salvos.')
      await render()
      return
    }
    if(data.id)data.id=Number(data.id)
    if(data.thread)data.thread=Number(data.thread)
    if(action==='services'){data.price=Math.round(Number(data.price)*100);data.days=Number(data.days)}
    if(action==='order-action'&&data.share)data.share=Number(data.share)
    if(action==='orders'){data.price=Number(data.price);data.days=Number(data.days)}
    if(action==='rate')data.stars=Number(data.stars)
    const result=await api(action,data)
    if(action==='change-password'&&user?.must_change_password){location.hash='#painel';await render();return}
    if(action==='recovery-code'){
      const output=document.querySelector('#recovery-output')
      output.hidden=false
      output.textContent=result.code
      formEl.reset()
      return
    }
    if(action==='stripe/invoice'){
      if(new URL(result.url).origin!=='https://invoice.stripe.com')throw Error('Fatura indisponível.')
      location.assign(result.url)
      return
    }
    if(action==='checkout'||(action==='stripe/connect'&&result.url)){location.assign(trustedCheckoutUrl(result.url,action==='stripe/connect'));return}
    if(action==='orders'){location.hash=routeLink('pedidos',{id:result.id});announce('Solicitação enviada ao profissional.');return}
    const {route,params}=locationState()
    const next=['order-action','rate'].includes(action)?routeLink('pedidos',{tipo:params.get('tipo'),id:data.id}):action.startsWith('auth/')?'#'+destination(route,params):action==='messages'?routeLink('mensagens',{thread:data.thread}):location.hash
    if(next!==location.hash)location.hash=next
    else await render()
    announce(({'messages':'Mensagem enviada.','tickets':'Chamado aberto.','reply':'Complemento enviado.','services':'Rascunho salvo.','auth/login':'Sessão iniciada.','auth/register':'Conta criada.','submit-service':'Enviado para publicação.','order-action':'Pedido atualizado.','rate':'Avaliação publicada.','change-password':'Senha alterada. Você pode gerar um novo código de recuperação.','logout-others':'Outras sessões encerradas.','auth/recover':'Acesso recuperado.','stripe/connect':'Recebimento habilitado.','service-action':'Anúncio atualizado.'})[action]||'Perfil salvo.')
   }catch(error){
    let message=formEl.querySelector('[role="alert"]')
    if(!message){message=document.createElement('p');message.className='form-error';message.setAttribute('role','alert');button.before(message)}
    message.textContent=error.message
    announce(error.message)
  }finally{button.disabled=false;formEl.removeAttribute('aria-busy')}
})
main.addEventListener('input',event=>{
  if(event.target.matches('[data-ticket-search]')){teamUiState.queueSearch=event.target.value;filterTeamQueue()}
})
main.addEventListener('change',event=>{
  if(event.target.matches('[data-ticket-filter]')){teamUiState.queueFilter=event.target.value;filterTeamQueue()}
})
main.addEventListener('click',async event=>{
  const button=event.target.closest('button')
  if(!button)return
  try{
    if(button.hasAttribute('data-menu-switch')){
      const root=button.closest('.team-admin')
      if(window.matchMedia('(max-width: 960px)').matches){
        const open=root.classList.toggle('drawer-open')
        root.querySelector('.team-scrim').hidden=!open
        root.querySelector('.team-content').inert=open
        root.querySelector(open?'.close-admin':'.team-header button').focus()
      }else root.classList.toggle('is-folded')
      return
    }
    if(button.hasAttribute('data-team-view')){
      main.querySelector('.drawer-open .close-admin')?.click()
      main.querySelectorAll('.admin-popup').forEach(el=>el.open=false)
      const view=button.dataset.teamView
      const target=main.querySelector('[data-team-section="'+view+'"]')
      if(!target)return
      teamUiState.view=view
      main.querySelectorAll('[data-team-section]').forEach(section=>{section.hidden=section!==target})
      main.querySelectorAll('[data-team-view]').forEach(item=>{
        const active=item.dataset.teamView===view&&item.classList.contains('team-nav__link')
        item.classList.toggle('is-active',active)
        if(active)item.setAttribute('aria-current','page')
        else item.removeAttribute('aria-current')
      })
      target.querySelector('h2')?.focus({preventScroll:true})
    }else if(button.hasAttribute('data-categories')){
      const all=document.querySelector('#all-categories')
      all.hidden=!all.hidden
      button.setAttribute('aria-expanded',String(!all.hidden))
      button.innerHTML=(all.hidden?'Ver todas ':'Recolher ')+icon('arrow')
    }else if(button.hasAttribute('data-refresh'))await render()
    else if(button.dataset.chat){const thread=await api('conversations',{service:Number(button.dataset.chat)});location.hash=routeLink('mensagens',{thread:thread.id})}
    else if(button.hasAttribute('data-logout')){await api('logout',{});location.hash='catalogo';announce('Sessão encerrada.')}
    else if(button.dataset.favorite){await api('favorites',{id:Number(button.dataset.favorite),saved:button.dataset.saved==='true'});await render();announce('Favoritos atualizados.')}
    else if(button.hasAttribute('data-team-auth')){
      const {authenticateTeam}=await import('./team.js')
      await authenticateTeam(api)
      await render()
      announce('Acesso da equipe autenticado.')
    }else if(button.dataset.teamClaim){
      button.disabled=true
      announce('Assumindo chamado…')
      await api('team/tickets/claim',{ticketId:Number(button.dataset.teamClaim)})
      teamUiState.view='tickets'
      teamUiState.ticket=await api('team/ticket?id='+encodeURIComponent(button.dataset.teamClaim))
      await render()
      announce('Chamado assumido. A conversa está aberta.')
    }else if(button.dataset.teamTicket){
      button.disabled=true
      announce('Abrindo conversa…')
      teamUiState.view='tickets'
      teamUiState.ticket=await api('team/ticket?id='+encodeURIComponent(button.dataset.teamTicket))
      await render()
      announce('Conversa carregada.')    }else if(button.hasAttribute('data-team-copy')){
      await navigator.clipboard.writeText(teamUiState.lastInvite)
      announce('Link do convite copiado.')
    }
  }catch(error){button.disabled=false;announce(error.message)}
})
window.addEventListener('hashchange',async event=>{
  canReturn=Boolean(event.oldURL)&&new URL(event.oldURL).origin===location.origin&&Boolean(new URL(event.oldURL).hash)
  await render()
  main.focus({preventScroll:true})
  const {route,params}=locationState()
  window.scrollTo(0,0)
})
render()
