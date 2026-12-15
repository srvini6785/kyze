// Reserve o espaço da navegação correspondente à rota, sem inferir a sessão.
{
  const route=location.hash.slice(1).split('?')[0]
  const root=document.documentElement
  if(route==='entrar'||route==='equipe')root.dataset.entry=route
  else if(['pedidos','mensagens','avisos','favoritos'].includes(route))root.dataset.entry='compact'
  else if(['painel','profissional','seguranca','atendimento','governanca','denuncia','privacidade'].includes(route))root.dataset.entry='panel'
}
try {
  const stored = localStorage.getItem('kyze-theme')
  document.documentElement.dataset.theme = ['light', 'dark', 'system'].includes(stored) ? stored : 'system'
} catch {
  document.documentElement.dataset.theme = 'system'
}
