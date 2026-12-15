import {chromium} from '@playwright/test'
import setup from '../e2e/setup.js'
import {mkdir,writeFile} from 'node:fs/promises'
const tag=process.argv[2]==='before'?'before':'after',dir='tmp/cold-'+tag
const baseURL='http://127.0.0.1:'+Number(process.env.KYZE_TEST_PORT||4419)
await mkdir(dir,{recursive:true})
const close=await setup({projects:[{use:{baseURL}}]})
const browser=await chromium.launch({executablePath:process.env.KYZE_CHROME})
const results=[]
try{
  for(const route of ['catalogo','entrar']){
    for(const width of [390,1440]){
      const phone=width===390
      const context=await browser.newContext({viewport:{width,height:phone?844:900},isMobile:phone,hasTouch:phone,deviceScaleFactor:phone?2:1,colorScheme:'light'})
      const page=await context.newPage()
      const cd=await context.newCDPSession(page)
      await cd.send('Network.enable')
      await cd.send('Network.setCacheDisabled',{cacheDisabled:true})
      await cd.send('Network.emulateNetworkConditions',{offline:false,latency:562.5,downloadThroughput:180000,uploadThroughput:84375})
      await cd.send('Emulation.setCPUThrottlingRate',{rate:phone?4:1})
      await page.addInitScript(()=>{
        window.stats={shifts:[],lcp:0,worstEvent:0}
        for(const type of ['layout-shift','largest-contentful-paint','event'])new PerformanceObserver(list=>{
          for(const e of list.getEntries()){
            if(type==='layout-shift')stats.shifts.push({time:Math.round(e.startTime),value:e.value,input:e.hadRecentInput,nodes:e.sources.map(s=>s.node?.tagName+'.'+s.node?.className)})
            if(type==='largest-contentful-paint')stats.lcp=Math.round(e.startTime)
            if(type==='event'&&e.interactionId)stats.worstEvent=Math.max(stats.worstEvent,e.duration)
          }
        }).observe({type,buffered:true,durationThreshold:16})
      })
      await page.goto(baseURL+'/#'+route,{timeout:60000})
      await page.waitForSelector('main[data-view="'+route+'"]:not([aria-busy])')
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(3000)
      const shot=state=>page.screenshot({path:dir+'/'+width+'-'+route+'-'+state+'.jpg',scale:'css',quality:87,type:'jpeg'})
      await shot('ready')
      const button=page.locator(route==='catalogo'?'.search-settings summary':'.email-method summary')
      if(phone)await button.tap()
      else await button.click()
      await page.waitForTimeout(850)
      await shot('open')
      const data=await page.evaluate(()=>({...stats,overflow:document.documentElement.scrollWidth-innerWidth,cls:stats.shifts.reduce((n,s)=>s.input?n:n+s.value,0)}))
      results.push({route,width,...data})
      console.log(route,width,data.lcp,data.cls,data.worstEvent,data.overflow)
      await context.close()
    }
  }
  await writeFile(dir+'/metrics.json',JSON.stringify(results,null,2))
}finally{await browser.close();await close()}
