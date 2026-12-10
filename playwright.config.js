import {defineConfig} from '@playwright/test'

export default defineConfig({
  testDir:'./e2e',
  fullyParallel:true,
  forbidOnly:Boolean(process.env.CI),
  retries:process.env.CI?1:0,
  reporter:'list',
  use:{
    baseURL:'http://127.0.0.1:4173',
    browserName:'chromium',
    trace:'retain-on-failure'
  },
  webServer:{
    command:'node src/server.js',
    url:'http://127.0.0.1:4173',
    reuseExistingServer:!process.env.CI,
    timeout:30000,
    env:{PORT:'4173',HOST:'127.0.0.1',DATABASE_FILE:'data/e2e-kyze.sqlite'}
  }
})