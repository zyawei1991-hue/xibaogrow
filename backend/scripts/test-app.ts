import { chromium } from 'playwright'

async function main() {
  const browser = await chromium.launch({ headless: false, slowMo: 400 })
  const page = await browser.newPage()

  // 登录
  await page.goto('http://localhost:5173/login')
  await page.fill('input[type="email"]', 'papa@xibao.com')
  await page.fill('input[type="password"]', 'xibao123456')
  await page.click('button[type="submit"]')
  await page.waitForTimeout(2000)
  console.log('登录成功，URL:', page.url())

  // 添加宝宝
  console.log('添加宝宝...')
  await page.click('button:has-text("添加宝宝")')
  await page.waitForTimeout(500)
  await page.fill('input[placeholder="宝宝名字"]', '喜宝')
  await page.fill('input[type="date"]', '2021-11-01')
  await page.selectOption('select', 'female')
  await page.click('button:has-text("保存")')
  await page.waitForTimeout(2000)

  // 截图首页
  await page.screenshot({ path: 'backend/spider_xhs/app_with_child.png' })
  console.log('宝宝添加后截图已保存')

  const bodyText = await page.evaluate(() => document.body.innerText.slice(0, 400))
  console.log('首页内容:\n', bodyText)

  // 点击周末出游
  console.log('\n点击周末出游...')
  await page.click('button:has-text("周末出游")')
  await page.waitForTimeout(2000)
  console.log('场景页 URL:', page.url())

  await page.screenshot({ path: 'backend/spider_xhs/app_scene.png' })
  const sceneText = await page.evaluate(() => document.body.innerText.slice(0, 300))
  console.log('场景页内容:\n', sceneText)

  await browser.close()
}

main().catch(console.error)
