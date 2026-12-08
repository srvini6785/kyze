import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import worker, {Marketplace} from '../src/worker.js'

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
