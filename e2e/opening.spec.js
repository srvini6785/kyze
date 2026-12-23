import {test,expect} from '@playwright/test'

test('a abertura avança com recursos reais e dura uma visita da sessão',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'})
  let release
  const wait=new Promise(resolve=>{release=resolve})
  await page.route('**/crystal-poster.webp',async route=>{await wait;await route.continue()})
  const opening=page.locator('#opening')
  await page.goto('/',{waitUntil:'domcontentloaded'})
  await expect(opening).toBeVisible()
  await expect(page.locator('#main')).toHaveJSProperty('inert',true)
  const progress=opening.locator('progress')
  await expect(progress).toHaveJSProperty('value',4)
  await page.waitForTimeout(1250)
  await expect(progress).toHaveJSProperty('value',4)
  release()
  await expect(opening).toBeHidden()
  await expect(progress).toHaveJSProperty('value',5)
  await expect(page.locator('#main')).toHaveJSProperty('inert',false)
  await page.reload({waitUntil:'domcontentloaded'})
  await expect(opening).toBeHidden()
  await expect(page.getByRole('button',{name:'Ver serviços',exact:true})).toBeEnabled()
})

test('Pular libera o foco, inclusive com armazenamento de sessão indisponível',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(window,'sessionStorage',{get(){throw new DOMException('Bloqueado','SecurityError')}}))
  await page.route('**/crystal-poster.webp',route=>route.fulfill({status:204}))
  await page.goto('/',{waitUntil:'commit'})
  const skip=page.locator('#opening button')
  await skip.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#opening')).toBeHidden()
  await expect(page.locator('#main')).toHaveJSProperty('inert',false)
  await expect(page.getByRole('button',{name:'Ver serviços',exact:true})).toBeEnabled()
})

test('um recurso atrasado não bloqueia a página depois do limite',async({page})=>{
  let resume
  const hold=new Promise(resolve=>{resume=resolve})
  await page.route('**/kyze-word.svg',async route=>{await hold;await route.continue()})
  try{
    await page.goto('/',{waitUntil:'domcontentloaded'})
    await expect(page.locator('#opening')).toBeVisible()
    await expect(page.locator('#opening')).toBeHidden({timeout:6500})
    await expect(page.locator('#opening progress')).toHaveJSProperty('value',4)
    await expect(page.getByRole('button',{name:'Ver serviços',exact:true})).toBeEnabled()
  }finally{resume()}
})

test('a navegação interrompe a abertura e libera os controles',async({page})=>{
  await page.goto('/',{waitUntil:'domcontentloaded'})
  await page.evaluate(()=>{location.hash='ajuda'})
  await expect(page.locator('#opening')).toBeHidden()
  await expect(page.locator('main')).toHaveJSProperty('inert',false)
  await expect(page.locator('main h1')).toBeVisible()
})

test.describe('leitura sem JavaScript',()=>{
  test.use({javaScriptEnabled:false})
  test('hero, catálogo e navegação pública aparecem sem a abertura',async({page})=>{
    await page.goto('/')
    await expect(page.locator('#opening')).toBeHidden()
    await expect(page.locator('.skeleton')).toBeHidden()
    await expect(page.locator('.orbit-type')).toHaveText('KYZE')
    await expect(page.locator('.orbit-core img')).toBeVisible()
    await page.getByRole('link',{name:'Ver serviços',exact:true}).click()
    await expect(page.locator('#servicos')).toBeInViewport()
    await page.getByRole('link',{name:'Sobre a Kyze'}).click()
    await expect(page.locator('main h1')).toContainText('Sobre a Kyze')
  })
})
