const reject=(status,message)=>{throw Object.assign(new Error(message),{status})}
const pngSignature=[137,80,78,71,13,10,26,10]
const read32=(bytes,offset)=>(((bytes[offset]<<24)|(bytes[offset+1]<<16)|(bytes[offset+2]<<8)|bytes[offset+3])>>>0)
const write32=(value)=>Uint8Array.of((value>>>24)&255,(value>>>16)&255,(value>>>8)&255,value&255)
const read32le=(bytes,offset)=>(bytes[offset]|bytes[offset+1]<<8|bytes[offset+2]<<16|bytes[offset+3]<<24)>>>0
const write32le=value=>Uint8Array.of(value&255,(value>>>8)&255,(value>>>16)&255,(value>>>24)&255)
const tag=(bytes,offset)=>String.fromCharCode(...bytes.subarray(offset,offset+4))
function crc32(bytes,start,end){
  let crc=0xffffffff
  for(let i=start;i<end;i++){
    crc^=bytes[i]
    for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
  }
  return (crc^0xffffffff)>>>0
}
function join(parts){
  const length=parts.reduce((total,part)=>total+part.length,0)
  const output=new Uint8Array(length)
  let offset=0
  for(const part of parts){output.set(part,offset);offset+=part.length}
  return output
}
function jpeg(bytes){
  if(bytes.length<12||bytes[0]!==0xff||bytes[1]!==0xd8||bytes[2]!==0xff)reject(415,'O arquivo não é um JPEG válido.')
  const parts=[bytes.subarray(0,2)]
  let offset=2,hasScan=false,hasEnd=false,hasDimensions=false
  while(offset<bytes.length){
    const start=offset
    if(bytes[offset++]!==0xff)reject(415,'Estrutura JPEG inválida.')
    while(offset<bytes.length&&bytes[offset]===0xff)offset++
    if(offset>=bytes.length)break
    const marker=bytes[offset++]
    if(marker===0xd9){parts.push(bytes.subarray(start,offset));hasEnd=true;break}
    if(marker===0xda){
      if(offset+2>bytes.length)reject(415,'Estrutura JPEG inválida.')
      const size=(bytes[offset]<<8)|bytes[offset+1]
      if(size<2||offset+size>bytes.length)reject(415,'Estrutura JPEG inválida.')
      parts.push(bytes.subarray(start))
      hasScan=true
      hasEnd=bytes.at(-2)===0xff&&bytes.at(-1)===0xd9
      break
    }
    if(marker===0x01||(marker>=0xd0&&marker<=0xd7)){parts.push(bytes.subarray(start,offset));continue}
    if(offset+2>bytes.length)reject(415,'Estrutura JPEG inválida.')
    const size=(bytes[offset]<<8)|bytes[offset+1]
    if(size<2||offset+size>bytes.length)reject(415,'Estrutura JPEG inválida.')
    const end=offset+size
    if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
      if(size<7)reject(415,'Dimensões JPEG inválidas.')
      const height=(bytes[offset+3]<<8)|bytes[offset+4],width=(bytes[offset+5]<<8)|bytes[offset+6]
      if(!width||!height||width*height>40000000)reject(413,'Imagem com resolução muito alta.')
      hasDimensions=true
    }
    if(![0xe1,0xed,0xfe].includes(marker))parts.push(bytes.subarray(start,end))
    offset=end
  }
  if(!hasScan||!hasEnd||!hasDimensions)reject(415,'JPEG incompleto ou corrompido.')
  return {bytes:join(parts),contentType:'image/jpeg',extension:'jpg'}
}
function png(bytes){
  if(bytes.length<45||pngSignature.some((value,index)=>bytes[index]!==value))reject(415,'O arquivo não é um PNG válido.')
  const parts=[bytes.subarray(0,8)]
  let offset=8,hasHeader=false,hasData=false,hasEnd=false
  while(offset+12<=bytes.length){
    const start=offset,length=read32(bytes,offset),name=tag(bytes,offset+4)
    const end=offset+12+length
    if(length>8*1024*1024||end>bytes.length)reject(415,'Estrutura PNG inválida.')
    if(crc32(bytes,offset+4,end-4)!==read32(bytes,end-4))reject(415,'A verificação do PNG falhou.')
    if(name==='IHDR'){
      if(hasHeader||length!==13)reject(415,'Cabeçalho PNG inválido.')
      const width=read32(bytes,offset+8),height=read32(bytes,offset+12)
      if(!width||!height||width*height>40000000)reject(413,'Imagem com resolução muito alta.')
      hasHeader=true
    }
    if(name==='IDAT')hasData=true
    if(name==='IEND'){
      if(length!==0||end!==bytes.length)reject(415,'Final do PNG inválido.')
      hasEnd=true
    }
    if(!['eXIf','tEXt','zTXt','iTXt','tIME','iCCP'].includes(name))parts.push(bytes.subarray(start,end))
    offset=end
    if(hasEnd)break
  }
  if(offset!==bytes.length||!hasHeader||!hasData||!hasEnd)reject(415,'PNG incompleto ou corrompido.')
  return {bytes:join(parts),contentType:'image/png',extension:'png'}
}
function webp(bytes){
  if(bytes.length<30||tag(bytes,0)!=='RIFF'||tag(bytes,8)!=='WEBP'||read32le(bytes,4)!==bytes.length-8)reject(415,'O arquivo não é um WebP válido.')
  const parts=[bytes.subarray(0,12)]
  let offset=12,hasImage=false
  while(offset+8<=bytes.length){
    const start=offset,name=tag(bytes,offset),length=read32le(bytes,offset+4),end=offset+8+length,padded=end+(length%2)
    if(padded>bytes.length)reject(415,'Estrutura WebP inválida.')
    if(name==='ANMF'||name==='ANIM')reject(415,'Envie uma imagem estática.')
    if(name==='VP8 '){
      const p=start+8
      if(length<10||bytes[p+3]!==0x9d||bytes[p+4]!==0x01||bytes[p+5]!==0x2a)reject(415,'Quadro WebP inválido.')
      const width=(bytes[p+6]|bytes[p+7]<<8)&0x3fff,height=(bytes[p+8]|bytes[p+9]<<8)&0x3fff
      if(!width||!height||width*height>40000000)reject(413,'Imagem com resolução muito alta.')
      hasImage=true
    }
    if(name==='VP8L'){
      const p=start+8
      if(length<5||bytes[p]!==0x2f)reject(415,'Quadro WebP inválido.')
      const bits=read32le(bytes,p+1),width=(bits&0x3fff)+1,height=((bits>>>14)&0x3fff)+1
      if(bits>>>29||width*height>40000000)reject(413,'Imagem com resolução inválida.')
      hasImage=true
    }
    if(name==='VP8X'){
      if(length!==10)reject(415,'Cabeçalho WebP inválido.')
      const width=1+bytes[start+8+4]+(bytes[start+8+5]<<8)+(bytes[start+8+6]<<16)
      const height=1+bytes[start+8+7]+(bytes[start+8+8]<<8)+(bytes[start+8+9]<<16)
      if(width*height>40000000)reject(413,'Imagem com resolução muito alta.')
      const header=bytes.slice(start,padded)
      header[8]&=~0x2c
      parts.push(header)
    }else if(!['EXIF','XMP ','ICCP'].includes(name))parts.push(bytes.subarray(start,padded))
    offset=padded
  }
  if(offset!==bytes.length||!hasImage)reject(415,'WebP incompleto ou corrompido.')
  const body=join(parts)
  body.set(write32le(body.length-8),4)
  return {bytes:body,contentType:'image/webp',extension:'webp'}
}
export function sanitizeServiceImage(input){
  const bytes=input instanceof Uint8Array?input:new Uint8Array(input)
  if(bytes.length<12)reject(415,'Imagem inválida ou incompleta.')
  if(pngSignature.every((value,index)=>bytes[index]===value))return png(bytes)
  if(bytes[0]===0xff&&bytes[1]===0xd8)return jpeg(bytes)
  if(tag(bytes,0)==='RIFF'&&tag(bytes,8)==='WEBP')return webp(bytes)
  reject(415,'Formato inválido. Envie JPEG, PNG ou WebP.')
}
export const SERVICE_IMAGE_LIMIT=8*1024*1024
export const SERVICE_IMAGE_COUNT=6
export const SERVICE_IMAGE_QUOTA=30*1024*1024
export async function processImage(input,env){
  const checked=sanitizeServiceImage(input)
  if(!env.encodeImage&&!env.IMAGES){
    if(env.KYZE_ENVIRONMENT==='production'||env.KYZE_ENVIRONMENT==='staging')reject(503,'Processador de imagens indisponível.')
    return checked
  }
  let output
  try{
    if(env.encodeImage)output=await env.encodeImage(input)
    else{
      const result=await env.IMAGES.input(new Response(input).body).transform({width:2400,height:2400,fit:'scale-down'}).output({format:'image/webp',quality:87})
      output=new Uint8Array(await result.response().arrayBuffer())
    }
  }catch{reject(415,'Não foi possível decodificar a imagem.')}
  if(output.length>SERVICE_IMAGE_LIMIT)reject(413,'Imagem muito grande.')
  return sanitizeServiceImage(output)
}
