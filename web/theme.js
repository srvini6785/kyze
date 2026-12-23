// Reserve o espaço da navegação correspondente à rota, sem inferir a sessão.
{
  const route=location.hash.slice(1).split('?')[0]
  const root=document.documentElement
  if((!route||route==='catalogo')&&!location.hash.includes('?')&&location.pathname==='/')root.dataset.entry='home'
  else if(['entrar','cadastro','recuperar'].includes(route))root.dataset.entry='entrar'
  else if(route==='equipe')root.dataset.entry=route
  else if(['pedidos','mensagens','avisos','favoritos'].includes(route))root.dataset.entry='compact'
  else if(['painel','profissional','seguranca','atendimento','governanca','denuncia','privacidade'].includes(route))root.dataset.entry='panel'
}
try {
  const stored = localStorage.getItem('kyze-theme')
  document.documentElement.dataset.theme = ['light', 'dark', 'system'].includes(stored) ? stored : 'system'
} catch {
  document.documentElement.dataset.theme = 'system'
}

// Cada etapa corresponde a um recurso pronto ou à sua alternativa estática.
if (document.documentElement.dataset.entry === 'home') {
  let seen = false
  try { seen = sessionStorage.getItem('kyze-opening') === '1' } catch {}
  if (!seen) startOpening()
}

function startOpening() {
  const root = document.documentElement
  const tasks = new Set(['logo','word','fonts','poster','scene'])
  const controller = new AbortController()
  const {signal} = controller
  let overlay, bar, release, started
  const locked = []
  const deadline = setTimeout(finish, 5600)
  root.dataset.opening = 'active'

  function finish() {
    if (signal.aborted) return
    clearTimeout(deadline)
    clearTimeout(release)
    controller.abort()
    delete window.kyzeOpening
    for (const el of locked) el.inert = false
    const returnFocus = overlay?.contains(document.activeElement)
    root.dataset.opening = 'leaving'
    if (overlay) overlay.inert = true
    if (returnFocus) document.getElementById('main')?.focus({preventScroll:true})
    window.dispatchEvent(new Event('kyze:reveal'))
    setTimeout(() => { delete root.dataset.opening }, 400)
  }
  function mark(task) {
    if (signal.aborted || !tasks.delete(task)) return
    if (bar) bar.value = bar.max - tasks.size
    if (!tasks.size) release = setTimeout(finish, Math.max(0, 1200 - (performance.now() - started)))
  }
  function image(task, source) {
    const img = new Image()
    img.src = source
    img.decode().then(() => mark(task), () => mark(task))
  }
  function prepare() {
    if (document.readyState === 'loading' || overlay || signal.aborted) return
    overlay = document.getElementById('opening')
    if (!overlay) return finish()
    started = performance.now()
    try { sessionStorage.setItem('kyze-opening','1') } catch {}
    for (const el of document.body.children) {
      if (el !== overlay && el.tagName !== 'SCRIPT' && !el.inert) {
        el.inert = true
        locked.push(el)
      }
    }
    bar = overlay.querySelector('progress')
    bar.value = bar.max - tasks.size
    overlay.querySelector('button').addEventListener('click', finish, {signal})
    overlay.querySelector('img').decode().then(() => mark('logo'), () => mark('logo'))
    image('word','/kyze-word.svg')
    image('poster','/crystal-poster.webp')
    document.fonts.ready.then(() => mark('fonts'), () => mark('fonts'))
  }
  window.kyzeOpening = {mark, finish}
  window.addEventListener('hashchange', finish, {signal})
  window.addEventListener('pagehide', finish, {signal})
  document.addEventListener('keydown', event => { if (event.key === 'Escape') finish() }, {signal})
  document.addEventListener('readystatechange', prepare, {signal})
  prepare()
}
