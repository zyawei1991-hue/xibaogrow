"""
用 Playwright 连接本机 Chrome 搜索小红书笔记
支持两种模式：
1. 连接已运行的 Chrome（推荐，绕过反爬）
2. 启动新 Chromium（备用）
"""
import json
import asyncio
import os
from pathlib import Path
from playwright.async_api import async_playwright

COOKIE_FILE = Path(__file__).parent.parent / "xiaohongshu_cookies.json"


def load_cookies() -> list:
    if COOKIE_FILE.exists():
        with open(COOKIE_FILE, "r", encoding="utf-8") as f:
            cookies = json.load(f)
        result = []
        for c in cookies:
            cookie = {
                "name": c["name"],
                "value": c["value"],
                "domain": c["domain"] if c["domain"].startswith(".") else "." + c["domain"].lstrip("."),
                "path": c.get("path", "/"),
            }
            if c.get("expires") and c["expires"] != -1:
                try:
                    from datetime import datetime
                    dt = datetime.fromisoformat(c["expires"].replace("Z", "+00:00"))
                    cookie["expires"] = int(dt.timestamp())
                except Exception:
                    pass
            result.append(cookie)
        return result
    return []


async def search_xhs_notes(keyword: str, max_notes: int = 10) -> list:
    """搜索小红书笔记"""
    cookies = load_cookies()
    notes = []

    async with async_playwright() as p:
        # 优先连接已运行的 Chrome（需要用 --remote-debugging-port=9222 启动）
        browser = None
        use_existing = False
        try:
            browser = await p.chromium.connect_over_cdp("http://localhost:9222")
            print("[Playwright] 已连接到本机 Chrome")
            use_existing = True
        except Exception:
            pass

        if not browser:
            # 启动新 Chromium
            chrome_exe = str(Path.home() / "AppData/Local/ms-playwright/chromium-1217/chrome-win64/chrome.exe")
            print(f"[Playwright] 启动 Chromium: {chrome_exe}")
            browser = await p.chromium.launch(
                headless=False,
                executable_path=chrome_exe,
                args=[
                    "--no-sandbox",
                    "--disable-blink-features=AutomationControlled",
                    "--disable-infobars",
                    "--window-size=1280,800",
                ],
            )

        try:
            if use_existing:
                contexts = browser.contexts
                context = contexts[0] if contexts else await browser.new_context()
            else:
                context = await browser.new_context(
                    user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                    viewport={"width": 1280, "height": 800},
                )
                if cookies:
                    await context.add_cookies(cookies)
                    print(f"[Playwright] 已注入 {len(cookies)} 个 Cookie")

            page = await context.new_page()

            # 注入 JS 隐藏自动化特征
            await page.add_init_script("""
                Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
                Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3] });
                window.chrome = { runtime: {} };
            """)

            # 直接打开搜索页（跳过主页，减少请求）
            search_url = f"https://www.xiaohongshu.com/search_result?keyword={keyword}&source=web_search_result_notes"
            print(f"[Playwright] 搜索: {search_url}")
            await page.goto(search_url, wait_until="domcontentloaded", timeout=60000)
            await asyncio.sleep(8)  # 等待 Vue 渲染
            try:
                await page.wait_for_load_state("networkidle", timeout=10000)
            except Exception:
                pass

            # 检查页面内容
            html = await page.content()
            print(f"[Playwright] 页面长度: {len(html)}, 含 note-item: {'note-item' in html}, 含 section: {'<section' in html}")

            # 截图
            screenshot_path = str(Path(__file__).parent / "debug_screenshot.png")
            await page.screenshot(path=screenshot_path, full_page=False)
            print(f"[Playwright] 截图已保存: {screenshot_path}")

            # 轮询等待笔记渲染（最多15秒）
            for i in range(5):
                await asyncio.sleep(3)
                count = await page.evaluate("document.querySelectorAll('section.note-item').length")
                if count > 0:
                    print(f"[Playwright] 笔记已渲染，共 {count} 条")
                    break
                print(f"[Playwright] 等待笔记... ({(i+1)*3}s)")
                await page.evaluate("window.scrollBy(0, 200)")

            # 用 JS 提取笔记
            notes_data = await page.evaluate("""
                () => {
                    const results = [];
                    const items = document.querySelectorAll('section.note-item');
                    items.forEach(item => {
                        const titleEl = item.querySelector('.title');
                        const linkEl = item.querySelector('a');
                        const title = titleEl ? titleEl.innerText.trim() : '';
                        const href = linkEl ? linkEl.getAttribute('href') : '';
                        if (title && title.length > 3) {
                            results.push({ title, href });
                        }
                    });
                    return results;
                }
            """)
            print(f"[Playwright] JS 提取到 {len(notes_data)} 条")

            for item in notes_data[:max_notes]:
                href = item.get("href", "")
                url = f"https://www.xiaohongshu.com{href}" if href.startswith("/") else href
                notes.append({
                    "id": href.split("/")[-1] if href else "",
                    "title": item["title"],
                    "desc": "",
                    "author": "",
                    "likes": "0",
                    "comments": "0",
                    "cover": "",
                    "url": url,
                })

        except Exception as e:
            print(f"[Playwright] 错误: {e}")
        finally:
            if not use_existing:
                await browser.close()

    print(f"[Playwright] 共提取 {len(notes)} 条笔记")
    return notes


def search_notes_sync(keyword: str, max_notes: int = 10) -> list:
    return asyncio.run(search_xhs_notes(keyword, max_notes))
