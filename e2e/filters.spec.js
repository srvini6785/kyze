import {test,expect} from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

async function open(page,width){
  await page.setViewportSize({width,height:width<600?690:850})
  await page.goto('/#catalogo')
  const trigger=page.locator('.search-settings summary')
  await trigger.click()
  const panel=page.getByRole('dialog',{name:'Filtros e ordenação'})
  await expect(panel).toBeVisible()
  return {panel,trigger}
}

test('país pesquisável, região e divisão dependente, cancelamento e remoção de localização',async({page},info)=>{
  const {panel,trigger}=await open(page,390)
  await expect(panel.locator('[name=region]')).toBeHidden()
  await expect(panel.locator('[name=specialty]')).toBeHidden()
  const country=panel.getByRole('combobox',{name:'País de residência'})
  await country.click()
  const search=panel.getByRole('searchbox',{name:'Buscar em País de residência'})
  await search.fill('brasil')
  await search.press('Enter')
  await expect(country).toContainText('Brasil')
  await expect(panel.locator('[name=region]')).toBeVisible()
  await panel.locator('[name=region]').selectOption('Sudeste')
  const state=panel.locator('[name=state]')
  await expect(state.locator('option')).toHaveCount(5)
  await state.selectOption({label:'São Paulo (SP)'})
  await panel.locator('[name=city]').fill('Campinas')
  await panel.locator('[name=minPrice]').fill('12.35')
  await panel.getByRole('button',{name:'Aplicar filtros'}).click()
  await expect(page.locator('.chips')).toContainText('São Paulo (SP)')
  await expect(page.locator('.chips')).toContainText('12.35')
  await trigger.click()
  await panel.locator('[name=country]').selectOption('PT')
  await expect(panel.locator('[name=region]')).toBeHidden()
  await expect(panel.locator('[name=city]')).toHaveValue('')
  await expect(state).toContainText('Lisboa (11)')
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await trigger.click()
  await expect(country).toContainText('Brasil')
  await expect(state).toHaveValue('SP')
  await expect(panel.locator('[name=city]')).toHaveValue('Campinas')
  await panel.getByRole('button',{name:'Filtros avançados'}).click()
  await expect(panel.locator('[name=specialty]')).toBeVisible()
  await page.screenshot({path:info.outputPath('avancado.jpg'),scale:'css'})
  await panel.getByRole('button',{name:'Fechar filtros'}).click()
  await page.getByRole('link',{name:/Remover Residência/}).click()
  await expect(page.locator('.chips')).not.toContainText('São Paulo')
  await expect(page).not.toHaveURL(/country=|state=|region=|city=/)
  await expect(page).toHaveURL(/minPrice=12.35/)
})

test('área de filtros mantém ações acessíveis e valida faixa de preço',async({page},info)=>{
  const {panel}=await open(page,1280)
  for(const width of [1280,768,390,320]){
    await page.setViewportSize({width,height:width>500?850:640})
    for(const el of [panel,panel.locator('.filter-scroll')]){
      expect(await el.evaluate(node=>node.scrollWidth-node.clientWidth)).toBeLessThanOrEqual(1)
    }
    await expect(panel.getByRole('button',{name:'Aplicar filtros'})).toBeInViewport()
    await page.screenshot({path:info.outputPath('filtros-'+width+'.jpg'),scale:'css'})
  }
  const audit=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()
  expect(audit.violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>[v.id,v.nodes.map(n=>n.target)])).toEqual([])
  await panel.locator('[name=minPrice]').fill('77.65')
  await panel.locator('[name=maxPrice]').fill('19')
  await panel.getByRole('button',{name:'Aplicar filtros'}).click()
  await expect(panel.locator('[name=maxPrice]')).toBeFocused()
  await expect(panel).toBeVisible()
})
