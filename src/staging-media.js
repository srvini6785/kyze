// Only the isolated staging namespace may use this bounded fallback.
export function stagingMedia(db, bucket) {
  db.exec(`CREATE TABLE IF NOT EXISTS staging_media_parts(
    object_key TEXT NOT NULL, part INTEGER NOT NULL, bytes BLOB NOT NULL,
    PRIMARY KEY(object_key,part)
  )`)
  return {
    async put(key, value, options) {
      if (bucket) return bucket.put(key,value,options)
      const bytes = value instanceof Uint8Array ? value : new Uint8Array(await new Response(value).arrayBuffer())
      if (!bytes.length || bytes.length > 8*1024*1024) throw Error('Invalid object size')
      db.transactionSync(()=>{
        const used=db.prepare('SELECT coalesce(sum(length(bytes)),0) AS used FROM staging_media_parts').get().used
        if (used+bytes.length>128*1024*1024) throw Error('Staging storage full')
        const insert=db.prepare('INSERT INTO staging_media_parts VALUES(?,?,?)')
        const chunkSize=256*1024
        for(let offset=0;offset<bytes.length;offset+=chunkSize){
          insert.run(key,offset/chunkSize,bytes.slice(offset,offset+chunkSize).buffer)
        }
      })
    },
    async get(key) {
      const parts=db.prepare('SELECT bytes FROM staging_media_parts WHERE object_key=? ORDER BY part').all(key)
      if (!parts.length) return bucket ? bucket.get(key) : null
      return {body:new Blob(parts.map(part=>part.bytes)).stream()}
    },
    async delete(key) {
      const removed=db.prepare('DELETE FROM staging_media_parts WHERE object_key=?').run(key)
      if (!removed.changes && bucket) await bucket.delete(key)
    }
  }
}
