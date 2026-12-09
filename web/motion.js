const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

export function mountHeroScene(stage) {
  const object = stage?.querySelector('.hero-stage__object')
  if (!object) return () => {}

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const finePointer = window.matchMedia?.('(pointer: fine)').matches
  const hasPointer = window.matchMedia?.('(any-pointer: fine), (any-pointer: coarse)').matches
  if (reducedMotion || !hasPointer) return () => {}
  stage.dataset.motion = finePointer ? 'on' : 'off'

  let visible = true
  let frame = 0
  let pointerX = 0
  let pointerY = 0
  let rotationX = 0
  let rotationY = 0
  let touchActive = false

  const animate = () => {
    frame = 0
    if (!visible || document.hidden) return

    rotationX += (pointerY * -7 - rotationX) * 0.14
    rotationY += (pointerX * 10 - rotationY) * 0.14
    object.style.transform = `perspective(1100px) rotateX(${rotationX.toFixed(2)}deg) rotateY(${rotationY.toFixed(2)}deg)`

    if (Math.abs(pointerY * -7 - rotationX) > 0.025 || Math.abs(pointerX * 10 - rotationY) > 0.025) {
      frame = requestAnimationFrame(animate)
    }
  }

  const schedule = () => {
    if (!frame && visible && !document.hidden) frame = requestAnimationFrame(animate)
  }

  const onPointerMove = event => {
    if (event.pointerType === 'touch' && !touchActive) return
    const bounds = stage.getBoundingClientRect()
    pointerX = clamp(((event.clientX - bounds.left) / bounds.width) * 2 - 1, -1, 1)
    pointerY = clamp(((event.clientY - bounds.top) / bounds.height) * 2 - 1, -1, 1)
    schedule()
  }

  const onPointerDown = event => {
    if (event.pointerType !== 'touch') return
    touchActive = true
    onPointerMove(event)
  }

  const onPointerLeave = () => {
    pointerX = 0
    pointerY = 0
    schedule()
  }

  const onPointerUp = event => {
    if (event.pointerType === 'touch') touchActive = false
    onPointerLeave()
  }

  const onVisibilityChange = () => {
    stage.dataset.motion = finePointer && !document.hidden && visible ? 'on' : 'off'
    if (document.hidden && frame) {
      cancelAnimationFrame(frame)
      frame = 0
    } else {
      schedule()
    }
  }

  const observer = 'IntersectionObserver' in window
    ? new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting
        stage.dataset.motion = finePointer && visible && !document.hidden ? 'on' : 'off'
        if (!visible && frame) {
          cancelAnimationFrame(frame)
          frame = 0
        } else {
          schedule()
        }
      }, { threshold: 0.01 })
    : null

  stage.addEventListener('pointermove', onPointerMove, { passive: true })
  stage.addEventListener('pointerdown', onPointerDown, { passive: true })
  stage.addEventListener('pointerup', onPointerUp, { passive: true })
  stage.addEventListener('pointercancel', onPointerUp, { passive: true })
  stage.addEventListener('pointerleave', onPointerLeave, { passive: true })
  document.addEventListener('visibilitychange', onVisibilityChange)
  observer?.observe(stage)

  return () => {
    if (frame) cancelAnimationFrame(frame)
    observer?.disconnect()
    stage.removeEventListener('pointermove', onPointerMove)
    stage.removeEventListener('pointerdown', onPointerDown)
    stage.removeEventListener('pointerup', onPointerUp)
    stage.removeEventListener('pointercancel', onPointerUp)
    stage.removeEventListener('pointerleave', onPointerLeave)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    object.style.removeProperty('transform')
    stage.dataset.motion = 'off'
  }
}