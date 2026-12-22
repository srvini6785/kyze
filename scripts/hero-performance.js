import lighthouse from 'lighthouse'
import desktop from 'lighthouse/core/config/desktop-config.js'
import {chromium} from '@playwright/test'
import {createServer} from 'node:net'
import {once} from 'node:events'
import setup from '../e2e/setup.js'

const baseURL='http://127.0.0.1:'+(process.env.KYZE_TEST_PORT||'4631')
const close=await setup({projects:[{use:{baseURL}}]})
try{
  for(const device of ['desktop','mobile']){
    const socket=createServer().listen(0,'127.0.0.1')
    await once(socket,'listening')
    const {port}=socket.address()
    await new Promise(resolve=>socket.close(resolve))
    const chrome=await chromium.launch({executablePath:process.env.KYZE_CHROME,args:['--remote-debugging-port='+port]})
    try{
      const flags={port,logLevel:'error',output:'json',onlyCategories:['performance']}
      const {lhr}=await lighthouse(baseURL+'/',flags,device==='desktop'?desktop:undefined)
      if(process.env.KYZE_METRICS)for(const key of ['long-tasks','mainthread-work-breakdown','bootup-time','layout-shifts']){
        console.log(key,JSON.stringify(lhr.audits[key]?.details?.items?.slice(0,7)).slice(0,1600))
      }
      const metrics=['largest-contentful-paint','first-contentful-paint','total-blocking-time','cumulative-layout-shift','speed-index','total-byte-weight']
      console.log(JSON.stringify({device,score:Math.round(lhr.categories.performance.score*100),
        ...Object.fromEntries(metrics.map(key=>[key,lhr.audits[key].numericValue])),
        warnings:lhr.runWarnings,error:lhr.runtimeError}))
    }finally{await chrome.close()}
  }
}finally{await close()}
