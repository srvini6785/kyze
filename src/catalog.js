import {discover,installIndex} from './discovery.js'
import { transaction } from './requests.js'

export function installSearch(db) {
  transaction(db, () => {
    installIndex(db)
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
  if(name==='minPrice'||name==='maxPrice'){
    if(!/^\d{1,7}([.,]\d{1,2})?$/.test(raw))throw Object.assign(new Error('Use um preço com até duas casas decimais.'),{status:400})
    const cents=Math.round(Number(raw.replace(',','.'))*100)
    if(cents<1||cents>limit*100)throw Object.assign(new Error('Revise o preço informado.'),{status:400})
    return cents
  }
  const value=Number(raw)
  if(!Number.isSafeInteger(value)||value<1||value>limit)throw Object.assign(new Error('Revise o filtro de preço ou prazo.'),{status:400})
  return value
}

export function searchCatalog(db,params) {
  return discover(db,params,positive)
}
