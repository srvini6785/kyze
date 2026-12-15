import {once} from 'node:events'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

// Cada execução usa um banco novo e não herda credenciais de provedores.
export default async function setup(config){
  const base=new URL(config.projects[0].use.baseURL)
  if(base.hostname!=='127.0.0.1')throw Error('Os testes isolados exigem loopback.')
  const dir=await mkdtemp(join(tmpdir(),'kyze-e2e-'))
  Object.assign(process.env,{NODE_ENV:'test',PUBLIC_ORIGIN:base.origin,KYZE_ENVIRONMENT:'test',STRIPE_MODE:'test',STRIPE_SECRET_KEY:'',STRIPE_WEBHOOK_SECRET:'',GOOGLE_CLIENT_SECRET:'',APPLE_CLIENT_SECRET:'',KYZE_INITIAL_RELEASE_SHA256:'',KYZE_LEGAL_APPROVAL:'',KYZE_OWNER_BOOTSTRAP_TOKEN:'',OWNER_RESET_GRANT:''})
  const {app}=await import('../src/server.js')
  process.env.KYZE_E2E_DATABASE=join(dir,'app.sqlite')
  const server=app(process.env.KYZE_E2E_DATABASE)
  server.listen(Number(base.port),base.hostname)
  await once(server,'listening')
  return async()=>{
    const closed=once(server,'close')
    server.close()
    server.closeAllConnections()
    await closed
    await rm(dir,{recursive:true,force:true,maxRetries:3})
  }
}
