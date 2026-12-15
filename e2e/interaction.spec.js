import {test,expect} from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const catalog=async page=>{
  await page.goto('/#catalogo')
  await expect(page.locator('main[data-view=catalogo]:not([aria-busy])')).toBeVisible()
}
const fits=async page=>expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1)

test('busca da categoria lida com acentos, lista vazia, foco e teclado',async({page})=>{
  await page.route('**/api/catalog*',route=>route.fulfill({json:{
    categories:['Design gráfico','Sites','Edição de vídeos','Programação','Social media','Produção musical','Modelagem 3D','Ilustração','Conteúdo '.repeat(18)],
    services:[],total:0,page:1,more:false
  }}))
  await page.setViewportSize({width:390,height:844})
  await catalog(page)
  const combo=page.getByRole('combobox',{name:'Categoria',exact:true})
  const search=page.getByRole('searchbox',{name:'Buscar em Categoria'})
  await combo.click()
  await search.fill('zzzzz')
  await expect(page.locator('.choice-empty:visible')).toHaveText('Nenhuma opção encontrada.')
  await search.press('Enter')
  await expect(combo).toHaveAttribute('aria-expanded','true')
  await search.fill('grafico')
  await expect(page.getByRole('listbox',{name:'Categoria',exact:true}).getByRole('option')).toHaveCount(1)
  await search.press('Enter')
  await expect(combo).toContainText('Design gráfico')
  await expect(combo).toBeFocused()
  await combo.press('Enter')
  await combo.press('End')
  await expect(page.locator('.kyze-select__option.is-active')).toBeInViewport()
  await fits(page)
  await combo.press('Escape')
  await expect(combo).toBeFocused()
  await combo.press('Enter')
  await combo.press('Tab')
  await expect(search).toBeFocused()
  await search.press('Tab')
  await expect(combo).toHaveAttribute('aria-expanded','false')
})

test('cabeçalho estável, navegação móvel e movimento opcional',async({page,isMobile})=>{
  await page.emulateMedia({reducedMotion:'no-preference'})
  if(!isMobile)await page.setViewportSize({width:1440,height:840})
  await catalog(page)
  const stage=page.locator('.hero-stage')
  if(!isMobile&&await page.evaluate(()=>matchMedia('(hover:hover) and (pointer:fine)').matches)){
    const transform=()=>stage.locator('.hero-stage__object').evaluate(el=>el.style.transform)
    await stage.hover({position:{x:45,y:60}})
    await expect.poll(transform).toContain('rotateY')
    await page.emulateMedia({reducedMotion:'reduce'})
    await expect.poll(transform).toBe('')
    await stage.hover({position:{x:92,y:72}})
    expect(await transform()).toBe('')
  }
  const height=()=>page.locator('.topbar').evaluate(el=>el.offsetHeight)
  const initial=await height()
  await page.evaluate(()=>window.scrollTo({top:300,behavior:'instant'}))
  await expect(page.locator('html')).toHaveClass(/scrolled/)
  expect(await height()).toBe(initial)
  await page.setViewportSize({width:375,height:720})
  await expect(stage).toBeHidden()
  const toggle=page.locator('#dock button')
  for(let i=0;i<2;i++){
    await toggle.click()
    await expect(page.locator('#dock-more')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(toggle).toBeFocused()
    await expect(toggle).toHaveAttribute('aria-expanded','false')
  }
  await fits(page)
})

test('login escuro com provedores simulados, método anterior e formulário de e-mail',async({page},testInfo)=>{
  await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'})
  await page.addInitScript(()=>localStorage.setItem('kyze.method','google'))
  await page.route('**/api/access-options',route=>route.fulfill({json:{providers:['google','apple']}}))
  await page.goto('/#entrar')
  const google=page.locator('.provider.google')
  await expect(google).toContainText('Último acesso')
  await expect(google).toHaveAttribute('href','/api/identity/google/start')
  await expect(page.locator('.provider.apple')).toHaveAttribute('href','/api/identity/apple/start')
  await expect(page.locator('.email-method input[type=email]')).toBeHidden()
  for(const width of [1440,390,320]){
    await page.setViewportSize({width,height:width===1440?900:820})
    await fits(page)
    await page.screenshot({path:testInfo.outputPath('login-'+width+'.jpg'),scale:'css',animations:'disabled'})
  }
  const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()
  expect(results.violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>v.id)).toEqual([])
  await page.locator('.email-method summary').click()
  await expect(page.locator('.email-method input[type=email]')).toBeVisible()
  await fits(page)
})
