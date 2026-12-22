const clamp=(value,limit=1)=>Math.min(limit,Math.max(-limit,value))

// A geometria ramificada é recalculada só no redimensionamento. O compositor
// anima o brilho e a paralaxe sem aplicar filtros em cada quadro do cristal.
function paintSky(canvas,width,height){
  const ctx=canvas.getContext('2d')
  if(!ctx)return
  const ratio=Math.min(1.45,window.devicePixelRatio,2400/width)
  canvas.width=width*ratio
  canvas.height=height*ratio
  ctx.scale(ratio,ratio)
  let seed=715
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  for(let i=0;i<width*.48;i++){
    const size=rand()**5*1.65+.4
    ctx.fillStyle='rgba(166,220,255,'+(.23+rand()*.68)+')'
    ctx.fillRect(rand()*width,rand()*height,size,size)
  }
  for(const corner of [0,width]){
    for(const y of [.16,.83]){
      const radius=Math.min(height*.46,width*.42)
      const glow=ctx.createRadialGradient(corner,y*height,0,corner,y*height,radius)
      glow.addColorStop(0,'#0076ff66')
      glow.addColorStop(.44,'#165cff2c')
      glow.addColorStop(1,'#003bff00')
      ctx.fillStyle=glow
      ctx.fillRect(0,0,width,height)
    }
  }
  const arc=new Path2D(),veins=new Path2D()
  function bolt(path,x,y,dx,dy,rough,depth){
    if(depth===0){path.lineTo(x+dx,y+dy);return}
    const u=dx*(.38+rand()*.24),v=dy*.5+(rand()-.5)*rough
    bolt(path,x,y,u,v,rough*.54,depth-1)
    bolt(path,x+u,y+v,dx-u,dy-v,rough*.54,depth-1)
    if(path===arc&&depth>=3&&rand()>.49){
      veins.moveTo(x+u,y+v)
      bolt(veins,x+u,y+v,dx*.65,(rand()-.5)*rough*2,rough*.64,depth-1)
    }
  }
  for(const [edge,side,from,to] of [[0,1,.275,.095],[0,-1,.185,.145],[1,1,.255,.035],[1,-1,.29,.065]]){
    const x=side>0?-4:width+4,y=Math.abs(edge-from)*height
    arc.moveTo(x,y)
    bolt(arc,x,y,side*width*.51,(Math.abs(edge-to)*height-y),Math.min(width*.135,height*.205),8)
  }
  ctx.globalCompositeOperation='lighter'
  ctx.lineJoin='round'
  for(const [path,line,color,blur] of [
    [arc,26,'#1156ff20',45],[arc,10,'#0947ff64',28],[arc,5,'#126aff91',11],[veins,.75,'#4285ffbb',4],
    [arc,2.6,'#36baffea',5],[arc,1.15,'#b8f8ff',0]
  ]){
    ctx.lineWidth=line*(width<640?.7:1)
    ctx.strokeStyle=color
    ctx.shadowBlur=blur
    ctx.shadowColor='#085bff'
    ctx.stroke(path)
  }
}

export function mountHeroScene(stage){
  const controller=new AbortController()
  const {signal}=controller
  const listen=(target,name,fn)=>target.addEventListener(name,fn,{signal})
  const get=name=>stage.querySelector('.orbit-'+name)
  const core=get('core'),canvas=get('gl'),sky=get('light'),type=get('type')
  const pause=get('pause'),cursor=get('cursor'),skip=get('skip'),note=get('fallback')
  const reduced=matchMedia('(prefers-reduced-motion:reduce)')
  const weak=navigator.hardwareConcurrency<=4||navigator.deviceMemory<=4
  let frame=0,previous=0,elapsed=0,quality=weak?1:2,slow=0
  let width,height,radius,center,offset,scene,gl,createOrbit
  let gpuSlow=0,worker=null,inFlight=false,redraw=false,bufferWidth=0,bufferHeight=0,sentAt=0
  let visible=false,started=false,loading=false,lost=false,drag=null
  let dx=0,dy=0,tx=0,ty=0,velocity=0,yaw=-.68,pitch=.25
  let lastPulse=-10,intro=0,skipTimer=0,paused=false
  const waiting=()=>Boolean(window.kyzeOpening)
  const staticMode=()=>paused||reduced.matches
  const awake=()=>!signal.aborted&&visible&&!document.hidden
  function request(){
    if(awake()&&!frame)frame=requestAnimationFrame(draw)
  }
  function endIntro(){
    intro=1
    skip.hidden=true
    clearTimeout(skipTimer)
    stage.classList.remove('orbit-intro')
    request()
  }
  function sizeBuffer(){
    const ratio=Math.min(devicePixelRatio,quality,Math.sqrt((weak?960000:3200000)/(width*height)))
    bufferWidth=Math.ceil(width*ratio)
    bufferHeight=Math.ceil(height*ratio)
    if(!worker){canvas.width=bufferWidth;canvas.height=bufferHeight}
  }
  function resize(){
    width=stage.clientWidth
    height=stage.clientHeight
    if(!width||!height)return
    center=core.offsetTop
    radius=core.offsetWidth/2
    offset=stage.getBoundingClientRect().top+scrollY
    paintSky(sky,width,height)
    sizeBuffer()
    request()
  }
  function painted(){
    stage.classList.add('orbit-live')
    window.kyzeOpening?.mark('scene')
  }
  function fallback(){
    inFlight=false
    window.kyzeOpening?.mark('scene')
    scene?.dispose()
    scene=null
    core.disabled=true
    stage.classList.remove('orbit-live')
    cursor.classList.remove('active')
    note.hidden=reduced.matches
  }
  function initialize(){
    if(signal.aborted||lost||!createOrbit)return
    try{
      scene=createOrbit(gl)
      note.hidden=true
      core.disabled=reduced.matches
      request()
    }catch{fallback()}
  }
  function offscreen(){
    if(!canvas.transferControlToOffscreen||typeof Worker==='undefined')return false
    try{worker=new Worker('/orbit-worker.js',{type:'module'})}catch{return false}
    const renderWorker=worker
    let surface
    try{surface=canvas.transferControlToOffscreen()}catch{
      worker.terminate()
      worker=null
      return false
    }
    listen(worker,'error',()=>{fallback();renderWorker.terminate()})
    listen(worker,'message',({data})=>{
      if(data==='ready'){
        inFlight=false
        note.hidden=true
        core.disabled=reduced.matches
        scene={
          draw(frame){
            // Não enfileirar quadros velhos se a GPU estiver ocupada.
            if(inFlight){redraw=true;return}
            inFlight=true
            sentAt=performance.now()
            renderWorker.postMessage({frame,w:bufferWidth,h:bufferHeight})
          },
          dispose(){}
        }
        request()
      }else if(data==='painted'){
        inFlight=false
        painted()
        if(redraw){redraw=false;request()}
        gpuSlow=performance.now()-sentAt>38?gpuSlow+1:Math.max(0,gpuSlow-1)
        if(quality>.76&&gpuSlow>=8){
          gpuSlow=0
          quality=Math.max(.75,Math.min(devicePixelRatio,quality)*.78)
          sizeBuffer()
        }
      }else{
        fallback()
        if(data==='unavailable')renderWorker.terminate()
      }
    })
    worker.postMessage({canvas:surface},[surface])
    return true
  }
  async function load(){
    if(loading||scene||lost||!awake()||reduced.matches)return
    loading=true
    try{
      if(offscreen())return
      gl=canvas.getContext('webgl2',{antialias:false,alpha:true,powerPreference:'low-power'})
      if(!gl)return fallback()
      const module=await import('./orbit.js')
      if(signal.aborted)return
      createOrbit=module.createOrbit
      initialize()
    }catch{if(!signal.aborted)fallback()}
  }
  function sync(){
    if(!awake()){
      cancelAnimationFrame(frame)
      frame=previous=0
      drag=null
      return
    }
    pause.hidden=reduced.matches
    core.disabled=reduced.matches||!scene
    if(!started&&!waiting()){
      started=true
      if(!staticMode()&&scrollY<100&&!document.documentElement.hasAttribute('data-entered')){
        document.documentElement.dataset.entered='true'
        skip.hidden=false
        stage.classList.add('orbit-intro')
        skipTimer=setTimeout(endIntro,1900)
      }else endIntro()
    }
    if(staticMode()){
      window.kyzeOpening?.mark('scene')
      endIntro()
      tx=ty=dx=dy=velocity=0
      lastPulse=-10
      if(reduced.matches||scene)note.hidden=true
      cursor.classList.remove('active')
    }else load()
    request()
  }
  function draw(now){
    frame=0
    if(!awake()||!width)return
    const dt=previous?Math.min(.08,(now-previous)/1000):.016
    previous=now
    const still=staticMode()||waiting()
    if(!still){
      elapsed+=dt
      intro=Math.min(1,intro+dt/1.45)
      if(!drag){
        yaw+=dt*(velocity-.125)
        velocity*=Math.exp(-dt*3.8)
      }
      dx+=(tx-dx)*(1-Math.exp(-dt*5))
      dy+=(ty-dy)*(1-Math.exp(-dt*5))
    }
    const scroll=still?0:Math.max(0,Math.min(1,(scrollY-offset)/height))
    const power=Math.max(0,1-(elapsed-lastPulse)/1.15)**2
    const scale=(1-.21*(1-intro)**3)*(1-scroll*.58)+.018*power
    const x=width/2+dx*7,y=center+dy*6-scroll*height*.115
    core.style.transform='translate(-50%,-50%) translate('+(x-width/2)+'px,'+(y-center)+'px) scale('+scale+')'
    type.style.transform='translate('+(-dx*12)+'px,'+(-dy*9+scroll*height*.13)+'px)'
    sky.style.transform='scale(1.04) translate('+(dx*5)+'px,'+(dy*8+Math.sin(elapsed*.75)*3)+'px)'
    sky.style.opacity=String(.78+Math.sin(elapsed*1.4)*.08+power*.14)
    if(scene&&!reduced.matches){
      if(!still&&dt>.029&&quality>.76){
        if(++slow>=12){
          quality=Math.max(.75,Math.min(devicePixelRatio,quality)*.78)
          slow=0
          sizeBuffer()
        }
      }else slow=Math.max(0,slow-1)
      scene.draw({width,height,x,y,radius:radius*scale,yaw,pitch,time:elapsed,power,dx,dy,count:weak||quality<1?12:width<600?18:40})
      if(!worker)painted()
    }
    if(!still&&(scene||intro<1||power>0||Math.abs(dx-tx)+Math.abs(dy-ty)>.02))request()
    else previous=0
  }
  function pulse(){
    if(!staticMode()&&elapsed-lastPulse>.75){lastPulse=elapsed;request()}
  }
  listen(window,'kyze:reveal',sync)
  listen(pause,'click',()=>{
    paused=!paused
    velocity=0
    stage.classList.toggle('orbit-paused',paused)
    pause.title=paused?'Retomar animação':'Pausar animação'
    pause.setAttribute('aria-label',pause.title)
    pause.querySelector('path').setAttribute('d',paused?'M6 4l13 8-13 8Z':'M8 5v14M16 5v14')
    sync()
  })
  listen(skip,'click',()=>{
    endIntro()
    stage.querySelector('[data-browse]').focus({preventScroll:true})
  })
  listen(stage,'pointermove',event=>{
    if(staticMode()||event.pointerType==='touch')return
    const rect=stage.getBoundingClientRect()
    tx=clamp((event.clientX-rect.left)*2/width-1)
    ty=clamp((event.clientY-rect.top)*2/height-1)
    cursor.style.transform='translate3d('+(event.clientX-rect.left)+'px,'+(event.clientY-rect.top)+'px,0)'
    request()
  })
  listen(stage,'pointerleave',()=>{tx=ty=0;request()})
  listen(core,'pointerenter',event=>{
    if(!core.disabled&&event.pointerType==='mouse'&&!staticMode())cursor.classList.add('active')
    pulse()
  })
  listen(core,'pointerleave',()=>cursor.classList.remove('active'))
  listen(core,'pointerdown',event=>{
    if(!event.isPrimary||event.button!==0||core.disabled)return
    core.setPointerCapture(event.pointerId)
    drag=event
    velocity=0
    pulse()
  })
  listen(core,'pointermove',event=>{
    if(!drag||drag.pointerId!==event.pointerId)return
    const angle=(drag.clientX-event.clientX)/radius
    yaw+=angle
    pitch=clamp(pitch+(event.clientY-drag.clientY)/radius,1.35)
    velocity=clamp(angle*1000/Math.max(12,event.timeStamp-drag.timeStamp),3)
    drag=event
    request()
  })
  listen(core,'lostpointercapture',event=>{
    if(drag&&event.timeStamp-drag.timeStamp>100)velocity=0
    drag=null
  })
  listen(core,'click',pulse)
  listen(core,'keydown',event=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return
    event.preventDefault()
    yaw+=event.key==='ArrowLeft'?.18:event.key==='ArrowRight'?-.18:0
    pitch=clamp(pitch+(event.key==='ArrowDown'?-.14:event.key==='ArrowUp'?.14:0),1.35)
    request()
  })
  // Apenas sensores que o navegador já permite. Não dispara pedidos de acesso.
  let rest=null
  listen(window,'deviceorientation',event=>{
    if(!awake()||staticMode()||event.gamma==null||event.beta==null)return
    rest??=event.beta
    tx=clamp(event.gamma/30)
    ty=clamp((event.beta-rest)/30)
    request()
  })
  listen(canvas,'webglcontextlost',event=>{event.preventDefault();lost=true;fallback()})
  listen(canvas,'webglcontextrestored',()=>{lost=false;initialize()})
  listen(window,'scroll',()=>{if(!staticMode())request()})
  listen(document,'visibilitychange',sync)
  listen(reduced,'change',sync)
  const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()})
  const sizing=new ResizeObserver(resize)
  observer.observe(stage)
  sizing.observe(stage)
  return ()=>{
    controller.abort()
    observer.disconnect()
    sizing.disconnect()
    clearTimeout(skipTimer)
    cancelAnimationFrame(frame)
    scene?.dispose()
    worker?.postMessage('dispose')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
