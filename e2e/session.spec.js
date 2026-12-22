import {test,expect} from '@playwright/test'

const customer={id:7,name:'Cliente Kyze',email:'cliente@example.test'}
const dashboard={favorites:[],orders:[],recent:[],counts:{active:0,sales:0,transferred:0,unread:0}}
async function login(page){
  await page.goto('/#entrar')
  await page.getByText('Continuar com e-mail',{exact:false}).click()
  await page.getByLabel('E-mail').fill(customer.email)
  await page.getByLabel('Senha',{exact:true}).fill('SenhaDeTeste123!')
  await page.getByRole('button',{name:'Entrar',exact:true}).click()
}
async function setup(page,{authenticated=false,blocked=false,failPanel=false}={}){
  let panels=0
  await page.route('**/api/**',route=>{
    const path=new URL(route.request().url()).pathname
    if(path==='/api/me')return route.fulfill({json:{user:authenticated?customer:null}})
    if(path==='/api/auth/login'){
      authenticated=!blocked
      return route.fulfill({json:{ok:true}})
    }
    if(path==='/api/panel'){
      panels++
      if(failPanel&&panels===1)return route.fulfill({status:500,json:{error:'Falha temporária.'}})
      return route.fulfill({json:dashboard})
    }
    return route.fulfill({json:{}})
  })
  return ()=>panels
}
test('sessão ativa na entrada abre o painel com os dados carregados',async({page})=>{
  const calls=await setup(page,{authenticated:true})
  for(const route of ['entrar','cadastro']){
    await page.goto('/#'+route)
    await expect(page.locator('h1')).toHaveText(customer.name)
    await expect(page).toHaveURL(/#painel$/)
    await expect(page.locator('#account')).toHaveText('Minha conta')
  }
  expect(calls()).toBe(2)
})
test('falha do painel depois do login preserva o cabeçalho e permite repetir sem outro login',async({page})=>{
  const calls=await setup(page,{failPanel:true})
  await login(page)
  await expect(page.locator('#main')).toContainText('500')
  await expect(page.locator('#account')).toHaveText('Minha conta')
  await expect(page.locator('#notice')).toBeEmpty()
  await page.getByRole('button',{name:'Tentar novamente'}).click()
  await expect(page.locator('h1')).toHaveText(customer.name)
  expect(calls()).toBe(2)
})
test('sem cookie persistido, não confirma o login nem envia a senha novamente',async({page})=>{
  const calls=await setup(page,{blocked:true})
  await login(page)
  await expect(page.locator('#main')).toContainText('cookies')
  await expect(page.locator('#notice')).toBeEmpty()
  await expect(page.locator('#account')).toHaveText('Entrar')
  expect(calls()).toBe(0)
})
