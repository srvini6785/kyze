import {DatabaseSync, backup} from 'node:sqlite'
import {readdir,unlink,rename,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'

const directory=process.env.BACKUP_DIR||'/app/backups'
await mkdir(directory,{recursive:true})
for(;;){
  const db=new DatabaseSync(process.env.DATABASE_FILE||'data/kyze.sqlite',{readOnly:true})
  try {
    const filename='kyze-'+new Date().toISOString().replaceAll(':','-')+'.sqlite'
    const target=join(directory,filename)
    await backup(db,target+'.part')
    await rename(target+'.part',target)
    const files=(await readdir(directory)).filter(f=>/^kyze-\d{4}-[\dT.Z-]+\.sqlite$/.test(f)).sort().reverse()
    for(const old of files.slice(96))await unlink(join(directory,old))
    console.log('Backup concluído',filename)
  } finally {db.close()}
  await sleep(15*60*1000)
}
