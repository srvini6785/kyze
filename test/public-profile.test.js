import {manageBoost,offers,impressions} from '../src/boost.js'
import {createRequest,changeRequest} from '../src/requests.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {openStore} from '../src/store.js'
import {installSearch,searchCatalog} from '../src/catalog.js'
import {profile,saveProfile} from '../src/profiles.js'
import {handleApi} from '../src/api.js'
import {randomBytes,createHash} from 'node:crypto'

function fixture(t){
 const db=openStore(':memory:')
 t.after(()=>db.close())
 installSearch(db)
 db.exec("INSERT INTO users VALUES(1,'Alice','a@example.test','unused'),(2,'Bruno','b@example.test','unused'); INSERT INTO professionals(user_id,status,bio) VALUES(1,'approved','Design gráfico')")
 return db
}
test('perfil público, privacidade, URLs, colisão de usuário e sessão',async t=>{
 const db=fixture(t)
 const {pictures,...data}=profile(db,{id:1},null)
 Object.assign(data,{username:'Alice',links:'https://example.test/',location:'Porto Alegre',showLocation:false,showPictures:false})
 saveProfile(db,1,data)
 assert.equal(profile(db,null,'alice',()=>[]).location,undefined)
 assert.throws(()=>saveProfile(db,2,data),{status:409})
 for(const invalid of [{name:42},{username:'kyze_2'},{links:'javascript:alert(1)'},{bio:'<b>oi</b>'},{user_id:2},{showLinks:'true'}])assert.throws(()=>saveProfile(db,1,{...data,...invalid}),{status:400})
 const origin='https://kyze.test',token=randomBytes(32).toString('hex')
 db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),2,Date.now()+100000)
 const post=(values,cookie='')=>handleApi(new Request(origin+'/api/profile',{method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(values)}),db,origin,'local',{})
 assert.equal((await post(data)).status,401)
 assert.equal((await post({...data,username:'bruno',id:1},'kyze='+token)).status,400)
 assert.equal((await post({...data,username:'bruno'},'kyze='+token)).status,200)
 assert.equal(profile(db,{id:1},null).username,'alice')
 db.exec("INSERT INTO attachments(author,kind,target,mime,bytes,created) VALUES(1,'foto',1,'image/png',X'01',1)")
 assert.equal((await handleApi(new Request(origin+'/api/attachments?id=1'),db,origin,'local',{})).status,404)
})
test('Discover usa apenas a projeção ativa, antes da paginação e sem aceitar flags da URL',t=>{
 const db=fixture(t)
 const insert=db.prepare("INSERT INTO services(user_id,title,category,description,price,days,status) VALUES(1,?,'Design gráfico','Design de identidade visual',5000,4,?)")
 for(let i=1;i<=80;i++)insert.run('Logo '+i,i===80?'draft':'published')
 const list=q=>searchCatalog(db,new URLSearchParams(q))
 assert.equal(list('featured=1&sort=recent').services[0].id,79)
 assert.equal(list('sort=featured').total,0)
 const now=Date.now()
 const [regular,premium]=plans
 const start=(id,plan)=>manageBoost(db,1,{action:'start',id,...plan,duration:1,accepted:true},now,plans)
 start(1,regular);start(2,premium)
 assert.throws(()=>start(80,premium),{status:409})
 assert.equal(list('sort=recent&limit=500').services.length,24)
 assert.deepEqual(list('sort=featured').services.map(s=>s.id),[2,1])
 assert.equal(list('sort=recent').services[0].id,2)
 manageBoost(db,1,{action:'cancel',id:2,campaign:2},now+1,plans)
 db.prepare('UPDATE service_boost SET started=?,ends=? WHERE service=1').run(now-20000,now-1000)
 assert.equal(list('sort=recent').services[0].id,79)
})

const config={share:9000,enabled:true,mode:'test'}
const plans=offers({FEATURE_BOOST_ENABLED:'true',BOOST_BPS:1500,BOOST_PREMIUM_BPS:2000},config)
test('Boost exige titular, evidência válida e aceite do percentual congelado',t=>{
 const db=fixture(t),now=Date.now()
 db.exec("INSERT INTO services(user_id,title,category,description,price,days,status) VALUES(1,'Projeto','Design gráfico','Identidade visual completa',5000,5,'published')")
 const start={action:'start',id:1,...plans[0],duration:7,accepted:true}
 assert.throws(()=>manageBoost(db,2,start,now,plans),{status:404})
 assert.throws(()=>manageBoost(db,1,{...start,share:9900},now,plans),{status:409})
 manageBoost(db,1,start,now,plans)
 assert.throws(()=>manageBoost(db,1,start,now,plans),{status:409})
 const order=()=>createRequest(db,2,1,'Gostaria de um projeto',5000,5,'Identidade visual completa','Projeto',config)
 const details=id=>JSON.parse(db.prepare('SELECT details FROM contracts WHERE request=?').get(id).details)
 const first=order()
 assert.equal(details(first.id).share,9000)
 changeRequest(db,2,first.id,'cancel','Outro pedido')
 const rows=searchCatalog(db,new URLSearchParams()).services
 const [{proof}]=impressions(db,rows,{id:2},now)
 const click={action:'click',proof}
 assert.equal(manageBoost(db,1,click,now,plans).ok,false)
 assert.equal(manageBoost(db,2,click,now,plans).ok,true)
 assert.equal(manageBoost(db,2,click,now,plans).ok,false)
 const second=order()
 assert.equal(details(second.id).share,8500)
 assert.equal(details(second.id).boost.campaign,1)
 assert.equal(details(first.id).share,9000)
 manageBoost(db,1,{action:'cancel',id:1,campaign:1},now+1,plans)
 assert.equal(order().id,second.id)
 assert.equal(db.prepare('SELECT count(*) n FROM boost_conversion').get().n,1)
 db.exec("INSERT INTO stripe_accounts(seller,account,active,mode) VALUES(1,'acct_example',1,'test')")
 assert.throws(()=>changeRequest(db,1,second.id,'accept','Concordo',9000,config),{status:409})
 changeRequest(db,1,second.id,'accept','Concordo',8500,config)
 assert.equal(db.prepare('SELECT share FROM order_terms').get().share,8500)
})
