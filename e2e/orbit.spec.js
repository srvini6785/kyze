import {test,expect} from '@playwright/test'

test.beforeEach(async({browserName})=>{
  test.skip(browserName!=='chromium','Os testes de GPU e de limitação de CPU usam o Chromium.')
})
test.use({launchOptions:{executablePath:process.env.KYZE_CHROME,args:['--enable-unsafe-swiftshader']}})

const checkErrors=page=>{
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())})
  return errors
}
const start=async(page,reducedMotion='no-preference')=>{
  await page.emulateMedia({reducedMotion})
  await page.goto('/#catalogo')
  await expect(page.locator('.orbit-type')).toHaveText('KYZE')
  await expect(page.locator('.orbit-core img')).toHaveJSProperty('complete',true)
}

test('Cristal interativo, entrada opcional, teclado, pausa e restauração do contexto',async({page,isMobile})=>{
  const errors=checkErrors(page)
  await page.addInitScript(()=>{
    HTMLCanvasElement.prototype.transferControlToOffscreen=undefined
    window.orbitDraws=[]
    const fn=WebGL2RenderingContext.prototype.uniform4f
    WebGL2RenderingContext.prototype.uniform4f=function(...args){
      window.orbitDraws.push(args.slice(1))
      return fn.apply(this,args)
    }
  })
  await start(page)
  const core=page.locator('.orbit-core')
  await page.locator('.orbit-skip').click()
  await expect(page.locator('.orbit-skip')).toBeHidden()
  await expect(core).toBeEnabled({timeout:20000})
  const angle=()=>page.evaluate(()=>window.orbitDraws.at(-1)?.[0])
  await expect.poll(angle).toBeDefined()
  await page.getByRole('button',{name:'Pausar animação'}).click()
  await page.waitForTimeout(125)
  const still=await angle()
  await page.waitForTimeout(250)
  expect(await angle()).toBe(still)
  await page.getByRole('button',{name:'Retomar animação'}).click()
  await expect.poll(angle).toBeLessThan(still)
  const first=await angle()
  await core.press('ArrowLeft')
  await expect.poll(angle).toBeGreaterThan(first+.08)
  const {x,y,width}=await core.boundingBox()
  const before=await angle()
  if(isMobile){
    const session=await page.context().newCDPSession(page)
    const send=(type,fraction)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:fraction?[{x:x+width*fraction,y:y+width*.5}]:[]})
    await send('touchStart',.75)
    await send('touchMove',.55)
    await send('touchMove',.25)
    await send('touchEnd')
  }else{
    await page.mouse.move(x+width*.75,y+width*.5)
    await page.mouse.down()
    await page.mouse.move(x+width*.25,y+width*.5,{steps:5})
    await page.mouse.up()
  }
  await expect.poll(angle).toBeGreaterThan(before+.4)
  await page.evaluate(()=>window.scrollTo(0,200))
  await expect.poll(async()=>(await core.boundingBox()).width).toBeLessThan(width*.96)
  await page.evaluate(()=>window.scrollTo(0,0))
  await page.locator('.orbit-gl').evaluate(canvas=>{
    window.restoreOrbit=canvas.getContext('webgl2').getExtension('WEBGL_lose_context')
    window.restoreOrbit.loseContext()
  })
  await expect(page.locator('.orbit-fallback')).toBeVisible()
  await expect(core.locator('img')).toBeVisible()
  await page.evaluate(()=>window.restoreOrbit.restoreContext())
  await expect(core).toBeEnabled({timeout:10000})
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.waitForTimeout(250)
  const paused=await angle()
  await page.waitForTimeout(250)
  expect(await angle()).toEqual(paused)
  await page.getByRole('button',{name:'Ver serviços',exact:true}).click()
  await expect(page.locator('#catalog-search [type=search]').first()).toBeFocused()
  await page.goto('/#ajuda')
  await expect(page.locator('.orbit-gl')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('o Worker desenha e encerra ao sair do catálogo',async({page})=>{
  const errors=checkErrors(page)
  await start(page)
  const hero=page.locator('.orbit-hero')
  await expect(hero).toHaveClass(/orbit-live/,{timeout:20000})
  const worker=page.workers().find(w=>w.url().endsWith('/orbit-worker.js'))
  if(!worker){test.skip(true,'Canvas fora da thread principal indisponível.');return}
  const closed=new Promise(resolve=>worker.once('close',resolve))
  await page.goto('/#ajuda')
  await closed
  expect(errors).toEqual([])
})

test('sem WebGL o pôster mantém o catálogo acessível',async({page})=>{
  const errors=checkErrors(page)
  await page.addInitScript(()=>{
    HTMLCanvasElement.prototype.transferControlToOffscreen=undefined
    const get=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(type,...params){
      return type.startsWith('webgl')?null:get.call(this,type,...params)
    }
  })
  await start(page)
  await expect(page.locator('.orbit-fallback')).toBeVisible()
  await expect(page.locator('.orbit-core img')).toBeVisible()
  await expect(page.locator('.orbit-core')).toBeDisabled()
  await page.getByRole('button',{name:'Ver serviços',exact:true}).click()
  await expect(page.locator('#catalog-search input[name=q]')).toBeFocused()
  expect(errors).toEqual([])
})

test('movimento reduzido, telas minúsculas, tablets, desktop e ultrawide',async({page})=>{
  const errors=checkErrors(page)
  const requests=[]
  page.on('request',request=>requests.push(request.url()))
  await start(page,'reduce')
  await expect(page.locator('.orbit-skip')).toBeHidden()
  for(const [width,height] of [[320,570],[360,640],[360,800],[390,844],[768,1024],[820,940],[900,720],[901,720],[1024,768],[1280,720],[1366,768],[1920,1080],[2560,1080],[3440,1440]]){
    await page.setViewportSize({width,height})
    const box=await page.evaluate(()=>{
      const rect=selector=>document.querySelector(selector).getBoundingClientRect()
      const core=rect('.orbit-core'),word=rect('.orbit-type'),actions=rect('.orbit-actions'),dock=rect('#dock')
      return {overflow:document.documentElement.scrollWidth-innerWidth,edge:Math.abs(rect('.orbit-hero').bottom-innerHeight),
        centered:Math.abs(core.x+core.width/2-innerWidth/2),
        word:word.left>=-1&&word.right<=innerWidth+1,
        visible:core.top>=rect('.topbar').bottom&&core.bottom<actions.top&&actions.bottom<=Math.min(innerHeight,dock.height?dock.top:innerHeight)}
    })
    expect.soft(box.edge,String(width)).toBeLessThanOrEqual(1)
    expect.soft(box.overflow,String(width)).toBeLessThanOrEqual(1)
    expect.soft(box.centered,String(width)).toBeLessThanOrEqual(1)
    expect.soft(box.word,String(width)).toBe(true)
    expect.soft(box.visible,String(width)).toBe(true)
  }
  expect(requests.some(url=>/\/orbit(?:-worker)?\.js$/.test(url))).toBe(false)
  expect(errors).toEqual([])
})

test('3G e CPU 6x mantêm o catálogo acessível durante a abertura',async({page})=>{
  const errors=checkErrors(page)
  const session=await page.context().newCDPSession(page)
  await session.send('Network.enable')
  await session.send('Network.setCacheDisabled',{cacheDisabled:true})
  await session.send('Network.emulateNetworkConditions',{offline:false,latency:400,downloadThroughput:750000/8,uploadThroughput:250000/8,connectionType:'cellular3g'})
  await session.send('Emulation.setCPUThrottlingRate',{rate:6})
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.goto('/#catalogo',{waitUntil:'domcontentloaded',timeout:60000})
  const cta=page.getByRole('button',{name:'Ver serviços',exact:true})
  await expect(cta).toBeVisible({timeout:30000})
  await cta.click()
  await expect(page.locator('#catalog-search input[name=q]')).toBeFocused({timeout:15000})
  await expect(page.locator('.orbit-core img')).toHaveJSProperty('complete',true,{timeout:25000})
  expect(errors).toEqual([])
})
