import { transaction } from './requests.js'

export function installSearch(db) {
  transaction(db, () => {
    if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='service_search'").get()) {
      db.exec(`
        CREATE VIRTUAL TABLE service_search USING fts5(
          title, category, professional, description, tokenize='unicode61 remove_diacritics 2'
        );
        INSERT INTO service_search(rowid,title,category,professional,description)
          SELECT s.id,s.title,s.category,u.name,s.description FROM services s JOIN users u ON u.id=s.user_id;
        CREATE TRIGGER service_search_insert AFTER INSERT ON services BEGIN
          INSERT INTO service_search(rowid,title,category,professional,description)
          SELECT new.id,new.title,new.category,name,new.description FROM users WHERE id=new.user_id;
        END;
        CREATE TRIGGER service_search_update AFTER UPDATE OF title,category,user_id,description ON services BEGIN
          UPDATE service_search SET title=new.title,category=new.category,
            professional=(SELECT name FROM users WHERE id=new.user_id),description=new.description WHERE rowid=new.id;
        END;
        CREATE TRIGGER service_search_delete AFTER DELETE ON services BEGIN
          DELETE FROM service_search WHERE rowid=old.id;
        END;
        CREATE TRIGGER service_search_name AFTER UPDATE OF name ON users BEGIN
          UPDATE service_search SET professional=new.name WHERE rowid IN (SELECT id FROM services WHERE user_id=new.id);
        END;
      `)
    }
  })
}

function positive(params,name,limit) {
  const raw=params.get(name)
  if(!raw)return null
  const value=Number(raw)
  if(!Number.isSafeInteger(value)||value<1||value>limit)throw Object.assign(new Error('Revise o filtro de preço ou prazo.'),{status:400})
  return value
}

export function searchCatalog(db,params) {
  const query=(params.get('q')||'').trim().slice(0,120)
  const terms=query.match(/[\p{L}\p{N}]+/gu)||[]
  const clauses=["s.status='published'","p.status='approved'"]
  const args=[]
  let from=' FROM services s JOIN professionals p ON p.user_id=s.user_id JOIN users u ON u.id=s.user_id'
  if(terms.length){
    from+=' JOIN service_search ON service_search.rowid=s.id'
    clauses.push('service_search MATCH ?')
    args.push(terms.map(t=>'"'+t+'"*').join(' AND '))
  }else if(query){clauses.push('0')}
  const category=params.get('category')
  const maximum=positive(params,'maxPrice',1000000)
  const days=positive(params,'days',365)
  if(category){clauses.push('s.category=?');args.push(category)}
  if(maximum){clauses.push('s.price<=?');args.push(maximum*100)}
  if(days){clauses.push('s.days<=?');args.push(days)}
  const sorting={price:'s.price ASC',fast:'s.days ASC',recent:'s.id DESC'}
  const sort=params.get('sort')
  const order=Object.hasOwn(sorting,sort)?sorting[sort]:terms.length?'bm25(service_search,8,4,3,1)':'s.id DESC'
  const source=from+' WHERE '+clauses.join(' AND ')
  const total=db.prepare('SELECT count(*) AS n'+source).get(...args).n
  const pages=Math.max(1,Math.ceil(total/24))
  const page=Math.max(1,Math.min(pages,parseInt(params.get('page'),10)||1))
  const services=db.prepare('SELECT s.id,s.title,s.description,s.category,s.price,s.days,u.name'+source+' ORDER BY '+order+',s.id DESC LIMIT 24 OFFSET ?').all(...args,(page-1)*24)
  return {services,total,page,pages,more:page<pages}
}
