import {test,expect} from '@playwright/test'

// Medição de laboratório em loopback. Duração de um evento isolado não é INP de campo.
test('leitura do contrato e desempenho local em conexão limitada',async({page,browserName})=>{
  test.setTimeout(150000)
  if(browserName==='chromium'){
    const cdp=await page.context().newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:100,downloadThroughput:200000,uploadThroughput:90000})
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:2})
  }
  await page.addInitScript(()=>{
    const p=window.measurements={lcp:null,cls:null,interaction:null}
    for(const [type,fn] of [
      ['largest-contentful-paint',e=>p.lcp=Math.round(e.startTime)],
      ['layout-shift',e=>{if(!e.hadRecentInput)p.cls+=e.value}],
      ['event',e=>{if(e.interactionId)p.interaction=Math.max(p.interaction||0,e.duration)}]
    ])if(PerformanceObserver.supportedEntryTypes.includes(type)){
      if(type==='layout-shift')p.cls=0
      new PerformanceObserver(list=>list.getEntries().forEach(fn)).observe({type,buffered:true,durationThreshold:16})
    }
  })
  await page.setViewportSize({width:390,height:844})
  await page.goto('/#entrar')
  const method=page.locator('.email-method summary')
  await expect(method).toBeVisible({timeout:45000})
  await page.waitForLoadState('networkidle')
  await method.click()
  await expect(page.getByLabel('E-mail',{exact:true})).toBeVisible()
  await page.waitForTimeout(700)
  console.log('Laboratório de entrada',await page.evaluate(()=>window.measurements))
  const newTab=page.context().waitForEvent('page')
  await page.locator('.auth-form').getByRole('link',{name:'Termos de uso'}).click()
  const policy=await newTab
  await expect(policy.locator('.policy h1')).toContainText('Termos',{timeout:40000})
  if(browserName==='chromium'){
    const pdf=await policy.pdf({format:'A4',margin:{top:'15mm',bottom:'15mm',left:'15mm',right:'15mm'}})
    expect(pdf.subarray(0,5).toString()).toEqual('%PDF-')
    expect(pdf.length).toBeGreaterThan(5000)
    console.log('PDF de teste em memória',pdf.length)
  }
})

test('opções de entrada habilitadas, último método e rodapé em largura mínima',async({page})=>{
  await page.setViewportSize({width:320,height:640})
  await page.addInitScript(()=>localStorage.setItem('kyze.method','apple'))
  await page.route('**/api/access-options',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,json:{...await response.json(),providers:['google','apple']}})
  })
  await page.goto('/#entrar')
  const card=page.locator('.auth-form')
  for(const [label,slug] of [['Google','google'],['Apple','apple']]){
    const link=card.getByRole('link',{name:new RegExp(label)})
    await expect(link).toBeVisible()
    await expect(link).toHaveAttribute('href','/api/identity/'+slug+'/start')
  }
  await expect(card.locator('a[href*="/apple/"]')).toContainText('Último acesso')
  await expect(card.getByLabel('E-mail',{exact:true})).toBeHidden()
  await expect(card.getByRole('link',{name:'Privacidade'})).toBeVisible()
  await expect(card.getByRole('link',{name:'Termos de uso'})).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(321)
})
