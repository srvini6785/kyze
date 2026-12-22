// O catálogo e a fila mudam na mesma transação. As chaves dos objetos
// são aleatórias e nunca reutilizadas, inclusive após recriar um anúncio.
export function enqueueRemoval(db,objectKey,now){
  db.prepare('INSERT OR IGNORE INTO media_removals(object_key,created) VALUES(?,?)').run(objectKey,now)
}

export async function removeMedia(db,media,entries){
  if(!media)return
  const pending=entries??db.prepare('SELECT object_key AS objectKey FROM media_removals ORDER BY created LIMIT 32').all()
  const done=db.prepare('DELETE FROM media_removals WHERE object_key=?')
  for(const {objectKey} of pending){
    try{
      await media.delete(objectKey)
      done.run(objectKey)
    }catch{
      // Não registrar dados do usuário, caminhos privados ou a exceção do provedor.
      console.warn('media.removal.deferred')
    }
  }
}
