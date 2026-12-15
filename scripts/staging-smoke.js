import {chromium,expect} from '@playwright/test'
import {randomBytes} from 'node:crypto'
import assert from 'node:assert/strict'
const base='https://kyze-staging.mcviniciussto.workers.dev'
const health=await fetch(base+'/healthz',{redirect:'error'})
assert.equal((await health.json()).environment,'staging')
const browser=await chromium.launch()
try{
  const page=await browser.newPage({baseURL:base,viewport:{width:375,height:812}})
  page.setDefaultTimeout(15000)
  const email='smoke-'+randomBytes(10).toString('hex')+'@example.test'
  const password=randomBytes(20).toString('hex')
  const go=async route=>{await page.goto('/#'+route);await expect(page.locator('main')).toHaveAttribute('data-view',route)}
  const submit=async action=>{
    const form=page.locator('form[data-action="'+action+'"]:visible').first()
    const terms=form.locator('[name=signature]')
    if(await terms.count())await terms.check()
    const reply=page.waitForResponse(response=>response.url()===base+'/api/'+action&&response.request().method()==='POST')
    await form.locator(':scope > button:not([type]),:scope > button[type=submit]').click()
    const response=await reply
    console.log(action,response.status())
    assert.ok(response.ok(),action+' HTTP '+response.status())
    return response.json()
  }
  await go('cadastro')
  await page.locator('[name=name]').fill('Teste de mídia')
  await page.locator('[name=email]').fill(email)
  await page.locator('[name=password]').fill(password)
  await submit('auth/register')
  await page.locator('[data-logout]').click()
  await expect(page.locator('#account')).toHaveText('Entrar')
  await go('entrar')
  await page.locator('.email-method summary').click()
  await page.locator('[name=email]').fill(email)
  await page.locator('[name=password]').fill(password)
  await submit('auth/login')
  await expect(page.locator('[data-logout]')).toBeVisible()
  await go('profissional')
  await page.locator('[name=bio]').fill('Perfil exclusivo para testar rascunhos e imagens em homologação.')
  await submit('professional')
  const service=page.locator('form[data-action=services]').first()
  await service.locator('[name=title]').fill('Teste privado de galeria')
  await service.locator('[name=description]').fill('Ilustração digital do Kyze para teste de upload e ordenação.')
  await service.locator('[name=price]').fill('15')
  await service.locator('[name=days]').fill('3')
  await service.locator('[data-image-files]').setInputFiles(['web/favicon.png','logo.png'])
  await expect(service.locator('.service-image-thumb')).toHaveCount(2)
  await service.locator('[data-image-down]').first().click()
  const ordered=page.waitForResponse(response=>response.url().endsWith('/service-images/reorder'))
  page.on('response',response=>{if(response.url().endsWith('/service-images')) console.log('upload',response.status())})
  const {id}=await submit('services')
  assert.equal((await ordered).status(),200)
  const panel=async()=>await (await page.request.get('/api/panel?view=profissional')).json()
  const images=(await panel()).services[0].images
  assert.equal(images.length,2)
  for(const image of images){
    const own=await page.request.get(image.url)
    assert.equal(own.status(),200)
    assert.match(own.headers()['content-type'],/^image\/(png|webp|jpeg)$/)
    assert.equal((await fetch(base+image.url)).status,404)
  }
  const post=async (route,data)=>page.request.post('/api/'+route,{data,headers:{Origin:base}})
  const copy=await post('service-action',{id,action:'duplicate'})
  assert.equal(copy.status(),201)
  const copyId=(await copy.json()).id
  const copies=(await panel()).services.find(item=>item.id===copyId).images
  assert.equal(copies.length,2)
  assert.equal((await post('service-images/delete',{serviceId:id,imageId:images[0].id})).status(),200)
  assert.equal((await page.request.get(copies[0].url)).status(),200)
  for(const target of [id,copyId])assert.equal((await post('service-action',{id:target,action:'delete'})).status(),200)
  assert.equal((await panel()).services.length,0)
  await post('logout',{})
  console.log('OK — login, galeria, privacidade, duplicação e limpeza dos rascunhos')
}finally{await browser.close()}
