const imageStates=new WeakMap()
const allowedTypes=new Set(['image/jpeg','image/png','image/webp'])
async function compressImage(file){
  if(file.size>25*1024*1024)throw Error('A imagem original deve ter até 25 MB para ser comprimida.')
  if(!allowedTypes.has(file.type))throw Error('Use uma imagem JPEG, PNG ou WebP.')
  let bitmap
  try{bitmap=await createImageBitmap(file,{imageOrientation:'from-image'})}catch{throw Error('Não foi possível abrir esta imagem. Escolha outro arquivo.')}
  try{
    const scale=Math.min(1,1920/Math.max(bitmap.width,bitmap.height))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale))
    const context=canvas.getContext('2d',{alpha:file.type==='image/png'})
    if(!context)throw Error('Seu navegador não conseguiu preparar a imagem.')
    context.drawImage(bitmap,0,0,canvas.width,canvas.height)
    const output=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.82))||await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.84))
    if(!output)throw Error('Não foi possível comprimir esta imagem.')
    if(output.size>8*1024*1024)throw Error('A imagem continua acima de 8 MB após a compressão.')
    return new File([output],output.type==='image/webp'?'imagem.webp':'imagem.jpg',{type:output.type,lastModified:Date.now()})
  }finally{bitmap.close()}
}
function upload(serviceId,file,onProgress,replaceId){
  const body=new FormData();body.append('serviceId',String(serviceId));body.append('file',file,file.name)
  if(replaceId)body.set('replaceId',String(replaceId))
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();xhr.open('POST','/api/service-images');xhr.withCredentials=true;xhr.timeout=120000
    xhr.upload.onprogress=event=>{if(event.lengthComputable)onProgress(event.loaded/event.total)}
    xhr.onerror=()=>reject(Error('A conexão caiu durante o envio. Tente novamente.'))
    xhr.ontimeout=()=>reject(Error('O envio demorou demais. Tente novamente.'))
    xhr.onload=()=>{
      let result
      try{result=JSON.parse(xhr.responseText)}catch{reject(Error('A resposta do servidor veio incompleta. Tente novamente.'));return}
      if(xhr.status<200||xhr.status>=300){reject(Object.assign(Error(xhr.status===401?'Sua sessão expirou. Entre novamente e tente salvar o rascunho.':xhr.status<500&&result?.error||'Não foi possível enviar a imagem. Tente novamente.'),{status:xhr.status}));return}
      resolve(result)
    }
    xhr.send(body)
  })
}
export function enhanceServiceImageEditor(root,announce){
  const controller=new AbortController(),urls=new Set(),signal=controller.signal
  const updateList=(form,state)=>{
    const list=form.querySelector('[data-image-list]'),progress=form.querySelector('[data-upload-progress]')
    list.replaceChildren()
    const counter=form.querySelector('[data-image-count]');if(counter)counter.textContent=state.items.filter(item=>!item.removed).length+' / 6 imagens'
    const active=state.items.filter(item=>!item.removed)
    active.forEach((item,index)=>{
      const row=document.createElement('li');row.className='service-image-thumb'
      const image=document.createElement('img');image.src=item.url;image.alt='Prévia da imagem '+(index+1);image.loading='lazy';image.decoding='async'
      const actions=document.createElement('div')
      const control=(label,text,attribute,disabled)=>{const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent=text;button.setAttribute('aria-label',label);button.dataset[attribute]='';button.disabled=disabled;actions.append(button)}
      control('Mover imagem para cima','↑','imageUp',index===0);control('Mover imagem para baixo','↓','imageDown',index===active.length-1)
      const remove=document.createElement('button');remove.type='button';remove.className='secondary';remove.textContent='Remover';remove.dataset.imageRemove='';actions.append(remove)
      row.dataset.imageKey=item.key
      row.append(image,actions)
      if(item.file){const pending=document.createElement('small');pending.textContent='Aguardando envio';row.append(pending)}
      list.append(row)
    })
    if(!progress.textContent)progress.hidden=true
  }
  root.querySelectorAll('form[data-action="services"]').forEach(form=>{
    const markEdited=()=>{form.dataset.changed='true'}
    form.addEventListener('input',markEdited,{signal})
    form.addEventListener('change',markEdited,{signal})
    const items=[...form.querySelectorAll('[data-image-id]')].map(row=>({id:Number(row.dataset.imageId),url:row.querySelector('img').src,file:null,removed:false,key:'saved-'+row.dataset.imageId}))
    const state={items};imageStates.set(form,state)
    const files=form.querySelector('[data-image-files]'),drop=form.querySelector('[data-image-drop]')
    const add=fileList=>{
      for(const file of fileList){
        if(state.items.filter(item=>!item.removed).length>=6){announce('Cada anúncio pode ter até 6 imagens.');break}
        if(!allowedTypes.has(file.type)||file.size>25*1024*1024){announce('Escolha JPEG, PNG ou WebP de até 25 MB.');continue}
        const url=URL.createObjectURL(file);urls.add(url);state.items.push({id:null,url,file,removed:false,key:'pending-'+Math.random().toString(36).slice(2)})
      }
      markEdited()
      updateList(form,state)
    }
    files.addEventListener('change',()=>{add([...files.files]);files.value=''}, {signal})
    form.querySelector('[data-image-pick]').addEventListener('click',()=>files.click(),{signal})
    drop.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();files.click()}},{signal})
    for(const name of ['dragenter','dragover'])drop.addEventListener(name,event=>{event.preventDefault();drop.classList.add('is-dragging')},{signal})
    for(const name of ['dragleave','drop'])drop.addEventListener(name,event=>{event.preventDefault();drop.classList.remove('is-dragging')},{signal})
    drop.addEventListener('drop',event=>add([...event.dataTransfer.files]),{signal})
    form.addEventListener('click',event=>{
      const button=event.target.closest('[data-image-remove],[data-image-up],[data-image-down]');if(!button)return
      const row=button.closest('.service-image-thumb'),item=state.items.find(entry=>entry.key===row?.dataset.imageKey)
      if(!item)return
      markEdited()
      if(button.hasAttribute('data-image-remove')){item.removed=true;if(item.file){URL.revokeObjectURL(item.url);urls.delete(item.url)}}
      else{const active=state.items.filter(entry=>!entry.removed),index=active.indexOf(item),target=index+(button.hasAttribute('data-image-up')?-1:1);if(target>=0&&target<active.length){const other=active[target],a=state.items.indexOf(item),b=state.items.indexOf(other);state.items[a]=other;state.items[b]=item}}
      updateList(form,state)
    },{signal})
    updateList(form,state)
  })
  return ()=>{controller.abort();urls.forEach(url=>URL.revokeObjectURL(url));urls.clear()}
}
export async function saveServiceImages(form,serviceId,api){
  const state=imageStates.get(form);if(!state)return
  const progress=form.querySelector('[data-upload-progress]'),controls=[...form.querySelectorAll('[data-image-editor] button,[data-image-editor] input')],prior=controls.map(control=>control.disabled)
  progress.hidden=false;controls.forEach(control=>control.disabled=true)
  const say=value=>{progress.textContent=value}
  try{
    const active=state.items.filter(item=>!item.removed)
    if(active.length>6)throw Error('Cada anúncio pode ter até 6 imagens.')
    for(let index=0;index<active.length;index++){
      const item=active[index]
      if(!item.file)continue
      say('Preparando imagem '+(index+1)+' de '+active.length+'…')
      const file=await compressImage(item.file)
      const previous=state.items.find(entry=>entry.removed&&entry.id)
      const result=await upload(serviceId,file,fraction=>say('Enviando imagem '+(index+1)+' de '+active.length+' · '+Math.round(fraction*100)+'%'),previous?.id)
      if(previous)previous.id=null
      item.id=result.image.id;item.url=result.image.url;item.file=null
    }
    for(const item of state.items.filter(entry=>entry.removed&&entry.id)){
      say('Removendo imagem…');await api('service-images/delete',{serviceId,imageId:item.id});item.id=null
    }
    const imageIds=active.map(item=>item.id).filter(Number.isSafeInteger)
    if(imageIds.length){say('Salvando ordem das imagens…');await api('service-images/reorder',{serviceId,imageIds})}
    say('Imagens salvas.')
  }finally{controls.forEach((control,index)=>control.disabled=prior[index])}
}