import {enhanceServiceImageEditor,saveServiceImages} from './service-images.js'

if(location.pathname&&location.pathname!=='/'&&!location.hash){
  const service=/^\/servicos\/(\d+)$/.exec(location.pathname)
  if(service||['/ajuda','/legal','/sobre'].includes(location.pathname))history.replaceState(null,'','/#'+(service?'servico?id='+service[1]:location.pathname.slice(1)))
}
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
  chevron:'<path d="m6 9 6 6 6-6"/>',
  filters:'<path d="M3 7h3m4 0h11M3 17h11m4 0h3"/><circle cx="8" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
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
  lock:'<rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 5v2"/>',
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
    throw Object.assign(Error(result?.error || 'Não foi possível carregar os dados.'),{status:response.status})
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
  root.querySelectorAll('select:not([data-select-enhanced]):not([data-native])').forEach(native => {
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
    arrow.innerHTML = icon('chevron')
    trigger.append(value, arrow)
    const menu = document.createElement('div')
    menu.className = 'kyze-select__menu'
    const search = document.createElement('input')
    search.type = 'search'
    search.className = 'kyze-select__search'
    search.placeholder = 'Buscar opção…'
    search.setAttribute('aria-label', 'Buscar em ' + label)
    search.autocomplete = 'off'
    search.setAttribute('aria-controls', id)
    search.hidden = options.length <= 8
    const list = document.createElement('div')
    list.addEventListener('mousedown',event=>{if(event.target.closest('[role=option]'))event.preventDefault()},{signal})
    list.className = 'kyze-select__list'
    list.id = id
    list.tabIndex = -1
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
      if(!wrapper.classList.contains('is-open'))return
      const row=rows[active]
      const top=row.offsetTop
      if(top<list.scrollTop)list.scrollTop=top
      else if(top+row.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=top+row.offsetHeight-list.clientHeight
    }
    const nothing=document.createElement('p')
    nothing.className='choice-empty'
    nothing.textContent='Nenhuma opção encontrada.'
    nothing.setAttribute('role','status')
    nothing.hidden=true
    menu.append(nothing)
    const fold=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR')
    function filter(query) {
      const term = fold(query.trim())
      rows.forEach(row => { row.hidden = !fold(row.dataset.label).includes(term) })
      nothing.hidden=rows.some(row=>!row.hidden)
      const selectedIndex = rows.findIndex(row => row.getAttribute('aria-selected') === 'true' && !row.hidden)
      setActive(selectedIndex >= 0 ? selectedIndex : Math.max(0, rows.findIndex(row => !row.hidden)))
    }
    function close() {
      wrapper.classList.remove('is-open','by-key')
      typeahead=''
      clearTimeout(typeaheadTimer)
      search.value=''
      trigger.setAttribute('aria-expanded', 'false')
      trigger.removeAttribute('aria-activedescendant')
    }
    function open() {
      if (trigger.disabled) return
      widgets.forEach(widget => { if (widget.close !== close) widget.close() })
      const rect=trigger.getBoundingClientRect()
      const bottom=window.innerHeight-rect.bottom-(window.innerWidth<=900?102:20)
      const above=rect.top-110
      const flip=bottom<220&&above>bottom
      wrapper.classList.toggle('above',flip)
      wrapper.style.setProperty('--room',Math.max(128,Math.min(340,flip?above:bottom))+'px')
      wrapper.classList.add('is-open')
      trigger.setAttribute('aria-expanded', 'true')
      filter(search.value)
    }
    function choose(index) {
      if(!rows[index]||rows[index].hidden)return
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
      wrapper.classList.add('by-key')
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
        typeahead += fold(event.key)
        clearTimeout(typeaheadTimer)
        typeaheadTimer = setTimeout(() => { typeahead = '' }, 700)
        const found = options.findIndex((option, index) => !rows[index].hidden && fold(option.text.trim()).startsWith(typeahead))
        if (found >= 0) { if (!wrapper.classList.contains('is-open')) open(); setActive(found) }
      }
    }
    wrapper.addEventListener('focusout',event=>{
      if(event.relatedTarget&&!wrapper.contains(event.relatedTarget))close()
    },{signal})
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
function servicePage({service:s,reviews,owned,related=[],docs=[],saved}){
  const tiers=s.info?.packages||[]
  const choices=tiers.length?'<fieldset class="package-options"><legend>Escolha o pacote</legend>'+
    [{name:s.info.packageName||'Básico',price:s.price,days:s.days,revisions:s.info.revisions,scope:''},...tiers].map((p,i)=>
      `<label><input type="radio" name="packageIndex" value="${i}" data-tier="${esc(JSON.stringify(p))}" ${i?'':'checked'}><span><strong>${esc(p.name)} · ${money(p.price)}</strong><small>${esc(packageSummary(p))}</small>${p.scope?'<span>'+esc(p.scope)+'</span>':''}</span></label>`).join('')+'</fieldset>':''
  const gallery=s.images?.length?'<div class="service-gallery" aria-label="Galeria do serviço">'+s.images.map((image,index)=>'<a href="'+esc(image.url)+'" target="_blank" rel="noopener"><img src="'+esc(image.url)+'" alt="'+esc(s.title)+' · imagem '+(index+1)+'" loading="lazy" decoding="async"></a>').join('')+'</div>':''
  const details='<section class="surface">'+section('Sobre o serviço')+gallery+'<p class="body-copy">'+esc(s.description)+'</p><p class="byline">'+esc(s.name)+' · '+esc(s.category)+'</p>'+scopeInfo(tiers.length?{...s.info,packageName:'',revisions:'',attributes:Object.fromEntries(Object.entries(s.info.attributes||{}).filter(([k])=>k!=='Revisões'))}:s.info)+sellerInfo(s.profile)+reportLink('Anúncio #'+s.id,'Denunciar anúncio')+' · '+reportLink('Profissional #'+s.seller,'Denunciar profissional')+'</section>'
  let action=buttonLink(routeLink('entrar',{next:'servico?id='+s.id}),'Entrar para contratar')
  if(owned)action=buttonLink('#profissional','Gerenciar anúncio')
  else if(user)action=form('orders',choices+hidden('id',s.id)+hidden('price',s.price)+hidden('days',s.days)+hidden('scope',s.description)+hidden('title',s.title)+hidden('revision',s.revision||'')+area('O que você precisa?', 'brief',10,4000)+selectField('Uso de IA','ai',['Permitido','Não utilizar','Consultar antes'],'','Conforme o anúncio')+optional('Condições de sigilo','confidential')+'<p class="muted" data-tier-total aria-live="polite">Total da contratação · '+money(s.price)+' · '+esc(packageSummary({...s,revisions:s.info?.revisions}))+'</p>'+acceptance(docs),'Solicitar contratação')
  return '<a class="back" href="#catalogo">'+icon('back')+'Catálogo</a><h1>'+esc(s.title)+'</h1><div class="workspace">'+details+'<section class="surface">'+section('<span data-tier-price>'+money(s.price)+'</span>')+'<p>Prazo de entrega: <span data-tier-days>'+s.days+'</span> dia(s) após a confirmação do pagamento.</p>'+(!user||owned?choices:'')+(user&&!owned?'<button class="secondary" data-favorite="'+s.id+'" data-saved="'+!saved+'">'+(saved?'Remover dos favoritos':'Salvar nos favoritos')+'</button>':'')+action+(user&&!owned?'<button class="secondary contact" data-chat="'+s.id+'">'+icon('chat')+'Falar com o profissional</button>':'')+'</section></div>'+section('Avaliações')+(reviews.length?reviews.map(r=>'<article class="surface"><strong>'+r.stars+' / 5</strong><p>'+esc(r.body)+'</p>'+reportLink('Avaliação #'+r.request)+'</article>').join(''):note('Ainda não há avaliações publicadas.'))+(related.length?section('Serviços relacionados')+cards(related):'')
}
function recoveryPage(){
  return '<div class="auth-layout">'+brandArt+'<section class="auth-form"><h1>Recuperar conta</h1><p>Use o código gerado em Segurança. Cada código vale por 90 dias e funciona uma única vez.</p>'+form('auth/recover',input('E-mail','email','email','autocomplete="email"')+input('Código de recuperação','code','text','autocomplete="off"')+input('Nova senha','password','password','minlength="12" maxlength="128" autocomplete="new-password"'),'Recuperar acesso')+'<a href="#entrar">Voltar à entrada</a></section></div>'
}
function securityPage(others){
  const passwordForm=form('change-password',
    input('Senha atual','password','password','autocomplete="current-password"')+
    input('Nova senha','newPassword','password','autocomplete="new-password" minlength="12" maxlength="128"')+
    note('Use pelo menos 12 caracteres. Ao salvar, as outras sessões serão encerradas e o código de recuperação anterior perderá a validade.'),
    'Alterar senha')

  return back+'<h1>Segurança</h1><section class="surface sessions">'+section('Sessões ativas')+note(others?'Outras sessões conectadas: '+others+'.':'Apenas esta sessão está conectada.')+(others?form('logout-others','','Encerrar outras sessões'):'')+'</section><section class="surface sessions">'+section('Alterar senha')+passwordForm+'</section><section class="surface">'+section('Código de recuperação')+note('Guarde o código fora da Kyze. Ele permite definir uma nova senha e perde a validade após o uso ou a emissão de outro código.')+form('recovery-code',input('Senha atual','password','password','autocomplete="current-password"'),'Gerar código')+'<output class="body-copy" id="recovery-output" hidden></output></section>'
}
const orderStatus={info_requested:'Aguardando informações',info_provided:'Informações enviadas',requested:'Aguardando profissional',awaiting_payment:'Aguardando pagamento',in_progress:'Em execução',revision_requested:'Revisão solicitada',delivered:'Entrega em análise',disputed:'Em mediação',completed:'Concluído',cancelled:'Cancelado'}
function orderPage({orders,events,paymentsEnabled,sellerShare,connected,testMode}){
  const params=locationState().params
  const filter=params.get('tipo')||'todos'
  const selected=Number(params.get('id'))
  const visible=orders.filter(r=>selected?r.id===selected:filter==='compras'?r.buyer===user.id:filter==='vendas'?r.seller===user.id:true)
  const tabs='<nav class="order-tabs" aria-label="Filtrar pedidos">'+[['todos','Todos'],['compras','Minhas compras'],['vendas','Minhas vendas']].map(([value,label])=>'<a href="'+routeLink('pedidos',{tipo:value})+'" '+(value===filter?'aria-current="page"':'')+'>'+label+'</a>').join('')+'</nav>'
  const articles=visible.map(r=>{
    const buyer=r.buyer===user.id
    const key=hidden('id',r.id)
    const change=(action,label,description)=>form('order-action',key+hidden('action',action)+(description?area(description,'note',1,4000):hidden('note',label)),label)
    const controls=[]
    const inWork=r.payment==='paid'&&['revision_requested','in_progress'].includes(r.status)
    const stage=inWork&&r.needs_info?'Aguardando informações':inWork&&buyer&&r.status==='in_progress'?'Aguardando entrega':orderStatus[r.status]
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
      if(inWork){
        if(r.needs_info&&buyer)controls.push(change('provide_info','Enviar informações','Resposta ao profissional'))
        if(r.needs_info&&!buyer)controls.push(note('Aguarde a resposta do cliente para registrar a entrega.'))
        if(!r.needs_info&&!buyer)controls.push('<details class="item"><summary>Solicitar informações</summary>'+change('ask_info','Enviar pergunta','Do que você precisa para continuar?')+'</details>')
      }
      if(!buyer&&inWork&&!r.needs_info)controls.push(change('deliver','Registrar entrega','Entrega e orientações de acesso'))
      if(buyer&&r.status==='delivered')controls.push(change('complete','Aceitar entrega'),change('revise','Solicitar revisão','O que deve ser ajustado?'))
      if(['revision_requested','in_progress','delivered'].includes(r.status))controls.push(change('dispute','Abrir disputa','Descreva o problema'))
      if(buyer&&r.status==='completed'&&!r.stars)controls.push(form('rate',key+'<div class="field-select"><span>Nota</span><select name="stars" aria-label="Nota">'+[5,4,3,2,1].map(i=>'<option>'+i+'</option>').join('')+'</select></div>'+area('Avaliação','body',3,2000),'Avaliar serviço'))
    }
    const history=events.filter(e=>e.request===r.id).map(e=>'<article class="bubble"><strong>'+esc(orderStatus[e.status]||e.status)+'</strong><p>'+esc(e.note)+'</p><small>'+esc(localDate(e.created))+'</small></article>').join('')
    return '<details class="surface item" '+(r.id===selected?'open':'')+'><summary>#'+r.id+' · '+esc(r.title)+' <small>'+esc(stage)+'</small></summary><p>'+esc(buyer?r.seller_name:r.buyer_name)+' · '+money(r.price)+' · '+r.days+' dia(s)</p>'+section('Escopo contratado')+'<p class="body-copy">'+esc(r.scope)+'</p>'+section('Briefing')+'<p class="body-copy">'+esc(r.brief)+'</p>'+orderDetails(r)+history+controls.join('')+'</details>'
  })
  return back+'<h1>Pedidos</h1>'+tabs+(articles.join('')||(orders.length?empty('bag','Nenhum pedido nesta seleção.'):empty('bag','Você ainda não tem pedidos.','Solicite um serviço pelo catálogo.',buttonLink('#catalogo','Explorar serviços'))))
}
function cards(services) {
  return '<div class="service-grid">'+services.map(s=>{
    const saved=panel?.favorites?.some(f=>f.id===s.id)
    const favorite=user&&panel?'<button class="icon-button" aria-label="'+(saved?'Remover dos favoritos':'Salvar nos favoritos')+'" aria-pressed="'+saved+'" data-favorite="'+s.id+'" data-saved="'+!saved+'">'+icon('heart')+'</button>':''
    const thumbnail=s.images?.[0]?'<img class="service-card__image" src="'+esc(s.images[0].url)+'" alt="" loading="lazy" decoding="async">':''
    return '<article class="service-card">'+thumbnail+'<div class="card-top"><span class="pill">'+esc(s.category)+'</span>'+favorite+'</div><h3><a href="/servicos/'+s.id+'">'+esc(s.title)+'</a></h3><p class="body-copy">'+esc(s.description)+'</p><p class="byline">'+esc(s.name)+esc([s.country,s.mode,s.rating?'★ '+Number(s.rating).toFixed(1):''].filter(Boolean).map(v=>' · '+v).join(''))+'</p><div class="price-row"><strong>'+(s.packageCount?'A partir de ':'')+money(s.price)+'</strong><span>'+icon('clock')+s.days+' '+(s.days===1?'dia':'dias')+'</span></div>'+buttonLink('#servico?id='+s.id,'Ver serviço')+(user?'<button class="secondary" data-chat="'+s.id+'">'+icon('chat')+'Conversar</button>':buttonLink('#entrar','Entre para salvar'))+'</article>'
  }).join('')+'</div>'
}
function catalog(cat,params) {
  const entries = cat.categories || (categories.length ? categories : featured.map(([value])=>value))
  const q=params.get('q')||'', category=params.get('category')||''
  const maxPrice=params.get('maxPrice')||'', days=params.get('days')||'', sort=params.get('sort')||''
  const filters=Object.fromEntries([...params].filter(([k,v])=>v&&(Object.hasOwn(filterNames,k)||k.startsWith('attr.'))))
  facets=cat.facets||[]
  const url = updates => esc(routeLink('catalogo',{...filters,...updates}))
  const ordering=[['','Relevância'],['recent','Mais recentes'],['price','Menor preço'],['expensive','Maior preço'],['rating','Melhor avaliação'],['popular','Popularidade'],['fast','Menor prazo']]
  const advanced=filtersUI(filters,ordering,panel?.settings)
  const categoryTile = ([value,label,symbol]) => '<a class="category-tile" href="'+url({category:value})+'" '+(category===value?'aria-current="true"':'')+'>'+icon(symbol)+'<span>'+esc(label)+'</span>'+icon('diagonal')+'</a>'
  const finder = '<form id="catalog-search" class="finder" data-action="search"><label class="query">'+icon('search')+'<input list="suggestions" autocomplete="off" name="q" aria-label="Buscar serviço ou profissional" type="search" maxlength="500" value="'+esc(q)+'" placeholder="Qual serviço você procura?"><datalist id="suggestions">'+searchHistory().map(t=>'<option value="'+esc(t)+'"></option>').join('')+'</datalist></label><div class="category-select"><select aria-label="Categoria" name="category"><option value="">Todas as categorias</option>'+options(category,entries)+'</select></div><button>Buscar '+icon('arrow')+'</button>'+advanced+'</form>'
  const filtered=Object.keys(filters).length>0
  const resultTitle = filtered?'Resultados da busca':'Serviços disponíveis'
  return (filtered?'<h1 class="results-title">Pesquisar serviços</h1>':'<section class="hero"><div class="hero-content"><p class="hero-eyebrow"><span aria-hidden="true"></span> KYZE  /  SERVIÇOS DIGITAIS</p><h1>Encontre quem<br><em>faz acontecer.</em></h1><p>Compare serviços, combine a entrega e contrate o freelancer certo para o seu projeto.</p><a class="hero-cta" href="#profissional">Sou profissional '+icon('arrow')+'</a></div><div class="hero-stage" data-motion="off" aria-hidden="true"><div class="hero-stage__object"><span class="hero-layer layer-back"></span><span class="hero-layer layer-middle"></span><div class="hero-glass"><span class="hero-glass__eyebrow">KYZE  /  FREELANCERS</span><div class="hero-mark"><img src="/simbolo.png" alt=""></div><span class="hero-glass__caption">Do briefing<br><strong>à entrega.</strong></span></div><span class="hero-float hero-float--top">'+icon('design')+' Design gráfico</span><span class="hero-float hero-float--bottom">'+icon('code')+' Desenvolvimento</span></div></div></section>')+finder+
    (filtered?'':'<section class="categories">'+section('Explore por categoria','<button class="text-button" data-categories aria-expanded="false" aria-controls="all-categories">Ver todas '+icon('arrow')+'</button>')+
    '<div class="category-grid">'+featured.filter(([value])=>entries.includes(value)).map(categoryTile).join('')+'</div><div id="all-categories" class="all-categories" hidden>'+entries.map(c=>'<a href="'+url({category:c})+'">'+esc(c)+'</a>').join('')+'</div></section>')+
    '<section class="listings">'+section(resultTitle+(cat.error?'':' <span class="result-count">'+cat.total+'</span>'),filtered?'<a class="text-button" href="#catalogo">Limpar filtros ×</a>':'')+
    (cat.correction?'<p>Resultados para <a href="'+url({q:cat.correction})+'">'+esc(cat.correction)+'</a></p>':'')+
    (filtered?'<div class="chips">'+Object.entries(filters).map(([k,v])=>'<a class="pill" href="'+url(Object.fromEntries(Object.keys(filters).filter(x=>x===k||k==='category'&&x.startsWith('attr.')).map(x=>[x,''])))+'">'+esc(filterNames[k]||k.slice(5))+' · '+esc(v)+' ×</a>').join('')+'</div>':'')+
    (cat.error?empty('support','Não foi possível carregar os serviços.',esc(cat.error),'<button data-refresh>Tentar novamente</button>'):cat.services.length?cards(cat.services):filtered?empty('search','Nenhum serviço encontrado','Tente outro termo ou escolha uma categoria diferente.'):empty('bag','O catálogo aguarda os primeiros serviços.','Ofereça seu trabalho na Kyze e prepare seu primeiro anúncio.',buttonLink('#profissional','Oferecer um serviço '+icon('diagonal'))))+
    '<nav class="pagination" aria-label="Páginas de serviços">'+(cat.page>1?buttonLink(routeLink('catalogo',{...filters,page:cat.page-1}),'Anterior'):'')+(cat.more?buttonLink(routeLink('catalogo',{...filters,page:cat.page+1}),'Próxima página'):'')+'</nav></section>'
}

const optional=(label,name,value='',extra='')=>`<label><span class="field-label">${esc(label)}</span><input name="${esc(name)}" value="${esc(value)}" maxlength="180" ${extra}></label>`
const selectField=(label,name,entries,current='',first='Qualquer')=>`<label><span class="field-label">${esc(label)}</span><select data-native name="${esc(name)}" aria-label="${esc(label)}">${(first===null?entries:[['',first],...entries]).map(x=>{const [v,t]=Array.isArray(x)?x:[x,x];return `<option value="${esc(v)}" ${v===current?'selected':''}>${esc(t)}</option>`}).join('')}</select></label>`
const check=(label,k,on=false)=>`<label class="check"><input type="checkbox" name="${k}" ${on?'checked':''}> ${label}</label>`
const legalLink=(slug,title)=>`<a href="#legal?slug=${slug}" target="_blank" rel="noopener">${title}</a>`
const acceptance=(docs=[],internal=false)=>docs.length?`<div class="agreement"><label class="check"><input type="checkbox" required name="signature" value="${esc(docs.map(d=>d.id+'-'+d.digest).join(','))}"><span>Li e aceito as condições indicadas${docs.some(d=>d.slug==='privacidade')?' e estou ciente da política de privacidade':''}.</span></label><small>${docs.map(d=>internal?esc(d.title)+' v'+d.version:legalLink(d.slug,esc(d.title)+' v'+d.version)).join(' · ')}${docs.some(d=>d.status!=='published')?' · Minuta em revisão':''}</small></div>`:''
const remember=(k,value)=>{try{if(value==null)localStorage.removeItem('kyze.'+k);else localStorage.setItem('kyze.'+k,value)}catch{}}
const recalled=k=>{try{return localStorage.getItem('kyze.'+k)||''}catch{return ''}}
const methodLabel=k=>recalled('method')===k?'<small class="last-method">Último acesso</small>':''
const brandArt=`<div class="auth-art" aria-hidden="true"><img src="/simbolo.png" alt=""><div><span>KYZE / SERVIÇOS DIGITAIS</span><strong>Do briefing<br>à entrega.</strong></div></div>`
function auth(register,target,access={}){
  const params=locationState().params,next={next:target},flow=access.pending
  const email=input('E-mail','email','email','autocomplete="username" placeholder="voce@exemplo.com"')
  const signup=flow?!flow.registered:register
  const fields=signup?input('Nome público','name','text','autocomplete="nickname" minlength="2" maxlength="60"')+(flow?'':email)+input('Senha','password','password','autocomplete="new-password" minlength="12" maxlength="128" aria-describedby="password-help"')+'<small id="password-help">Use pelo menos 12 caracteres.</small>'+acceptance(access.docs):flow?'':email+input('Senha','password','password','autocomplete="current-password"')
  const social=(access.providers||[]).filter(p=>p==='apple'||p==='google').map(p=>`<a class="provider ${p}" href="/api/identity/${p}/start"><span>Continuar com ${p==='apple'?'Apple':'Google'}</span>${methodLabel(p)}${icon('diagonal')}</a>`).join('')
  const mail=form(flow?'auth/social':register?'auth/register':'auth/login',fields,signup?'Criar minha conta':flow?'Confirmar entrada com '+(flow.provider==='apple'?'Apple':'Google'):'Entrar')
  return `<div class="auth-layout">${brandArt}<section class="auth-form"><a class="back" href="#catalogo">${icon('back')}Explorar serviços</a><h1>${signup?'Criar conta':'Entrar na Kyze'}</h1>
    ${params.get('erro')?'<p role="alert">O provedor não confirmou a entrada. Tente novamente ou use seu e-mail.</p>':''}
    ${flow?mail:social+(register&&!social?mail:`<details class="email-method" ${register?'open':''}><summary class="provider">${icon('mail')}Continuar com e-mail${methodLabel('email')}</summary>${mail}${register?'':'<a href="#recuperar">Recuperar acesso</a>'}</details>`)+`
    <p>${register?'Já tem uma conta?':'Sua primeira vez aqui?'} <a href="${esc(routeLink(register?'entrar':'cadastro',next))}">${register?'Entrar':'Criar conta'}</a></p>`}
    <small>${legalLink('privacidade','Privacidade')} · ${legalLink('termos','Termos de uso')}</small></section></div>`
}
const modes=[['remoto','Remoto'],['presencial','Presencial']]
const avail=[['livre','Disponível'],['ocupado','Agenda cheia']]
const regions=['Norte','Nordeste','Centro-Oeste','Sudeste','Sul']
const subdivisions={BR:'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO',PT:'01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 17 18 20 30',US:'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'}
const codes='BR PT US AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ')
const countryNames=new Intl.DisplayNames(['pt-BR'],{type:'region'})
const countryOptions=codes.map(k=>[k,countryNames.of(k)])
const stateField=(country,state)=>subdivisions[country]?selectField('Estado ou divisão','state',subdivisions[country].split(' '),state,'Todas'):optional('Estado ou divisão (código)','state',state,'placeholder="SP"')
const geo=(v={})=>selectField('País de residência','country',countryOptions,v.country,'Todos os países')+'<div data-subdivisions>'+stateField(v.country,v.state)+'</div>'+optional('Idiomas','languages',v.languages,'placeholder="Português"')
function dynamicFields(facets,category,values={},prefix='attr.'){
  return (facets?.find(x=>x.name===category)?.attributes||[]).filter(k=>prefix==='attr.'||k!=='Revisões').map(k=>optional(k,prefix+k,values[prefix+k])).join('')
}
let facets=[],suggestTimer,messageTimer,suggestGeneration=0
const filterNames={q:'Busca',category:'Categoria',maxPrice:'Até R$',minPrice:'A partir de R$',days:'Prazo máximo',sort:'Ordem',country:'Residência',state:'Estado',region:'Região',market:'Atende',mode:'Modalidade',languages:'Idioma',availability:'Agenda',specialty:'Especialidade',subcategory:'Subcategoria',rating:'Nota mínima',verified:'Verificação',area:'Área de atuação',city:'Cidade',international:'Internacional'}
function filtersUI(v,ordering,preferred){
  return `<details class="search-settings"><summary>${icon('filters')}Filtros e ordenação${icon('chevron')}</summary><div class="filter-grid">
    ${selectField('Ordenar por','sort',ordering,v.sort,null)}
    ${optional('Preço mínimo (R$)','minPrice',v.minPrice,'type="number" min="1" max="1000000"')}
    ${optional('Preço máximo (R$)','maxPrice',v.maxPrice,'type="number" min="1" max="1000000"')}
    ${optional('Prazo máximo (dias)','days',v.days,'type="number" min="1" max="365"')}
    ${selectField('Nota mínima','rating',['5','4','3','2','1'],v.rating)}
    ${optional('Subcategoria','subcategory',v.subcategory)}${optional('Especialidade','specialty',v.specialty)}
    ${selectField('Disponibilidade','availability',avail,v.availability)}${selectField('Modalidade','mode',modes,v.mode)}
    ${selectField('País atendido','market',countryOptions,v.market,'Todos os países')}${geo(v)}
    ${selectField('Região do Brasil','region',regions,v.region)}${optional('Cidade publicada','city',v.city)}
    ${optional('Área de atuação','area',v.area)}${selectField('Atende no exterior','international',[['sim','Sim']],v.international)}
    ${selectField('Perfil','verified',[['sim','Com verificação']],v.verified)}
    <div class="filter-grid dynamic" data-attributes>${dynamicFields(facets,v.category,v)}</div></div>
    <p class="muted">A relevância considera o texto e a especialidade. Agenda, avaliações, prazo e preço ajudam no desempate. Popularidade considera pedidos pagos e concluídos.</p>
    <div class="actions-row"><button type="submit">Aplicar filtros</button><a href="#catalogo">Limpar filtros</a>${preferred?.country?buttonLink(routeLink('catalogo',{...v,market:preferred.country,country:preferred.preference==='nacional'?preferred.country:'',state:preferred.preference==='nacional'?preferred.state:'',languages:preferred.languages,international:preferred.preference==='internacional'?'sim':''}),'Usar preferências'):''}</div></details>`
}
function profileFields(p){
  const v=panel.info||{}
  const items=[['Habilidades','skills'],['Especialidades','specialty'],['Experiência','experience'],['Portfólio público','portfolio'],['Cidade pública (opcional)','city'],['Área de atuação','area'],['Países atendidos (BR, PT, US)','markets']]
  const published=panel.services?.some(s=>s.status==='published')
  const step=!p?0:p.status==='approved'?(published?3:2):1
  const guide=!p?'Apresente seu trabalho':p.status==='suspended'?'Consulte o atendimento sobre seu perfil':p.status!=='approved'?'Seu perfil está em análise':published?'Seu perfil está no catálogo':'Prepare seu primeiro anúncio'
  return `<div class="steps"><strong>${guide}</strong><ol class="profile-progress" aria-label="Progresso profissional">${['Perfil','Verificação','Publicação'].map((label,index)=>`<li class="${index<step?'complete':''}" ${index===step?'aria-current="step"':''}><span>${index<step?'✓':index+1}</span>${label}</li>`).join('')}</ol></div>
  ${area('Apresentação profissional','bio',20,2000,p?.bio)}
  <div class="filter-grid">${items.map(([l,k])=>optional(l,k,v[k])).join('')}${geo(v)}
  ${selectField('Modalidades','mode',[...modes,['ambos','Remoto e presencial']],v.mode,'Não informado')}
  ${selectField('Agenda','availability',avail,v.availability,'Não informada')}
  ${selectField('Atendimento internacional','international',[['sim','Sim']],v.international,'Não indicado')}</div>
  <small>Essas informações são públicas. Informe somente a cidade, sem endereço residencial.</small>
  ${acceptance(panel.docs)}`
}
function packageSummary(p){
  return p.days+(p.days===1?' dia':' dias')+(p.revisions!==undefined&&p.revisions!==''?' · Revisões incluídas '+p.revisions:'')
}
function readPackages(data){
  const tiers=[]
  for(let i=0;i<2;i++){
    const p={}
    for(const key of ['name','price','days','revisions','scope']){
      const field='tier'+i+'.'+key
      p[key]=String(data[field]??'').trim()
      delete data[field]
    }
    if(Object.values(p).every(v=>!v))continue
    if(Object.values(p).some(v=>!v))throw Error('Preencha todos os campos do pacote adicional '+(i+1)+' ou deixe o grupo vazio.')
    tiers.push({...p,price:Math.round(Number(p.price)*100),days:Number(p.days),revisions:Number(p.revisions)})
  }
  return tiers
}
function tierFields(p={},i){
  const key='tier'+i+'.'
  return `<fieldset class="package-edit"><legend>Pacote adicional ${i+1}</legend>
    <div class="filter-grid">${optional('Nome do pacote',key+'name',p.name)}
    ${optional('Valor total (R$)',key+'price',p.price?(p.price/100).toFixed(2):'','type="number" min="0.01" max="1000000" step="0.01"')}
    ${optional('Prazo (dias)',key+'days',p.days,'type="number" min="1" max="365"')}
    ${optional('Revisões',key+'revisions',p.revisions,'type="number" min="0" max="99"')}</div>
    <label><span class="field-label">O que este pacote acrescenta</span><textarea name="${key}scope" minlength="5" maxlength="500">${esc(p.scope||'')}</textarea></label></fieldset>`
}
function listingFields(s){
  const v=s.info||{}
  return `<div class="filter-grid">${[['Pacote','packageName'],['Subcategoria','subcategory'],['Palavras-chave','tags'],['Revisões incluídas','revisions'],['O que o cliente precisa enviar','requirements'],['Perguntas frequentes','faq'],['Licença e direitos de uso','license'],['Uso previsto de IA','ai']].map(([l,k])=>optional(l,k,v[k],k==='revisions'?'type="number" min="0" max="99"':'')).join('')}</div>
  <div class="filter-grid" data-attributes>${dynamicFields(panel.facets,s.category||categories[0],Object.fromEntries(Object.entries(v.attributes||{}).map(([k,val])=>['spec.'+k,val])),'spec.')}</div>
  <details class="item" ${v.packages?.length?'open':''}><summary>Pacotes adicionais</summary>
  <p>O preço e o prazo de cada pacote substituem os valores básicos. Deixe todos os campos em branco para remover uma opção.</p>
  ${[0,1].map(i=>tierFields(v.packages?.[i],i)).join('')}</details>
  <p>Confira ${legalLink('proibidos','serviços restritos')} e ${legalLink('ia','uso de IA')} antes de publicar.</p><button type="button" class="secondary" data-preview>Pré-visualizar anúncio</button>`
}
function detailsList(items){
  return '<dl class="facts">'+items.filter(([,v])=>v!==undefined&&v!==null&&v!=='').map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>'
}
const reportLink=(entity,label='Denunciar')=>'<a class="text-button" href="'+esc(routeLink('denuncia',{entity}))+'">'+label+'</a>'
const pictures=items=>(items||[]).map(i=>`<img class="profile-${i.kind}" src="/api/attachments?id=${i.id}" alt="${i.kind==='foto'?'Foto profissional':'Capa do perfil'}">`).join('')
function scopeInfo(v={}){
  return detailsList([['Pacote',v.packageName],['Entregas adicionais',v.packageScope],['Revisões',v.revisions],['Requisitos',v.requirements],['Licença',v.license],['Uso de IA',v.ai],['Perguntas frequentes',v.faq],...Object.entries(v.attributes||{})])
}
function sellerInfo(p={}){
  return pictures(p.pictures)+detailsList([['Apresentação',p.bio],['Localização pública',[p.city,p.state,p.region,p.country].filter(Boolean).join(' · ')],['Área de atuação',p.area],['Idiomas',p.languages],['Atendimento',p.mode],['Experiência',p.experience],['Habilidades',p.skills],['Especialidades',p.specialty],['Portfólio',p.portfolio],['Países atendidos',p.markets]])
}
function overview(pro=false){
  if(!panel?.counts)return ''
  const c=panel.counts
  return `<div class="metric-row">${(pro?[['Vendas pagas',c.sales],['Repasses confirmados',money(c.transferred)]]:[['Em andamento',c.active],['Favoritos',panel.favorites?.length||0],['Avisos não lidos',c.unread]]).map(([l,v])=>`<div><small>${l}</small><strong>${v}</strong></div>`).join('')}</div>
  <section class="surface recent"><h2>${pro?'Vendas recentes':'Atividade recente'}</h2>${panel.orders.filter(r=>!pro||r.sale).slice(0,5).map(r=>`<a href="#pedidos?id=${r.id}"><strong>${esc(r.title)}</strong> ${esc(orderStatus[r.status])} · ${money(r.price)}${r.transferred&&r.sale?' · Repasse '+money(r.cents):''}</a>`).join('')||'<p>Sem pedidos por enquanto.</p>'}
  ${panel.recent.map(r=>`<a href="${esc(r.link)}">${esc(r.label)} <small>${esc(localDate(r.created))}</small></a>`).join('')}<a href="#avisos">Ver notificações →</a></section>`
}
const filesUI=files=>(typeof files==='string'?JSON.parse(files):files||[]).map(i=>`<a href="/api/attachments?id=${Number(i.id||i)}" target="_blank" rel="noopener">Abrir anexo #${Number(i.id||i)}</a>`).join(' · ')
const attachment=(kind,target)=>form('attachments',hidden('kind',kind)+hidden('target',target)+'<label>Imagem · até 500 KB<input required type="file" accept="image/jpeg,image/png,image/webp" data-file></label><img hidden class="attachment-preview" alt="Prévia do anexo">','Enviar '+(kind==='foto'||kind==='capa'?kind:'anexo'))
const fileData=file=>new Promise((resolve,reject)=>{
  if(!file||file.size>512000)return reject(Error('Selecione uma imagem de até 500 KB.'))
  const reader=new FileReader()
  reader.onload=()=>resolve(reader.result)
  reader.onerror=()=>reject(Error('Não foi possível abrir o arquivo.'))
  reader.readAsDataURL(file)
})
function orderDetails(r){
  const snapshot=JSON.parse(r.details||'{}')
  return `<a href="#pedidos?id=${r.id}">Abrir pedido #${r.id}</a>${scopeInfo(snapshot.info)}${detailsList([['Condição de IA',snapshot.ai],['Sigilo',snapshot.confidential],['Pagamento',({pending:'Pendente',paid:'Confirmado',chargeback:'Em contestação',refunded:'Reembolsado'})[r.payment]]])}
  ${(snapshot.documents||[]).map(d=>'<a href="#legal?id='+d.id+'">Documento #'+d.id+' v'+d.version+'</a>').join(' · ')}
  ${r.refunded_amount?'<p>Reembolso confirmado pela Stripe · '+money(r.refunded_amount)+'</p>':''}
  ${r.payment==='refunded'?note('O prazo de crédito depende da instituição de pagamento.'):r.status==='disputed'?note('A equipe analisa o pedido. Registre evidências ou acompanhe o atendimento.'):r.payment==='paid'?note('Para solicitar reembolso, envie o motivo ao atendimento. Se houver desacordo durante a entrega, abra uma disputa.'):r.has_checkout&&r.status==='awaiting_payment'?note('Com cobrança aberta, solicite o cancelamento pelo atendimento.'):''}
  <div class="actions-row">${legalLink('cancelamento','Política de cancelamento e reembolso')}${legalLink('disputa','Mediação')}<a href="#atendimento?pedido=${r.id}">Atendimento sobre este pedido</a></div>
  ${filesUI(r.files)}${!['completed','cancelled'].includes(r.status)?'<details class="item"><summary>Comunicação e evidências</summary>'+form('order-note',hidden('id',r.id)+area('Mensagem às partes','note',1,4000),'Registrar no pedido')+attachment('pedido',r.id)+'</details>':''}`
}

function editor(s={}) {
  const images=(s.images||[]).map(image=>'<li class="service-image-thumb" data-image-id="'+Number(image.id)+'"><img src="'+esc(image.url)+'" alt="Imagem do anúncio" loading="lazy"><div><button type="button" class="secondary" data-image-up aria-label="Mover imagem para cima">↑</button><button type="button" class="secondary" data-image-down aria-label="Mover imagem para baixo">↓</button><button type="button" class="secondary" data-image-remove>Remover</button></div></li>').join('')
  const uploader='<section class="service-image-editor" data-image-editor><div class="service-image-heading"><h3>Imagens do serviço</h3><span data-image-count>0 / 6 imagens</span></div><p>Até 6 imagens JPEG, PNG ou WebP. Cada imagem pode ter até 8 MB após a compressão.</p><input class="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" multiple data-image-files aria-label="Escolher imagens do serviço"><div class="service-image-drop" data-image-drop tabindex="0" role="button" aria-label="Solte imagens aqui ou escolha arquivos"><strong>Arraste imagens para esta área</strong><span>Você também pode selecionar arquivos abaixo.</span></div><button type="button" class="secondary" data-image-pick>Escolher imagens</button><ol class="service-image-list" data-image-list aria-label="Imagens selecionadas">'+images+'</ol><p class="upload-progress" data-upload-progress role="status" aria-live="polite" hidden></p></section>'
  return form('services',(s.id?'<input type="hidden" name="id" value="'+s.id+'">':'')+
    input('Título','title','text','minlength="5" maxlength="100" value="'+esc(s.title)+'"')+
    area('Descrição','description',20,4000,s.description)+'<div class="field-select"><span>Categoria</span><select name="category" aria-label="Categoria">'+options(s.category)+'</select></div><div class="two-fields">'+
    input('Preço (R$)','price','number','step=".01" min=".01" max="1000000" value="'+(s.price?s.price/100:'')+'"')+
    input('Prazo (dias)','days','number','min="1" max="365" value="'+esc(s.days)+'"')+'</div>'+listingFields(s)+uploader,'Salvar rascunho')
}
function dashboard(teamAccess) {
  const destinations = [
    ['profissional','bag','Área profissional',panel.profile?profileStatus[panel.profile.status]:'Perfil e anúncios'],
    ['mensagens','chat','Mensagens','Conversas sobre serviços'],
    ['pedidos','bag','Pedidos','Contratações e entregas'],
    ['avisos','bell','Notificações','Atualizações da sua conta'],
    ['privacidade','user','Privacidade','Dados, preferências e solicitações'],
    ['seguranca','support','Segurança','Recuperação de conta'],
    ['atendimento','support','Atendimento','Acompanhar chamados']
  ]
  if(teamAccess?.staff||teamAccess?.bootstrapAvailable) destinations.push(['equipe','support','Painel da equipe','Acessos e operações Kyze'])
  return '<div class="page-head"><div><p class="context">Minha conta</p><h1>'+esc(user.name)+'</h1></div><button class="secondary" data-logout>Sair</button></div>'+overview()+'<div class="dashboard-grid">'+destinations.map(([route,symbol,label,desc])=>'<a class="destination" href="#'+route+'">'+icon(symbol)+'<h2>'+label+'</h2><p>'+esc(desc)+'</p>'+icon('diagonal')+'</a>').join('')+'</div>'+section('Favoritos')+(panel.favorites.length?cards(panel.favorites):empty('heart','Seus serviços favoritos ficam aqui.','Use o coração no catálogo para guardar um serviço.',buttonLink('#catalogo','Explorar serviços '+icon('arrow'))))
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
  return back+'<h1>Área profissional</h1>'+overview(true)+'<div class="workspace"><section class="surface">'+section('Perfil profissional',p?'<span class="pill">'+esc(profileStatus[p.status])+'</span>':'')+form('professional',profileFields(p),p?'Salvar apresentação':'Solicitar perfil')+(p?'<details class="item"><summary>Foto e capa</summary>'+pictures(panel.pictures)+attachment('foto',user.id)+attachment('capa',user.id)+'</details>':'')+'</section><section class="surface">'+section('Seus anúncios')+(p?note('Os rascunhos ficam privados até a verificação do perfil e a análise do anúncio.')+panel.services.map(s=>'<details class="item"><summary><span>'+esc(s.title)+'</span><small>'+esc(s.submitted?'Em análise':s.reviewState==='rejected'?'Recusado':serviceStatus[s.status])+' · '+money(s.price)+'</small></summary>'+serviceActions(s)+'</details>').join('')+'<details class="item new-draft" '+(!panel.services.length?'open':'')+'><summary>Novo rascunho</summary>'+editor()+'</details>':empty('bag','Prepare seu perfil','Envie sua apresentação para começar a criar rascunhos.'))+'</section></div>'
}function support() {
  return back+'<h1>Atendimento</h1><div class="workspace"><section class="surface">'+section('Abrir chamado')+form('tickets',selectField('Categoria','category',['Conta','Pedidos','Reembolso','Pagamento','Segurança','Outra'],'','Geral')+input('Assunto','subject','text','minlength="4" maxlength="120" value="'+(Number(locationState().params.get('pedido'))?'Pedido #'+Number(locationState().params.get('pedido')):'')+'"')+area('Mensagem','body',5,4000),'Enviar chamado')+'</section><section class="surface">'+section('Seus chamados')+(panel.tickets.map(t=>'<details class="item" '+(t.id===Number(locationState().params.get('id'))?'open':'')+'><summary><span>#'+t.id+' · '+esc(t.subject)+'</span><small>'+esc(t.status)+'</small></summary>'+panel.replies.filter(r=>r.ticket_id===t.id).map(r=>'<div class="bubble"><strong>'+(r.staff?'Equipe Kyze':'Você')+'</strong><p>'+esc(r.body)+'</p><small>'+esc(localDate(r.created))+'</small></div>').join('')+filesUI(t.files)+(['Encerrado','Resolvido'].includes(t.status)?form('reopen',hidden('id',t.id),'Reabrir chamado'):attachment('chamado',t.id)+form('reply','<input type="hidden" name="id" value="'+t.id+'">'+area('Complementar chamado','body',1,4000),'Enviar complemento'))+'</details>').join('')||empty('support','Nenhum chamado aberto','Se precisar de ajuda, envie uma mensagem pelo formulário.'))+'</section></div>'
}
function inbox(threads,active,history) {
  const unreadLabel=n=>n===1?'1 não lida':n+' não lidas'
  const links=threads.map(t=>'<a class="thread" '+(t.id===active?.id?'aria-current="true"':'')+' href="#mensagens?thread='+t.id+'"><strong>'+esc(t.title)+'</strong><small>'+esc(t.participant)+(t.updated?' · '+esc(localDate(t.updated)):'')+'</small>'+(t.preview?'<span class="preview">'+esc(t.preview)+'</span>':'')+(t.unread?'<span class="unread">'+unreadLabel(t.unread)+'</span>':'')+'</a>').join('')
  const conversation=active?section(esc(active.title),'<button class="text-button" data-refresh>Atualizar</button>')+note(esc(active.participant))+(locationState().params.has('before')?buttonLink(routeLink('mensagens',{thread:active.id}),'Voltar às recentes'):'')+(history.more?buttonLink(routeLink('mensagens',{thread:active.id,before:history.messages[0].id}),'Mensagens anteriores'):'')+history.messages.map((m,i)=>(m.created.slice(0,10)!==history.messages[i-1]?.created.slice(0,10)?'<h3 class="day">'+esc(localDate(m.created).split(',')[0])+'</h3>':'')+'<div class="bubble message '+(m.mine?'outgoing':'incoming')+'"><strong>'+(m.mine?'Você':esc(m.name))+'</strong><p>'+esc(m.body)+'</p><small>'+esc(localDate(m.created))+'</small>'+filesUI(m.files)+(m.mine?'':reportLink('Mensagem #'+m.id))+'</div>').join('')+'<small>Evite pagamentos externos e nunca envie senhas. '+legalLink('sigilo','Confidencialidade')+'</small>'+form('messages','<input type="hidden" name="thread" value="'+active.id+'">'+area('Sua mensagem','body',1,4000)+'<label>Imagem opcional · até 500 KB<input type="file" data-file accept="image/png,image/jpeg,image/webp"></label><img hidden class="attachment-preview" alt="Prévia do anexo">','Enviar mensagem'):empty('chat','Selecione uma conversa')
  return back+'<h1>Mensagens</h1>'+(threads.length?'<div class="inbox"><aside class="surface">'+section('Conversas')+'<label>Pesquisar conversas<input type="search" data-filter=".thread"></label>'+links+'</aside><section class="surface">'+conversation+'</section></div>':empty('chat','Você ainda não tem conversas.','Abra um serviço no catálogo para falar com o profissional.',buttonLink('#catalogo','Explorar serviços '+icon('arrow'))))
}
const privateRoutes = ['privacidade','avisos','denuncia','governanca','painel','profissional','atendimento','mensagens','pedidos','seguranca','favoritos','equipe']
const titles = {legal:'Central jurídica',sobre:'Sobre a Kyze',ajuda:'Central de ajuda',privacidade:'Privacidade',avisos:'Notificações',denuncia:'Denunciar',governanca:'Jurídico e governança',erro:'Página não encontrada',pedidos:'Pedidos',servico:'Serviço',seguranca:'Segurança',recuperar:'Recuperar conta',catalogo:'Explorar',entrar:'Entrar',cadastro:'Criar conta',painel:'Minha conta',profissional:'Área profissional',atendimento:'Atendimento',mensagens:'Mensagens',favoritos:'Favoritos',equipe:'Equipe Kyze'}
function locationState(){
  const [route,query=''] = location.hash.slice(1).split('?')
  return {route:Object.hasOwn(titles,route)?route:route?'erro':'catalogo', params:new URLSearchParams(query)}
}
function destination(route,params) {
  if(route==='denuncia'&&params.get('entity'))return 'denuncia?entity='+encodeURIComponent(params.get('entity').slice(0,120))
  if(route==='equipe'&&/^[a-f0-9]{64}$/.test(params.get('convite')||''))return 'equipe?convite='+params.get('convite')
  if(privateRoutes.includes(route))return route
  const next=params.get('next')||''
  if(/^denuncia\?entity=(?:[a-zA-Z0-9_.-]|%[0-9A-F]{2}){1,256}$/.test(next))return next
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
    const hasDraft=[...main.querySelectorAll('.team-admin input:not([type="hidden"]),.team-admin textarea')].some(field=>field.value.trim()&&field.value!==field.defaultValue&&!field.matches('[data-ticket-search]'))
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


function searchHistory(){try{const h=JSON.parse(recalled('queries')||'[]');return recalled('history')==='on'&&Array.isArray(h)?h:[]}catch{return []}}
function enhancePage(route,params,current){
  const root=main.querySelector('.team-admin')
  if(root&&recalled('folded')==='true'&&!window.matchMedia('(max-width: 960px)').matches)root.classList.add('is-folded')
  for(const field of main.querySelectorAll('input[type=password][name*=assword]')){
    const toggle=document.createElement('button')
    toggle.type='button';toggle.className='password-toggle text-button';toggle.textContent='Mostrar senha'
    toggle.onclick=()=>{field.type=field.type==='password'?'text':'password';toggle.textContent=field.type==='password'?'Mostrar senha':'Ocultar senha';field.focus()}
    field.parentElement.after(toggle)
    field.oninput=()=>{field.setAttribute('aria-invalid',String(!field.validity.valid));const help=main.querySelector('#password-help');if(help)help.textContent=field.value.length>=12?'Comprimento adequado.':'Faltam '+(12-field.value.length)+' caracteres.'}
  }
  const email=main.querySelector('.email-method')
  if(email)email.ontoggle=()=>{if(email.open&&email.querySelector("summary")===document.activeElement)email.querySelector('input')?.focus()}
  const search=main.querySelector('input[name=q][list]')
  if(search)search.oninput=()=>{
    clearTimeout(suggestTimer)
    const seq=++suggestGeneration,q=search.value.trim()
    if(q.length<2){search.list.innerHTML=searchHistory().map(t=>'<option value="'+esc(t)+'"></option>').join('');return}
    suggestTimer=setTimeout(async()=>{
      try{const data=await api('catalog?'+new URLSearchParams({q}))
        if(seq===suggestGeneration)search.list.innerHTML=[data.correction,...(data.suggestions||[])].filter(Boolean).map(t=>'<option value="'+esc(t)+'"></option>').join('')
      }catch{if(seq===suggestGeneration)search.list.innerHTML=''}
    },320)
  }
  for(const el of main.querySelectorAll('[data-filter]'))el.oninput=()=>{
    for(const row of main.querySelectorAll(el.dataset.filter))row.hidden=!row.textContent.toLowerCase().includes(el.value.trim().toLowerCase())
  }
  for(const el of main.querySelectorAll('[name=country]'))el.onchange=()=>{
    el.form.querySelector('[data-subdivisions]').innerHTML=stateField(el.value,'')
    if(el.form.elements.region)el.form.elements.region.value=''
  }
  for(const el of main.querySelectorAll('select[name=category]'))el.addEventListener('change',()=>{
    const target=el.form.querySelector('[data-attributes]')
    if(target)target.innerHTML=dynamicFields(route==='profissional'?panel.facets:facets,el.value,{},route==='profissional'?'spec.':'attr.')
  })
  for(const file of main.querySelectorAll('[data-file]'))file.onchange=async()=>{
    const img=file.form.querySelector('img')
    img.hidden=true
    try{if(file.files.length){img.src=await fileData(file.files[0]);img.hidden=false}}catch(error){file.value='';announce(error.message)}
  }
  for(const b of main.querySelectorAll('[data-print]'))b.onclick=()=>window.print()
  for(const b of main.querySelectorAll('[data-privacy-choice]'))b.onclick=()=>{b.form.elements.history.checked=b.dataset.privacyChoice==='allow';b.form.requestSubmit()}
  for(const b of main.querySelectorAll('[data-clause]'))if(b.id==='clause-'+params.get('section')){b.tabIndex=-1;b.focus()}
  const editor=main.querySelector('[data-document]')
  if(editor)editor.oninput=()=>{main.querySelector('[data-proof]').textContent=editor.value}
  if(route==='mensagens'&&!params.has('before')){
    const poll=async()=>{
      if(current!==version)return
      const compose=main.querySelector('[data-action=messages]')
      if(!document.hidden&&!compose?.elements.body.value&&!compose?.querySelector('input[type=file]')?.files.length&&!main.contains(document.activeElement)){
        try{const threads=await api('conversations')
          if(current!==version)return
          const unread=threads.reduce((sum,t)=>sum+t.unread,0)
          if(unread!==Number(main.dataset.unread||0)){main.dataset.unread=String(unread);await render();return}
        }catch{announce('A atualização das conversas será retomada em instantes.')}
      }
      if(current===version)messageTimer=setTimeout(poll,20000)
    }
    messageTimer=setTimeout(poll,20000)
  }
}

async function render() {
  globalThis.clearTimeout?.(teamPollTimer)
  globalThis.clearTimeout?.(messageTimer)
  globalThis.clearTimeout?.(suggestTimer)
  suggestGeneration++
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
    const [me,cat,entry] = await Promise.all([
      publicCatalog ? session.catch(()=>({user:null})) : session,
      publicCatalog ? loadCatalog(params)
        : route==='profissional' && !categories.length ? api('categories') : null,
      ['entrar','cadastro'].includes(route)?api('access-options'):null
    ])
    let account=null, access={}
    if(me.user&&!me.user.must_change_password){
      if(publicCatalog||route==='servico') account=await api('favorite-ids').catch(()=>null)
      else if(route==='painel')access=await api('team/access').catch(()=>({}))
      else if(route==='equipe')access=await api('team/access')
      if(['painel','favoritos','profissional','atendimento'].includes(route))account=await api('panel?view='+(['profissional','atendimento'].includes(route)?route:'painel'))
    }
    if(current!==version)return
    user=me.user; panel=account; teamAccess=access
    if(cat?.categories)categories=cat.categories
    let content
    if(user?.must_change_password)content='<section class="surface forced-password"><h1>Crie sua nova senha</h1><p>Para acessar o painel, substitua a senha temporária.</p>'+form('change-password',input('Senha temporária','password','password','autocomplete="current-password"')+input('Nova senha','newPassword','password','minlength="12" maxlength="128" autocomplete="new-password"'),'Salvar e continuar')+'</section>'
    else if(route==='catalogo') content=catalog(cat,params)
    else if(route==='servico'){
      const details=await api('service?id='+encodeURIComponent(params.get('id')||''))
      if(current!==version)return
      content=servicePage(details)
    }else if(route==='recuperar')content=recoveryPage()
    else if(route==='erro')content=empty('search','404 · Página não encontrada','Verifique o endereço.',buttonLink('#catalogo','Voltar ao catálogo'))
    else if(['legal','sobre','ajuda'].includes(route)||user&&['privacidade','avisos','denuncia','governanca'].includes(route)){
      const {page}=await import('./pages.js')
      content=await page(route,params,{api,user,esc,back,form,hidden,optional,selectField,input,area,check,acceptance,buttonLink,geo,money,localDate,detailsList,legalLink,filesUI,routeLink})
    }
    else if(!user){
      const access=entry||await api('access-options')
      content=auth(route==='cadastro',destination(route,params),access)
    }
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
      if(!teamAccess?.staff?.authenticated&&(params.has('convite')||teamAccess?.bootstrapAvailable)){
        const code=await api('team/access?conduct=1&convite='+encodeURIComponent(params.get('convite')||''))
        if(code.conduct)teamAccess.code='<details class="item"><summary>Código de conduta</summary><p class="body-copy">'+esc(code.conduct)+'</p></details>'+acceptance(code.docs,true)
      }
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
    if(current!==version)return
    const robots=document.head?.querySelector?.('meta[name=robots]')
    if(robots)robots.content=privateRoutes.includes(route)||['entrar','cadastro','recuperar','erro'].includes(route)?'noindex,nofollow':'index,follow'
    document.title=(privateRoutes.includes(route)&&!user?'Entrar':titles[route])+' · Kyze'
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
    const previousView=main.dataset.view
    main.dataset.view=route
    if(route==='profissional'&&panel?.profile?.status==='approved'&&!user.must_change_password){
      content+='<section class="surface"><h2>Recebimentos</h2><p>Conecte sua conta Stripe e volte aqui para verificar o cadastro.</p>'+form('stripe/connect','','Conectar ou verificar Stripe')+'</section>'
    }
    navigation(route)
    if(user&&route!=='equipe'&&content.startsWith(back)&&privateRoutes.includes(route)&&route!=='painel'){
      const trail='<nav class="account-trail" aria-label="Caminho da página">'+back+
        '<span aria-hidden="true">/</span><span aria-current="page">'+esc(titles[route])+'</span></nav>'
      content=trail+content.slice(back.length)
    }
    main.innerHTML=content
    if(main.querySelectorAll)enhancePage(route,params,current)
    if(route==='equipe')filterTeamQueue()
    const themeTarget=main.querySelector?.('.team-header__actions')||document.querySelector('.head-actions')
    themeTarget?.prepend?.(themeButton)
    document.documentElement.dataset.teamAdmin=String(route==='equipe'&&Boolean(main.querySelector('.team-admin')))
    const cleanupSelects=enhanceSelects(main)
    cleanupControls=cleanupSelects
    cleanupImages=enhanceServiceImageEditor(main,announce)
    if(previousView&&previousView!==route&&route!=='equipe'&&!prefersReducedMotion()){
      const target=main.querySelector?.('.auth-form')||main
      target.animate?.([{opacity:.6,transform:'translateY(5px)'},{opacity:1,transform:'translateY(0)'}],{duration:165,easing:'cubic-bezier(.22,1,.36,1)'})
    }
    const heroStage=main.querySelector?.('.hero-stage')
    if(heroStage&&!prefersReducedMotion()&&window.matchMedia?.('(min-width: 821px) and (hover:hover) and (pointer:fine)').matches){
      const {mountHeroScene}=await import('./motion.js').catch(()=>({}))
      if(current!==version)return
      if(mountHeroScene)cleanupMotion=mountHeroScene(heroStage)
    }
  }catch(error){
    if(current===version){console.error('Page render failed',error?.name||'Error');document.documentElement.dataset.teamAdmin='false';document.querySelector('.head-actions')?.prepend?.(themeButton);main.innerHTML=empty('support',({401:'Sessão expirada',403:'403 · Acesso restrito',404:'404 · Conteúdo indisponível',500:'500 · Falha temporária'})[error.status]||'Não foi possível abrir esta página.',esc(error.message),'<button data-refresh>Tentar novamente</button> '+buttonLink(error.status===401?'#entrar':'#catalogo',error.status===401?'Entrar':'Explorar serviços'))}
  }finally{if(current===version){main.removeAttribute('aria-busy');scheduleTeamPoll()}}
}
main.addEventListener('submit',async event=>{
  event.preventDefault()
  const formEl=event.target, action=formEl.dataset.action
  const data=Object.fromEntries(new FormData(formEl))
  if(!action)return
  if(action==='section-search'){
    const query=formEl.querySelector('input').value.trim().toLocaleLowerCase('pt-BR')
    const match=[...main.querySelectorAll('.team-nav__link')].find(el=>el.title.toLocaleLowerCase('pt-BR').includes(query))
    if(!match){announce('Nenhuma seção encontrada.');return}
    match.closest('details').open=true
    match.click()
    return
  }
  if(action==='service-action'&&data.action==='delete'&&!window.confirm('Excluir este anúncio e suas imagens?'))return
  if(['team/revoke','team/role','team/transfer','team/profiles/suspend'].includes(action)&&!window.confirm(action==='team/transfer'?'Confirmar repasse do pedido #'+data.id+' ao profissional?':'Confirmar alteração de acesso da conta #'+data.userId+'?'))return
  if(action==='browse'){location.hash=routeLink(data.route,{...data,route:''});return}
  if(action==='search'){if(data.q.trim()&&recalled('history')==='on')remember('queries',JSON.stringify([...new Set([data.q.trim(),...searchHistory()])].slice(0,8)));location.hash=routeLink('catalogo',{...data,q:data.q.trim()});return}
  if(formEl.getAttribute('aria-busy')==='true')return
  const button=event.submitter||formEl.querySelector('button:not([type]),button[type=submit]')
  button.disabled=true
  formEl.setAttribute('aria-busy','true')
  announce('Processando…')
  button.disabled=true
  try{
    if(action==='team/refund'&&!window.confirm('Solicitar reembolso de '+money(+data.amount)+' no pedido #'+data.id+'?'))return
    if(['team/legal','team/measures'].includes(action)&&!window.confirm('Confirmar esta alteração de governança?'))return
    if(action==='team/measures'&&data.until)data.until=new Date(data.until).toISOString()
    if(action==='team/legal'&&data.effective)data.effective=new Date(data.effective).toISOString()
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
      if(action==='team/legal'&&result.id){location.hash='#governanca?id='+result.id;return}
      if(action==='team/invite')teamUiState.lastInvite=result.inviteUrl
      if(['team/tickets/reply','team/tickets/note','team/tickets/transfer','team/tickets/resolve','team/tickets/close','team/tickets/reopen'].includes(action)){teamUiState.view='tickets';teamUiState.ticket=await api('team/ticket?id='+encodeURIComponent(data.ticketId))}
      if(action==='team/tickets/release'){teamUiState.view='tickets';teamUiState.ticket=null}
      if(action==='team/logout')teamUiState={}
      await render()
      announce(({
        'team/refund':'Solicitação registrada. Confira a confirmação da Stripe.',
        'team/invite':'Convite criado. Envie o link apenas à pessoa selecionada.',
        'team/logout':'Acesso da equipe encerrado.',
        'team/tickets/reply':'Resposta enviada ao cliente.',
        'team/tickets/note':'Nota interna adicionada.',
        'team/tickets/transfer':'Chamado transferido.',
        'team/tickets/release':'Chamado devolvido à fila.',
        'team/tickets/resolve':'Chamado marcado como resolvido.',
        'team/tickets/close':'Chamado fechado.',
        'team/tickets/reopen':'Chamado reaberto na fila.',
        'team/categories':'Categorias atualizadas.',
        'team/revoke':'Acesso revogado.',
        'team/profiles/approve':'Perfil aprovado.',
        'team/profiles/suspend':'Perfil suspenso.',
        'team/services/decision':'Análise do anúncio concluída.',
        'team/disputes/resume':'Pedido retomado.'
      })[action]||'Operação concluída.')
      return
    }
    if(action==='professional'){
      const {bio,signature,...info}=data
      for(const k of Object.keys(info))delete data[k]
      data.info=info
    }
    if(action==='attachments'||action==='messages'){
      const file=formEl.querySelector('[data-file]')?.files[0]
      if(file)data.image=(await fileData(file)).split(',')[1]
    }
    if(action==='services'){
      data.info={attributes:{},packages:readPackages(data)}
      for(const k of Object.keys(data))if(!['id','title','description','days','price','category','info'].includes(k)){
        if(k.startsWith('spec.'))data.info.attributes[k.slice(5)]=data[k]
        else data.info[k]=data[k]
        delete data[k]
      }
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
    if(action==='order-action'&&data.share)data.share=Number(data.share)
    if(action==='orders'){if(data.packageIndex!==undefined)data.packageIndex=Number(data.packageIndex);data.price=Number(data.price);data.days=Number(data.days)}
    if(action==='rate')data.stars=Number(data.stars)
    const image=action==='messages'?data.image:null
    if(action==='messages'){delete data.image;data.nonce=formEl.dataset.nonce||=crypto.randomUUID()}
    const result=await api(action,data)
    if(action==='messages'&&image)await api('attachments',{kind:'mensagem',target:result.id,image})
    if(action.startsWith('auth/'))remember('method',action==='auth/social'?locationState().params.get('provedor'):'email')
    if(action==='export'){
      const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}))
      const a=document.createElement('a');a.href=url;a.download='kyze-dados.json';a.click()
      setTimeout(()=>URL.revokeObjectURL(url),1000);formEl.reset();announce('Exportação preparada.');return
    }
    if(action==='preferences'){remember('history',data.history||'off');if(!data.history)remember('queries',null)}
    if(action==='case-response'){await render();announce('Complemento registrado. Acompanhe o retorno da equipe.');return}
    if(action==='cases'){location.hash='#privacidade';await render();announce('Solicitação registrada.');return}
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
  if(event.target.matches('[data-tier]')&&event.target.checked){
    const option=JSON.parse(event.target.dataset.tier)
    const form=event.target.form
    main.querySelector('[data-tier-price]').textContent=money(option.price)
    main.querySelector('[data-tier-days]').textContent=option.days
    if(form){
      form.elements.price.value=option.price
      form.elements.days.value=option.days
      form.querySelector('[data-tier-total]').textContent='Total da contratação · '+money(option.price)+' · '+packageSummary(option)
    }
  }
  if(event.target.matches('[data-ticket-order]')){teamUiState.queueOrder=event.target.value;render()}
  if(event.target.matches('[data-ticket-filter]')){teamUiState.queueFilter=event.target.value;filterTeamQueue()}
})
main.addEventListener('click',async event=>{
  const button=event.target.closest('button')
  if(!button)return
  try{
    if(button.hasAttribute('data-preview')){
      const d=Object.fromEntries(new FormData(button.form)),dialog=document.createElement('dialog')
      dialog.innerHTML='<button type="button">Fechar</button><h2>'+esc(d.title||'Prévia do anúncio')+'</h2><p class="body-copy">'+esc(d.description)+'</p><strong>'+money(Math.round((+d.price||0)*100))+' · '+esc(d.days)+' dia(s)</strong>'+scopeInfo(d)+readPackages(d).map(p=>'<h3>'+esc(p.name)+' · '+money(p.price)+'</h3><p>'+esc(packageSummary(p))+'</p><p>'+esc(p.scope)+'</p>').join('')
      for(const img of button.form.querySelectorAll('.service-image-thumb img'))dialog.append(img.cloneNode())
      dialog.querySelector('button').onclick=()=>dialog.close()
      dialog.onclose=()=>dialog.remove()
      main.append(dialog);dialog.showModal();return
    }
    if(button.hasAttribute('data-menu-switch')){
      const root=button.closest('.team-admin')
      if(window.matchMedia('(max-width: 960px)').matches){
        const open=root.classList.toggle('drawer-open')
        root.querySelector('.team-scrim').hidden=!open
        root.querySelector('.team-content').inert=open
        root.querySelector(open?'.close-admin':'.team-header button').focus()
      }else remember('folded',String(root.classList.toggle('is-folded')))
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
    else if(button.hasAttribute('data-logout')){await api('logout',{});remember('queries',null);remember('history',null);teamUiState={};location.hash='catalogo';announce('Sessão encerrada.')}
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
