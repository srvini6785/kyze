import {chromium} from '@playwright/test'
import {readFile,writeFile} from 'node:fs/promises'

const browser=await chromium.launch({executablePath:process.env.KYZE_CHROME,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage()
  const asset=async file=>(await readFile(new URL('../web/'+file,import.meta.url))).toString('base64')
  const poster=await page.evaluate(async module=>{
    const {createOrbit}=await import('data:text/javascript;base64,'+module)
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=936
    const gl=canvas.getContext('webgl2',{antialias:true})
    const scene=createOrbit(gl)
    scene.draw({width:936,height:936,x:468,y:468,radius:360})
    const result=canvas.toDataURL('image/webp',.93)
    scene.dispose()
    return result.split(',')[1]
  },await asset('orbit.js'))
  await writeFile(new URL('../web/crystal-poster.webp',import.meta.url),Buffer.from(poster,'base64'))
}finally{await browser.close()}
