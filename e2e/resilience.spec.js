import {test,expect} from '@playwright/test'

const account={id:7,name:'Conta de teste',email:'teste@example.test'}
const profile={bio:'Uma apresentação profissional de teste longa o bastante para salvar.',status:'approved'}
const panel={profile,services:[],favorites:[],tickets:[],replies:[]}

async function mockApi(page,{signedIn=false,expired=false,onLogin=async()=>{}}={}){
  let currentUser=signedIn?account:null
  await page.route('**/api/**',async route=>{
    const request=route.request(),url=new URL(request.url()),path=url.pathname.replace('/api/','')
    if(path==='me')return route.fulfill({json:{user:currentUser}})
    if(path==='categories')return route.fulfill({json:{categories:['Design gráfico','Programação']}})
    if(path.startsWith('panel'))return route.fulfill({json:panel})
    if(path==='team/access')return route.fulfill({json:{bootstrapAvailable:false,staff:null}})
    if(path==='auth/login'&&request.method()==='POST'){
      await onLogin()
      if(!signedIn){currentUser=account;return route.fulfill({json:{ok:true}})}
      return route.fulfill({status:401,json:{error:'Sua sessão expirou. Entre novamente.'}})
    }
    if(path==='professional'&&request.method()==='POST'&&expired)
      return route.fulfill({status:401,json:{error:'Sua sessão expirou. Entre novamente.'}})
    return route.fulfill({json:{ok:true}})
  })
}

for(const [name,run] of [
  ['API indisponível mantém mensagem e opção de tentar novamente',async page=>{
    await page.route('**/api/me',route=>route.abort())
    await page.goto('/#pedidos')
    await expect(page.locator('#main')).toContainText('Não foi possível abrir esta página.')
    await expect(page.getByRole('button',{name:'Tentar novamente'})).toBeVisible()
  }],
  ['timeout de API informa a demora e reabilita o formulário',async page=>{
    await mockApi(page,{onLogin:async()=>new Promise(resolve=>setTimeout(resolve,18000))})
    await page.route('**/api/auth/login',async route=>{
      await new Promise(resolve=>setTimeout(resolve,18000))
      try{return await route.fulfill({status:401,json:{error:'A sessão expirou.'}})}catch{}
    })
    await page.goto('/#entrar')
    await page.getByText('Continuar com e-mail',{exact:false}).click()
    await page.getByLabel('E-mail').fill(account.email)
    await page.getByLabel('Senha').fill('SenhaSegura123!')
    const submit=page.getByRole('button',{name:'Entrar'})
    await submit.click()
    await expect(page.locator('[role="alert"]')).toContainText('A solicitação demorou demais',{timeout:20000})
    await expect(submit).toBeEnabled()
  }],
  ['sessão expirada conserva o texto preenchido',async page=>{
    await mockApi(page,{signedIn:true,expired:true})
    await page.goto('/#profissional')
    const bio=page.locator('textarea[name="bio"]')
    const value='Atualização de perfil que precisa permanecer disponível depois que a sessão expira.'
    await bio.fill(value)
    await page.getByRole('button',{name:'Salvar apresentação'}).click()
    await expect(page.locator('[role="alert"]')).toContainText('Sua sessão expirou. Entre novamente.')
    await expect(bio).toHaveValue(value)
  }],
  ['clique duplo no login envia apenas uma requisição',async page=>{
    let loginCount=0
    await mockApi(page,{onLogin:async()=>{loginCount++;await new Promise(resolve=>setTimeout(resolve,180))}})
    await page.goto('/#entrar')
    await page.getByText('Continuar com e-mail',{exact:false}).click()
    await page.getByLabel('E-mail').fill(account.email)
    await page.getByLabel('Senha').fill('SenhaSegura123!')
    await page.getByRole('button',{name:'Entrar'}).dblclick({delay:20})
    await expect(page).toHaveURL(/#painel$/)
    expect(loginCount).toBe(1)
  }]
]){
  test(name,async({page},testInfo)=>{
    test.skip(testInfo.project.name!=='Chromium Desktop','Cenário de resiliência mantido no Chromium Desktop.')
    await run(page)
  })
}
