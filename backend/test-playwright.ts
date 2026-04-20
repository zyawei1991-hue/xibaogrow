import { chromium } from 'playwright'

async function test() {
  console.log('启动浏览器...')
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()
  
  console.log('打开百度...')
  await page.goto('https://www.baidu.com')
  
  const title = await page.title()
  console.log('页面标题:', title)
  
  await browser.close()
  console.log('测试成功！')
}

test().catch(console.error)
