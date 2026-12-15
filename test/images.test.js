import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {deflateSync} from 'node:zlib'
import worker,{Marketplace} from '../src/worker.js'

const crcTable=(()=>{const table=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;table[n]=c>>>0}return table})()
function crc32(buffer){let crc=0xffffffff;for(const byte of buffer)crc=crcTable[(crc^byte)&255]^(crc>>>8);return (crc^0xffffffff)>>>0}
function chunk(type,data){const name=Buffer.from(type),length=Buffer.alloc(4),checksum=Buffer.alloc(4);length.writeUInt32BE(data.length);checksum.writeUInt32BE(crc32(Buffer.concat([name,data])));return Buffer.concat([length,name,data,checksum])}
function png(metadata=true,width=1,height=1){const signature=Buffer.from([137,80,78,71,13,10,26,10]),header=Buffer.alloc(13);header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;const pixel=deflateSync(Buffer.from([0,40,100,220,255]));return Buffer.concat([signature,chunk('IHDR',header),...(metadata?[chunk('eXIf',Buffer.from('private-metadata'))]:[]),chunk('IDAT',pixel),chunk('IEND',Buffer.alloc(0))])}
function fixture(){
  const db=new DatabaseSync(':memory:')
  const storage={sql:{exec(query,...args){if(query.trimStart().startsWith('CREATE'))return db.exec(query);const rows=db.prepare(query).all(...args);return{toArray:()=>rows,one:()=>rows[0]}}},transactionSync(work){db.exec('BEGIN IMMEDIATE');try{const result=work();db.exec('COMMIT');return result}catch(error){db.exec('ROLLBACK');throw error}}}
  const objects=new Map(),origin='https://kyze.example'
  const media={async put(key,value,options){objects.set(key,{bytes:Buffer.from(value),options,httpEtag:'"fixture"'})},async get(key){const object=objects.get(key);return object?{body:object.bytes,httpEtag:object.httpEtag,httpMetadata:object.options.httpMetadata}:null},async delete(key){objects.delete(key)}}
  const env={MEDIA:media,MARKETPLACE:{idFromName:name=>name,get(){return new Marketplace({storage},env)}}}
  const call=(path,init)=>worker.fetch(new Request(origin+path,init),env)
  return{db,objects,origin,call,close:()=>db.close()}
}
test('imagens de serviço: valida assinatura, remove EXIF, aplica propriedade e permite ordenar/remover via R2',async t=>{
  const f=fixture();t.after(f.close)
  const signature=(await (await f.call('/api/access-options')).json()).docs.map(d=>d.id+'-'+d.digest).join(',')
  const signup=await f.call('/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json',Origin:f.origin},body:JSON.stringify({signature,name:'Artista Kyze',email:'image-owner@example.test',password:'senha robusta para imagens'})})
  assert.equal(signup.status,200)
  const cookie=signup.headers.get('set-cookie').split(';')[0]
  const owner=f.db.prepare("SELECT id FROM users WHERE email='image-owner@example.test'").get()
  f.db.prepare("INSERT INTO professionals(user_id,bio,status) VALUES(?,?,'approved')").run(owner.id,'Profissional de testes')
  const draft=await f.call('/api/services',{method:'POST',headers:{'Content-Type':'application/json',Origin:f.origin,Cookie:cookie},body:JSON.stringify({title:'Identidade visual completa',description:'Criação de identidade visual para lançamento de produto.',category:'Design gráfico',price:5000,days:5})})
  assert.equal(draft.status,200)
  const serviceId=(await draft.json()).id
  const imageData=png(true),file=new File([imageData],'logo.png',{type:'image/png'}),form=new FormData();form.set('serviceId',String(serviceId));form.set('file',file)
  const uploaded=await f.call('/api/service-images',{method:'POST',headers:{Origin:f.origin,Cookie:cookie},body:form})
  assert.equal(uploaded.status,201)
  const image=(await uploaded.json()).image
  assert.equal(f.objects.size,1)
  const record=f.db.prepare('SELECT object_key AS key,content_type AS type,size FROM service_images WHERE id=?').get(image.id)
  assert.equal(record.type,'image/png')
  assert.ok(record.size<imageData.length)
  assert.doesNotMatch(record.key,/logo\.png/)
  const spoof=new FormData();spoof.set('serviceId',String(serviceId));spoof.set('file',new File([Buffer.from('<script>alert(1)</script>')],'fake.png',{type:'image/png'}))
  assert.equal((await f.call('/api/service-images',{method:'POST',headers:{Origin:f.origin,Cookie:cookie},body:spoof})).status,415)
  const outsider=await f.call('/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json',Origin:f.origin},body:JSON.stringify({signature,name:'Visitante externo',email:'image-outsider@example.test',password:'senha robusta para imagens'})})
  assert.equal(outsider.status,200)
  const outsiderCookie=outsider.headers.get('set-cookie').split(';')[0]
  assert.equal((await f.call(image.url,{headers:{Cookie:outsiderCookie}})).status,404)
  const read=await f.call(image.url,{headers:{Cookie:cookie}})
  assert.equal(read.status,200);assert.equal(read.headers.get('content-type'),'image/png');assert.equal(read.headers.get('x-content-type-options'),'nosniff')
  const sanitized=Buffer.from(await read.arrayBuffer())
  assert.ok(!sanitized.includes(Buffer.from('private-metadata')))
  assert.equal((await f.call('/api/service-images/reorder',{method:'POST',headers:{'Content-Type':'application/json',Origin:f.origin,Cookie:cookie},body:JSON.stringify({serviceId,imageIds:[image.id]})})).status,200)
  assert.equal((await f.call('/api/service-images/delete',{method:'POST',headers:{'Content-Type':'application/json',Origin:f.origin,Cookie:cookie},body:JSON.stringify({serviceId,imageId:image.id})})).status,200)
  assert.equal(f.objects.size,0)
})
test('sanitizer rejeita PNG adulterado e dimensões abusivas',async()=>{
  const {sanitizeServiceImage}=await import('../src/images.js')
  assert.throws(()=>sanitizeServiceImage(Buffer.from('<svg onload="alert(1)">')) ,error=>error.status===415)
  const oversized=png(false,9000,9000)
  assert.throws(()=>sanitizeServiceImage(oversized),error=>error.status===413)
})
