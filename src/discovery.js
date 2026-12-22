const fail=message=>{throw Object.assign(Error(message),{status:400})}
export const normalize=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const groups=[
  'tiktok reels shorts vertical curtos audiovisual tiktoks short reel',
  'edicao editor editar montagem posproducao audiovisual edicoes reels shorts editing editar edicion',
  'video videos filmagem audiovisual reels shorts tiktok',
  'branding identidade visual logotipo logomarca logo logos marca marcas brand identity identidad',
  'site sites landing website paginas web ecommerce tienda loja lojas online',
  'criacao criar desenvolvimento desenvolver producao fazer',
  'bot bots automacao automacoes automatizar',
  'design designer grafico grafica arte artes',
  'marketing trafego campanhas publicidade anuncios',
  'traducao traduzir tradutor idiomas translation translate traduccion',
  'programacao programador software desenvolvimento codigo desenvolvedor desenvolvedora developer',
  'modelagem modelador modelar modelagem3d modelador3d modeling modelling',
  'aplicativo app aplicativos mobile android ios',
  'redes sociais social midia conteudo instagram reels tiktok',
  'inteligencia artificial ia ai generativa',
  'voz narracao locucao dublagem voiceover voice',
  'fotografia foto fotos photos photography fotografo',
  'legendagem legendas subtitulos subtitles captions',
  'animacao animacoes animation motion animacion',
  'relatorio relatorios dashboards dashboard planilhas excel dados'
].map(s=>s.split(' '))
const vocabulary=[...new Set(groups.flat())]
const stop=new Set('de do da e o a para no na com em um uma dos das quero preciso criar criacao profissional profissionais servico servicos que para minha meu meus minhas um uma com por fazer contratar de um alguem busco estou procurando um bom boa empresa projeto the for and of un una con mi el la en'.split(' '))
function near(a,b){
  if(a.length<4||Math.abs(a.length-b.length)>1)return false
  let i=0
  while(i<a.length&&a[i]===b[i])i++
  return a.length===b.length?a.slice(i+1)===b.slice(i+1)||(a[i]===b[i+1]&&b[i]===a[i+1]&&a.slice(i+2)===b.slice(i+2)):
    a.length>b.length?a.slice(i+1)===b.slice(i):a.slice(i)===b.slice(i+1)
}
export function interpret(query){
  let language='',fast=false
  const text=normalize(query)
    .replace(/\b(?:fale|fala|fluente em|atenda em|atendimento em) (portugues|ingles|espanhol|frances|alemao|italiano|japones|mandarim)\b/g,(_,name)=>{language=name;return ' '})
    .replace(/\b(?:entrega rapida|prazo curto|com urgencia|urgente)\b/g,()=>{fast=true;return ' '})
    .replace(/\b(?:trabalhe|trabalha|especialista) (?:com|em)\b/g,' ')
    .replace(/\b(?:desenvolvedor|desenvolvedora|programador) para (?:criar|desenvolver|fazer)\b/g,' ')
  const tokens=text.split(' ').filter(Boolean)
  const words=tokens.filter(x=>!stop.has(x))
  const original=[...new Set(words.length?words:tokens)].slice(0,10)
  const fixed=original.map(x=>vocabulary.includes(x)||vocabulary.some(v=>v.startsWith(x))?x:vocabulary.find(v=>near(x,v))||x)
  const terms=[...new Set(fixed)].map(x=>{
    const options=new Set([x,...groups.filter(g=>g.includes(x)).flat()])
    if(x.length>4&&x.endsWith('s'))options.add(x.slice(0,-1))
    return '('+[...options].map(w=>'"'+w+'"*').join(' OR ')+')'
  })
  const translation=new Map([['editing','edicao'],['edicion','edicao'],['animation','animacao'],['animacion','animacao'],['translation','traducao'],['traduccion','traducao'],['brand','marca'],['subtitles','legendas']])
  const precise=fixed.map(w=>translation.get(w)||w)
  const title=precise.map(w=>'title:"'+w+'"*').join(' OR ')
  const literal=precise.map(w=>'"'+w+'"*').join(' AND ')
  return {exact:title?'('+literal+') AND ('+title+')':'',match:terms.join(' AND '),correction:original.join(' ')!==fixed.join(' ')?fixed.join(' '):null,original,language,fast}
}

export const regions={Norte:'AC AP AM PA RO RR TO',Nordeste:'AL BA CE MA PB PE PI RN SE','Centro-Oeste':'DF GO MT MS',Sudeste:'ES MG RJ SP',Sul:'PR RS SC'}
const states=Object.values(regions).join(' ').split(' ')
const countries=new Intl.DisplayNames(['pt-BR'],{type:'region',fallback:'none'})
function country(code){
  if(!/^[A-Z]{2}$/.test(code)||!countries.of(code)||['ZZ','EU','UN','XA','XB'].includes(code))fail('Informe um país pelo código de duas letras.')
  return code
}
const presets=[
  [/video|motion/,['Duração','Resolução','Formato','Plataforma','Revisões']],
  [/design|identidade/,['Tipo de projeto','Formatos','Editáveis','Identidade visual']],
  [/desenvolvimento|programacao|bots/,['Linguagens','Tecnologias','Plataformas','Aplicação','Integrações']],
  [/marketing|redes sociais/,['Plataforma','Campanha','Objetivo','Segmento']]
]
export function taxonomy(db,all=false){
  return db.prepare(`SELECT c.name,c.active,c.sort_order AS position,m.slug,m.icon,m.parent,m.description,m.attributes,
    (SELECT count(*) FROM services s WHERE s.category=c.name AND s.status='published') AS linked
    FROM category_catalog c LEFT JOIN category_details m ON m.category=c.name
    WHERE ? OR (c.active=1 AND NOT EXISTS(SELECT 1 FROM category_catalog p WHERE p.name=m.parent AND p.active=0))
    ORDER BY c.sort_order,c.name`).all(+all).map(r=>({...r,slug:r.slug||normalize(r.name).replaceAll(' ','-'),
      attributes:r.attributes?JSON.parse(r.attributes):presets.find(([re])=>re.test(normalize(r.name)))?.[1]||[]}))
}
export function clean(s,max=120){
  if(s==null)return ''
  if(typeof s!=='string'||s.length>max||s.includes('\0'))fail('Revise o formato e o tamanho das informações.')
  return s.trim()
}
export function profileData(data){
  const r={}
  for(const k of ['skills','specialty','experience','portfolio','country','state','city','languages','markets','mode','availability','international','area'])r[k]=clean(data[k],['portfolio','experience'].includes(k)?1200:180)
  if(r.country)r.country=country(r.country.toUpperCase())
  r.state=r.state.toUpperCase().replace(/^BR-/,'')
  if(r.state&&(!r.country||!(/^[A-Z0-9]{1,3}$/).test(r.state)||r.country==='BR'&&!states.includes(r.state)))fail('Revise o código do estado ou da divisão regional.')
  r.region=r.country==='BR'?Object.keys(regions).find(k=>regions[k].split(' ').includes(r.state))||'':''
  r.markets=[...new Set(r.markets.toUpperCase().split(/[\s,]+/).filter(Boolean).map(country))].join(',')
  if(!['','remoto','presencial','ambos'].includes(r.mode)||!['','livre','ocupado'].includes(r.availability))fail('Confira a modalidade e a disponibilidade.')
  r.international=r.international==='sim'?'sim':''
  if(r.city.length>70||/\d{4}|@/.test(r.city))fail('Informe somente a cidade, sem endereço.')
  return r
}
function packages(options,price,primary){
  if(options===undefined)return []
  if(!Array.isArray(options)||options.length>2)fail('Inclua até dois pacotes adicionais.')
  const names=new Set([normalize(primary||'Básico')])
  return options.map(o=>{
    const name=clean(o?.name,60),scope=clean(o?.scope,500)
    if(!normalize(name)||names.has(normalize(name))||scope.length<5||!Number.isSafeInteger(o.price)||o.price<price||o.price>100000000||
      !Number.isInteger(o.days)||o.days<1||o.days>365||!Number.isInteger(o.revisions)||o.revisions<0||o.revisions>99)fail('Confira nome, escopo, preço, prazo e revisões de cada pacote. O preço mínimo é o do anúncio.')
    names.add(normalize(name))
    return {name,scope,price:o.price,days:o.days,revisions:o.revisions}
  })
}
export function listingData(db,data){
  const info={}
  for(const k of ['tags','subcategory','packageName','requirements','faq','license','ai','revisions'])info[k]=clean(data[k],['requirements','faq','license'].includes(k)?1000:180)
  if(info.revisions&&!/^\d{1,2}$/.test(info.revisions))fail('Indique de zero a 99 revisões.')
  info.packages=packages(data.packages,data.price,info.packageName)
  const attrs=taxonomy(db).find(c=>c.name===data.category)?.attributes||[]
  info.attributes=Object.fromEntries(attrs.map(k=>[k,clean(data.attributes?.[k])]).filter(([,v])=>v))
  if(attrs.includes('Revisões')&&info.revisions)info.attributes['Revisões']=info.revisions
  return info
}
export function installDiscovery(db){
  db.exec(`CREATE TABLE IF NOT EXISTS public_profiles(user_id INTEGER PRIMARY KEY REFERENCES professionals(user_id),info TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS profile_region ON public_profiles(json_extract(info,'$.country'),json_extract(info,'$.state'));
    CREATE TABLE IF NOT EXISTS listing_details(service INTEGER PRIMARY KEY REFERENCES services ON DELETE CASCADE,info TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS listing_subcategory ON listing_details(json_extract(info,'$.subcategory'));
    CREATE TABLE IF NOT EXISTS category_details(category TEXT PRIMARY KEY REFERENCES category_catalog(name),slug TEXT UNIQUE,icon TEXT,description TEXT,parent TEXT REFERENCES category_catalog(name),attributes TEXT);
    CREATE TABLE IF NOT EXISTS restrictions(user_id INTEGER PRIMARY KEY REFERENCES users,reason TEXT NOT NULL,until_ms INTEGER);
    CREATE TABLE IF NOT EXISTS hidden_reviews(request INTEGER PRIMARY KEY REFERENCES ratings(request),reason TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS hidden_services(service INTEGER PRIMARY KEY REFERENCES services ON DELETE CASCADE,reason TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS request_popularity ON requests(service,status,payment);
    CREATE VIEW IF NOT EXISTS public_services AS SELECT s.* FROM services s JOIN professionals p ON p.user_id=s.user_id
      LEFT JOIN category_catalog c ON c.name=s.category LEFT JOIN category_details d ON d.category=c.name
      LEFT JOIN category_catalog cp ON cp.name=d.parent
      WHERE s.status='published' AND p.status='approved' AND coalesce(c.active,1)=1 AND coalesce(cp.active,1)=1
      AND NOT EXISTS(SELECT 1 FROM hidden_services WHERE service=s.id)
      AND NOT EXISTS(SELECT 1 FROM restrictions WHERE user_id=s.user_id AND (until_ms IS NULL OR until_ms>unixepoch()*1000));
    CREATE VIEW IF NOT EXISTS public_ratings AS SELECT a.*,r.service FROM ratings a JOIN requests r ON r.id=a.request
      WHERE r.status='completed' AND r.payment='paid' AND NOT EXISTS(SELECT 1 FROM hidden_reviews WHERE request=a.request);`)
}
function installFacetIndex(db,table,key,fields){
  const index=table+'_facets'
  if(db.prepare('SELECT 1 FROM sqlite_schema WHERE name=?').get(index))return
  const values=prefix=>fields.map(k=>"json_extract("+prefix+"info,'$."+k+"')").join(',')
  db.exec(`CREATE VIRTUAL TABLE ${index} USING fts5(${fields.join(',')},tokenize='unicode61 remove_diacritics 2');
    INSERT INTO ${index}(rowid,${fields}) SELECT ${key},${values('')} FROM ${table};
    CREATE TRIGGER ${index}_insert AFTER INSERT ON ${table} BEGIN
      INSERT INTO ${index}(rowid,${fields}) VALUES(new.${key},${values('new.')}); END;
    CREATE TRIGGER ${index}_update AFTER UPDATE ON ${table} BEGIN
      DELETE FROM ${index} WHERE rowid=old.${key};
      INSERT INTO ${index}(rowid,${fields}) VALUES(new.${key},${values('new.')}); END;
    CREATE TRIGGER ${index}_delete AFTER DELETE ON ${table} BEGIN
      DELETE FROM ${index} WHERE rowid=old.${key}; END;`)
}
export function installIndex(db){
  installFacetIndex(db,'public_profiles','user_id',['city','languages','specialty','area'])
  installFacetIndex(db,'listing_details','service',['subcategory'])
  if(db.prepare("SELECT 1 FROM sqlite_schema WHERE name='discovery_fts'").get())return
  const projection=`SELECT s.id,s.title,s.category,u.name,s.description,
    coalesce(json_extract(l.info,'$.tags'),'')||' '||coalesce(json_extract(l.info,'$.subcategory'),'')||' '||coalesce(json_extract(l.info,'$.attributes'),''),
    coalesce(json_extract(p.info,'$.skills'),'')||' '||coalesce(json_extract(p.info,'$.specialty'),'')
    FROM services s JOIN users u ON u.id=s.user_id LEFT JOIN listing_details l ON l.service=s.id LEFT JOIN public_profiles p ON p.user_id=s.user_id`
  const insert='INSERT INTO discovery_fts(rowid,title,category,professional,description,tags,skills) '+projection
  db.exec(`CREATE VIRTUAL TABLE discovery_fts USING fts5(title,category,professional,description,tags,skills,tokenize='unicode61 remove_diacritics 2');
    ${insert};
    CREATE TRIGGER discovery_remove AFTER DELETE ON services BEGIN DELETE FROM discovery_fts WHERE rowid=old.id; END;`)
  for(const [table,condition,events] of [
    ['services','s.id=new.id',['INSERT','UPDATE OF title,category,description,user_id']],
    ['listing_details','s.id=new.service',['INSERT','UPDATE']],
    ['public_profiles','s.user_id=new.user_id',['INSERT','UPDATE']],
    ['users','s.user_id=new.id',['UPDATE OF name']]
  ])for(const event of events)db.exec(`CREATE TRIGGER discover_${table}_${event.split(' ')[0]} AFTER ${event} ON ${table} BEGIN
    DELETE FROM discovery_fts WHERE rowid IN (SELECT id FROM services s WHERE ${condition});
    ${insert} WHERE ${condition}; END;`)
}
export function discover(db,params,positive){
  const get=k=>clean(params.get(k),180)
  const query=clean(params.get('q'),500),{match,exact,correction,original,language,fast}=interpret(query)
  let source=` FROM public_services s LEFT JOIN active_service_exposure exposure ON exposure.service_id=s.id JOIN users u ON u.id=s.user_id LEFT JOIN identities_public ident ON ident.user_id=s.user_id LEFT JOIN listing_details l ON l.service=s.id
    LEFT JOIN public_profiles p ON p.user_id=s.user_id LEFT JOIN category_details c ON c.category=s.category
    LEFT JOIN (SELECT service,avg(stars) rating,count(*) votes FROM public_ratings GROUP BY service) a ON a.service=s.id`
  const where=['1'],args=[]
  const add=(clause,...values)=>{where.push(clause);args.push(...values)}
  if(match){source+=' JOIN discovery_fts ON discovery_fts.rowid=s.id';add('discovery_fts MATCH ?',match)}
  else if(query&&!language&&!fast)add('0')
  if(language&&!get('languages'))add('s.user_id IN (SELECT rowid FROM public_profiles_facets WHERE public_profiles_facets MATCH ?)', 'languages:"'+language+'"')
  if(get('sort')==='featured')add('exposure.service_id IS NOT NULL')
  const category=get('category')
  if(category)add('(s.category=? OR c.parent=?)',category,category)
  const max=positive(params,'maxPrice',1000000),min=positive(params,'minPrice',1000000),days=positive(params,'days',365),rating=positive(params,'rating',5)
  if(min&&max&&min>max)fail('O preço mínimo supera o máximo.')
  if(min)add('s.price>=?',min)
  if(max)add('s.price<=?',max)
  if(days)add('s.days<=?',days)
  if(rating)add('a.rating>=?',rating)
  const residence=get('country').toUpperCase(),state=get('state').toUpperCase(),region=get('region')
  if(residence||state||region||get('city'))add("coalesce(json_extract(ident.info,'$.showLocation'),1)=1")
  if(region&&(!Object.hasOwn(regions,region)||residence&&residence!=='BR'||state&&!regions[region].split(' ').includes(state)))fail('A região não corresponde à localização selecionada.')
  if(state&&(!/^[A-Z0-9]{1,3}$/.test(state)||residence==='BR'&&!states.includes(state)||residence==='PT'&&!/^(0[1-9]|1[0-8]|20|30)$/.test(state)))fail('Confira o estado ou a divisão regional.')
  for(const k of ['country','state','region','availability','international'])if(get(k))add(`json_extract(p.info,'$.${k}')=?`,k==='country'?country(residence):k==='state'?state:get(k))
  for(const k of ['city','languages','specialty','area','subcategory'])if(get(k)){
    const listing=k==='subcategory'
    const table=listing?'listing_details_facets':'public_profiles_facets'
    const parts=(k==='languages'?get(k).split(/[,;]/):[get(k)]).map(normalize).filter(Boolean).slice(0,8)
    if(!parts.length)fail('Revise os termos do filtro.')
    const expression=parts.map(v=>k+':"'+v+'"*').join(' OR ')
    add((listing?'s.id':'s.user_id')+' IN (SELECT rowid FROM '+table+' WHERE '+table+' MATCH ?)',expression)
  }
  if(get('mode'))add("json_extract(p.info,'$.mode') IN (?,'ambos')",get('mode'))
  if(get('verified'))add('EXISTS(SELECT 1 FROM kyc_refs WHERE professional=s.user_id)')
  if(get('market')){
    const code=country(get('market').toUpperCase())
    add(`(instr(','||json_extract(p.info,'$.markets')||',',?)>0 OR
      (json_extract(p.info,'$.markets')='' AND json_extract(p.info,'$.country')=?) OR
      (json_extract(p.info,'$.international')='sim' AND json_extract(p.info,'$.mode') IN ('remoto','ambos')))`,','+code+',',code)
  }
  const facets=taxonomy(db)
  const keys=facets.find(c=>c.name===category)?.attributes||[]
  for(const [k,v] of params)if(k.startsWith('attr.')&&v){
    if(!keys.includes(k.slice(5))||args.length>70)fail('Atributo incompatível com a categoria.')
    add(`EXISTS (SELECT 1 FROM json_each(l.info,'$.attributes') j WHERE j.key=? AND instr(lower(j.value),lower(?))>0)`,k.slice(5),clean(v))
  }
  source+=' WHERE '+where.join(' AND ')
  const total=db.prepare('SELECT count(*) AS n'+source).get(...args).n
  const pages=Math.max(1,Math.ceil(total/24)),page=Math.max(1,Math.min(pages,parseInt(get('page'),10)||1))
  const sorting={price:'s.price',expensive:'s.price DESC',fast:'s.days',recent:'s.id DESC',rating:'a.rating DESC,a.votes DESC',popular:"(SELECT count(*) FROM requests r WHERE r.service=s.id AND r.payment='paid' AND r.status='completed') DESC"}
  const rankArgs=[]
  let order=sorting[Object.hasOwn(sorting,get('sort'))?get('sort'):'recent']
  if(!Object.hasOwn(sorting,get('sort'))){
    order=`coalesce(json_extract(p.info,'$.availability')='ocupado',0),a.rating DESC,a.votes DESC,s.days,s.price`
    if(match){
      order='instr(lower(s.title),lower(?))>0 DESC,s.id IN (SELECT rowid FROM discovery_fts WHERE discovery_fts MATCH ?) DESC,bm25(discovery_fts,10,4,3,1,6,5),'+order
      rankArgs.push(original.join(' '),exact)
    }
    else if(!params.size)order='s.id DESC'
    if(fast)order='s.days,'+order
  }
  const services=db.prepare(`SELECT s.id,s.title,s.description,s.category,s.price,s.days,s.user_id seller,u.name,exposure.campaign,exposure.ends,exposure.service_id IS NOT NULL featured,a.rating,a.votes,
    CASE WHEN coalesce(json_extract(ident.info,'$.showLocation'),1) THEN json_extract(p.info,'$.country') END country,CASE WHEN coalesce(json_extract(ident.info,'$.showLocation'),1) THEN json_extract(p.info,'$.state') END state,json_extract(p.info,'$.mode') mode,
    json_extract(p.info,'$.languages') languages,json_array_length(l.info,'$.packages') packageCount FROM_REPLACE ORDER BY exposure.service_id IS NULL,exposure.position,${order},s.id DESC LIMIT 24 OFFSET ?`.replace('FROM_REPLACE',source)).all(...args,...rankArgs,(page-1)*24)
  const inferred={language:get('languages')?'':language,fast:fast&&!get('sort')}
  const suggestions=[...new Set(services.slice(0,5).map(s=>s.title).concat(services.map(s=>s.category)))].slice(0,8)
  return {services,total,page,pages,more:page<pages,correction,facets,inferred,suggestions}
}
