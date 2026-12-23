import {readdir,readFile} from 'node:fs/promises'
import {spawnSync} from 'node:child_process'
import {join} from 'node:path'
const paths=['playwright.config.js']
for(const dir of ['web','src','scripts','test','e2e'])for(const file of await readdir(dir))if(file.endsWith('.js'))paths.push(join(dir,file))
for(const path of paths){
  const source=await readFile(path,'utf8')
  if(/^(<<<<<<< |>>>>>>> |=======$)/m.test(source))throw Error('Conflito pendente em '+path)
  if(/(?:[rs]k_live_|whsec_)[a-zA-Z0-9]{20,}/.test(source)&&!path.startsWith('test'))throw Error('Verifique a configuração sensível em '+path)
  if(path.startsWith('web')&&/\b(?:innerHTML|outerHTML)\s*(?:\+?=)|\binsertAdjacentHTML\s*\(/.test(source))throw Error('Use nós do DOM ou viewFragment em '+path)
  const result=spawnSync(process.execPath,['--check',path],{stdio:'inherit'})
  if(result.status!==0)process.exit(1)
}
console.log(paths.length+' arquivos JavaScript conferidos.')
