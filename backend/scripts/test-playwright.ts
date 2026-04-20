import { chromium } from 'playwright'

async function main() {
  console.log('启动 Chromium...')
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()

  console.log('打开微信文章...')
  await page.goto('https://mp.weixin.qq.com/s/-2qTi1ARSqUugCpugJsJwg', {
    waitUntil: 'networkidle',
    timeout: 30000,
  })

  const title = await page.title()
  console.log('页面标题:', title)

  const content = await page.evaluate(() => {
    // 微信文章正文容器
    const el = document.querySelector('#js_content') || document.querySelector('.rich_media_content')
    return el ? el.innerText.slice(0, 3000) : document.body.innerText.slice(0, 3000)
  })

  console.log('\n--- 文章内容 ---\n')
  console.log(content)

  await browser.close()
}

main().catch(console.error)
