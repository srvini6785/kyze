import {DatabaseSync,backup} from 'node:sqlite'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {access,link,mkdir,readdir,rename,rm,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'

const execute=promisify(execFile)
process.umask(0o077)
const directory=process.env.BACKUP_DIR||'/app/backups'
const identity='/app/backup-keys/identity.txt'
const privateSnapshot='/tmp/kyze-backup.sqlite'
const temporaryArchive=join(directory,'.kyze-current.age.part')
await mkdir(directory,{recursive:true})
async function publicRecipient(){
  try { await access(identity) }
  catch(error){
    if(error.code!=='ENOENT')throw error
    // Never replace a key belonging to an earlier installation.
    const prior=await readdir(directory)
    if(prior.some(name=>name.endsWith('.age')))throw Error('Restaure a identidade age original antes de retomar os backups.')
    const candidate=identity+'.new'
    await rm(candidate,{force:true})
    await execute('age-keygen',['-o',candidate])
    try { await link(candidate,identity) } finally { await unlink(candidate) }
  }
  const {stdout}=await execute('age-keygen',['-y',identity])
  return stdout.trim()
}
const recipient=await publicRecipient()
async function snapshot(){
  await rm(privateSnapshot,{force:true})
  await rm(temporaryArchive,{force:true})
  try{
    const db=new DatabaseSync(process.env.DATABASE_FILE||'data/kyze.sqlite',{readOnly:true})
    try{await backup(db,privateSnapshot)}finally{db.close()}
    const filename='kyze-'+new Date().toISOString().replaceAll(':','-')+'.sqlite.age'
    await execute('age',['-r',recipient,'-o',temporaryArchive,privateSnapshot])
    await rename(temporaryArchive,join(directory,filename))
    const files=(await readdir(directory)).filter(f=>/^kyze-\d{4}-[\dT.Z-]+\.sqlite\.age$/.test(f)).sort().reverse()
    for(const old of files.slice(96))await unlink(join(directory,old))
    console.log('Backup criptografado concluído',filename)
  }finally{
    await rm(privateSnapshot,{force:true})
    await rm(temporaryArchive,{force:true})
  }
}
for(;;){
  await snapshot()
  await sleep(15*60*1000)
}
