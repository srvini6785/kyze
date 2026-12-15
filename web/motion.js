const clamp=value=>Math.min(1,Math.max(-1,value))

// Uma única leitura de geometria por quadro. Nenhum trabalho contínuo em repouso.
export function mountHeroScene(stage){
  const object=stage?.querySelector('.hero-stage__object')
  if(!object)return ()=>{}
  const active=matchMedia('(min-width:821px) and (hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)')
  const controller=new AbortController()
  const listener={passive:true,signal:controller.signal}
  let frame=0,last=0,point=null,x=0,y=0,rx=0,ry=0,visible=true
  function reset(){
    cancelAnimationFrame(frame)
    point=null
    frame=last=x=y=rx=ry=0
    object.style.removeProperty('transform')
  }
  function draw(time){
    frame=0
    if(!active.matches||document.hidden||!visible||controller.signal.aborted)return reset()
    if(point){
      const bounds=stage.getBoundingClientRect()
      if(!bounds.width||!bounds.height)return reset()
      x=clamp((point.x-bounds.left)*2/bounds.width-1)*8
      y=clamp((point.y-bounds.top)*2/bounds.height-1)*-6
      point=null
    }
    const weight=1-Math.exp(-Math.min(50,last?time-last:16)/85)
    last=time
    rx+=(y-rx)*weight
    ry+=(x-ry)*weight
    if(Math.abs(y-rx)+Math.abs(x-ry)<.025){
      rx=y;ry=x;last=0
      if(!rx&&!ry)return reset()
    }else frame=requestAnimationFrame(draw)
    object.style.transform=`rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`
  }
  function schedule(){
    if(!frame&&active.matches&&!document.hidden&&visible)frame=requestAnimationFrame(draw)
  }
  function leave(){point=null;x=y=0;schedule()}
  stage.addEventListener('pointermove',event=>{
    if(event.pointerType==='touch'||!active.matches)return
    point={x:event.clientX,y:event.clientY}
    schedule()
  },listener)
  stage.addEventListener('pointerleave',leave,listener)
  stage.addEventListener('pointercancel',leave,listener)
  document.addEventListener('visibilitychange',reset,listener)
  active.addEventListener('change',reset,listener)
  const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting
    if(!visible)reset()
  }):null
  observer?.observe(stage)
  return ()=>{controller.abort();observer?.disconnect();reset()}
}
