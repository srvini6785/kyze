import {test,expect} from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import {permissionList} from '../src/team.js'

for(const theme of ['light','dark']){
  test('painéis e contraste em celular, tablet e desktop · '+theme,async({page})=>{
    await page.emulateMedia({colorScheme:theme,reducedMotion:'reduce'})
    const errors=[]
    page.on('pageerror',err=>errors.push(err.message))
    const permissions=permissionList('owner')
    const endpoints={
      me:{user:{id:1,name:'Ana'}},catalog:{categories:['Design gráfico'],services:[],total:0,page:1,more:false},
      panel:{favorites:[],services:[],tickets:[],profile:null},categories:{categories:['Design gráfico']},
      orders:{orders:[],events:[]},'team/access':{staff:{userId:1,authenticated:true,role:'owner',permissions}},
      'team/overview':{permissions,role:'owner'},'team/queue':{profiles:[],services:[],tickets:[],disputes:[]},
      'team/categories':{categories:[]},'team/members':{members:[{name:'Ana',role:'owner',id:1,state:'active',passkeys:1}]},
      'team/audit':{events:[]},'team/operators':{operators:[]},'team/settings':{origin:'https://kyze.me',environment:'staging'},
      'team/finance':{transfers:[],recent:[],mode:'test',enabled:false}
    }
    await page.route('**/api/**',route=>route.fulfill({json:endpoints[new URL(route.request().url()).pathname.slice(5)]||{}}))
    for(const hash of ['catalogo','painel','profissional','pedidos','equipe']){
      await page.goto('/#'+hash)
      await expect(page.locator('main')).toHaveAttribute('data-view',hash)
      await expect(page.locator('main h1').first()).toBeVisible()
      for(const width of [320,390,768,1024,1440]){
        await page.setViewportSize({width,height:900})
        expect.soft(await page.evaluate(()=>document.documentElement.scrollWidth),hash+' '+width).toBeLessThanOrEqual(width+1)
        if(width===390&&hash==='painel'){
          await page.locator('#dock button').click()
          await expect(page.locator('#dock-more')).toBeVisible()
          await page.keyboard.press('Escape')
          await expect(page.locator('#dock-more')).toBeHidden()
        }
        if(width===390&&hash==='equipe'){
          await page.locator('.team-header [data-menu-switch]').click()
          await page.locator('.team-nav [data-team-view="team"]').click()
          await expect(page.locator('.member-table')).toBeVisible()
          await expect(page.locator('#team-sidebar')).toBeHidden()
        }
        if(width===1440&&hash==='equipe'){
          await page.getByLabel('Buscar seção').fill('Financeiro')
          await page.keyboard.press('Enter')
          await expect(page.locator('#team-view-finance')).toBeVisible()
        }
        if(width===390||width===1440){
          const result=await new AxeBuilder({page}).withRules(['color-contrast','label','button-name','link-name']).analyze()
          const failures=result.violations.flatMap(v=>v.nodes.map(n=>[v.id,n.target,n.failureSummary]))
          expect.soft(failures,hash+' '+width).toEqual([])
        }
      }
    }
    expect(errors).toEqual([])
  })
}
