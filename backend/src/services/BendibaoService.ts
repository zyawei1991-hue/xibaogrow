import axios from 'axios'
import * as cheerio from 'cheerio'
import llm, { LLM_MODEL } from '../lib/llm'

export interface ActivityEvent {
  title: string
  date: string        // 活动日期描述，如 "2025年4月20日"
  location: string    // 地点名称
  address: string     // 详细地址
  price: string       // 费用描述
  ageRange: string    // 适合年龄
  description: string // 活动简介
  sourceUrl: string   // 原文链接
  lat?: number        // 高德地理编码后的纬度
  lng?: number        // 高德地理编码后的经度
}

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'zh-CN,zh;q=0.9',
  'Referer': 'https://sh.bendibao.com/',
}

/**
 * 爬取上海本地宝亲子活动列表页，获取文章链接
 */
async function fetchArticleLinks(): Promise<{ title: string; url: string }[]> {
  const urls = [
    'https://sh.bendibao.com/tour/qinzi/',
    'https://sh.bendibao.com/news/qinzihuodong/',
  ]

  const links: { title: string; url: string }[] = []

  for (const url of urls) {
    try {
      const { data } = await axios.get(url, { headers: HEADERS, timeout: 10000 })
      const $ = cheerio.load(data)

      // 本地宝文章列表通用选择器
      $('a').each((_, el) => {
        const href = $(el).attr('href') || ''
        const title = $(el).text().trim()
        if (
          title.length > 10 &&
          (href.includes('sh.bendibao.com') || href.startsWith('/')) &&
          (title.includes('活动') || title.includes('亲子') || title.includes('儿童') ||
           title.includes('宝宝') || title.includes('周末') || title.includes('游乐'))
        ) {
          const fullUrl = href.startsWith('http') ? href : `https://sh.bendibao.com${href}`
          if (!links.find(l => l.url === fullUrl)) {
            links.push({ title, url: fullUrl })
          }
        }
      })
    } catch (err) {
      console.warn(`爬取 ${url} 失败:`, (err as Error).message)
    }
  }

  return links.slice(0, 10) // 最多取 10 篇
}

/**
 * 爬取单篇文章正文
 */
async function fetchArticleContent(url: string): Promise<string> {
  try {
    const { data } = await axios.get(url, { headers: HEADERS, timeout: 10000 })
    const $ = cheerio.load(data)

    // 移除脚本、样式、导航等无关内容
    $('script, style, nav, header, footer, .ad, .advertisement').remove()

    // 提取正文区域
    const content = $('.article-content, .content, .detail-content, #content, .main-content, article')
      .first()
      .text()
      .replace(/\s+/g, ' ')
      .trim()

    return content || $('body').text().replace(/\s+/g, ' ').trim().slice(0, 3000)
  } catch {
    return ''
  }
}

/**
 * 用 AI 从文章内容中提取结构化活动信息
 */
async function extractEventsFromContent(
  content: string,
  sourceUrl: string,
  title: string,
): Promise<ActivityEvent[]> {
  if (!content || content.length < 50) return []

  try {
    const response = await llm.chat.completions.create({
      model: LLM_MODEL,
      messages: [
        {
          role: 'system',
          content: `你是一个专门提取亲子活动信息的助手。从给定的文章内容中提取所有亲子活动信息，以 JSON 数组格式返回。
每个活动包含以下字段：
- title: 活动名称
- date: 活动日期（尽量具体，如"2025年4月20日"或"每周六日"）
- location: 场所名称（如"上海自然博物馆"）
- address: 详细地址（尽量包含区和街道）
- price: 费用（如"免费"、"50元/人"）
- ageRange: 适合年龄（如"2-6岁"）
- description: 活动简介（50字以内）

如果文章中没有明确的亲子活动信息，返回空数组 []。
只返回 JSON，不要其他文字。`,
        },
        {
          role: 'user',
          content: `文章标题：${title}\n\n文章内容：${content.slice(0, 2000)}`,
        },
      ],
      temperature: 0.1,
      max_tokens: 1500,
    })

    const text = response.choices[0]?.message?.content || '[]'
    const jsonMatch = text.match(/\[[\s\S]*\]/)
    if (!jsonMatch) return []

    const events = JSON.parse(jsonMatch[0]) as Omit<ActivityEvent, 'sourceUrl'>[]
    return events.map(e => ({ ...e, sourceUrl }))
  } catch (err) {
    console.warn('AI 提取活动失败:', (err as Error).message)
    return []
  }
}

/**
 * 高德地图地理编码
 */
async function geocodeAddress(address: string, location: string): Promise<{ lat: number; lng: number } | null> {
  const amapKey = process.env.AMAP_KEY
  if (!amapKey) return null

  try {
    const query = address || location
    const { data } = await axios.get('https://restapi.amap.com/v3/geocode/geo', {
      params: { key: amapKey, address: `上海${query}`, city: '上海' },
      timeout: 5000,
    })

    if (data.status === '1' && data.geocodes?.length > 0) {
      const [lng, lat] = data.geocodes[0].location.split(',').map(Number)
      return { lat, lng }
    }
  } catch {
    // 地理编码失败不影响主流程
  }
  return null
}

/**
 * 主入口：爬取本地宝活动，AI 解析，返回结构化活动列表
 */
export async function fetchShanghaiFamilyEvents(ageMonths?: number): Promise<ActivityEvent[]> {
  const links = await fetchArticleLinks()
  if (links.length === 0) {
    // 爬取失败时，用 AI 生成推荐
    return generateAIRecommendations(ageMonths)
  }

  const allEvents: ActivityEvent[] = []

  for (const link of links.slice(0, 5)) {
    const content = await fetchArticleContent(link.url)
    const events = await extractEventsFromContent(content, link.url, link.title)
    allEvents.push(...events)
  }

  // 地理编码
  for (const event of allEvents) {
    if (event.address || event.location) {
      const coords = await geocodeAddress(event.address, event.location)
      if (coords) {
        event.lat = coords.lat
        event.lng = coords.lng
      }
    }
  }

  // 如果爬取结果太少，补充 AI 推荐
  if (allEvents.length < 3) {
    const aiEvents = await generateAIRecommendations(ageMonths)
    allEvents.push(...aiEvents)
  }

  return allEvents
}

/**
 * 备用：AI 直接生成上海亲子活动推荐
 */
async function generateAIRecommendations(ageMonths?: number): Promise<ActivityEvent[]> {
  const ageDesc = ageMonths ? `${ageMonths}个月（约${Math.floor(ageMonths / 12)}岁${ageMonths % 12}个月）` : '2-3岁'

  try {
    const response = await llm.chat.completions.create({
      model: LLM_MODEL,
      messages: [
        {
          role: 'system',
          content: `你是上海亲子活动专家。请推荐5个适合本周末带 ${ageDesc} 宝宝参加的上海亲子活动或场所。
以 JSON 数组格式返回，每个活动包含：title, date, location, address, price, ageRange, description, sourceUrl（填"AI推荐"）。
地址要尽量真实具体（上海真实存在的场所）。只返回 JSON。`,
        },
        { role: 'user', content: '请推荐本周末上海亲子活动' },
      ],
      temperature: 0.7,
      max_tokens: 1500,
    })

    const text = response.choices[0]?.message?.content || '[]'
    const jsonMatch = text.match(/\[[\s\S]*\]/)
    if (!jsonMatch) return []

    const events = JSON.parse(jsonMatch[0]) as ActivityEvent[]

    // 对 AI 推荐的地址也做地理编码
    for (const event of events) {
      const coords = await geocodeAddress(event.address, event.location)
      if (coords) {
        event.lat = coords.lat
        event.lng = coords.lng
      }
    }

    return events
  } catch {
    return []
  }
}
