import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {installSchema} from '../src/schema.js'
import {installSearch,searchCatalog} from '../src/catalog.js'
import {handleApi} from '../src/api.js'
import {releaseDigest,accept,manifest,missing,hash,legalAction,scheduled,checkUpdates} from '../src/governance.js'
import {profileData,interpret} from '../src/discovery.js'
import {createRequest} from '../src/requests.js'
import {permissionList} from '../src/team.js'
import {publicPage} from '../src/seo.js'
import {randomBytes} from 'node:crypto'

function setup(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  installSchema(db);installSearch(db);installSchema(db);installSearch(db)
  db.exec(`INSERT INTO users VALUES(1,'Artista','a@example.test','x'),(2,'Cliente','b@example.test','x'),(3,'Equipe','c@example.test','x');
    INSERT INTO professionals VALUES(1,'Vídeos e conteúdo de marca','approved');
    INSERT INTO services VALUES(1,1,'Vídeos curtos','Produção audiovisual e conteúdo vertical','Edição de vídeos',4500,3,'published'),
      (2,1,'Branding','Logotipo e manual de marca','Design gráfico',7900,5,'published'),
      (3,1,'Rascunho','Invisível','Design gráfico',100,1,'draft');`)
  db.prepare('INSERT INTO public_profiles VALUES(1,?)').run(JSON.stringify(profileData({mode:'remoto',country:'BR',state:'SP',languages:'Português, Inglês',international:'sim',specialty:'Animação',skills:'Blender',city:'Campinas'})))
  db.prepare('INSERT INTO listing_details VALUES(1,?)').run(JSON.stringify({tags:'Vertical',revisions:'2',attributes:{Resolução:'4K'}}))
  const tokens=['',...Array.from({length:3},()=>randomBytes(32).toString('hex'))]
  const staff=randomBytes(32).toString('hex')
  for(let i=1;i<=3;i++)db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(tokens[i]),i,Date.now()+600000)
  db.prepare("INSERT INTO staff_members(user_id,role,permissions) VALUES(3,'owner',?)").run(JSON.stringify(permissionList('owner')))
  db.prepare('INSERT INTO team_sessions(token_hash,user_id,auth_token,expires) VALUES(?,3,?,?)').run(hash(staff),hash(tokens[3]),Date.now()+600000)
  const origin='https://test.example'
  async function api(path,actor=0,data,env={}){
    const request=new Request(origin+'/api/'+path,{method:data?'POST':'GET',headers:{origin,'content-type':'application/json',cookie:'kyze='+tokens[actor]+(actor===3?'; kyze_staff='+staff:'')},body:data?JSON.stringify(data):undefined})
    const response=await handleApi(request,db,origin,'local',env)
    return {status:response.status,...await response.json()}
  }
  return {db,api}
}
const signature=(db,k)=>manifest(db,k).map(d=>d.id+'-'+d.digest).join(',')
test('busca por intenção usa idioma publicado, prazo, preço em centavos e perfil geográfico',t=>{
  const {db}=setup(t)
  db.exec(`INSERT INTO services VALUES
    (4,1,'Integração de bot no Discord','Automação de atendimento','Bots e automações',2500,4,'published'),
    (5,1,'Modelagem 3D','Modelos para jogos','Modelagem 3D',12999,6,'published'),
    (6,1,'Edição de vídeos','Edição para YouTube','Edição de vídeos',4501,1,'published'),
    (7,1,'Modelagem 3D','Rascunho','Modelagem 3D',100,1,'draft');`)
  const results=(q,params={})=>searchCatalog(db,new URLSearchParams({q,...params})).services.map(x=>x.id)
  assert.ok(results('Preciso de alguém para editar vídeos para TikTok.').includes(1))
  assert.deepEqual(results('Quero criar uma identidade visual para minha empresa.'),[2])
  assert.deepEqual(results('Desenvolvedor para criar um bot de Discord.'),[4])
  assert.deepEqual(results('Profissional que fale português e trabalhe com modelagem 3D.'),[5])
  assert.deepEqual(results('Profissional que fale alemão e trabalhe com modelagem 3D.'),[])
  assert.equal(results('Editor de vídeo com entrega rápida.')[0],6)
  assert.equal(results('Editor de vídeo com entrega rápida.',{sort:'price'})[0],1)
  assert.deepEqual(results('',{minPrice:'45.01',maxPrice:'45.01'}),[6])
  assert.deepEqual(results('',{maxPrice:'24,99'}),[])
  assert.deepEqual(results('',{minPrice:'45',maxPrice:'45'}),[1])
  assert.throws(()=>results('',{maxPrice:'45.001'}),{status:400})
  assert.throws(()=>results('',{state:'SP',country:'PT'}),{status:400})
  assert.throws(()=>results('',{state:'RJ',country:'BR',region:'Norte'}),{status:400})
  assert.deepEqual(results('Pintura de submarinos'),[])
})
test('FTS, sinônimos, erro de grafia, geografia, atributos e paginação no banco',t=>{
  const {db}=setup(t),query=p=>searchCatalog(db,new URLSearchParams(p))
  for(const q of ['edição para TikTok','ediçao','tiktko','curt','Blender','animação'])assert.ok(query({q}).services.some(s=>s.id===1),q)
  assert.equal(interpret('tiktko').correction,'tiktok')
  assert.deepEqual(query({q:'criação de identidade visual'}).services.map(x=>x.id),[2])
  assert.equal(query({market:'PT',country:'BR',state:'SP',region:'Sudeste',mode:'remoto',languages:'Português',minPrice:40,maxPrice:50,days:3,category:'Edição de vídeos','attr.Resolução':'4K'}).total,1)
  assert.equal(query({country:'PT'}).total,0)
  assert.equal(query({rating:4}).total,0)
  assert.throws(()=>query({minPrice:80,maxPrice:10}),{status:400})
  assert.throws(()=>profileData({country:'BR',state:'XX'}),{status:400})
  for(let i=0;i<25;i++)db.prepare("INSERT INTO services(user_id,title,description,category,price,days,status) VALUES(1,?,'Arte','Design gráfico',?,3,'published')").run('Design '+i,100+i)
  const page=query({page:2,sort:'expensive',category:'Design gráfico'})
  assert.equal(page.total,26);assert.equal(page.services.length,2);assert.equal(page.services.at(-1).price,100)
  db.exec("UPDATE category_catalog SET active=0 WHERE name='Design gráfico'")
  assert.equal(query({}).total,1)
})
test('contrato congela atributos, preço e versões, com repetição idempotente',t=>{
  const {db}=setup(t),s=db.prepare('SELECT * FROM services WHERE id=1').get()
  const terms={revision:hash(db.prepare('SELECT info FROM listing_details WHERE service=1').get().info),accept:()=>accept(db,{},2,'pedido',signature(db,'pedido')),share:8100}
  const make=()=>createRequest(db,2,1,'Quero um vídeo especial',s.price,s.days,s.description,s.title,terms)
  assert.equal(make().id,make().id)
  db.exec("UPDATE listing_details SET info='{}' WHERE service=1; UPDATE services SET price=5600 WHERE id=1")
  assert.throws(make,{status:409})
  const r=db.prepare('SELECT details,price FROM contracts JOIN requests ON id=request').get()
  assert.equal(r.price,4500);assert.equal(JSON.parse(r.details).info.revisions,'2')
  assert.equal(JSON.parse(r.details).documents.length,4)
  assert.throws(()=>db.exec("UPDATE contracts SET details='{}'"))
})
test('minutas e aceite separado, aprovação, agendamento, renovação e histórico imutável',async t=>{
  const {db,api}=setup(t)
  assert.equal((await api('team/legal',2)).status,403)
  assert.equal((await api('legal?slug=conduta',2)).status,404)
  assert.equal((await api('team/legal',3)).documents.length,20)
  assert.equal((await api('team/legal',3,{id:1,action:'publish'})).status,409)
  for(const k of ['cadastro','profissional','equipe']){
    assert.throws(()=>accept(db,{NODE_ENV:'production'},1,k,signature(db,k)),{status:503})
    assert.throws(()=>accept(db,{},1,k,'antiga'),{status:409})
    accept(db,{},1,k,signature(db,k))
  }
  assert.equal(db.prepare('SELECT count(*) n FROM acceptances').get().n,4)
  const env=Object.fromEntries(missing({}).map(k=>[k,'test']))
  Object.assign(env,{KYZE_LEGAL_APPROVAL:'approved',KYZE_AUTHORIZED_COUNTRIES:'BR',SELLER_SHARE_BPS:'8500'})
  const now=Date.now()
  const run=(id,action,more={})=>legalAction(db,env,3,{id,action,...more},now)
  run(1,'review');run(1,'approve')
  assert.throws(()=>legalAction(db,{},3,{id:1,action:'publish'},now),{status:409})
  run(1,'publish')
  const old=signature(db,'cadastro')
  const draft=run(1,'draft',{body:'Versão de revisão\n'+('Texto de condições contratuais. ').repeat(6),summary:'Alteração de contratação',renew:'yes'})
  run(draft.id,'review');run(draft.id,'approve');run(draft.id,'publish',{effective:new Date(now+60000).toISOString()})
  scheduled(db,env,now+30000);assert.equal(signature(db,'cadastro'),old)
  scheduled(db,env,now+61000);assert.notEqual(signature(db,'cadastro'),old)
  assert.throws(()=>checkUpdates(db,1,'cadastro'),{status:409})
  assert.throws(()=>accept(db,{},1,'cadastro',old),{status:409})
  accept(db,{},1,'cadastro',signature(db,'cadastro'));checkUpdates(db,1,'cadastro')
  const minor=run(draft.id,'draft',{body:'Condições gerais\n'+('Ajuste de redação para maior clareza. ').repeat(5),summary:'Correção ortográfica'})
  run(minor.id,'review'); run(minor.id,'approve'); run(minor.id,'publish')
  checkUpdates(db,1,'cadastro')
  assert.throws(()=>checkUpdates(db,2,'cadastro'),{status:409})
  const pending=(await api('privacy',2)).pending.find(p=>p.context==='cadastro')
  assert.equal(pending.docs[0].id,minor.id)
  assert.equal((await api('accept',2,{context:'cadastro',signature:signature(db,'cadastro')})).status,200)
  checkUpdates(db,2,'cadastro')
  assert.equal((await api('legal?id=1')).selected.status,'replaced')
  assert.throws(()=>db.exec("UPDATE documents SET body='alterado' WHERE id=1"))
  assert.throws(()=>db.exec('DELETE FROM acceptances'))
})
test('denúncia, resposta, penalidade, recurso, preferências, notificação e reabertura',async t=>{
  const {api,db}=setup(t)
  assert.equal((await api('preferences',2,{name:'Cliente B',country:'BR',state:'RJ',history:'on'})).ok,true)
  assert.equal((await api('privacy',2)).settings.history,'on')
  const report={kind:'denuncia',category:'Propriedade intelectual',entity:'Anúncio #1',rule:'autoral',description:'Peço revisão do trabalho publicado.'}
  const row=await api('cases',2,report)
  assert.equal((await api('cases',2,report)).status,409)
  assert.equal((await api('team/cases',1)).status,403)
  assert.equal((await api('team/cases',3,{id:row.id,version:(await api('team/cases',3)).cases[0].version,status:'aguardando informações',priority:'normal',reason:'Envie mais detalhes sobre a autoria.'})).ok,true)
  const supplement={id:row.id,message:'Tenho o arquivo original da obra.'}
  assert.equal((await api('case-response',1,supplement)).status,409)
  assert.equal((await api('case-response',2,supplement)).ok,true)
  assert.equal((await api('case-response',2,supplement)).status,409)
  assert.equal((await api('privacy',2)).history.at(-1).note,supplement.message)
  assert.deepEqual((await api('privacy',1)).history,[])
  assert.equal((await api('team/cases',3,{id:row.id,version:(await api('team/cases',3)).cases[0].version,status:'concluído',priority:'normal',reason:'Resposta fundamentada para análise.'})).ok,true)
  assert.equal((await api('privacy',2)).cases[0].status,'concluído')
  const measure={id:1,action:'ocultar anúncio',entity:'1',policy:'autoral',rule:'1',reason:'Material pendente de análise'}
  assert.equal((await api('team/measures',2,measure)).status,403)
  const m=await api('team/measures',3,measure)
  assert.equal((await api('service?id=1')).status,404)
  assert.equal((await api('cases',1,{kind:'recurso',category:'Revisão',parent:m.id,description:'Tenho autorização escrita.'})).status,200)
  assert.equal((await api('team/measures',3,{...measure,action:'restaurar anúncio'})).status,200)
  const {id:thread}=await api('conversations',2,{service:1})
  const send=()=>api('messages',2,{thread,nonce:'repetição-001',body:'Uma única mensagem'})
  const results=await Promise.all(Array.from({length:12},send))
  assert.equal(new Set(results.map(r=>r.id)).size,1)
  assert.equal(db.prepare('SELECT count(*) n FROM messages').get().n,1)
  assert.equal((await api('messages?thread='+thread,3)).status,404)
  assert.ok((await api('notices',1)).unread>0)
  await api('notices',1,{id:0});assert.equal((await api('notices',1)).unread,0)
  const ticket=await api('tickets',2,{category:'Conta',subject:'Acesso à conta',body:'Preciso de mais ajuda.'})
  const tid=ticket.ticketId
  assert.equal((await api('team/queue',3)).tickets[0].unread,1)
  assert.equal((await api('team/ticket?id='+tid,3)).replies.length,1)
  assert.equal((await api('team/queue',3)).tickets[0].unread,0)
  assert.equal((await api('team/tickets/claim',3,{ticketId:tid})).ok,true)
  assert.equal((await api('team/tickets/manage',3,{ticketId:tid,priority:'urgente',category:'Conta'})).ok,true)
  assert.equal((await api('team/queue',3)).tickets[0].priority,'urgente')
  assert.equal((await api('team/tickets/resolve',3,{ticketId:tid,reason:'Caso resolvido.'})).ok,true)
  assert.equal((await api('team/tickets/reopen',3,{ticketId:tid,reason:'Nova informação recebida.'})).ok,true)
  assert.equal(db.prepare('SELECT count(*) n FROM ticket_claims').get().n,0)
  db.exec("UPDATE tickets SET status='Resolvido'")
  assert.equal((await api('reopen',1,{id:ticket.ticketId})).status,409)
  assert.equal((await api('reopen',2,{id:ticket.ticketId})).status,200)
  assert.equal((await api('team/ledger',3)).totals.count,0)
})
test('SEO exclui rascunhos, escapa conteúdo e aplica canonical',async t=>{
  const {db}=setup(t)
  db.exec("UPDATE services SET title='Marca </script><script>' WHERE id=1")
  const get=p=>publicPage(db,p,'https://example.test',async()=>'<title>Kyze</title>')
  assert.equal((await get('/servicos/3')).status,404)
  assert.doesNotMatch(await (await get('/sitemap.xml')).text(),/servicos\/3/)
  const html=await (await get('/servicos/1')).text()
  assert.match(html,/rel="canonical"/);assert.doesNotMatch(html,/<\/script><script>/)
})

test('recusa financeira sem configuração, reembolso com reserva e conciliação por evento assinado',async t=>{
  const {api,db}=setup(t)
  db.exec(`INSERT INTO requests(id,service,buyer,seller,title,scope,price,days,brief,status,payment)
    VALUES(1,1,2,1,'Vídeo','Um recorte',4500,3,'Briefing de teste','disputed','paid');
    INSERT INTO checkout_attempts(ref,request,payment_id,wallet,share,mode,state) VALUES('checkout-test',1,'pi_test','acct_sample',8000,'test','processed')`)
  const data={id:1,amount:4500,reason:'Cancelamento acordado pelas partes.'}
  assert.equal((await api('team/refund',2,data)).status,403)
  assert.equal((await api('team/refund',3,data)).status,503)
  const env={PUBLIC_ORIGIN:'https://test.example',STRIPE_MODE:'test',STRIPE_SECRET_KEY:['sk','test',randomBytes(24).toString('hex')].join('_'),STRIPE_WEBHOOK_SECRET:'whsec_'+randomBytes(24).toString('hex'),SELLER_SHARE_BPS:8000}
  assert.equal((await api('team/refund',3,{...data,amount:99999},env)).status,409)
  const calls=[]
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    calls.push(url);assert.equal(init.headers['Idempotency-Key'],'kyze-refund-checkout-test')
    return Response.json({payment_intent:'pi_test',id:'re_test',amount:4500,status:'pending',currency:'brl'})
  })
  assert.equal((await api('team/refund',3,data,env)).pending,true)
  assert.equal((await api('team/refund',3,data,env)).status,409)
  assert.equal(calls.length,1)
  assert.equal(db.prepare('SELECT payment FROM requests').get().payment,'paid')
  const {createHmac}=await import('node:crypto'),{webhook}=await import('../src/stripe.js')
  const stamp=Math.floor(Date.now()/1000)
  const raw=Buffer.from(JSON.stringify({type:'refund.updated',id:'evt_refund',created:stamp,livemode:false,data:{object:{id:'re_test',payment_intent:'pi_test',amount:4500,status:'succeeded',currency:'brl'}}}))
  const value=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(stamp+'.').update(raw).digest('hex')
  for(let i=0;i<2;i++)webhook(db,raw,'t='+stamp+',v1='+value,env)
  assert.equal(db.prepare('SELECT payment FROM requests').get().payment,'refunded')
  assert.equal(db.prepare('SELECT state FROM refund_orders').get().state,'confirmed')
  assert.equal(db.prepare('SELECT count(*) n FROM journal').get().n,1)
})
test('login social valida assinatura, audiência, nonce e prazo nos dois provedores',async()=>{
  const {generateKeyPairSync,sign}=await import('node:crypto'),{validateIdentity}=await import('../src/identity.js')
  const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048})
  const keys=[{...publicKey.export({format:'jwk'}),kid:'k1'}],now=Date.now()
  const encode=v=>Buffer.from(JSON.stringify(v)).toString('base64url')
  for(const provider of ['google','apple']){
    const claims={sub:'uid-test',iss:provider==='google'?'https://accounts.google.com':'https://appleid.apple.com',aud:'app',nonce:'session',iat:Math.floor(now/1000),exp:Math.floor(now/1000)+50}
    const msg=encode({kid:'k1',alg:'RS256'})+'.'+encode(claims)
    const jwt=msg+'.'+sign('RSA-SHA256',Buffer.from(msg),privateKey).toString('base64url')
    assert.equal(validateIdentity(jwt,keys,provider,'app','session',now).sub,'uid-test')
    assert.throws(()=>validateIdentity(jwt,keys,provider,'app','wrong',now))
    assert.throws(()=>validateIdentity(jwt,keys,provider,'wrong','session',now))
    assert.throws(()=>validateIdentity(jwt,keys,provider,'app','session',now+60000))
    assert.throws(()=>validateIdentity(jwt.slice(0,-10),keys,provider,'app','session',now))
  }
})
test('arquivo privado exige participação e sessão válida, e a preferência pode ser revogada',async t=>{
  const {db,api}=setup(t)
  const thread=await api('conversations',2,{service:1})
  const msg=await api('messages',2,{thread:thread.id,body:'Material confidencial'})
  const row=db.prepare("INSERT INTO attachments(author,kind,target,mime,bytes,created) VALUES(2,'mensagem',?,'image/png',?,?) RETURNING id").get(msg.id,Buffer.from('private'),Date.now())
  assert.equal((await api('attachments?id='+row.id,3)).status,404)
  assert.equal((await api('attachments?id='+row.id,0)).status,404)
  assert.equal((await api('preferences',2,{name:'Cliente',history:'on'})).ok,true)
  assert.equal((await api('preferences',2,{name:'Cliente'})).ok,true)
  assert.equal((await api('privacy',2)).settings.history,'off')
  assert.equal((await api('team/taxonomy',1)).status,403)
  assert.equal((await api('team/taxonomy',3,{name:'Design gráfico',version:(await api('team/taxonomy',3)).rows.find(r=>r.name==='Design gráfico').version,slug:'design-grafico',position:1,attributes:'Formato, Cor'})).ok,true)
  assert.deepEqual((await api('categories')).facets.find(c=>c.name==='Design gráfico').attributes,['Formato','Cor'])
})

test('instalação sem equipe exige aprovação externa do conteúdo exato e registra o responsável',t=>{
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  installSchema(db)
  const env=Object.fromEntries(missing({}).map(k=>[k,'teste']))
  Object.assign(env,{NODE_ENV:'production',KYZE_AUTHORIZED_COUNTRIES:'BR',SELLER_SHARE_BPS:'8500'})
  const now=Date.now()
  env.KYZE_INITIAL_RELEASE_SHA256=releaseDigest(env)
  scheduled(db,env,now)
  assert.equal(db.prepare('SELECT count(*) n FROM initial_release').get().n,0)
  env.KYZE_LEGAL_APPROVAL='approved'
  scheduled(db,{...env,SELLER_SHARE_BPS:'8100'},now)
  assert.equal(db.prepare("SELECT count(*) n FROM documents WHERE status='draft'").get().n,20)
  const original=db.prepare('SELECT body FROM documents WHERE id=1').get().body
  db.prepare("UPDATE documents SET body=body||'x' WHERE id=1").run()
  scheduled(db,env,now)
  assert.equal(db.prepare('SELECT count(*) n FROM initial_release').get().n,0)
  db.prepare('UPDATE documents SET body=? WHERE id=1').run(original)
  scheduled(db,env,now)
  scheduled(db,env,now+1)
  assert.equal(db.prepare("SELECT count(*) n FROM documents WHERE status='published'").get().n,20)
  assert.equal(db.prepare('SELECT approved FROM initial_release').get().approved,now)
  assert.throws(()=>db.exec('DELETE FROM initial_release'),/immutable/)
  db.exec("INSERT INTO users VALUES(1,'Pessoa','user@example.test','x')")
  assert.equal(accept(db,env,1,'cadastro',signature(db,'cadastro')).length,2)
})

test('restrições impedem novas contratações e preservam consulta e recurso',async t=>{
  const {api,db}=setup(t)
  const measure=await api('team/measures',3,{id:2,action:'advertência',policy:'comunidade',rule:'1',reason:'Revisão de conduta'})
  db.prepare('INSERT INTO restrictions VALUES(?,?,NULL)').run(2,'Restrição de teste')
  assert.equal((await api('orders',2,{})).status,403)
  assert.equal((await api('order-action',2,{id:1,action:'accept',share:8500})).status,403)
  assert.deepEqual((await api('orders',2)).orders,[])
  assert.equal((await api('cases',2,{kind:'recurso',category:'Revisão',parent:measure.id,description:'Solicito revisão da medida.'})).status,200)
  assert.equal((await api('privacy',2)).cases[0].kind,'recurso')
})
test('um participante da disputa não pode exercer a mediação do próprio pedido',async t=>{
  const {api,db}=setup(t)
  const r=createRequest(db,3,2,'Criar uma marca original',7900,5,'Logotipo e manual de marca','Branding')
  db.prepare("UPDATE requests SET payment='paid',status='disputed' WHERE id=?").run(r.id)
  assert.equal((await api('team/evidence?id='+r.id,3)).status,403)
  assert.deepEqual((await api('team/queue',3)).disputes,[])
  assert.equal((await api('team/disputes/resume',3,{requestId:r.id,reason:'Tentativa indevida'})).status,403)
  assert.equal(db.prepare('SELECT status FROM requests WHERE id=?').get(r.id).status,'disputed')
})

test('configuração de categoria exige autorização e mantém histórico e atributos no catálogo',async t=>{
  const {api,db}=setup(t)
  const category={name:'Design gráfico',version:(await api('team/taxonomy',3)).rows.find(r=>r.name==='Design gráfico').version,position:11,slug:'design-grafico',attributes:'Formato,Estilo',description:'Projetos de marca e comunicação visual',icon:'marca'}
  assert.equal((await api('team/taxonomy',2,category)).status,403)
  const edits=await Promise.all([category,{...category,position:12}].map(data=>api('team/taxonomy',3,data)))
  assert.deepEqual(edits.map(r=>r.status).sort(),[200,409])
  const item=(await api('categories')).facets.find(c=>c.name===category.name)
  assert.equal(item.position,edits[0].status===200?11:12)
  assert.equal(item.slug,category.slug)
  assert.deepEqual(item.attributes,['Formato','Estilo'])
  assert.equal((await api('team/taxonomy',3,{...category,parent:category.name})).status,400)
  assert.equal(db.prepare("SELECT count(*) n FROM team_audit WHERE action='category.edit'").get().n,1)
  assert.throws(()=>db.prepare("UPDATE team_audit SET reason='substituir'").run(),/immutable/)
  assert.throws(()=>db.prepare('DELETE FROM team_audit').run(),/immutable/)
})

test('pacotes publicados, confirmação do preço e escopo congelado para cada pedido',async t=>{
  const {db,api}=setup(t)
  const extra={name:'Série',days:7,price:13600,revisions:3,scope:'Quatro cortes com legendas'}
  const service={title:'Edição em lote',description:'Edição de vídeos para redes sociais',category:'Edição de vídeos',days:3,price:4500,info:{packages:[extra]}}
  for(const patch of [{price:1},{days:0},{revisions:-1},{name:'Básico'}]){
    assert.equal((await api('services',1,{...service,info:{packages:[{...extra,...patch}]}})).status,400)
  }
  const draft=await api('services',1,service)
  assert.ok(draft.id,JSON.stringify(draft))
  db.prepare("UPDATE services SET status='published' WHERE id=?").run(draft.id)
  const {service:offer}=await api('service?id='+draft.id)
  assert.deepEqual(offer.info.packages,[extra])
  const data={id:offer.id,revision:offer.revision,price:extra.price,days:extra.days,packageIndex:1,brief:'Preciso de cortes para redes sociais',title:offer.title,scope:offer.description,signature:signature(db,'pedido')}
  assert.equal((await api('orders',2,{...data,price:offer.price})).status,409)
  assert.equal((await api('orders',2,{...data,packageIndex:2})).status,400)
  const [a,b]=await Promise.all([api('orders',2,data),api('orders',2,data)])
  assert.ok(a.id,JSON.stringify(a))
  assert.equal(a.id,b.id)
  assert.equal((await api('orders',2,{...data,brief:'Agora é outra encomenda'})).status,409)
  db.prepare("UPDATE listing_details SET info='{}' WHERE service=?").run(offer.id)
  const order=db.prepare('SELECT details,days,price FROM requests JOIN contracts ON request=id WHERE id=?').get(a.id)
  assert.equal(order.days,7);assert.equal(order.price,13600)
  const {info}=JSON.parse(order.details)
  assert.equal(info.packageScope,extra.scope);assert.equal(info.revisions,'3');assert.equal(info.packages,undefined)
})

test('filtros acentuados antes da paginação, relevância literal, atualização e cobertura internacional',t=>{
  const {db}=setup(t),find=p=>searchCatalog(db,new URLSearchParams(p))
  db.exec("INSERT INTO professionals VALUES(3,'Estúdio remoto','approved')")
  const profile=profileData({city:'SÃO PAULO',country:'BR',state:'SP',languages:'Português, Inglês',specialty:'Produção de áudio',mode:'ambos',international:'sim',availability:'livre'})
  db.prepare('INSERT INTO public_profiles VALUES(3,?)').run(JSON.stringify(profile))
  for(let i=0;i<28;i++){
    const {id}=db.prepare("INSERT INTO services(user_id,title,description,category,price,days,status) VALUES(3,?,'Clipes para lojas','Edição de vídeos',?,5,'published') RETURNING id").get(i===1?'TikTok':'Reels '+i,6100+i)
    db.prepare('INSERT INTO listing_details VALUES(?,?)').run(id,JSON.stringify({subcategory:'Animação'}))
  }
  const facet={city:'Sao Paulo',languages:'ingles',specialty:'producao de audio',subcategory:'animacao',mode:'remoto',availability:'livre',market:'PT'}
  assert.equal(find({...facet,q:'quero contratar um profissional para fazer TikTok para a minha empresa'}).services[0].title,'TikTok')
  assert.equal(find({...facet,page:2}).services.length,4)
  assert.equal(find({...facet,maxPrice:61}).total,1)
  assert.equal(find({q:'video editing'}).services[0].id,1)
  assert.ok(find({q:'edición'}).total)
  db.prepare('UPDATE public_profiles SET info=? WHERE user_id=3').run(JSON.stringify(profileData({country:'PT',city:'Lisboa',mode:'presencial',markets:'PT'})))
  assert.equal(find(facet).total,0)
  assert.equal(find({country:'PT',mode:'remoto'}).total,0)
  assert.equal(find({country:'PT',market:'PT',city:'lis'}).total,28)
  db.exec('DELETE FROM public_profiles WHERE user_id=3')
  assert.equal(find({city:'Lisboa'}).total,0)
})

test('saldo real da plataforma exige o proprietário e separa modo, moeda e falha remota',async t=>{
  const {api}=setup(t)
  const env={PUBLIC_ORIGIN:'https://test.example',STRIPE_MODE:'test',STRIPE_SECRET_KEY:['sk','test',randomBytes(24).toString('hex')].join('_'),STRIPE_WEBHOOK_SECRET:'whsec_'+randomBytes(24).toString('hex'),SELLER_SHARE_BPS:8000}
  let requests=0,mode=false
  t.mock.method(globalThis,'fetch',async url=>{
    requests++
    assert.equal(url,'https://api.stripe.com/v1/balance')
    return Response.json({object:'balance',livemode:mode,available:[{currency:'brl',amount:1122},{currency:'usd',amount:999}],pending:[{currency:'brl',amount:87}]})
  })
  assert.equal((await api('team/balance',2,undefined,env)).status,403)
  assert.equal(requests,0)
  const result=await api('team/balance',3,undefined,env)
  assert.equal(result.available,1122);assert.equal(result.pending,87)
  mode=true
  assert.equal((await api('team/balance',3,undefined,env)).status,502)
  assert.equal((await api('team/balance',3)).status,503)
  assert.equal(requests,2)
})

test('dúvidas do profissional preservam o estágio e exigem a resposta do comprador antes da entrega',async t=>{
  const {db,api}=setup(t)
  db.exec("INSERT INTO requests(id,service,buyer,seller,title,scope,price,days,brief,status,payment) VALUES(1,1,2,1,'Vídeo','Escopo',4500,3,'Projeto','in_progress','paid')")
  const act=(user,action)=>api('order-action',user,{id:1,action,note:'Informação sobre o projeto'})
  assert.equal((await act(2,'ask_info')).status,403)
  assert.equal((await act(3,'provide_info')).status,404)
  const replies=await Promise.all([act(1,'ask_info'),act(1,'ask_info')])
  assert.deepEqual(replies.map(x=>x.status).sort(),[200,409])
  assert.equal((await api('orders',2)).orders[0].needs_info,1)
  assert.equal((await act(1,'deliver')).status,409)
  assert.equal((await act(2,'provide_info')).status,200)
  assert.equal((await act(2,'provide_info')).status,409)
  assert.equal((await api('orders',1)).orders[0].needs_info,0)
  assert.equal((await act(1,'deliver')).status,200)
  assert.equal((await api('orders',2)).orders[0].status,'delivered')
})
