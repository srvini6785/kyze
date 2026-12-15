import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {app} from '../src/server.js'
import {openStore} from '../src/store.js'

test('jornada local com persistência e isolamento de contas',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'kyze-test-')),file=join(dir,'test.sqlite')
  const server=app(file)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port
  const db=openStore(file)
  t.after(async()=>{db.close();await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true})})
  const call=(path,data,cookie='',extra={})=>fetch(url+'/api/'+path,{method:data?'POST':'GET',headers:{'content-type':'application/json',cookie,...extra},body:data?JSON.stringify(data):undefined})
  for(const path of ['/','/style.css','/app.js','/theme.js','/team.js','/logo.png','/simbolo.png'])assert.equal((await fetch(url+path)).status,200)
  assert.equal((await call('panel')).status,401)
  const account={name:'Pessoa A',email:'a@example.test',password:'uma senha longa'}
  const sign=docs=>docs.map(d=>d.id+'-'+d.digest).join(',')
  assert.equal((await call('auth/register',account)).status,409)
  const registration={...account,signature:sign((await (await call('access-options')).json()).docs)}
  const register=await call('auth/register',registration)
  assert.equal(register.status,200)
  const a=register.headers.get('set-cookie').split(';')[0]
  assert.equal((await call('auth/register',account)).status,409)
  assert.equal((await call('auth/login',{...account,password:'incorreta'})).status,401)
  assert.equal((await call('auth/login',account)).status,200)
  assert.equal((await call('professional',{bio:'Minha apresentação de serviços.'},a,{origin:'https://example.test'})).status,403)
  const b=(await call('auth/register',{...registration,name:'Pessoa B',email:'b@example.test'})).headers.get('set-cookie').split(';')[0]
  const service={title:'Identidade de marca',description:'Criação da identidade visual da sua empresa.',category:'Design gráfico',price:16500,days:4}
  assert.equal((await call('services',service,a)).status,403)
  assert.equal((await call('professional',{signature:sign((await (await call('panel?view=profissional',undefined,a)).json()).docs),bio:'Minha apresentação de serviços.'},a)).status,200)
  assert.equal((await call('services',{...service,price:-1},a)).status,400)
  assert.equal((await call('services',service,a)).status,200)
  assert.equal((await call('services',{...service,id:1,days:5},a)).status,200)
  assert.equal((await (await call('catalog')).json()).services.length,0)
  // Fixture de publicação só existe no banco temporário deste teste.
  db.exec("UPDATE professionals SET status='approved'; UPDATE services SET status='published'")
  const list=await (await call('catalog?q=marca')).json()
  assert.equal(list.services[0].days,5)
  assert.equal(list.services[0].email,undefined)
  assert.equal((await call('conversations',{service:1},a)).status,400)
  const thread=(await (await call('conversations',{service:1},b)).json()).id
  assert.equal((await (await call('conversations',{service:1},b)).json()).id,thread)
  assert.equal((await call('messages',{thread,body:'Podemos conversar sobre o prazo?'},b)).status,201)
  assert.equal((await (await call('messages?thread='+thread,undefined,a)).json()).messages[0].name,'Pessoa B')
  const c=(await call('auth/register',{...registration,email:'c@example.test'})).headers.get('set-cookie').split(';')[0]
  assert.equal((await call('messages?thread='+thread,undefined,c)).status,404)
  assert.equal((await call('messages',{thread,body:'Mensagem externa'},c)).status,404)
  assert.equal((await call('favorites',{saved:true,id:1},b)).status,200)
  assert.equal((await (await call('panel',undefined,b)).json()).favorites.length,1)
  assert.equal((await call('favorites',{saved:false,id:1},b)).status,200)
  assert.equal((await call('service-action',{id:1,action:'pause'},b)).status,404)
  const pendingRequest=await call('orders',{signature:sign((await (await call('service?id=1')).json()).docs),id:1,brief:'Preciso contratar este trabalho.' ,price:16500,days:5,scope:service.description,title:'Identidade de marca'},b)
  assert.equal(pendingRequest.status,201)
  assert.equal((await call('service-action',{id:1,action:'pause'},a)).status,409)
  assert.equal((await call('order-action',{id:1,action:'cancel',note:'Cliente desistiu antes do início.'},b)).status,200)
  assert.equal((await call('service-action',{id:1,action:'pause'},a)).status,200)
  assert.equal(db.prepare('SELECT status FROM services WHERE id=1').get().status,'archived')
  assert.equal((await (await call('catalog')).json()).services.length,0)
  assert.equal((await call('service-action',{id:1,action:'republish'},a)).status,200)
  assert.equal(db.prepare('SELECT status FROM services WHERE id=1').get().status,'published')
  const duplicate=await call('service-action',{id:1,action:'duplicate'},a)
  assert.equal(duplicate.status,201)
  const duplicateBody=await duplicate.json()
  assert.equal(duplicateBody.status,'draft')
  assert.equal(db.prepare('SELECT title,status FROM services WHERE id=?').get(duplicateBody.id).status,'draft')
  assert.equal((await call('services',{...service,id:duplicateBody.id,title:'Marca Kyze duplicada'},a)).status,200)
  const disposable=await (await call('service-action',{id:1,action:'duplicate'},a)).json()
  assert.equal((await call('service-action',{id:disposable.id,action:'delete'},a)).status,200)
  assert.equal((await call('service-action',{id:1,action:'delete'},a)).status,409)
  const openedTicket=await call('tickets',{subject:'Cadastro',body:'Preciso revisar meu perfil.'},a)
  assert.equal(openedTicket.status,201)
  assert.equal((await openedTicket.json()).ticketId,1)
  assert.equal((await call('reply',{id:1,body:'Mais informações.'},b)).status,404)
  assert.equal((await call('reply',{id:1,body:'Mais informações.'},a)).status,200)
  assert.equal((await (await call('panel',undefined,b)).json()).replies.length,0)
  assert.equal((await (await call('panel',undefined,a)).json()).replies.length,2)
  assert.equal((await call('logout',{},a)).status,200)
  assert.equal((await call('panel',undefined,a)).status,401)
  const reopened=openStore(file)
  try{assert.equal(reopened.prepare('SELECT count(*) AS n FROM replies').get().n,2)}finally{reopened.close()}
})
