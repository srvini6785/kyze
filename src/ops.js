import {openStore} from './store.js'
import {transaction} from './requests.js'
import {randomBytes,createHash} from 'node:crypto'

const [action,idText,...args]=process.argv.slice(2)
const commands=[
  'fila',
  'acesso OPERADOR',
  'retomar-pedido ID MOTIVO',
  'aprovar-perfil ID REFERENCIA_KYC',
  'vincular-carteira ID WALLET_ID_ASAAS',
  'suspender-perfil ID MOTIVO',
  'publicar ID MOTIVO',
  'devolver ID MOTIVO',
  'retirar ID MOTIVO',
  'assumir-chamado ID OPERADOR',
  'ler-chamado ID OPERADOR',
  'responder ID OPERADOR MENSAGEM',
  'encerrar ID OPERADOR MOTIVO'
]
if(!action){console.log(commands.join('\n'));process.exit(0)}
const db=openStore(process.env.DATABASE_FILE||'data/kyze.sqlite')
try {
  if(action==='acesso'){
    if(!/^[a-zA-Z0-9._-]{2,64}$/.test(idText||''))throw Error('Informe o identificador do operador.')
    const code=randomBytes(32).toString('hex')
    db.prepare('DELETE FROM console_tokens WHERE expires<=?').run(Date.now())
    db.prepare("INSERT INTO console_tokens VALUES(?,?,?,'login')").run(createHash('sha256').update(code).digest('hex'),idText,Date.now()+300000)
    console.log('Código individual de uso único, válido por cinco minutos:\n'+code)
  } else if(action==='fila'){
    console.log('Profissionais aguardando análise')
    console.table(db.prepare("SELECT p.user_id AS id,u.name,p.bio FROM professionals p JOIN users u ON u.id=p.user_id WHERE p.status='pending'").all())
    console.log('Anúncios enviados')
    console.table(db.prepare('SELECT s.id,s.title,s.description,s.category,s.price AS centavos,s.days,p.status AS perfil FROM service_reviews v JOIN services s ON s.id=v.service_id JOIN professionals p ON p.user_id=s.user_id').all())
    console.log('Chamados abertos')
    console.table(db.prepare("SELECT t.id,t.subject,c.operator FROM tickets t LEFT JOIN ticket_claims c ON c.ticket=t.id WHERE t.status<>'Encerrado'").all())
    console.log('Pedidos em mediação')
    console.table(db.prepare("SELECT r.id,r.title,r.payment,e.note FROM requests r LEFT JOIN request_events e ON e.id=(SELECT MAX(id) FROM request_events WHERE request=r.id) WHERE r.status='disputed'").all())
    console.log('Pedidos concluídos com prazo de proteção cumprido · conferir garantia no Asaas')
    console.table(db.prepare("SELECT r.id,a.payment_id,MAX(e.created) AS conclusao FROM requests r JOIN checkout_attempts a ON a.request=r.id JOIN request_events e ON e.request=r.id AND e.status='completed' WHERE r.status='completed' AND r.payment='paid' AND a.payment_id IS NOT NULL GROUP BY r.id,a.payment_id HAVING datetime(MAX(e.created),'+7 days')<=CURRENT_TIMESTAMP").all())
  } else {
    const id=Number(idText),reason=args.join(' ').trim()
    if(!Number.isSafeInteger(id)||id<1||reason.length<2||reason.length>4000)throw Error('Informe ID e detalhe. Execute sem argumentos para ver os comandos.')
    transaction(db,()=>{
      const requireChange=result=>{if(!result.changes)throw Error('Registro indisponível para esta operação.')}
      if(action==='aprovar-perfil'){
        requireChange(db.prepare("UPDATE professionals SET status='approved' WHERE user_id=? AND status='pending'").run(id))
        db.prepare('INSERT OR REPLACE INTO kyc_refs VALUES(?,?)').run(id,reason)
      } else if(action==='vincular-carteira'){
        if(!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(reason))throw Error('walletId inválido.')
        requireChange(db.prepare("INSERT INTO seller_wallets SELECT user_id,? FROM professionals WHERE user_id=? AND status='approved' ON CONFLICT(seller) DO NOTHING").run(reason,id))
      } else if(action==='retomar-pedido'){
        requireChange(db.prepare("UPDATE requests SET status='in_progress' WHERE id=? AND status='disputed' AND payment='paid' AND NOT EXISTS(SELECT 1 FROM request_events e WHERE e.request=requests.id AND e.note LIKE 'Asaas · %' AND e.status='disputed')").run(id))
        db.prepare("INSERT INTO request_events(request,status,note) VALUES(?,'in_progress',?)").run(id,reason)
      } else if(action==='suspender-perfil'){
        requireChange(db.prepare("UPDATE professionals SET status='suspended' WHERE user_id=? AND status='approved'").run(id))
      } else if(action==='publicar'||action==='devolver'){
        requireChange(db.prepare('DELETE FROM service_reviews WHERE service_id=?').run(id))
        if(action==='publicar')requireChange(db.prepare("UPDATE services SET status='published' WHERE id=? AND status='draft' AND user_id IN (SELECT user_id FROM professionals WHERE status='approved')").run(id))
      } else if(action==='retirar'){
        requireChange(db.prepare("UPDATE services SET status='draft' WHERE id=? AND status='published'").run(id))
      } else if(action==='assumir-chamado'){
        requireChange(db.prepare("INSERT INTO ticket_claims SELECT id,? FROM tickets WHERE id=? AND status<>'Encerrado' ON CONFLICT(ticket) DO NOTHING").run(reason,id))
        db.prepare("UPDATE tickets SET status='Em atendimento' WHERE id=?").run(id)
      } else if(['ler-chamado','responder','encerrar'].includes(action)){
        const [operator,...words]=args
        const claim=db.prepare("SELECT 1 FROM ticket_claims c JOIN tickets t ON t.id=c.ticket WHERE c.ticket=? AND c.operator=? AND t.status<>'Encerrado'").get(id,operator)
        if(!claim)throw Error('Chamado indisponível para este operador.')
        if(action==='ler-chamado'){
          console.table(db.prepare("SELECT r.created,CASE WHEN s.reply IS NULL THEN 'Cliente' ELSE 'Equipe Kyze' END AS autor,r.body FROM replies r LEFT JOIN staff_replies s ON s.reply=r.id WHERE r.ticket_id=? ORDER BY r.id").all(id))
          return
        }
        const message=words.join(' ').trim()
        if(!message)throw Error('Informe a mensagem.')
        const reply=db.prepare('INSERT INTO replies(ticket_id,body) VALUES(?,?) RETURNING id').get(id,message)
        db.prepare('INSERT INTO staff_replies VALUES(?)').run(reply.id)
        if(action==='encerrar')db.prepare("UPDATE tickets SET status='Encerrado' WHERE id=?").run(id)
      } else throw Error('Comando desconhecido.')
      db.prepare('INSERT INTO operations(action,target,reason) VALUES(?,?,?)').run(action,id,(process.env.KYZE_OPERATOR||'console SSH')+' · '+reason)
    })
    console.log('Operação registrada.')
  }
} catch(error){console.error(error.message);process.exitCode=1}
finally{db.close()}
