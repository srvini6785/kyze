export const categories = ['Desenvolvimento de sites','Desenvolvimento de sistemas','Desenvolvimento de aplicativos','Programação','Design gráfico','Identidade visual','Edição de vídeos','Motion design','Modelagem 3D','Marketing digital','Gestão de redes sociais','Copywriting','Tradução','Produção musical','Locução','Desenvolvimento de jogos','Bots e automações','Configuração de servidores Discord','Consultoria tecnológica','Suporte técnico','Inteligência artificial']

export function installSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS limits(key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS professionals(user_id INTEGER PRIMARY KEY REFERENCES users, bio TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','suspended')));
    CREATE TABLE IF NOT EXISTS services(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users, title TEXT NOT NULL, description TEXT NOT NULL, category TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>0), days INTEGER NOT NULL CHECK(days>0), status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')));
    CREATE TABLE IF NOT EXISTS favorites(user_id INTEGER REFERENCES users, service_id INTEGER REFERENCES services, PRIMARY KEY(user_id,service_id));
    CREATE TABLE IF NOT EXISTS tickets(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users, subject TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Aberto');
    CREATE TABLE IF NOT EXISTS replies(id INTEGER PRIMARY KEY, ticket_id INTEGER NOT NULL REFERENCES tickets, body TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS services_catalog ON services(status,category,price);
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
    CREATE TABLE IF NOT EXISTS operations(id INTEGER PRIMARY KEY, action TEXT NOT NULL, target INTEGER NOT NULL, reason TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS ticket_claims(ticket INTEGER PRIMARY KEY REFERENCES tickets, operator TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS staff_replies(reply INTEGER PRIMARY KEY REFERENCES replies);
    CREATE TABLE IF NOT EXISTS kyc_refs(professional INTEGER PRIMARY KEY REFERENCES professionals(user_id), reference TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS console_tokens(hash TEXT PRIMARY KEY, operator TEXT NOT NULL, expires INTEGER NOT NULL, type TEXT NOT NULL);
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
    CREATE TABLE IF NOT EXISTS gateway_events(event TEXT PRIMARY KEY, kind TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS journal(id INTEGER PRIMARY KEY, request INTEGER NOT NULL REFERENCES requests, source TEXT NOT NULL UNIQUE, debit TEXT NOT NULL, credit TEXT NOT NULL, cents INTEGER NOT NULL CHECK(cents>0), created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, CHECK(debit<>credit));
    CREATE TRIGGER IF NOT EXISTS journal_no_update BEFORE UPDATE ON journal BEGIN SELECT RAISE(ABORT,'immutable'); END;
    CREATE TRIGGER IF NOT EXISTS journal_no_delete BEFORE DELETE ON journal BEGIN SELECT RAISE(ABORT,'immutable'); END;
  `)
}
