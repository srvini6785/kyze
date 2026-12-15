import {profileData} from '../src/discovery.js'
// Revisão somente local. O navegador recebe o build e o Worker por interceptação em memória.
import {chromium} from '@playwright/test'
import {fileURLToPath} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import {randomBytes} from 'node:crypto'
import {hash} from '../src/governance.js'
import {permissionList} from '../src/team.js'
let queries=0
import {readFile} from 'node:fs/promises'
import {DatabaseSync} from 'node:sqlite'
import {performance} from 'node:perf_hooks'
import assert from 'node:assert/strict'
import worker,{Marketplace} from '../src/worker.js'
const origin='https://local.example.test'
const db=new DatabaseSync(':memory:')
const storage={
  sql:{exec(sql,...args){
    queries++
    if(!args.length&&/^\s*CREATE/i.test(sql))return db.exec(sql)
    const rows=db.prepare(sql).all(...args)
    return {toArray:()=>rows,one:()=>rows[0]}
  }},
  transactionSync(work){db.exec('BEGIN IMMEDIATE');try{const result=work();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}
}
const env={KYZE_ENVIRONMENT:'production',PUBLIC_ORIGIN:origin,ASSETS:{async fetch(request){
  const path=new URL(request.url).pathname.slice(1)||'index.html'
  if(!/^[\w.-]+$/.test(path))throw Error('Caminho inválido')
  const type={js:'text/javascript',css:'text/css',html:'text/html',png:'image/png',jpg:'image/jpeg'}[path.split('.').at(-1)]
  if(!type)return new Response(null,{status:404})
  return new Response(await readFile(new URL('../dist/'+path,import.meta.url)),{headers:{'Content-Type':type}})
}},MARKETPLACE:{idFromName:k=>k,get:()=>market}}
const market=new Marketplace({storage},env)
const dir=new URL('../tmp/review/',import.meta.url)
await mkdir(dir,{recursive:true})
  db.exec(`INSERT INTO users VALUES(1,'Artista','a@example.test','x'),(2,'Cliente','b@example.test','x'),(3,'Equipe','c@example.test','x');
    INSERT INTO professionals VALUES(1,'Vídeos e conteúdo de marca','approved');
    INSERT INTO services VALUES(1,1,'Vídeos curtos','Produção audiovisual e conteúdo vertical','Edição de vídeos',4500,3,'published'),
      (2,1,'Branding','Logotipo e manual de marca','Design gráfico',7900,5,'published'),
      (3,1,'Rascunho','Invisível','Design gráfico',100,1,'draft');`)
  db.prepare('INSERT INTO public_profiles VALUES(1,?)').run(JSON.stringify(profileData({mode:'remoto',country:'BR',state:'SP',languages:'Português, Inglês',international:'sim',specialty:'Animação',skills:'Blender',city:'São Paulo'})))
  db.prepare('INSERT INTO listing_details VALUES(1,?)').run(JSON.stringify({packages:[{name:'Série',scope:'Quatro edições em formatos diferentes',price:16400,days:7,revisions:3}],tags:'Vertical',revisions:'2',attributes:{Resolução:'4K'}}))
  const tokens=['',...Array.from({length:3},()=>randomBytes(32).toString('hex'))]
  const staff=randomBytes(32).toString('hex')
  for(let i=1;i<=3;i++)db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(tokens[i]),i,Date.now()+600000)
  db.prepare("INSERT INTO staff_members(user_id,role,permissions) VALUES(3,'owner',?)").run(JSON.stringify(permissionList('owner')))
  db.prepare('INSERT INTO team_sessions(token_hash,user_id,auth_token,expires) VALUES(?,3,?,?)').run(hash(staff),hash(tokens[3]),Date.now()+600000)
db.exec("INSERT INTO requests(id,service,buyer,seller,title,scope,price,days,brief,status,payment) VALUES(1,1,2,1,'Vídeos curtos','Edição e legendas',4500,3,'Conteúdo para a loja','disputed','paid')")
const browser=await chromium.launch({executablePath:process.env.KYZE_CHROME||undefined})
const results=[],errors=[]
const pages=[
  [0,'catalogo','entrar','cadastro','recuperar','legal','ajuda','sobre'],
  [1,'profissional'],
  [2,'painel','servico?id=1','pedidos','mensagens','atendimento','avisos','privacidade','denuncia','seguranca','favoritos'],
  [3,'equipe',...['legal','cases','registry','taxonomy','ledger','audit','evidence&id=1'].map(t=>'governanca?tab='+t)]
]
try{
  for(const [width,height,scale,colorScheme='light'] of [
    [1366,850,1],[390,844,2],[768,1024,2],[1024,768,2],[320,700,1],[3440,1440,1],
    [1366,850,1,'dark'],[390,844,2,'dark']
  ]){
    const context=await browser.newContext({colorScheme,viewport:{width,height},hasTouch:scale===2,deviceScaleFactor:scale,reducedMotion:'reduce'})
    await context.route('**/*',async route=>{
      const req=route.request()
      if(new URL(req.url()).origin!==origin)return route.abort()
      try{
        const res=await worker.fetch(new Request(req.url(),{method:req.method(),headers:await req.allHeaders(),body:req.postDataBuffer()||undefined}),env)
        if(res.status>=400)errors.push([width,req.url(),res.status])
        await route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())})
      }catch(e){errors.push([req.url(),String(e)]);await route.abort()}
    })
    for(const [actor,...routes] of pages){
      await context.clearCookies()
      if(actor)await context.addCookies([{url:origin,name:'kyze',value:tokens[actor]},...(actor===3?[{url:origin,name:'kyze_staff',value:staff}]:[])])
      const page=await context.newPage()
      page.on('pageerror',e=>errors.push([page.url(),e.message]))
      await page.addInitScript(()=>{
        window.stats={cls:0,lcp:0}
        new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)stats.cls+=e.value}).observe({type:'layout-shift',buffered:true})
        new PerformanceObserver(l=>{for(const e of l.getEntries())stats.lcp=e.startTime}).observe({type:'largest-contentful-paint',buffered:true})
      })
      let i=0
      for(const route of routes){
        // Só há sessões sintéticas neste banco em memória. Cada nova visita começa autenticada para o perfil selecionado.
        if(actor){
          db.prepare('UPDATE sessions SET expires=?').run(Date.now()+600000)
          if(actor===3)db.prepare('UPDATE team_sessions SET expires=?').run(Date.now()+600000)
        }
        const before=queries,start=performance.now()
        const urls=[]
        const log=req=>urls.push(req.url().slice(origin.length))
        page.on('request',log)
        await page.goto(origin+'/?review='+(i++)+'#'+route)
        const selector='main[data-view="'+route.split('?')[0]+'"]:not([aria-busy])'
        try{await page.waitForSelector(selector,{timeout:10000})}catch{errors.push([width,route,await page.locator('main').innerText().then(v=>v.slice(0,100))])}
        await page.evaluate(()=>document.fonts.ready)
        const elapsed=Math.round(performance.now()-start)
        if(width===1366||width===390){
          await page.waitForTimeout(180)
          await page.screenshot({path:fileURLToPath(new URL((colorScheme==='dark'?'dark-':'')+width+'-'+route.replace(/[^a-z0-9]/g,'-')+'.jpg',dir)),type:'jpeg',quality:82,scale:'css',animations:'disabled'})
        }
        const data=await page.evaluate(()=>({
          authenticated:document.querySelector('#account')?.textContent==='Minha conta',
          title:document.querySelector('main h1')?.textContent,overflow:document.documentElement.scrollWidth-innerWidth,heap:performance.memory?.usedJSHeapSize,...stats}))
        if(!data.title||data.authenticated!==Boolean(actor)||actor&&data.title==='Entrar na Kyze'){
          errors.push([width,colorScheme,route,'tela inesperada',data.title])
        }
        if(data.overflow>1)errors.push([width,route,'overflow',data.overflow])
        results.push({width,colorScheme,route,elapsed,queries:queries-before,duplicate:urls.filter((u,j)=>urls.indexOf(u)!==j),...data})
        page.off('request',log)
      }
      await page.close()
    }
    await context.close()
    console.log(colorScheme,width,results.length,errors.slice(-2))
  }
  await writeFile(new URL('measurements.json',dir),JSON.stringify({browser:browser.version(),results,errors},null,2))
  assert.deepEqual(errors,[])
}finally{await browser.close();db.close()}
