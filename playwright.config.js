import {defineConfig,devices} from '@playwright/test'

const port=process.env.KYZE_TEST_PORT||'4173'
const baseURL='http://127.0.0.1:'+port
export default defineConfig({
  testDir:'./e2e',
  timeout:150000,
  workers:1,
  fullyParallel:true,
  forbidOnly:Boolean(process.env.CI),
  retries:process.env.CI?1:0,
  reporter:'list',
  snapshotPathTemplate:'{testDir}/__screenshots__/{projectName}/{arg}{ext}',
  use:{baseURL,trace:'retain-on-failure',reducedMotion:'reduce'},
  projects:[ 
    {name:'Chromium Desktop',use:{...devices['Desktop Chrome'],launchOptions:process.env.KYZE_CHROME?{executablePath:process.env.KYZE_CHROME}:{}}},
    {name:'Firefox Desktop',use:{...devices['Desktop Firefox']}},
    {name:'WebKit Desktop',use:{...devices['Desktop Safari']}},
    {name:'Pixel 7 Android',use:{...devices['Pixel 7'],launchOptions:process.env.KYZE_CHROME?{executablePath:process.env.KYZE_CHROME}:{}}},
    {name:'iPhone 13 iOS',use:{...devices['iPhone 13']}}
  ],
  globalSetup:'./e2e/setup.js'
})
