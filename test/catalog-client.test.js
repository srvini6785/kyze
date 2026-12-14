import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {runInNewContext} from 'node:vm'

test('o catálogo continua navegável e permite repetir uma resposta vazia', async () => {
  const handlers = {}
  const main = {
    dataset:{}, setAttribute(){}, removeAttribute(){},
    addEventListener(type, listener){ handlers[type] = listener }
  }
  const element = {dataset:{}, addEventListener(){}}
  const document = {
    documentElement:element, querySelectorAll:()=>[],
    querySelector:selector=>selector === '#main' ? main : element
  }
  let available = false
  const fetch = async path => {
    if (path === '/api/me') return new Response(null, {status:404})
    assert.match(path, /^\/api\/catalog\?/)
    return available
      ? Response.json({services:[], categories:['Design gráfico'], total:0, page:1, more:false})
      : new Response(null, {status:404})
  }
  const script = await readFile(new URL('../web/app.js', import.meta.url), 'utf8')
  const compatibleScript=script.slice(script.indexOf('\n')+1)
  await runInNewContext(compatibleScript, {document, window:element, location:{hash:'#catalogo'}, fetch, URLSearchParams, AbortController, setTimeout, clearTimeout, enhanceServiceImageEditor:()=>()=>{}, saveServiceImages:async()=>{}})
  assert.match(main.innerHTML, /Encontre quem/)
  assert.match(main.innerHTML, /data-action="search"/)
  assert.match(main.innerHTML, /Design gráfico/)
  assert.match(main.innerHTML, /Não foi possível carregar os serviços/)
  assert.doesNotMatch(main.innerHTML, /Unexpected end|primeiros serviços/)

  available = true
  const retry = {hasAttribute:name=>name === 'data-refresh'}
  await handlers.click({target:{closest:()=>retry}})
  assert.match(main.innerHTML, /primeiros serviços/)
  assert.doesNotMatch(main.innerHTML, /Não foi possível carregar/)
})
