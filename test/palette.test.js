import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const css=readFileSync(new URL('../web/style.css',import.meta.url),'utf8')
function hsb(h,s,b){
  return [5,3,1].map(n=>{
    const k=(n+h/60)%6
    return Math.round(255*b*(1-s*Math.max(0,Math.min(k,4-k,1)))).toString(16).padStart(2,'0')
  }).join('')
}
function luminance(hex){
  return hex.match(/../g).map(byte=>parseInt(byte,16)/255)
    .map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
    .reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0)
}
test('paleta HSB e pares de texto com contraste de pelo menos 4,5',()=>{
  const tokens={primary:hsb(245,.75,.7),action:hsb(205,.5,1),'action-hover':hsb(205,.37,1),tint:hsb(245,.618,.81),deep:hsb(245,.75,.7*.382)}
  for(const [name,color] of Object.entries(tokens))assert.ok(css.includes('--'+name+':#'+color))
  function check(inks,surfaces){
    for(const ink of inks)for(const bg of surfaces){
      assert.ok(css.includes('#'+ink)&&css.includes('#'+bg))
      const [a,b]=[ink,bg].map(luminance).sort((x,y)=>x-y)
      assert.ok((b+.05)/(a+.05)>=4.5,ink+' / '+bg)
    }
  }
  check(['ffffff'],[tokens.tint,tokens.primary,tokens.deep])
  const lightLink=hsb(205,.84,.54)
  assert.ok(css.includes('--link:light-dark(#'+lightLink+',var(--action))'))
  check([tokens.deep],[tokens.action,tokens['action-hover']])
  check([tokens.action],[tokens.primary])
  check(['191632','575372',lightLink,'a1123b','784200',tokens.primary],['ffffff','f6f6fc','eeecfa'])
  check(['f8f7ff','c4c1e2','ffafbf','ffce75','c1bcff','d2ceff',tokens.action],['0e0c24','1b183c','28244b',tokens.deep])
})
