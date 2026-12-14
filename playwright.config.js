import {defineConfig,devices} from '@playwright/test'

export default defineConfig({
  testDir:'./e2e',
  timeout:60000,
  fullyParallel:true,
  forbidOnly:Boolean(process.env.CI),
  retries:process.env.CI?1:0,
  reporter:'list',
  snapshotPathTemplate:'{testDir}/__screenshots__/{projectName}/{arg}{ext}',
  use:{launchOptions:process.env.KYZE_CHROME?{executablePath:process.env.KYZE_CHROME}:{},baseURL:'http://127.0.0.1:4173',trace:'retain-on-failure',reducedMotion:'reduce'},
  projects:[
    {name:'Chromium Desktop',use:{...devices['Desktop Chrome']}},
    {name:'Firefox Desktop',use:{...devices['Desktop Firefox']}},
    {name:'WebKit Desktop',use:{...devices['Desktop Safari']}},
    {name:'Pixel 7 Android',use:{...devices['Pixel 7']}},
    {name:'iPhone 13 iOS',use:{...devices['iPhone 13']}}
  ],
  webServer:{command:'node src/server.js',url:'http://127.0.0.1:4173',reuseExistingServer:!process.env.CI,timeout:30000,env:{PORT:'4173',HOST:'127.0.0.1',DATABASE_FILE:'data/e2e-kyze.sqlite'}}
})