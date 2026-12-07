import http from 'node:http'
import {randomBytes,createHash} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {openStore} from './store.js'
import {transaction} from './requests.js'

const db=openStore(process.env.DATABASE_FILE||'data/kyze.sqlite')
const digest=value=>createHash('sha256').update(value).digest('hex')
const exec=promisify(execFile)
const script=fileURLToPath(new URL('./ops.js',import.meta.url))
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const labels={'aprovar-perfil':'Aprovar perfil após KYC','vincular-carteira':'Vincular carteira Asaas','suspender-perfil':'Suspender perfil','publicar':'Publicar anúncio','devolver':'Devolver rascunho','retirar':'Retirar anúncio','assumir-chamado':'Assumir chamado','ler-chamado':'Ler chamado','responder':'Responder chamado','encerrar':'Encerrar chamado','retomar-pedido':'Retomar pedido após mediação'}
function page(body){
  return '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Equipe Kyze</title><style>body{background:#f6f6f6;color:#151515;font:16px/1.55 system-ui;max-width:1040px;margin:auto;padding:24px}header{border-bottom:2px solid;margin-bottom:22px}section{background:white;margin:14px 0;padding:22px;border:1px solid #ccc;border-radius:8px}form,label{display:grid;gap:9px}input,button,select,textarea{font:inherit;padding:9px}button{width:fit-content;background:#161616;color:white;border:0;border-radius:5px;cursor:pointer}pre{overflow:auto;max-height:60vh}h1,h2{letter-spacing:-.04em}</style><header><h1>Kyze · Equipe</h1></header>'+body+'</html>'
}
const login=()=>page('<section><h2>Acesso da equipe</h2><form method="post" action="/entrar"><label>Código individual de acesso<input required name="code" type="password" autocomplete="off" maxlength="64"></label><button>Entrar</button></form></section>')
async function dashboard(operator,result=''){
  const env={...process.env,KYZE_OPERATOR:operator}
  const queue=await exec(process.execPath,[script,'fila'],{env,timeout:12000,maxBuffer:4194304})
  return page('<p>Operador · '+escape(operator)+'</p><form method="post" action="/sair"><button>Sair</button></form>'+(result?'<section><h2>Resultado</h2><pre>'+escape(result)+'</pre></section>':'')+'<section><h2>Fila de operação</h2><pre>'+escape(queue.stdout)+'</pre><a href="/">Atualizar fila</a></section><section><h2>Tratar registro</h2><form action="/operar" method="post"><label>Operação<select name="action">'+Object.entries(labels).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></label><label>ID do registro<input required type="number" name="id" min="1"></label><label>Motivo, referência KYC, carteira ou resposta<textarea name="detail" maxlength="4000"></textarea></label><button>Executar operação</button></form></section>')
}
http.createServer(async(req,res)=>{
  const reply=(status,html)=>{res.writeHead(status,{'content-type':'text/html;charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"});res.end(html)}
  try{
    if(!['127.0.0.1:3091','localhost:3091'].includes(req.headers.host))return reply(403,'Host inválido')
    const token=digest(/(?:^|; *)kyze_ops=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||'')?.[1]||'')
    const session=db.prepare("SELECT operator FROM console_tokens WHERE hash=? AND expires>? AND type='session'").get(token,Date.now())
    if(req.method==='GET'&&req.url==='/')return reply(200,session?await dashboard(session.operator):login())
    if(req.method!=='POST'||req.headers.origin!=='http://'+req.headers.host)return reply(403,'Origem inválida')
    const chunks=[];let size=0
    for await(const chunk of req){size+=chunk.length;if(size>65000)return reply(413,'Conteúdo muito grande');chunks.push(chunk)}
    const data=new URLSearchParams(Buffer.concat(chunks).toString())
    if(req.url==='/entrar'){
      const code=digest(data.get('code')||'')
      const raw=randomBytes(32).toString('hex')
      const ok=transaction(db,()=>{
        const row=db.prepare("DELETE FROM console_tokens WHERE hash=? AND type='login' AND expires>? RETURNING operator").get(code,Date.now())
        if(!row)return false
        db.prepare("INSERT INTO console_tokens VALUES(?,?,?,'session')").run(digest(raw),row.operator,Date.now()+1800000)
        return true
      })
      if(!ok)return reply(403,login())
      res.setHeader('set-cookie','kyze_ops='+raw+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=1800')
    }else if(!session)return reply(403,login())
    else if(req.url==='/sair'){
      db.prepare('DELETE FROM console_tokens WHERE hash=?').run(token)
      res.setHeader('set-cookie','kyze_ops=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0')
    }else if(req.url==='/operar'){
      const action=data.get('action'),id=data.get('id'),detail=data.get('detail')?.trim()||''
      if(!Object.hasOwn(labels,action)||!/^\d+$/.test(id||''))return reply(400,'Operação inválida')
      const args=[script,action,id]
      if(['assumir-chamado','ler-chamado','responder','encerrar'].includes(action))args.push(session.operator)
      if(!['assumir-chamado','ler-chamado'].includes(action))args.push(detail)
      let output
      try{output=(await exec(process.execPath,args,{env:{...process.env,KYZE_OPERATOR:session.operator},timeout:12000})).stdout}
      catch(error){output=error.stderr||'Operação indisponível.'}
      return reply(200,await dashboard(session.operator,output))
    }else return reply(404,'Página indisponível')
    res.writeHead(303,{location:'/','cache-control':'no-store'});res.end()
  }catch{if(!res.headersSent)reply(500,'Falha ao processar a operação')}
}).listen(3091,'0.0.0.0')
