import {test,expect} from '@playwright/test'

// Respostas de interface controladas. Autorizações e transições reais são exercitadas em production.test.js.
async function endpoints(page,paths){
  await page.route('**/api/**',route=>{
    const path=new URL(route.request().url()).pathname.slice(5)
    if(!Object.hasOwn(paths,path))return route.fulfill({status:404,json:{error:'Rota ausente no teste'}})
    return route.fulfill({json:paths[path]})
  })
}
test('pedidos distinguem a resposta pendente do trabalho que aguarda entrega',async({page})=>{
  const order={id:12,title:'Ilustração',scope:'Capa',brief:'Capa de livro',buyer:2,seller:1,seller_name:'Profissional',buyer_name:'Cliente',price:10000,days:5,payment:'paid',status:'in_progress',needs_info:1}
  const me={user:{id:2,name:'Cliente'}}
  await endpoints(page,{me,orders:{orders:[order],events:[]}})
  await page.setViewportSize({width:360,height:740})
  await page.goto('/#pedidos?id=12')
  const stage=page.locator('main details.surface>summary')
  await expect(stage).toContainText('Aguardando informações')
  await expect(page.getByRole('button',{name:'Enviar informações'})).toBeVisible()
  await expect(page.getByRole('button',{name:'Registrar entrega'})).toHaveCount(0)
  me.user={id:1,name:'Profissional'}
  await page.reload()
  await expect(page.getByText('Aguarde a resposta do cliente para registrar a entrega.')).toBeVisible()
  await expect(page.getByRole('button',{name:'Registrar entrega'})).toHaveCount(0)
  order.needs_info=0
  await page.reload()
  await expect(page.getByRole('button',{name:'Registrar entrega'})).toBeVisible()
  me.user={id:2,name:'Cliente'}
  await page.reload()
  await expect(stage).toContainText('Aguardando entrega')
  await expect(page.getByRole('button',{name:'Enviar informações'})).toHaveCount(0)
})

test('filtros administrativos e consulta explícita de saldo no tema escuro',async({page})=>{
  await page.emulateMedia({colorScheme:'dark'})
  await page.setViewportSize({width:390,height:844})
  const rows=['Design gráfico','Design de interiores','Sites'].map((name,i)=>({name,active:i!==1,attributes:[],linked:0,position:i,version:'v'+i}))
  await endpoints(page,{
    me:{user:{id:1,name:'Equipe'}},
    'team/access':{staff:{role:'owner',authenticated:true,permissions:['admin.categories.manage','team.manage']}},
    'team/taxonomy':{rows},'team/ledger':{enabled:true,totals:{},rows:[]},
    'team/balance':{available:1122,pending:87,at:Date.now()}
  })
  await page.goto('/#governanca?tab=taxonomy')
  await expect(page.locator('.taxonomy-row')).toHaveCount(3)
  await page.locator('input[name=q]').fill('Design')
  await page.locator('select[name=filter]').selectOption('inactive')
  await page.getByRole('button',{name:'Filtrar'}).click()
  await expect(page.locator('.taxonomy-row')).toHaveCount(1)
  await expect(page.locator('.taxonomy-row summary')).toContainText('Design de interiores')
  await page.getByRole('link',{name:'Financeiro',exact:true}).click()
  const balance=page.getByRole('link',{name:'Consultar saldo da plataforma na Stripe'})
  await expect(balance).toBeVisible()
  await expect(page.locator('main')).not.toContainText('Disponível em BRL')
  await balance.click()
  await expect(page.locator('main')).toContainText('11,22')
  await expect(page.locator('main')).toContainText('0,87')
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1)
})
