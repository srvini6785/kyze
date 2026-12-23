import {installGovernance} from './governance.js'
import {installBoost} from './boost.js'
import {installDiscovery} from './discovery.js'
export const categories = ['Desenvolvimento de sites','Desenvolvimento de sistemas','Desenvolvimento de aplicativos','Programação','Design gráfico','Identidade visual','Edição de vídeos','Motion design','Modelagem 3D','Marketing digital','Gestão de redes sociais','Copywriting','Tradução','Produção musical','Locução','Desenvolvimento de jogos','Bots e automações','Configuração de servidores Discord','Consultoria tecnológica','Suporte técnico','Inteligência artificial']

export function installSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS identities_public(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, info TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS owner_resets(
      nonce TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),
      must_change_password INTEGER NOT NULL CHECK(must_change_password IN (0,1)),expires INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS owner_reset_user ON owner_resets(user_id,must_change_password,expires);
    CREATE TABLE IF NOT EXISTS login_failures(subject TEXT PRIMARY KEY,failures INTEGER NOT NULL,blocked_until INTEGER NOT NULL,last_attempt INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS limits(key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS professionals(user_id INTEGER PRIMARY KEY REFERENCES users, bio TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','suspended')));
    CREATE TABLE IF NOT EXISTS services(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users, title TEXT NOT NULL, description TEXT NOT NULL, category TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>0), days INTEGER NOT NULL CHECK(days>0), status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')));
    CREATE TABLE IF NOT EXISTS favorites(user_id INTEGER REFERENCES users, service_id INTEGER REFERENCES services, PRIMARY KEY(user_id,service_id));
    CREATE TABLE IF NOT EXISTS tickets(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users, subject TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Aberto');
    CREATE TABLE IF NOT EXISTS replies(id INTEGER PRIMARY KEY, ticket_id INTEGER NOT NULL REFERENCES tickets, body TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS services_catalog ON services(status,category,price);
    CREATE INDEX IF NOT EXISTS replies_ticket ON replies(ticket_id,id);
    CREATE TABLE IF NOT EXISTS conversations(id INTEGER PRIMARY KEY, service_id INTEGER NOT NULL REFERENCES services, buyer INTEGER NOT NULL REFERENCES users, seller INTEGER NOT NULL REFERENCES users, CHECK(buyer<>seller), UNIQUE(service_id,buyer));
    CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, conversation INTEGER NOT NULL REFERENCES conversations, sender INTEGER NOT NULL REFERENCES users, body TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS messages_thread ON messages(conversation,id);
    CREATE TABLE IF NOT EXISTS conversation_reads(
      conversation INTEGER NOT NULL REFERENCES conversations,
      reader INTEGER NOT NULL REFERENCES users,
      last_seen INTEGER NOT NULL,
      PRIMARY KEY(conversation,reader)
    );
    CREATE INDEX IF NOT EXISTS conversations_buyer ON conversations(buyer,id);
    CREATE INDEX IF NOT EXISTS conversations_seller ON conversations(seller,id);
    CREATE TABLE IF NOT EXISTS service_reviews(service_id INTEGER PRIMARY KEY REFERENCES services, submitted TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS service_review_state(service_id INTEGER PRIMARY KEY REFERENCES services, professional INTEGER NOT NULL REFERENCES users, state TEXT NOT NULL CHECK(state IN ('pending','published','rejected')), note TEXT NOT NULL DEFAULT '', updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS media_removals(object_key TEXT PRIMARY KEY,created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS service_images(
      id INTEGER PRIMARY KEY,service_id INTEGER NOT NULL REFERENCES services,
      owner INTEGER NOT NULL REFERENCES users,object_key TEXT NOT NULL UNIQUE,
      content_type TEXT NOT NULL CHECK(content_type IN ('image/jpeg','image/png','image/webp')),
      size INTEGER NOT NULL CHECK(size>0),position INTEGER NOT NULL DEFAULT 0,
      state TEXT NOT NULL CHECK(state IN ('pending','ready')),created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS service_images_owner ON service_images(owner,service_id,state,position);
    CREATE TABLE IF NOT EXISTS operations(id INTEGER PRIMARY KEY, action TEXT NOT NULL, target INTEGER NOT NULL, reason TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS ticket_claims(ticket INTEGER PRIMARY KEY REFERENCES tickets, operator TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ticket_internal_notes(
      id INTEGER PRIMARY KEY, ticket INTEGER NOT NULL REFERENCES tickets,
      staff_user INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL,
      created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS ticket_internal_notes_thread ON ticket_internal_notes(ticket,id);
    CREATE TABLE IF NOT EXISTS ticket_events(
      id INTEGER PRIMARY KEY, ticket INTEGER NOT NULL REFERENCES tickets,
      actor INTEGER REFERENCES users(id), action TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
      created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS ticket_events_thread ON ticket_events(ticket,id);
    CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS staff_replies(reply INTEGER PRIMARY KEY REFERENCES replies);
    CREATE TABLE IF NOT EXISTS team_reply_authors(reply INTEGER PRIMARY KEY REFERENCES replies, staff_user INTEGER NOT NULL REFERENCES users(id));
    CREATE TABLE IF NOT EXISTS kyc_refs(professional INTEGER PRIMARY KEY REFERENCES professionals(user_id), reference TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS console_tokens(hash TEXT PRIMARY KEY, operator TEXT NOT NULL, expires INTEGER NOT NULL, type TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS category_catalog(name TEXT PRIMARY KEY, sort_order INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)));
    CREATE TABLE IF NOT EXISTS staff_members(
      user_id INTEGER PRIMARY KEY REFERENCES users(id),
      role TEXT NOT NULL CHECK(role IN ('owner','admin','supervisor','moderator')),
      permissions TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','revoked')),
      invited_by INTEGER REFERENCES users(id),
      created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_active_owner ON staff_members(role) WHERE role='owner' AND state='active';
    CREATE TABLE IF NOT EXISTS staff_credentials(
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES staff_members(user_id),
      public_key TEXT NOT NULL,
      sign_count INTEGER NOT NULL DEFAULT 0,
      transports TEXT NOT NULL DEFAULT '[]',
      created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS staff_credentials_user ON staff_credentials(user_id);
    CREATE TABLE IF NOT EXISTS team_challenges(
      user_id INTEGER NOT NULL REFERENCES users(id),
      purpose TEXT NOT NULL CHECK(purpose IN ('bootstrap','invite','login')),
      challenge TEXT NOT NULL,
      user_handle TEXT NOT NULL,
      invite_hash TEXT,
      auth_token TEXT NOT NULL,
      expires INTEGER NOT NULL,
      PRIMARY KEY(user_id,purpose)
    );
    CREATE TABLE IF NOT EXISTS team_sessions(
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES staff_members(user_id),
      auth_token TEXT NOT NULL,
      expires INTEGER NOT NULL,
      created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS team_sessions_user ON team_sessions(user_id,expires);
    CREATE TABLE IF NOT EXISTS team_invites(
      token_hash TEXT PRIMARY KEY,
      target_user INTEGER NOT NULL REFERENCES users(id),
      role TEXT NOT NULL CHECK(role IN ('admin','supervisor','moderator')),
      created_by INTEGER NOT NULL REFERENCES users(id),
      expires INTEGER NOT NULL,
      used_at TEXT,
      created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS team_invites_target ON team_invites(target_user,expires);
    CREATE TABLE IF NOT EXISTS team_audit(
      id INTEGER PRIMARY KEY,
      actor INTEGER NOT NULL REFERENCES users(id),
      target INTEGER REFERENCES users(id),
      action TEXT NOT NULL,
      resource TEXT NOT NULL,
      reason TEXT NOT NULL,
      result TEXT NOT NULL DEFAULT 'success',
      created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TRIGGER IF NOT EXISTS team_audit_no_update BEFORE UPDATE ON team_audit BEGIN SELECT RAISE(ABORT,'immutable'); END;
    CREATE TRIGGER IF NOT EXISTS team_audit_no_delete BEFORE DELETE ON team_audit BEGIN SELECT RAISE(ABORT,'immutable'); END;
    CREATE TABLE IF NOT EXISTS requests(
      id INTEGER PRIMARY KEY, service INTEGER NOT NULL REFERENCES services, buyer INTEGER NOT NULL REFERENCES users, seller INTEGER NOT NULL REFERENCES users,
      title TEXT NOT NULL, scope TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>0), days INTEGER NOT NULL CHECK(days>0),
      brief TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('requested','awaiting_payment','cancelled','in_progress','delivered','revision_requested','completed','disputed')),
      payment TEXT NOT NULL DEFAULT 'pending' CHECK(payment IN ('pending','paid','refunded','chargeback')),
      created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, CHECK(buyer<>seller)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS open_request ON requests(service,buyer) WHERE status IN ('requested','awaiting_payment');
    CREATE INDEX IF NOT EXISTS requests_seller ON requests(seller,id);
    CREATE INDEX IF NOT EXISTS requests_buyer ON requests(buyer,id);
    CREATE TABLE IF NOT EXISTS request_events(id INTEGER PRIMARY KEY, request INTEGER NOT NULL REFERENCES requests, actor INTEGER REFERENCES users, status TEXT NOT NULL, note TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS ratings(request INTEGER PRIMARY KEY REFERENCES requests, stars INTEGER NOT NULL CHECK(stars BETWEEN 1 AND 5), body TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS recovery(user_id INTEGER PRIMARY KEY REFERENCES users, digest TEXT NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS seller_wallets(seller INTEGER PRIMARY KEY REFERENCES professionals(user_id), wallet TEXT NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS order_terms(request INTEGER PRIMARY KEY REFERENCES requests, wallet TEXT NOT NULL, share INTEGER NOT NULL CHECK(share>0 AND share<=10000), mode TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS checkout_attempts(ref TEXT PRIMARY KEY, request INTEGER NOT NULL REFERENCES requests, remote TEXT UNIQUE, payment_id TEXT UNIQUE, wallet TEXT NOT NULL, share INTEGER NOT NULL, mode TEXT NOT NULL, state TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE UNIQUE INDEX IF NOT EXISTS one_checkout ON checkout_attempts(request) WHERE state NOT IN ('expired','rejected');
    CREATE TABLE IF NOT EXISTS stripe_checkout_tax(
      ref TEXT PRIMARY KEY REFERENCES checkout_attempts(ref), enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
      cents INTEGER CHECK(cents>=0));
    CREATE TABLE IF NOT EXISTS stripe_accounts(
      seller INTEGER NOT NULL REFERENCES professionals(user_id), mode TEXT NOT NULL,
      account TEXT NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(seller,mode));
    CREATE TABLE IF NOT EXISTS stripe_invoices(
      id TEXT PRIMARY KEY, mode TEXT NOT NULL, request INTEGER REFERENCES requests, status TEXT NOT NULL, updated INTEGER NOT NULL, url TEXT);
    CREATE TABLE IF NOT EXISTS stripe_subscriptions(
      id TEXT PRIMARY KEY, mode TEXT NOT NULL, status TEXT NOT NULL, updated INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS stripe_transfers(
      request INTEGER PRIMARY KEY REFERENCES requests, cents INTEGER NOT NULL CHECK(cents>0),
      charge TEXT UNIQUE NOT NULL, remote TEXT UNIQUE, started INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS refund_receipts(remote TEXT PRIMARY KEY,payment_id TEXT NOT NULL,mode TEXT NOT NULL,cents INTEGER NOT NULL CHECK(cents>0),state TEXT NOT NULL,updated INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS refund_by_payment ON refund_receipts(payment_id,mode);
    CREATE INDEX IF NOT EXISTS order_event_history ON request_events(request,id);
    CREATE TABLE IF NOT EXISTS stripe_holds(payment_id TEXT PRIMARY KEY, reason TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS gateway_events(event TEXT PRIMARY KEY, kind TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS journal(id INTEGER PRIMARY KEY, request INTEGER NOT NULL REFERENCES requests, source TEXT NOT NULL UNIQUE, debit TEXT NOT NULL, credit TEXT NOT NULL, cents INTEGER NOT NULL CHECK(cents>0), created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, CHECK(debit<>credit));
    CREATE TRIGGER IF NOT EXISTS journal_no_update BEFORE UPDATE ON journal BEGIN SELECT RAISE(ABORT,'immutable'); END;
    CREATE TRIGGER IF NOT EXISTS journal_no_delete BEFORE DELETE ON journal BEGIN SELECT RAISE(ABORT,'immutable'); END;
  `)
  if(!db.prepare('PRAGMA table_info(stripe_invoices)').all().some(column=>column.name==='url')){
    db.exec('ALTER TABLE stripe_invoices ADD COLUMN url TEXT')
  }
  const migration=db.prepare('SELECT 1 AS applied FROM schema_migrations WHERE version=?').get(1)
  if(!migration){
    const upgrade=()=>{
      db.exec("ALTER TABLE tickets ADD COLUMN created TEXT NOT NULL DEFAULT ''")
      db.exec("ALTER TABLE tickets ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal'")
      db.exec("ALTER TABLE ticket_claims ADD COLUMN claimed_at TEXT NOT NULL DEFAULT ''")
      db.exec('ALTER TABLE ticket_claims ADD COLUMN last_activity INTEGER NOT NULL DEFAULT 0')
      db.prepare("UPDATE tickets SET created=CURRENT_TIMESTAMP WHERE created=''").run()
      db.prepare("UPDATE ticket_claims SET claimed_at=CURRENT_TIMESTAMP WHERE claimed_at=''").run()
      db.prepare('UPDATE ticket_claims SET last_activity=? WHERE last_activity=0').run(Date.now())
      db.exec('CREATE INDEX IF NOT EXISTS tickets_queue ON tickets(status,created,id)')
      db.exec('CREATE INDEX IF NOT EXISTS ticket_claims_activity ON ticket_claims(last_activity)')
      db.prepare('INSERT INTO schema_migrations(version) VALUES(?)').run(1)
    }
    if(db.transactionSync)db.transactionSync(upgrade)
    else{
      db.exec('BEGIN IMMEDIATE')
      try{upgrade();db.exec('COMMIT')}catch(error){db.exec('ROLLBACK');throw error}
    }
  }
  const addCategory = db.prepare('INSERT OR IGNORE INTO category_catalog(name,sort_order,active) VALUES(?,?,1)')
  categories.forEach((name,index)=>addCategory.run(name,index))
  installDiscovery(db)
  installBoost(db)
  installGovernance(db)
}
