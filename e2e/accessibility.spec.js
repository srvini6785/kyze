import {test,expect} from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

async function mockPage(page){
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname.replace('/api/','')
    if(path==='me')return route.fulfill({json:{user:null}})
    if(path==='catalog')return route.fulfill({json:{categories:['Design gráfico','Desenvolvimento de sites','Programação','Modelagem 3D','Marketing digital','Produção musical','Edição de vídeos','Motion design','Copywriting'],services:[],total:0,page:1,more:false}})
    if(path==='service')return route.fulfill({json:{service:{id:7,title:'Identidade visual',description:'Uma identidade visual clara para seu projeto.',category:'Design gráfico',price:12500,days:4,name:'Profissional Kyze',images:[]},reviews:[],owned:false}})
    return route.fulfill({json:{ok:true}})
  })
}
for(const [name,hash] of [['catálogo','#catalogo'],['entrada','#entrar'],['serviço','#servico?id=7']]){
  test('axe: '+name+' sem violações críticas ou graves',async({page})=>{
    await page.emulateMedia({colorScheme:'light',reducedMotion:'reduce'});await mockPage(page);await page.goto('/'+hash);await expect(page.getByRole('heading').first()).toBeVisible()
    const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze()
    const severe=results.violations.filter(issue=>['critical','serious'].includes(issue.impact))
    expect(severe.map(issue=>({id:issue.id,impact:issue.impact,nodes:issue.nodes.map(node=>({target:node.target,summary:node.failureSummary}))}))).toEqual([])
  })
}
test('combobox de categoria opera por teclado e expõe listbox',async({page})=>{
  await mockPage(page);await page.goto('/#catalogo')
  await expect(page.locator('#opening')).toBeHidden()
  const combo=page.getByRole('combobox',{name:'Categoria'});await combo.focus();await page.keyboard.press('Enter')
  await expect(combo).toHaveAttribute('aria-expanded','true')
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter')
  await expect(combo).toHaveAttribute('aria-expanded','false')
  await expect(page.locator('.category-select select')).not.toHaveValue('')
})
test('captura visual da landing responsiva (Chromium)',async({page},testInfo)=>{
  test.skip(testInfo.project.name!=='Chromium Desktop','Snapshot de referência mantido no Chromium Desktop.')
  await mockPage(page);await page.setViewportSize({width:1440,height:1000});await page.goto('/#catalogo')
  await expect(page.getByRole('heading',{name:/Encontre quem/})).toBeVisible()
  await expect(page.locator('#opening')).toBeHidden()
  await page.locator('.orbit-core img').evaluate(image=>image.decode())
  await expect.poll(()=>page.locator('.orbit-light').evaluate(canvas=>canvas.width)).toBeGreaterThan(300)
  // A rasterização do brilho em Canvas pode diferir em alguns subpixels entre GPUs.
  await expect(page).toHaveScreenshot('kyze-catalog-desktop.png',{maxDiffPixels:5,fullPage:true,animations:'disabled',caret:'hide',timeout:15000})
})