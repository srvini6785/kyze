import {test} from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes,createHash} from 'node:crypto'
import worker,{Marketplace} from '../src/worker.js'
import {permissionList,staffDigest} from '../src/team.js'

test('25 clientes HTTP disputam o mesmo ticket e o scheduled libera claim inativo',async t=>{
  const db=new DatabaseSync(':memory:')
  const storage={sql:{exec(query,...args){if(query.trimStart().startsWith('CREATE'))return db.exec(query);const rows=db.prepare(query).all(...args);return{toArray:()=>rows,one:()=>rows[0]}}},transactionSync(work){db.exec('BEGIN IMMEDIATE');try{const result=work();db.exec('COMMIT');return result}catch(error){db.exec('ROLLBACK');throw error}}}
  let instance
  const env={MARKETPLACE:{idFromName:()=> 'test',get:()=>instance}}
  instance=new Marketplace({storage},env)
  const cookies=[]
  for(let i=0;i<25;i++){
    const id=db.prepare('INSERT INTO users(name,email,password) VALUES(?,?,?) RETURNING id').get('Atendente '+i,'http-'+i+'@example.test','unused').id
    const session=randomBytes(32).toString('hex'),auth=createHash('sha256').update(session).digest('hex'),staff=randomBytes(32).toString('hex')
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(auth,id,Date.now()+3600000)
    db.prepare("INSERT INTO staff_members(user_id,role,permissions,state) VALUES(?,'moderator',?,'active')").run(id,JSON.stringify(permissionList('moderator')))
    db.prepare('INSERT INTO team_sessions(token_hash,user_id,auth_token,expires) VALUES(?,?,?,?)').run(staffDigest(staff),id,auth,Date.now()+900000)
    cookies.push('kyze='+session+'; kyze_staff='+staff)
  }
  db.exec("INSERT INTO tickets(user_id,subject) VALUES(1,'Corrida HTTP real')")
  const server=http.createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk)
    const response=await worker.fetch(new Request('http://'+req.headers.host+req.url,{method:req.method,headers:req.headers,body:req.method==='GET'?undefined:Buffer.concat(chunks)}),env)
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()))
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));db.close()})
  const origin='http://127.0.0.1:'+server.address().port
  const responses=await Promise.all(cookies.map(cookie=>fetch(origin+'/api/team/tickets/claim',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({ticketId:1})})))
  assert.equal(responses.filter(response=>response.status===200).length,1)
  assert.equal(responses.filter(response=>response.status===409).length,24)
  const bodies=await Promise.all(responses.map(response=>response.json()))
  assert.equal(bodies.filter(body=>body.assignedTo?.name&&body.claimedAt).length,25)
  assert.equal(db.prepare('SELECT count(*) AS n FROM ticket_claims').get().n,1)
  const winner=responses.findIndex(r=>r.status===200)
  const read=index=>fetch(origin+'/api/team/ticket?id=1',{headers:{Cookie:cookies[index]}})
  const assigned=await read(winner)
  assert.equal(assigned.status,200)
  assert.equal(Number((await assigned.json()).assignedTo),winner+1)
  assert.equal((await read((winner+1)%25)).status,404)
  const retry=await fetch(origin+'/api/team/tickets/claim',{method:'POST',headers:{Origin:origin,Cookie:cookies[winner],'Content-Type':'application/json'},body:JSON.stringify({ticketId:1})})
  assert.equal((await retry.json()).idempotent,true)
  assert.equal(db.prepare("SELECT count(*) AS n FROM ticket_events WHERE action='ticket.claim'").get().n,1)
  const next=(winner+1)%25
  const target=next+1
  const grant=db.prepare('UPDATE staff_members SET permissions=? WHERE user_id=?')
  const transfer=()=>fetch(origin+'/api/team/tickets/transfer',{method:'POST',headers:{Origin:origin,Cookie:cookies[winner],'Content-Type':'application/json'},body:JSON.stringify({ticketId:1,targetUserId:target,reason:'Troca de turno'})})
  for(const missing of ['team.access','moderation.queue','moderation.tickets.read','moderation.tickets.reply']){
    grant.run(JSON.stringify(permissionList('moderator').filter(p=>p!==missing)),target)
    const list=await (await fetch(origin+'/api/team/operators',{headers:{Cookie:cookies[winner]}})).json()
    assert.equal(list.operators.some(o=>o.id===target),false)
    assert.equal((await transfer()).status,404)
    assert.equal((await read(winner)).status,200)
  }
  grant.run(JSON.stringify(permissionList('moderator')),target)
  assert.equal((await transfer()).status,200)
  assert.equal((await read(next)).status,200)
  assert.equal((await read(winner)).status,404)
  assert.equal(db.prepare("SELECT count(*) AS n FROM team_audit WHERE action='ticket.transfer'").get().n,1)
  db.prepare('UPDATE ticket_claims SET last_activity=?').run(Date.now()-25*3600000)
  const jobs=[];await worker.scheduled({scheduledTime:Date.now()},env,{waitUntil:job=>jobs.push(job)});await Promise.all(jobs)
  assert.equal(db.prepare('SELECT count(*) AS n FROM ticket_claims').get().n,0)
  assert.equal(db.prepare('SELECT status FROM tickets WHERE id=1').get().status,'Aberto')
  assert.equal(db.prepare("SELECT count(*) AS n FROM ticket_events WHERE action='ticket.auto_release'").get().n,1)
})