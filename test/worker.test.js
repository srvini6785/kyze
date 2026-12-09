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
    body:JSON.stringify({name:'Design Studio', email:'studio@example.test', password:'uma senha de teste'})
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
    const response=await call('/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify({name,email,password:'senha bem forte de teste'})})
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

  const moderatorAccount=await account('Moderadora Kyze','mod@example.test')
  const adminAccount=await account('Admin Kyze','admin@example.test')
  const invitedAccount=await account('Nova profissional','invite@example.test')
  const moderator=addStaff(moderatorAccount,'moderator')
  const admin=addStaff(adminAccount,'admin')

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
  assert.equal((await members.json()).members.length,2)
  const categoryList=await call('/api/team/categories',{headers:{Cookie:admin.cookie}})
  assert.equal(categoryList.status,200)
  assert.ok((await categoryList.json()).categories[0].position>=0)
  assert.equal((await post('/api/team/categories',{action:'add',name:'Nova categoria'},admin)).status,200)
  assert.ok((await (await call('/api/categories')).json()).categories.includes('Nova categoria'))
  assert.equal((await post('/api/team/categories',{action:'disable',name:'Nova categoria'},admin)).status,200)
  assert.ok(!(await (await call('/api/categories')).json()).categories.includes('Nova categoria'))
  const crossOrigin=await call('/api/team/categories',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://attacker.example',Cookie:admin.cookie},body:JSON.stringify({action:'add',name:'Ataque'})})
  assert.equal(crossOrigin.status,403)
  const noOrigin=await call('/api/team/categories',{method:'POST',headers:{'Content-Type':'application/json',Cookie:admin.cookie},body:JSON.stringify({action:'add',name:'Ataque'})})
  assert.equal(noOrigin.status,403)

  db.prepare("INSERT INTO tickets(user_id,subject) VALUES(?,'Ajuda da conta')").run(invitedAccount.id)
  const firstClaim=await post('/api/team/tickets/claim',{ticketId:1},moderator)
  const secondClaim=await post('/api/team/tickets/claim',{ticketId:1},admin)
  assert.equal(firstClaim.status,200)
  assert.equal(secondClaim.status,409)
  assert.equal(db.prepare('SELECT operator FROM ticket_claims WHERE ticket=1').get().operator,String(moderator.id))
  assert.equal((await call('/api/team/ticket?id=1',{headers:{Cookie:moderator.cookie}})).status,200)
  assert.equal((await post('/api/team/tickets/reply',{ticketId:1,body:'Estamos verificando sua solicitação.'},admin)).status,409)
  assert.equal((await post('/api/team/tickets/reply',{ticketId:1,body:'Estamos verificando sua solicitação.'},moderator)).status,200)
  const customerPanel=await (await call('/api/panel?view=atendimento',{headers:{Cookie:invitedAccount.cookie}})).json()
  assert.equal(customerPanel.replies.length,1)
  assert.ok(customerPanel.replies[0].staff)
  assert.equal((await post('/api/team/tickets/close',{ticketId:1,reason:'Atendimento finalizado'},moderator)).status,200)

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
