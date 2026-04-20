/**
 * 小红书数据采集服务
 * 通过调用本地 Python Flask 微服务（spider_xhs/server.py）获取数据
 * 再用 LLM 提取活动信息
 */
import axios from 'axios'
import llm, { LLM_MODEL } from '../lib/llm'

const XHS_SERVICE_URL = process.env.XHS_SERVICE_URL || 'http://localhost:5001'

export interface XHSNote {
  id: string
  title: string
  desc: string
  likes: string
  comments: string
  author: string
  cover: string
  url: string
  tags?: string[]
}

export interface ActivityEvent {
  title: string
  date: string
  location: string
  address: string
  price: string
  ageRange: string
  description: string
  sourceUrl: string
  lat?: number
  lng?: number
}

/**
 * 检查 Python 爬虫服务是否在线
 */
export async function checkXHSService(): Promise<boolean> {
  try {
    const { data } = await axios.get(`${XHS_SERVICE_URL}/health`, { timeout: 3000 })
    return data.status === 'ok' && data.cookie_configured
  } catch {
    return false
  }
}

/**
 * 搜索小红书笔记
 */
export async function searchXHSNotes(keyword: string, pageSize = 20): Promise<XHSNote[]> {
  const { data } = await axios.get(`${XHS_SERVICE_URL}/search`, {
    params: { keyword, page_size: pageSize },
    timeout: 30000,
  })
  return data.data || []
}

/**
 * 从小红书笔记中用 AI 提取活动信息
 */
async function extractActivitiesFromNotes(notes: XHSNote[], city: string): Promise<ActivityEvent[]> {
  if (notes.length === 0) return []

  const noteSummaries = notes
    .slice(0, 10)
    .map(n => `标题：${n.title}\n内容：${n.desc?.slice(0, 300)}\n链接：${n.url}`)
    .join('\n\n---\n\n')

  try {
    const resp = await llm.chat.completions.create({
      model: LLM_MODEL,
      messages: [
        {
          role: 'system',
          content: `你是一个专门从小红书笔记中提取亲子活动信息的助手。
从给定的笔记内容中提取所有亲子活动信息，以 JSON 数组格式返回。
每个活动包含：
- title: 活动名称
- date: 活动日期（如"2025年4月20日"或"每周末"）
- location: 场所名称
- address: 详细地址（${city}的地址）
- price: 费用（如"免费"、"50元/人"）
- ageRange: 适合年龄（如"2-6岁"）
- description: 活动简介（50字以内）
- sourceUrl: 来源链接

若笔记中没有明确的亲子活动信息，跳过该笔记。
只返回 JSON 数组，不要其他文字。`,
        },
        {
          role: 'user',
          content: `城市：${city}\n\n以下是小红书笔记内容：\n\n${noteSummaries}`,
        },
      ],
      temperature: 0.1,
      max_tokens: 2000,
    })

    const text = resp.choices[0]?.message?.content || '[]'
    const jsonMatch = text.match(/\[[\s\S]*\]/)
    if (!jsonMatch) return []
    return JSON.parse(jsonMatch[0]) as ActivityEvent[]
  } catch (err) {
    console.warn('AI 提取活动失败:', (err as Error).message)
    return []
  }
}

/**
 * 高德地图地理编码
 */
async function geocodeAddress(address: string, city: string): Promise<{ lat: number; lng: number } | null> {
  const amapKey = process.env.AMAP_KEY
  if (!amapKey || !address) return null

  try {
    const { data } = await axios.get('https://restapi.amap.com/v3/geocode/geo', {
      params: { key: amapKey, address: `${city}${address}`, city },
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
 * 主入口：搜索小红书亲子活动，AI 解析，返回结构化活动列表
 */
export async function fetchXHSFamilyEvents(
  city: string,
  ageMonths?: number,
): Promise<{ events: ActivityEvent[]; source: 'xhs' | 'ai_fallback'; error?: string }> {
  // 检查爬虫服务
  const serviceOnline = await checkXHSService()

  if (!serviceOnline) {
    return {
      events: [],
      source: 'ai_fallback',
      error: 'XHS_SERVICE_OFFLINE',
    }
  }

  try {
    // 搜索关键词
    const ageDesc = ageMonths ? `${Math.floor(ageMonths / 12)}岁` : '宝宝'
    const keywords = [
      `${city}亲子活动本周末`,
      `${city}${ageDesc}活动`,
      `${city}儿童活动`,
    ]

    const allNotes: XHSNote[] = []
    for (const kw of keywords.slice(0, 2)) {
      const notes = await searchXHSNotes(kw, 15)
      allNotes.push(...notes)
      // 去重
      const seen = new Set<string>()
      const unique = allNotes.filter(n => {
        if (seen.has(n.id)) return false
        seen.add(n.id)
        return true
      })
      allNotes.length = 0
      allNotes.push(...unique)
    }

    if (allNotes.length === 0) {
      return { events: [], source: 'xhs', error: 'NO_NOTES_FOUND' }
    }

    // AI 提取活动信息
    const events = await extractActivitiesFromNotes(allNotes, city)

    // 地理编码
    for (const event of events) {
      if (event.address || event.location) {
        const coords = await geocodeAddress(event.address || event.location, city)
        if (coords) {
          event.lat = coords.lat
          event.lng = coords.lng
        }
      }
    }

    return { events, source: 'xhs' }
  } catch (err) {
    return {
      events: [],
      source: 'ai_fallback',
      error: (err as Error).message,
    }
  }
}
