import {createOrbit} from './orbit.js'

let surface,gl,scene

function initialize(){
  if(!gl||gl.isContextLost())return
  try{
    scene=createOrbit(gl)
    self.postMessage('ready')
  }catch{self.postMessage('unavailable')}
}

async function setup(canvas){
  surface=canvas
  gl=surface.getContext('webgl2',{antialias:false,alpha:true,powerPreference:'low-power'})
  if(!gl)return self.postMessage('unavailable')
  surface.addEventListener('webglcontextlost',event=>{
    event.preventDefault()
    scene=null
    self.postMessage('lost')
  })
  surface.addEventListener('webglcontextrestored',initialize)
  initialize()
}

self.onmessage=({data})=>{
  if(data.canvas){setup(data.canvas).catch(()=>self.postMessage('unavailable'));return}
  if(data==='dispose'){
    scene?.dispose()
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    self.close()
    return
  }
  if(!scene)return
  if(surface.width!==data.w||surface.height!==data.h){
    surface.width=data.w
    surface.height=data.h
  }
  scene.draw(data.frame)
  self.postMessage('painted')
}
