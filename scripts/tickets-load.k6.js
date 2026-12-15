import http from 'k6/http'
import {check,sleep,fail} from 'k6'
import {Trend} from 'k6/metrics'
import crypto from 'k6/crypto'

const base='https://kyze-staging.mcviniciussto.workers.dev'
if (__ENV.KYZE_STAGING_URL!==base) throw Error('Informe a origem exata de kyze-staging.')
const timings=Object.fromEntries(['register','profile','ticket','service','catalog','panel'].map(flow=>[flow,new Trend('kyze_'+flow,true)]))
export const options={
  scenarios:{marketplace:{executor:'per-vu-iterations',vus:20,iterations:5,maxDuration:'2m'}},
  maxRedirects:0,noCookiesReset:true,
  thresholds:{http_req_duration:['p(95)<2500'],http_req_failed:['rate<0.05'],checks:['rate>0.95']},
  summaryTrendStats:['avg','med','max','p(95)','p(99)']
}
export function setup(){
  const response=http.get(base+'/healthz')
  if(response.status!==200||response.json('environment')!=='staging')throw Error('O servidor não confirmou staging.')
}
function request(flow,path,data,status=200,valid=body=>body.ok===true){
  const params={headers:{'Content-Type':'application/json',Origin:base},tags:{flow},timeout:'20s'}
  const response=data?http.post(base+'/api/'+path,JSON.stringify(data),params):http.get(base+'/api/'+path,params)
  timings[flow].add(response.timings.duration)
  let ok=false
  try{ok=response.status===status&&valid(response.json())}catch{}
  if(!check(response,{[flow]:()=>ok}))fail(flow+' HTTP '+response.status)
}
export default function(){
  if(__ITER===0){
    const nonce=crypto.sha256(crypto.randomBytes(32),'hex')
    const sign=path=>http.get(base+'/api/'+path).json('docs').map(d=>d.id+'-'+d.digest).join(',')
    request('register','auth/register',{signature:sign('access-options'),name:'Homologação '+__VU,email:'k6-'+nonce.slice(0,24)+'@example.test',password:nonce.slice(24)})
    request('profile','professional',{signature:sign('panel?view=profissional'),bio:'Perfil descartável para medir o desempenho do ambiente de testes.'})
    request('ticket','tickets',{subject:'[K6] Suporte '+__VU,body:'Teste sintético de atendimento em staging.'},201,body=>body.ticketId>0)
    request('service','services',{title:'[K6] Rascunho '+__VU,description:'Anúncio de teste privado para medir a gravação de rascunhos.',category:'Design gráfico',price:2500,days:3},200,body=>body.id>0)
  }
  request('catalog','catalog?sort=recent',null,200,body=>Array.isArray(body.services))
  request('panel','panel?view=profissional',null,200,body=>body.services?.length===1)
  sleep(0.4)
}
