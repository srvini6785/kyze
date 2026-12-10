import http from 'k6/http'
import {check,sleep} from 'k6'

const target=__ENV.KYZE_STAGING_URL||''
if(!target)throw new Error('Defina KYZE_STAGING_URL com a URL HTTPS de um ambiente de teste.')
const parsed=new URL(target)
if(parsed.protocol!=='https:')throw new Error('O teste de carga exige HTTPS.')
if(parsed.hostname==='kyze.mcviniciussto.workers.dev')throw new Error('Carga bloqueada para o Worker público de produção.')
if(__ENV.KYZE_RUN_CONFIRM!=='I_CONFIRMED_STAGING_DATA')throw new Error('Confirme que a URL e as contas são de staging com KYZE_RUN_CONFIRM=I_CONFIRMED_STAGING_DATA.')
const base=parsed.origin
const customerCookie=__ENV.KYZE_CUSTOMER_COOKIE||''
const staffCookies=(__ENV.KYZE_STAFF_COOKIES||'').split('|').map(value=>value.trim()).filter(Boolean)
const seedTickets=(__ENV.KYZE_TICKET_IDS||'').split(',').map(value=>Number(value.trim())).filter(value=>Number.isSafeInteger(value)&&value>0)
const professionalCookie=__ENV.KYZE_PROFESSIONAL_COOKIE||''
if(!customerCookie)throw new Error('Defina KYZE_CUSTOMER_COOKIE de uma conta descartável de staging.')
if(!staffCookies.length)throw new Error('Defina KYZE_STAFF_COOKIES com ao menos uma conta da equipe de staging.')

export const options={
  scenarios:{tickets:{executor:'constant-vus',vus:Number(__ENV.KYZE_VUS||10),duration:__ENV.KYZE_DURATION||'1m'}},
  thresholds:{http_req_duration:['p(95)<1200'],checks:['rate>0.98']}
}

function headers(cookie){
  return {'Content-Type':'application/json',Cookie:cookie,Origin:base,'Sec-Fetch-Site':'same-origin'}
}
export default function(){
  const opened=http.post(base+'/api/tickets',JSON.stringify({
    subject:'[K6] Teste de carga '+__VU+'-'+__ITER,
    body:'Chamado criado apenas no ambiente de staging para medir concorrência e persistência.'
  }),{headers:headers(customerCookie),tags:{flow:'open-ticket'}})
  let ticketId=0
  try{ticketId=opened.json('ticketId')||0}catch{}
  check(opened,{ 'ticket criado em staging':response=>response.status===201&&ticketId>0 })

  const staffCookie=staffCookies[(__VU-1)%staffCookies.length]
  if(ticketId){
    const claimed=http.post(base+'/api/team/tickets/claim',JSON.stringify({ticketId}),{headers:headers(staffCookie),tags:{flow:'claim-new-ticket'}})
    check(claimed,{ 'ticket novo assumido ou conflito explícito':response=>response.status===200||response.status===409 })
  }
  if(seedTickets.length){
    const raceTicket=seedTickets[(__ITER)%seedTickets.length]
    const raced=http.post(base+'/api/team/tickets/claim',JSON.stringify({ticketId:raceTicket}),{headers:headers(staffCookie),tags:{flow:'claim-race'}})
    check(raced,{ 'concorrência retornou sucesso ou conflito':response=>response.status===200||response.status===409 })
  }
  http.get(base+'/api/team/queue',{headers:headers(staffCookie),tags:{flow:'ticket-queue'}})

  if(professionalCookie&&__ENV.KYZE_RUN_SERVICE_POSTS==='true'){
    const service=http.post(base+'/api/services',JSON.stringify({
      title:'[K6] Rascunho '+__VU+'-'+__ITER,
      description:'Rascunho descartável gerado em ambiente de staging para medição.',
      category:__ENV.KYZE_SERVICE_CATEGORY||'Design gráfico',
      price:2500,
      days:3
    }),{headers:headers(professionalCookie),tags:{flow:'service-draft'}})
    check(service,{ 'rascunho de serviço criado':response=>response.status===200 })
  }
  sleep(0.2)
}