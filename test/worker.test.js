import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import worker, {Marketplace} from '../src/worker.js'
import {createHash,randomBytes} from 'node:crypto'
import {permissionList,staffDigest} from '../src/team.js'

test('o Worker encaminha as APIs para a mesma loja persistente e os arquivos para ASSETS', async t => {
  const db = new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const storage = {
    sql:{exec(query, ...args) {
      if (query.trimStart().startsWith('CREATE')) return db.exec(query)
      const rows = db.prepare(query).all(...args)
      return {toArray:()=>rows, one:()=>rows[0]}
    }},
    transactionSync(work) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const result = work()
        db.exec('COMMIT')
        return result
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    }
  }
  const origin = 'https://kyze.example'
  const env = {
    MARKETPLACE:{
      idFromName:name=>name,
      get(id){ assert.equal(id,'kyze'); return new Marketplace({storage}, env) }
    },
    ASSETS:{fetch:()=>new Response('arquivo público')}
  }
  const call = (path, init)=>worker.fetch(new Request(origin + path, init), env)
  assert.equal(await (await call('/')).text(), 'arquivo público')
  assert.deepEqual(await (await call('/api/me')).json(), {user:null})
  const empty = await (await call('/api/catalog')).json()
  assert.deepEqual(empty.services, [])
  assert.ok(empty.categories.includes('Design gráfico'))
  assert.equal((await call('/api/panel')).status, 401)

  const signup = await call('/api/auth/register', {
    method:'POST', headers:{'Content-Type':'application/json', Origin:origin},
    body:JSON.stringify({signature:(await (await call('/api/access-options')).json()).docs.map(d=>d.id+'-'+d.digest).join(','),name:'Design Studio', email:'studio@example.test', password:'uma senha de teste'})
  })
  assert.equal(signup.status, 200)
  const cookie = signup.headers.get('set-cookie')
  assert.match(cookie, /; Secure/)
  const session = await (await call('/api/me', {headers:{cookie:cookie.split(';')[0]}})).json()
  assert.equal(session.user.name, 'Design Studio')

  db.exec(`INSERT INTO professionals(user_id,bio,status) VALUES(1,'Design','approved');
    INSERT INTO services(user_id,title,description,category,price,days,status)
    VALUES(1,'Marca publicada','Design','Design gráfico',10000,5,'published'),
          (1,'Marca em revisão','Design','Design gráfico',10000,5,'draft');`)
  const catalog = await (await call('/api/catalog?q=marca')).json()
  assert.deepEqual(catalog.services.map(s=>s.title), ['Marca publicada'])
})
test('painéis de equipe aplicam RBAC, vínculo de conta, convites e exclusividade ao assumir chamados', async t => {
  const db = new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const storage = {
    sql:{exec(query, ...args) {
      if (query.trimStart().startsWith('CREATE')) return db.exec(query)
      const rows = db.prepare(query).all(...args)
      return {toArray:()=>rows, one:()=>rows[0]}
    }},
    transactionSync(work) {
      db.exec('BEGIN IMMEDIATE')
      try { const result=work();db.exec('COMMIT');return result }
      catch(error) { db.exec('ROLLBACK');throw error }
    }
  }
  const origin='https://kyze.example'
  const env={MARKETPLACE:{idFromName:name=>name,get(){return new Marketplace({storage},env)}}}
  const call=(path,init={})=>worker.fetch(new Request(origin+path,init),env)
  async function account(name,email){
    const response=await call('/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify({signature:(await (await call('/api/access-options')).json()).docs.map(d=>d.id+'-'+d.digest).join(','),name,email,password:'senha bem forte de teste'})})
    assert.equal(response.status,200)
    const raw=response.headers.get('set-cookie').match(/kyze=([a-f0-9]{64})/)[1]
    const id=db.prepare('SELECT id FROM users WHERE email=?').get(email).id
    const authToken=createHash('sha256').update(raw).digest('hex')
    return {id,raw,authToken,cookie:'kyze='+raw}
  }
  function addStaff(member,role){
    const permissions=JSON.stringify(permissionList(role))
    db.prepare("INSERT INTO staff_members(user_id,role,permissions,state) VALUES(?,?,?,'active')").run(member.id,role,permissions)
    const token=randomBytes(32).toString('hex')
    db.prepare('INSERT INTO team_sessions(token_hash,user_id,auth_token,expires) VALUES(?,?,?,?)').run(staffDigest(token),member.id,member.authToken,Date.now()+900000)
    return {...member,cookie:member.cookie+'; kyze_staff='+token}
  }
  function post(path,body,member){
    return call(path,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,Cookie:member.cookie},body:JSON.stringify(body)})
  }

  function concurrentStaff(index){
    const id=db.prepare('INSERT INTO users(name,email,password) VALUES(?,?,?) RETURNING id').get('Atendente concorrente '+index,'race-'+index+'@example.test','test-only-password').id
    const raw=randomBytes(32).toString('hex')
    const userToken=createHash('sha256').update(raw).digest('hex')
    const teamRaw=randomBytes(32).toString('hex')
    db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(userToken,id,Date.now()+3600000)
    db.prepare("INSERT INTO staff_members(user_id,role,permissions,state) VALUES(?,'moderator',?,'active')").run(id,JSON.stringify(permissionList('moderator')))
    db.prepare('INSERT INTO team_sessions(token_hash,user_id,auth_token,expires) VALUES(?,?,?,?)').run(staffDigest(teamRaw),id,userToken,Date.now()+900000)
    return {id,cookie:'kyze='+raw+'; kyze_staff='+teamRaw}
  }  const moderatorAccount=await account('Moderadora Kyze','mod@example.test')
  const adminAccount=await account('Admin Kyze','admin@example.test')
  const invitedAccount=await account('Nova profissional','invite@example.test')
  const moderator=addStaff(moderatorAccount,'moderator')
  const admin=addStaff(adminAccount,'admin')
  const restricted=addStaff(await account('Acesso restrito','restricted@example.test'),'moderator')
  db.prepare('UPDATE staff_members SET permissions=? WHERE user_id=?').run(JSON.stringify(['team.access','moderation.queue','moderation.tickets.read']),restricted.id)

  const access=await (await call('/api/team/access',{headers:{Cookie:moderator.cookie}})).json()
  assert.equal(access.staff.authenticated,true)
  assert.equal(access.staff.userId,moderator.id)
  const moderatorOverview=await (await call('/api/team/overview',{headers:{Cookie:moderator.cookie}})).json()
  assert.equal(moderatorOverview.counts,null)
  assert.equal((await call('/api/team/categories',{headers:{Cookie:moderator.cookie}})).status,403)

  const unrelated=await (await call('/api/team/access',{headers:{Cookie:'kyze='+invitedAccount.raw+'; kyze_staff='+moderator.cookie.split('kyze_staff=')[1]}})).json()
  assert.equal(unrelated.staff,null)
  assert.equal((await post('/api/team/categories',{action:'add',name:'Nova categoria'},moderator)).status,403)

  const members=await call('/api/team/members',{headers:{Cookie:admin.cookie}})
  assert.equal(members.status,200)
  assert.equal((await members.json()).members.length,3)
  const categoryList=await call('/api/team/categories',{headers:{Cookie:admin.cookie}})
  assert.equal(categoryList.status,200)
  assert.ok((await categoryList.json()).categories[0].position>=0)
  assert.equal((await post('/api/team/categories',{action:'add',name:'Nova categoria'},admin)).status,200)
  assert.ok((await (await call('/api/categories')).json()).categories.includes('Nova categoria'))
  assert.equal((await post('/api/team/categories',{action:'disable',name:'Nova categoria'},admin)).status,200)
  assert.ok(!(await (await call('/api/categories')).json()).categories.includes('Nova categoria'))

  db.prepare("INSERT INTO professionals(user_id,bio,status) VALUES(?,?,'approved')").run(invitedAccount.id,'Profissional de serviços digitais aprovado.')
  db.prepare('INSERT INTO kyc_refs(professional,reference) VALUES(?,?)').run(invitedAccount.id,'kyze-test-verification')
  assert.equal((await post('/api/services',{title:'Consultoria de identidade',description:'Revisão de marca e posicionamento para pequenos negócios.',category:'Design gráfico',price:12000,days:5},invitedAccount)).status,200)
  const serviceId=db.prepare('SELECT id FROM services WHERE user_id=?').get(invitedAccount.id).id
  const submit=()=>post('/api/submit-service',{id:serviceId},invitedAccount)
  assert.equal((await post('/api/submit-service',{id:[serviceId]},invitedAccount)).status,400)
  db.prepare("UPDATE professionals SET status='suspended' WHERE user_id=?").run(invitedAccount.id)
  assert.equal((await submit()).status,403)
  db.prepare("UPDATE professionals SET status='approved' WHERE user_id=?").run(invitedAccount.id)
  const category=active=>db.prepare("UPDATE category_catalog SET active=? WHERE name='Design gráfico'").run(active)
  category(0)
  assert.equal((await submit()).status,409)
  category(1)
  assert.deepEqual((await Promise.all([submit(),submit()])).map(r=>r.status).sort(),[200,409])
  category(0)
  assert.equal((await post('/api/team/services/decision',{serviceId,decision:'publish',reason:'Conferência da categoria.'},admin)).status,409)
  category(1)
  let professionalPanel=await (await call('/api/panel?view=profissional',{headers:{Cookie:invitedAccount.cookie}})).json()
  assert.equal(professionalPanel.services[0].reviewState,'pending')
  assert.ok(professionalPanel.services[0].submitted)
  assert.equal((await post('/api/team/services/decision',{serviceId,decision:'return',reason:'Inclua o escopo e o prazo de entrega no anúncio.'},admin)).status,200)
  professionalPanel=await (await call('/api/panel?view=profissional',{headers:{Cookie:invitedAccount.cookie}})).json()
  assert.equal(professionalPanel.services[0].reviewState,'rejected')
  assert.match(professionalPanel.services[0].reviewNote,/escopo e o prazo/)
  assert.equal((await post('/api/submit-service',{id:serviceId},invitedAccount)).status,200)
  assert.equal((await (await call('/api/panel?view=profissional',{headers:{Cookie:invitedAccount.cookie}})).json()).services[0].reviewState,'pending')
  assert.equal((await post('/api/team/services/decision',{serviceId,decision:'publish',reason:'Anúncio aprovado pela equipe.'},admin)).status,200)
  professionalPanel=await (await call('/api/panel?view=profissional',{headers:{Cookie:invitedAccount.cookie}})).json()
  assert.equal(professionalPanel.services[0].reviewState,'published')
  assert.equal(professionalPanel.services[0].status,'published')

  const crossOrigin=await call('/api/team/categories',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://attacker.example',Cookie:admin.cookie},body:JSON.stringify({action:'add',name:'Ataque'})})
  assert.equal(crossOrigin.status,403)
  const noOrigin=await call('/api/team/categories',{method:'POST',headers:{'Content-Type':'application/json',Cookie:admin.cookie},body:JSON.stringify({action:'add',name:'Ataque'})})
  assert.equal(noOrigin.status,403)

  db.prepare("INSERT INTO tickets(user_id,subject) VALUES(?,'Ajuda da conta')").run(invitedAccount.id)
  const firstClaim=await post('/api/team/tickets/claim',{ticketId:1},moderator)
  const secondClaim=await post('/api/team/tickets/claim',{ticketId:1},admin)
  assert.equal(firstClaim.status,200)
  assert.equal(secondClaim.status,409)
  const secondClaimBody=await secondClaim.json()
  assert.match(secondClaimBody.error,/Moderadora Kyze/)
  assert.ok(secondClaimBody.claimedAt)
  const firstClaimBody=await firstClaim.json()
  assert.equal(firstClaimBody.assignedTo.id,moderator.id)
  assert.equal((await post('/api/team/tickets/claim',{ticketId:1},moderator)).status,200)
  assert.equal((await post('/api/team/tickets/claim',{ticketId:999},moderator)).status,404)
  assert.equal((await post('/api/team/tickets/claim',{ticketId:1},restricted)).status,403)
  assert.equal(db.prepare('SELECT operator FROM ticket_claims WHERE ticket=1').get().operator,String(moderator.id))
  assert.equal((await call('/api/team/ticket?id=1',{headers:{Cookie:moderator.cookie}})).status,200)
  assert.equal((await post('/api/team/tickets/reply',{ticketId:1,body:'Estamos verificando sua solicitação.'},admin)).status,403)
  assert.equal((await post('/api/team/tickets/reply',{ticketId:1,body:'Estamos verificando sua solicitação.'},moderator)).status,200)
  assert.equal(db.prepare('SELECT status FROM tickets WHERE id=1').get().status,'Aguardando cliente')
  assert.equal((await post('/api/team/tickets/note',{ticketId:1,body:'Nota interna de validação'},moderator)).status,200)
  const ticketDetail=await (await call('/api/team/ticket?id=1',{headers:{Cookie:moderator.cookie}})).json()
  assert.equal(ticketDetail.customer.email,'invite@example.test')
  assert.equal(ticketDetail.notes[0].body,'Nota interna de validação')
  assert.equal((await call('/api/team/ticket?id=1',{headers:{Cookie:restricted.cookie}})).status,404)
  assert.equal((await call('/api/team/ticket?id=1',{headers:{Cookie:admin.cookie}})).status,200)
  const customerPanel=await (await call('/api/panel?view=atendimento',{headers:{Cookie:invitedAccount.cookie}})).json()
  assert.equal(customerPanel.replies.length,1)
  assert.ok(!JSON.stringify(customerPanel).includes('Nota interna de validação'))
  assert.ok(customerPanel.replies[0].staff)
  assert.equal((await post('/api/team/tickets/release',{ticketId:1,reason:'Devolvido para nova distribuição'},moderator)).status,200)
  assert.equal(db.prepare('SELECT status FROM tickets WHERE id=1').get().status,'Aberto')
  assert.equal((await post('/api/team/tickets/claim',{ticketId:1},moderator)).status,200)
  assert.equal((await post('/api/team/tickets/transfer',{ticketId:1,targetUserId:admin.id,reason:'Redirecionado para a equipe administrativa'},moderator)).status,200)
  assert.equal((await call('/api/team/ticket?id=1',{headers:{Cookie:moderator.cookie}})).status,404)
  assert.equal((await post('/api/team/tickets/reply',{ticketId:1,body:'Continuidade pelo administrador.'},admin)).status,200)
  assert.equal((await post('/api/team/tickets/resolve',{ticketId:1,reason:'Solução aplicada e confirmada'},admin)).status,200)
  assert.equal(db.prepare('SELECT status FROM tickets WHERE id=1').get().status,'Resolvido')
  assert.equal((await post('/api/team/tickets/close',{ticketId:1,reason:'Atendimento finalizado'},admin)).status,409)

  db.prepare("INSERT INTO tickets(user_id,subject) VALUES(?,'Disputa simultânea')").run(invitedAccount.id)
  const contenders=[moderator,admin,...Array.from({length:23},(_,index)=>concurrentStaff(index+1))]
  const raced=await Promise.all(contenders.map(member=>post('/api/team/tickets/claim',{ticketId:2},member)))
  const raceStatuses=raced.map(response=>response.status).sort()
  assert.equal(raceStatuses.filter(status=>status===200).length,1)
  assert.equal(raceStatuses.filter(status=>status===409).length,24)
  const raceBodies=await Promise.all(raced.map(response=>response.json()))
  assert.ok(raceBodies.filter(body=>body.error).every(body=>/assumido por/.test(body.error)&&body.assignedTo?.name&&body.claimedAt))
  assert.equal(db.prepare('SELECT count(*) AS n FROM ticket_claims WHERE ticket=2').get().n,1)
  db.prepare('UPDATE ticket_claims SET last_activity=? WHERE ticket=2').run(Date.now()-25*60*60*1000)
  const scheduled=[]
  worker.scheduled({scheduledTime:Date.now()},env,{waitUntil:promise=>scheduled.push(promise)})
  await Promise.all(scheduled)
  assert.equal(db.prepare('SELECT count(*) AS n FROM ticket_claims WHERE ticket=2').get().n,0)
  assert.equal(db.prepare('SELECT status FROM tickets WHERE id=2').get().status,'Aberto')
  assert.equal(db.prepare("SELECT count(*) AS n FROM ticket_events WHERE ticket=2 AND action='ticket.auto_release'").get().n,1)
  db.prepare("INSERT INTO tickets(user_id,subject) VALUES(?,'Acesso administrativo')").run(invitedAccount.id)
  assert.equal((await post('/api/team/tickets/claim',{ticketId:3},admin)).status,200)
  assert.equal((await call('/api/team/ticket?id=3',{headers:{Cookie:moderator.cookie}})).status,404)
  assert.equal((await post('/api/team/tickets/claim',{ticketId:'1e0'},moderator)).status,400)
  const inviteResponse=await post('/api/team/invite',{userId:invitedAccount.id,role:'moderator',reason:'Apoio na fila de atendimento'},admin)
  assert.equal(inviteResponse.status,200)
  const invitation=await inviteResponse.json()
  const inviteToken=new URL(invitation.inviteUrl).hash.split('convite=')[1]
  assert.match(inviteToken,/^[a-f0-9]{64}$/)
  const options=await post('/api/team/enroll/options',{inviteToken},invitedAccount)
  assert.equal(options.status,200)
  const challenge=await options.json()
  assert.ok(challenge.challenge)
  assert.equal(challenge.authenticatorSelection.authenticatorAttachment,'platform')
  assert.equal((await post('/api/team/enroll/options',{inviteToken},admin)).status,403)
  assert.equal((await post('/api/team/revoke',{userId:moderator.id,reason:'Acesso encerrado pelo Owner'},admin)).status,200)
  const revoked=await (await call('/api/team/access',{headers:{Cookie:moderator.cookie}})).json()
  assert.equal(revoked.staff,null)
  assert.equal((await call('/api/team/overview',{headers:{Cookie:moderator.cookie}})).status,403)
  assert.equal(db.prepare('SELECT count(*) AS n FROM team_sessions WHERE user_id=?').get(moderator.id).n,0)
  assert.throws(()=>db.exec("UPDATE team_audit SET reason='alterada'"),/immutable/)
})
