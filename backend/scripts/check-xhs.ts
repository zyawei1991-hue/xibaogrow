import { chromium } from 'playwright'
import * as fs from 'fs'
import * as path from 'path'

async function main() {
  const cookieFile = path.join(__dirname, '../xiaohongshu_cookies.json')
  const cookies = JSON.parse(fs.readFileSync(cookieFile, 'utf8'))

  const browser = await chromium.launch({ headless: false })
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  })

  // 注入 Cookie
  await context.addCookies(cookies.map((c: any) => ({
    name: c.name,
    value: c.value,
    domain: c.domain.startsWith('.') ? c.domain : '.' + c.domain,
    path: c.path || '/',
    expires: c.expires && c.expires !== -1 ? new Date(c.expires).getTime() / 1000 : undefined,
    httpOnly: c.httpOnly,
    secure: c.secure,
  })))

  const page = await context.newPage()

  console.log('打开小红书主页...')
  await page.goto('https://www.xiaohongshu.com', {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  })

  await page.waitForTimeout(4000)
  await page.screenshot({ path: 'backend/spider_xhs/debug_home.png', fullPage: false })

  const homeText = await page.evaluate(() => document.body.innerText.slice(0, 300))
  console.log('主页文字:', homeText)
  console.log('主页 URL:', page.url())

  console.log('\n打开小红书搜索页...')
  await page.goto('https://www.xiaohongshu.com/search_result?keyword=上海亲子活动&source=web_search_result_notes', {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  })

  await page.waitForTimeout(5000)
  // 等待页面稳定，处理可能的跳转
  try {
    await page.waitForLoadState('networkidle', { timeout: 10000 })
  } catch {}
  await page.waitForTimeout(2000)

  // 滚动触发懒加载
  await page.evaluate(() => window.scrollTo(0, 300))
  await page.waitForTimeout(3000)

  // 截图
  await page.screenshot({ path: 'backend/spider_xhs/debug_node.png', fullPage: false })
  console.log('截图已保存: backend/spider_xhs/debug_node.png')

  // 检查页面内容
  const title = await page.title()
  console.log('页面标题:', title)

  // 等待笔记渲染，最多等15秒
  let noteItems: any[] = []
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout(3000)
    noteItems = await page.$$('section.note-item')
    if (noteItems.length > 0) break
    console.log(`等待笔记... (${(i+1)*3}s)`)
    // 滚动触发懒加载
    await page.evaluate(() => window.scrollBy(0, 200))
  }

  console.log('note-item 数量:', noteItems.length)
  for (let i = 0; i < Math.min(3, noteItems.length); i++) {
    const titleEl = await noteItems[i].$('.title')
    const text = titleEl ? await titleEl.innerText() : await noteItems[i].innerText()
    console.log(`笔记 ${i+1}:`, text.slice(0, 60))
  }

  await browser.close()
}

main().catch(console.error)
