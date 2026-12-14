import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {installSchema} from '../src/schema.js'

test('migra chamados antigos para fila com datas e prioridade sem perder atribuições',()=>{
  const db=new DatabaseSync(':memory:')
  try{
    db.exec(
      "CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT NOT NULL,email TEXT UNIQUE NOT NULL,password TEXT NOT NULL);"+
      "CREATE TABLE tickets(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL,subject TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'Aberto');"+
      "CREATE TABLE ticket_claims(ticket INTEGER PRIMARY KEY,operator TEXT NOT NULL);"+
      "INSERT INTO users VALUES(1,'Cliente','cliente@example.test','x');"+
      "INSERT INTO tickets(id,user_id,subject,status) VALUES(1,1,'Chamado legado','Em atendimento');"+
      "INSERT INTO ticket_claims(ticket,operator) VALUES(1,'77');"
    )
    installSchema(db)
    const ticket=db.prepare('SELECT status,priority,created FROM tickets WHERE id=1').get()
    const claim=db.prepare('SELECT operator,claimed_at,last_activity FROM ticket_claims WHERE ticket=1').get()
    assert.equal(ticket.status,'Em atendimento')
    assert.equal(ticket.priority,'normal')
    assert.ok(ticket.created)
    assert.equal(claim.operator,'77')
    assert.ok(claim.claimed_at)
    assert.ok(claim.last_activity>0)
    assert.equal(db.prepare('SELECT count(*) AS n FROM schema_migrations WHERE version=1').get().n,1)
    installSchema(db)
    assert.equal(db.prepare('SELECT count(*) AS n FROM schema_migrations WHERE version=1').get().n,1)
  }finally{db.close()}
})