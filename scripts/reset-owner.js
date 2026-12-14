import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {existsSync} from 'node:fs'
import {openStore} from '../src/store.js'
import {passwordHash,resetOwner} from '../src/recovery.js'

async function run(){
  const command=process.argv[2]
  const token=process.env.OWNER_RESET_TOKEN
  if(command==='grant'||command==='worker'){
    if(!/^[a-f0-9]{64}$/.test(token))throw Error('Defina OWNER_RESET_TOKEN com 32 bytes aleatórios em hexadecimal.')
    if(command==='grant'){
      console.log(createHash('sha256').update(token).digest('hex')+'.'+(Date.now()+900000))
      return
    }
  }else if(command!=='local')throw Error('Escolha local, grant ou worker.')
  if(!process.stdout.isTTY)throw Error('Use um terminal interativo, sem redirecionar a saída.')
  const password=process.env.OWNER_TEMP_PASSWORD??randomBytes(24).toString('base64url')
  const hash=await passwordHash(password)
  if(command==='local'){
    const file=process.env.DATABASE_FILE
    if(!file||!existsSync(file))throw Error('Defina DATABASE_FILE apontando para o banco existente.')
    const db=openStore(file)
    try{resetOwner(db,hash,randomUUID())}finally{db.close()}
  }else{
    const origin=process.env.PUBLIC_ORIGIN
    if(!origin?.startsWith('https://')||new URL(origin).origin!==origin)throw Error('Configure PUBLIC_ORIGIN com a origem HTTPS.')
    const response=await fetch(origin+'/api/owner-reset',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
      headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({hash})})
    if(!response.ok||!(await response.json()).ok)throw Error('Recuperação recusada. Confira o banco, o prazo e a autorização temporária.')
  }
  console.log('Senha temporária do Owner válida por 30 minutos')
  console.log(password)
}
run().catch(error=>{console.error(error.message);process.exitCode=1})
