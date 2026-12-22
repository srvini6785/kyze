import {test,expect} from '@playwright/test'

const staffPermissions=[
  'team.access','moderation.queue','moderation.profiles.approve','moderation.profiles.suspend',
  'moderation.services.review','moderation.tickets.read','moderation.tickets.claim',
  'moderation.tickets.reply','moderation.tickets.close','moderation.disputes.read'
]

async function mockKyze(page,claimResult='success'){
  let failed=false
  const ticket={id:101,subject:'A conversa de teste',status:'Aberto',priority:'normal',created:'2026-12-09 10:00:00',user_id:8,customerId:8,requester:'Cliente E2E',requesterEmail:'cliente@example.test',assignedTo:null,assignedName:null,claimedAt:null,lastActivity:Date.now(),replyCount:1}
  await page.route('**/api/**',async route=>{
    const request=route.request()
    const url=new URL(request.url())
    const path=url.pathname.replace('/api/','')
    if(path==='me')return route.fulfill({json:{user:{id:8,name:'Cliente E2E',email:'cliente@example.test'}}})
    if(path==='team/access')return route.fulfill({json:{bootstrapAvailable:false,staff:{userId:77,role:'moderator',authenticated:true,permissions:staffPermissions}}})
    if(path==='team/overview')return route.fulfill({json:{role:'moderator',permissions:staffPermissions,counts:null}})
    if(path==='team/queue')return route.fulfill({json:{profiles:[],services:[],tickets:[{...ticket}],ticketCounts:[{status:ticket.status,count:1}],disputes:[]}})
    if(path==='team/operators')return route.fulfill({json:{operators:[]}})
    if(path==='team/ticket'&&claimResult==='retry'&&!failed){
      failed=true
      return route.fulfill({status:503,json:{error:'Indisponível.'}})
    }
    if(path==='team/ticket')return route.fulfill({json:{...ticket,customer:{id:8,name:'Cliente E2E',email:'cliente@example.test'},assignee:ticket.assignedTo?{id:77,name:'Atendente E2E',claimedAt:ticket.claimedAt}:null,replies:[{id:1,body:'Preciso de ajuda com minha conta.',created:'2026-12-09 10:00:00',author:'Cliente E2E',staff:false}],notes:[],events:[]}})
    if(path==='team/tickets/claim'&&request.method()==='POST'){
      if(claimResult==='conflict')return route.fulfill({status:409,contentType:'application/json',body:JSON.stringify({error:'Este chamado já foi assumido por Ana E2E.',assignedTo:{id:90,name:'Ana E2E'},claimedAt:'2026-12-09 10:05:00'})})
      ticket.assignedTo='77';ticket.assignedName='Atendente E2E';ticket.status='Em atendimento';ticket.claimedAt='2026-12-09 10:05:00'
      return route.fulfill({json:{ok:true,ticketId:101,assignedTo:{id:77,name:'Atendente E2E'},claimedAt:ticket.claimedAt,status:ticket.status}})
    }
    return route.fulfill({json:{ok:true}})
  })
}

test('assumir abre a conversa e mantém o painel utilizável de 320 a 1920 px nos dois temas',async({page},testInfo)=>{
  await mockKyze(page)
  await page.goto('/#equipe')
  if(page.viewportSize().width<=960)await page.getByRole('button',{name:'Alternar menu da equipe'}).click()
  await page.locator('.team-nav [data-team-view="tickets"]').click()
  await page.getByRole('button',{name:'Assumir chamado 101'}).click()
  await expect(page.getByRole('heading',{name:'A conversa de teste'})).toBeVisible()
  await expect(page.getByLabel('Responder ao cliente')).toBeVisible()
  await expect(page.getByText('Preciso de ajuda com minha conta.')).toBeVisible()
  await page.evaluate(()=>{document.documentElement.dataset.theme='dark'})
  await page.locator('#theme-toggle').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme','light')
  await page.locator('#theme-toggle').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
  const widths=/Android|iOS/.test(testInfo.project.name)?[page.viewportSize().width]:[320,375,768,1024,1440,1920]
  for(const width of widths){
    await page.setViewportSize({width,height:900})
    const metrics=await page.evaluate(()=>({viewport:document.documentElement.clientWidth,document:document.documentElement.scrollWidth,body:document.body.scrollWidth}))
    expect(metrics.document, 'overflow horizontal no viewport '+width).toBeLessThanOrEqual(metrics.viewport)
    expect(metrics.body, 'overflow horizontal no body em '+width).toBeLessThanOrEqual(metrics.viewport)
  }
})

test('nova tentativa de leitura não repete a atribuição após erro temporário',async({page})=>{
  await mockKyze(page,'retry')
  let claims=0,reads=0
  page.on('request',request=>{
    if(request.url().endsWith('/team/tickets/claim'))claims++
    if(request.url().endsWith('/team/ticket?id=101'))reads++
  })
  await page.goto('/#equipe')
  if(page.viewportSize().width<=960)await page.getByRole('button',{name:'Alternar menu da equipe'}).click()
  await page.locator('.team-nav [data-team-view="tickets"]').click()
  await page.locator('[data-team-claim]').evaluate(button=>{button.click();button.click()})
  const retry=page.getByRole('button',{name:'Tentar abrir novamente'})
  await expect(retry).toBeVisible()
  await expect(page.locator('#notice')).not.toContainText('conversa está aberta')
  expect(reads).toBe(1)
  await retry.click()
  await expect(page.getByLabel('Responder ao cliente')).toBeVisible()
  expect(reads).toBe(2)
  expect(claims).toBe(1)
})

test('conflito de claim informa quem assumiu e devolve resposta visual',async({page})=>{
  await mockKyze(page,'conflict')
  await page.goto('/#equipe')
  if(page.viewportSize().width<=960)await page.getByRole('button',{name:'Alternar menu da equipe'}).click()
  await page.locator('.team-nav [data-team-view="tickets"]').click()
  const claim=page.getByRole('button',{name:'Assumir chamado 101'})
  await claim.click()
  await expect(page.locator('#notice')).toContainText('já foi assumido por Ana E2E')
  await expect(claim).toBeEnabled()
})
test('landing, login e serviço não cortam conteúdo em mobile estreito nem desktop',async({page},testInfo)=>{
  await page.route('**/api/**',async route=>{
    const url=new URL(route.request().url())
    const path=url.pathname.replace('/api/','')
    if(path==='me')return route.fulfill({json:{user:null}})
    if(path==='catalog')return route.fulfill({json:{categories:['Design gráfico','Programação'],services:[],total:0,page:1,more:false}})
    if(path==='service')return route.fulfill({json:{service:{id:7,title:'Identidade visual',description:'Criação de uma identidade visual para o projeto.',category:'Design gráfico',price:12500,days:4,name:'Profissional E2E'},reviews:[],owned:false}})
    return route.fulfill({json:{ok:true}})
  })
  await page.goto('/#catalogo')
  await expect(page.getByRole('heading',{name:/Encontre quem/})).toBeVisible()
  const routes=[
    ['#catalogo',/Encontre quem/],
    ['#entrar',/Entrar na Kyze/],
    ['#servico?id=7',/Identidade visual/]
  ]
  for(const [hash,heading] of routes){
    await page.goto('/'+hash)
    await expect(page.getByRole('heading',{name:heading})).toBeVisible()
    const widths=/Android|iOS/.test(testInfo.project.name)?[page.viewportSize().width]:[320,375,768,1024,1440,1920]
  for(const width of widths){
      await page.setViewportSize({width,height:900})
      const metrics=await page.evaluate(()=>({viewport:document.documentElement.clientWidth,document:document.documentElement.scrollWidth,body:document.body.scrollWidth}))
      expect(metrics.document,'overflow horizontal em '+hash+' com '+width+' px').toBeLessThanOrEqual(metrics.viewport)
      expect(metrics.body,'body excede a tela em '+hash+' com '+width+' px').toBeLessThanOrEqual(metrics.viewport)
    }
  }
  await expect(page.getByRole('link',{name:'Entrar para contratar'})).toBeVisible()
})