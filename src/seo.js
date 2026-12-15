const encode=s=>String(s).replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
export const publicPath=path=>/^\/(?:servicos\/[1-9]\d{0,9}|sitemap\.xml|robots\.txt|sobre|ajuda|legal)?$/.test(path)
export async function publicPage(db,path,origin,load,staging){
  const plain=(text,type='text/plain',status=200)=>new Response(text,{status,headers:{'Content-Type':type+'; charset=utf-8','Cache-Control':'public, max-age=60',...(staging?{'X-Robots-Tag':'noindex, nofollow'}:{})}})
  if(path==='/robots.txt')return plain('User-agent: *\n'+(staging?'Disallow: /':'Disallow: /api/\nSitemap: '+origin+'/sitemap.xml'))
  if(path==='/sitemap.xml'){
    const services=db.prepare('SELECT id FROM public_services ORDER BY id LIMIT 49996').all()
    const paths=['/','/sobre','/ajuda','/legal',...services.map(s=>'/servicos/'+s.id)]
    return plain('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+paths.map(p=>'<url><loc>'+encode(origin+p)+'</loc></url>').join('')+'</urlset>','application/xml')
  }
  const service=path.startsWith('/servicos/')?db.prepare('SELECT s.id,s.title,s.description,s.price,u.name FROM public_services s JOIN users u ON u.id=s.user_id WHERE s.id=?').get(+path.split('/').pop()):null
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
  return plain(page,'text/html')
}
