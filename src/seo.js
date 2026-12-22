const encode=s=>String(s).replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
function staticPage(db,path,service,title){
  const nav='<nav><a href="/">Explorar serviços</a><a href="/sobre">Sobre a Kyze</a><a href="/ajuda">Como funciona</a><a href="/legal">Central jurídica</a></nav>'
  if(path==='/'){
    const rows=db.prepare('SELECT id,title FROM public_services ORDER BY id DESC LIMIT 12').all()
    const links=rows.map(s=>'<li><a href="/servicos/'+encode(s.id)+'">'+encode(s.title)+'</a></li>').join('')
    return '<section class="orbit-hero"><h1><span class="orbit-type">KYZE</span></h1>'+
      '<div class="orbit-space"><div class="orbit-core"><img src="/crystal-poster.webp" alt=""></div></div>'+
      '<div class="orbit-copy"><p>Freelancers de design, vídeo e tecnologia.</p><div class="orbit-actions"><a href="#servicos">Ver serviços</a></div></div></section>'+
      '<section id="servicos" class="static-page"><h2>Serviços disponíveis</h2>'+
      (links?'<ul>'+links+'</ul>':'<p>Nenhum serviço publicado no momento.</p>')+nav+'</section>'
  }
  const text=service?encode(service.description):({
    '/sobre':'A Kyze conecta clientes e freelancers para a contratação de serviços digitais.',
    '/ajuda':'Escolha um serviço, compare preços e prazos e entre na sua conta para conversar com o profissional.',
    '/legal':'A central jurídica reúne os termos e políticas da Kyze. Ative o JavaScript para consultar as versões completas.'
  })[path]
  const byline=service?'<p>'+encode(service.name)+' · R$ '+(service.price/100).toFixed(2).replace('.',',')+'</p>':''
  return '<article class="static-page"><h1>'+title+'</h1><p>'+text+'</p>'+byline+nav+'</article>'
}
export const publicPath=path=>/^\/(?:@[a-zA-Z0-9_]{3,24}|servicos\/[1-9]\d{0,9}|sitemap\.xml|robots\.txt|sobre|ajuda|legal)?$/.test(path)
export async function publicPage(db,path,origin,load,staging){
  const plain=(text,type='text/plain',status=200)=>new Response(text,{status,headers:{'Content-Type':type+'; charset=utf-8','Cache-Control':'public, max-age=60',...(staging?{'X-Robots-Tag':'noindex, nofollow'}:{})}})
  if(path==='/robots.txt')return plain('User-agent: *\n'+(staging?'Disallow: /':'Disallow: /api/\nSitemap: '+origin+'/sitemap.xml'))
  if(path==='/sitemap.xml'){
    const services=db.prepare('SELECT id FROM public_services ORDER BY id LIMIT 49996').all()
    const paths=['/','/sobre','/ajuda','/legal',...services.map(s=>'/servicos/'+s.id)]
    return plain('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+paths.map(p=>'<url><loc>'+encode(origin+p)+'</loc></url>').join('')+'</urlset>','application/xml')
  }
  if(path.startsWith('/@'))return plain(await load(),'text/html')
  const service=path.startsWith('/servicos/')?db.prepare('SELECT s.id,s.title,s.description,s.price,coalesce(i.name,u.name) name FROM public_services s JOIN users u ON u.id=s.user_id LEFT JOIN identities_public i ON i.user_id=u.id WHERE s.id=?').get(+path.split('/').pop()):null
  if(path.startsWith('/servicos/')&&!service)return plain('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Serviço indisponível · Kyze</title><h1>404 · Serviço indisponível</h1><a href="/">Explorar a Kyze</a></html>','text/html',404)
  const title=encode((service?.title||({'/':'Explorar serviços','/sobre':'Sobre a Kyze','/ajuda':'Central de ajuda','/legal':'Central jurídica'})[path])+' · Kyze')
  const description=encode(service?.description.slice(0,160)||'Compare serviços digitais, conheça profissionais e organize seu projeto na Kyze.')
  const url=encode(origin+path)
  const structured=service?JSON.stringify({'@context':'https://schema.org','@type':'Service',name:service.title,description:service.description,provider:{'@type':'Person',name:service.name},offers:{'@type':'Offer',priceCurrency:'BRL',price:(service.price/100).toFixed(2),url:origin+path}}).replaceAll('<','\\u003c'):''
  const page=(await load()).replace(/<title>.*<\/title>/,()=>`<title>${title}</title><link rel="canonical" href="${url}">
    <meta property="og:title" content="${title}"><meta property="og:url" content="${url}">
    <meta property="og:description" content="${description}"><meta property="og:type" content="website">
    <meta property="og:image" content="${encode(origin)}/simbolo.png">${structured?'<script type="application/ld+json">'+structured+'</script>':''}`)
    .replace(/<meta name="description".*?>/,()=>'<meta name="description" content="'+description+'">')
    .replace('<!--kyze-public-->',()=>staticPage(db,path,service,title))
  return plain(page,'text/html')
}
