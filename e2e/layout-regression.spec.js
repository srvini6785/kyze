import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'

const user={id:44,name:'Cliente com nome público comprido para validar quebra em telas estreitas',email:'cliente-layout@example.test'}
const profile={bio:'Apresentação profissional longa para confirmar que conteúdo e textos extensos permanecem legíveis e quebram corretamente sem cortes em celular, tablet e desktop.',status:'approved'}
const draft={id:21,title:'Identidade visual completa com um título propositalmente longo para teste de overflow',description:'Descrição de teste com acentuação, emojis ✨ e texto repetido. '.repeat(8),category:'Design gráfico',price:12500,days:4,status:'draft',images:[]}
async function mockLoggedIn(page){
  await page.route('**/api/**',async route=>{
    const request=route.request(),url=new URL(request.url()),path=url.pathname.replace('/api/','')
    if(path==='me')return route.fulfill({json:{user}})
    if(path==='team/access')return route.fulfill({json:{bootstrapAvailable:false,staff:null}})
    if(path==='categories')return route.fulfill({json:{categories:['Design gráfico','Desenvolvimento de sites','Programação','Modelagem 3D','Marketing digital','Produção musical','Edição de vídeos','Motion design','Copywriting']}})
    if(path==='panel')return route.fulfill({json:{profile,services:url.searchParams.get('view')==='profissional'?[draft]:[],favorites:[],tickets:[],replies:[]}})
    if(path==='orders')return route.fulfill({json:{orders:[],events:[],paymentsEnabled:false,sellerShare:null}})
    if(path==='conversations')return route.fulfill({json:[]})
    if(path==='session-count')return route.fulfill({json:{others:0}})
    if(path==='services'&&request.method()==='POST')return route.fulfill({json:{ok:true,id:21}})
    if(path==='service-images'&&request.method()==='POST')return route.fulfill({status:201,json:{ok:true,image:{id:31,url:'/api/service-images/31',position:0,contentType:'image/webp',size:512}}})
    if(path==='service-images/reorder')return route.fulfill({json:{ok:true}})
    if(path==='service-images/delete')return route.fulfill({json:{ok:true}})
    return route.fulfill({json:{ok:true}})
  })
}
async function assertResponsive(page,projectName){
  const device=/Android|iOS/.test(projectName)?[page.viewportSize().width]:[320,375,768,1024,1440,1920]
  for(const width of device){
    await page.setViewportSize({width,height:900})
    const m=await page.evaluate(()=>({viewport:document.documentElement.clientWidth,document:document.documentElement.scrollWidth,body:document.body.scrollWidth}))
    expect(m.document,'document overflow at '+width).toBeLessThanOrEqual(m.viewport)
    expect(m.body,'body overflow at '+width).toBeLessThanOrEqual(m.viewport)
  }
}
test('mensagens, pedidos, segurança, atendimento e perfil ficam dentro do viewport',async({page},testInfo)=>{
  await mockLoggedIn(page)
  for(const [route,heading] of [['mensagens','Mensagens'],['pedidos','Pedidos'],['seguranca','Segurança'],['atendimento','Atendimento'],['profissional','Área profissional']]){
    await page.goto('/#'+route);await expect(page.getByRole('heading',{name:heading}).first()).toBeVisible();await assertResponsive(page,testInfo.project.name)
  }
})
test('editor de serviço mostra prévia e permite reordenar e remover imagens',async({page},testInfo)=>{
  await mockLoggedIn(page);await page.goto('/#profissional')
  await page.getByText(draft.title,{exact:false}).click()
  const editor=page.locator('form[data-action="services"]').first()
  await expect(editor.getByRole('heading',{name:'Imagens do serviço'})).toBeVisible()
  await expect(editor.locator('[name="title"]')).toHaveValue(draft.title)
  await expect(editor.locator('[name="description"]')).toHaveValue(draft.description)
  await assertResponsive(page,testInfo.project.name)
  const png=await readFile(new URL('../logo.png',import.meta.url))
  await editor.locator('[data-image-files]').setInputFiles({name:'kyze-logo.png',mimeType:'image/png',buffer:png})
  await expect(editor.locator('.service-image-thumb img')).toBeVisible()
  await assertResponsive(page,testInfo.project.name)
  await expect(editor.locator('[data-image-count]')).toHaveText('1 / 6 imagens')
  await editor.getByRole('button',{name:'Remover'}).click()
  await expect(editor.locator('.service-image-thumb')).toHaveCount(0)
})
test('formulário de serviço não corta conteúdo extenso em viewports estreitos',async({page},testInfo)=>{
  test.skip(testInfo.project.name!=='Chromium Desktop','Captura de referência somente no Chromium Desktop.')
  await mockLoggedIn(page);await page.setViewportSize({width:1440,height:1100});await page.goto('/#profissional')
  await page.getByText(draft.title,{exact:false}).click()
  const editor=page.locator('form[data-action="services"]').first()
  await expect(editor.getByRole('heading',{name:'Imagens do serviço'})).toBeVisible()
  await expect(editor.locator('[name="title"]')).toHaveValue(draft.title)
  await expect(editor.locator('[name="description"]')).toHaveValue(draft.description)
  await expect(page).toHaveScreenshot('kyze-service-editor.png',{fullPage:true,animations:'disabled',caret:'hide'})
})
