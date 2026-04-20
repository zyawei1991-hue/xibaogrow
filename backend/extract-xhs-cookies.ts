import { chromium } from 'playwright';
import * as fs from 'fs';

async function extractCookies() {
  console.log('尝试连接 Chrome 远程调试端口...');
  
  try {
    // 尝试连接 Chrome 的远程调试端口
    const browser = await chromium.connectOverCDP('http://localhost:9222');
    
    const context = browser.contexts()[0];
    const pages = context.pages();
    
    // 找到小红书页面
    let xhsPage = pages.find(p => p.url().includes('xiaohongshu.com'));
    
    if (!xhsPage) {
      console.log('未找到小红书页面，请确保在 Chrome 中打开小红书并登录');
      await browser.close();
      return;
    }
    
    console.log(`找到小红书页面: ${xhsPage.url()}`);
    
    // 获取 cookies
    const cookies = await context.cookies();
    
    console.log(`\n获取到 ${cookies.length} 个 cookies`);
    
    // 保存到文件
    const outputPath = 'C:/Users/Administrator/Documents/edumgr/backend/xiaohongshu_cookies.json';
    fs.writeFileSync(outputPath, JSON.stringify(cookies, null, 2), 'utf-8');
    console.log(`Cookies 已保存到: ${outputPath}`);
    
    // 显示关键 cookies
    console.log('\n关键 cookies:');
    cookies.forEach(cookie => {
      const keyNames = ['web_session', 'webId', 'a1', 'webBuild', 'unread', 'abRequestId', 'timestamp'];
      if (keyNames.includes(cookie.name)) {
        console.log(`  ${cookie.name}: ${cookie.value.substring(0, 80)}...`);
      }
    });
    
    await browser.close();
    console.log('\n完成！');
    
  } catch (error) {
    console.error('连接失败:', error.message);
    console.log('\n请在 Chrome 中以远程调试模式启动：');
    console.log('1. 关闭所有 Chrome 窗口');
    console.log('2. 在命令行运行: chrome.exe --remote-debugging-port=9222');
    console.log('3. 然后再运行此脚本');
  }
}

extractCookies();
