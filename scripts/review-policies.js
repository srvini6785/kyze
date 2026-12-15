import {drafts} from '../src/policies.js'
import {missing,releaseDigest} from '../src/governance.js'

// Generates a candidate fingerprint for an offline review. No publication here.
const pending=missing({...process.env,KYZE_LEGAL_APPROVAL:'approved'})
for(const [slug,title,category,body] of drafts)console.log('\n# '+title+' · '+category+' ('+slug+')\n\n'+body)
if(pending.length){
  console.error('Preencha os campos institucionais antes de calcular a impressão digital. Faltam '+pending.join(', '))
  process.exitCode=1
}else{
  console.log('\nSHA-256 do conjunto inicial para revisão',releaseDigest(process.env))
  console.log('Confira o texto e os dados da operadora. Este comando não aprova nem publica documentos.')
}
