import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const css=readFileSync(new URL('../web/style.css',import.meta.url),'utf8')
function luminance(hex){
  return hex.match(/../g).map(byte=>parseInt(byte,16)/255)
    .map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
    .reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0)
}
test('paleta do cristal e pares de texto com contraste de pelo menos 4,5',()=>{
  const tokens={primary:'144ea8',action:'8bd7ff','action-hover':'b1ebff',tint:'126ac2',deep:'031837'}
  for(const [name,color] of Object.entries(tokens))assert.ok(css.includes('--'+name+':#'+color))
  function check(inks,surfaces){
    for(const ink of inks)for(const bg of surfaces){
      assert.ok(css.includes('#'+ink)&&css.includes('#'+bg))
      const [a,b]=[ink,bg].map(luminance).sort((x,y)=>x-y)
      assert.ok((b+.05)/(a+.05)>=4.5,ink+' / '+bg)
    }
  }
  check(['ffffff'],[tokens.tint,tokens.primary,tokens.deep])
  const lightLink='165a8a'
  assert.ok(css.includes('--link:light-dark(#'+lightLink+',var(--action))'))
  check([tokens.deep],[tokens.action,tokens['action-hover']])
  check([tokens.action],[tokens.primary])
  check(['071a35','405673',lightLink,'a1123b','784200','0859a8','073f81',tokens.primary],['ffffff','f2f7fd','e6f1fc'])
  check(['f2f8ff','b0c6e2','ffafbf','ffce75','bef1ff',tokens.action],['050e20','0d1b32','152c48',tokens.deep])
})
