import {test,expect} from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const doc={id:1,digest:'signature',slug:'termos',version:1,title:'Termos',status:'published'}
const options={providers:['google','apple'],docs:[doc]}
const entry=async(page,custom={})=>{
  await page.route('**/api/access-options',route=>route.fulfill({json:{...options,...custom}}))
  await page.goto('/#entrar?next=servico%3Fid%3D17')
  await expect(page.locator('.auth-form')).toBeVisible()
}
test('métodos de acesso, teclado e continuidade visual entre as três telas',async({page},info)=>{
  await page.emulateMedia({reducedMotion:'no-preference'})
  await entry(page)
  const fold=await page.locator('.auth-fold').elementHandle()
  await expect(page.locator('.topbar')).toBeHidden()
  await expect(page.locator('#dock')).toBeHidden()
  await expect(page.locator('footer')).toBeHidden()
  const google=page.getByRole('link',{name:/Continuar com Google/})
  await expect(google).toHaveAttribute('href','/api/identity/google/start?next=servico%3Fid%3D17')
  await page.getByRole('link',{name:'Criar conta',exact:true}).click()
  await expect(page.locator('#access-title')).toHaveText('Criar conta')
  await expect(page.locator('#access-title')).toBeFocused()
  await expect(google).toBeVisible()
  expect(await fold.evaluate(el=>el.isConnected)).toBe(true)
  await page.locator('.email-method summary').click()
  await expect(page.getByLabel('Nome público')).toBeVisible()
  await expect(google).toBeHidden()
  await expect(page.locator('[name=signature]')).not.toBeChecked()
  for(const [width,height] of [[320,568],[390,844],[740,360],[1024,768],[1440,900]]){
    await page.setViewportSize({width,height})
    const dims=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth])
    expect(dims[0]).toBeLessThanOrEqual(dims[1]+1)
    await page.screenshot({path:info.outputPath('cadastro-'+width+'.jpg'),scale:'css',fullPage:true,animations:'disabled'})
  }
  const audit=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()
  expect(audit.violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>[v.id,v.nodes.map(n=>[n.target,n.failureSummary])])).toEqual([])
  await page.getByRole('link',{name:'Entrar',exact:true}).click()
  await expect(page.locator('#access-title')).toHaveText('Entrar na Kyze')
  await page.locator('.email-method summary').click()
  await page.getByRole('link',{name:'Recuperar acesso'}).click()
  await expect(page.locator('#access-title')).toHaveText('Recuperar conta')
  expect(await fold.evaluate(el=>el.isConnected)).toBe(true)
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.getByRole('link',{name:'Voltar à entrada'}).click()
  await expect(google).toHaveAttribute('href','/api/identity/google/start?next=servico%3Fid%3D17')
  expect(await page.locator('.auth-layout').evaluate(el=>el.getAnimations({subtree:true}).length)).toBe(0)
})
test('retorno do Google pede apenas nome e aceite e retoma o anúncio',async({page})=>{
  let signedIn=false,submitted
  await page.route('**/api/me',route=>route.fulfill({json:{user:signedIn?{id:1,name:'Maria'}:null}}))
  await page.route('**/api/auth/social',route=>{
    submitted=route.request().postDataJSON()
    signedIn=true
    return route.fulfill({json:{ok:true}})
  })
  await page.route('**/api/service?*',route=>route.fulfill({json:{service:{id:17,title:'Anúncio aberto',category:'Design gráfico',description:'Arte',name:'Designer',price:6500,days:4},owned:false}}))
  await entry(page,{pending:{provider:'google',registered:false}})
  await expect(page.locator('.auth-form input[type=password]')).toHaveCount(0)
  await expect(page.locator('.auth-form input[type=email]')).toHaveCount(0)
  await page.getByLabel('Nome público').fill('Maria')
  await page.locator('[name=signature]').check()
  await page.getByRole('button',{name:'Criar minha conta'}).click()
  await expect(page.locator('#main h1')).toHaveText('Anúncio aberto')
  expect(submitted).toEqual({name:'Maria',signature:'1-signature'})
  await expect(page.locator('#account')).toHaveText('Minha conta')
})
test('é possível abandonar o retorno social e escolher outro método',async({page})=>{
  let pending=true
  await page.route('**/api/access-options',route=>route.fulfill({json:{...options,pending:pending?{provider:'apple',registered:true}:null}}))
  await page.route('**/api/access-cancel',route=>{pending=false;return route.fulfill({json:{ok:true}})})
  await page.goto('/#entrar?provedor=apple')
  await page.getByRole('button',{name:'Usar outro método'}).click()
  await expect(page.locator('a.provider.google')).toBeVisible()
  await expect(page.locator('form[data-action="auth/social"]')).toHaveCount(0)
})
