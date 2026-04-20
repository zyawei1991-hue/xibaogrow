import { Response } from 'express'
import llm, { LLM_MODEL } from '../lib/llm'
import { MemoryService } from './MemoryService'
import { SkillService } from './SkillService'
import { ExtractionService } from './ExtractionService'
import { emitToFamily } from '../lib/socket'
import prisma from '../lib/prisma'
import type { AISkill } from '@prisma/client'

function sseWrite(res: Response, data: object): void {
  res.write(`data: ${JSON.stringify(data)}\n\n`)
}

export class AIBrainService {
  /**
   * 核心方法：处理用户消息，SSE 流式响应
   */
  static async processMessage(
    childId: string,
    sessionId: string,
    message: string,
    userId: string,
    res: Response,
  ): Promise<void> {
    // 设置 SSE headers
    res.setHeader('Content-Type', 'text/event-stream')
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('Connection', 'keep-alive')
    res.flushHeaders()

    try {
      // 1. 加载记忆
      const memory = await MemoryService.loadMemory(childId)

      // 2. 加载技能注册表，匹配技能
      const skills = await SkillService.loadSkillRegistry()
      const matchedSkills = SkillService.matchSkills(message, skills)

      // 3. 构建系统提示
      const systemPrompt = AIBrainService.buildSystemPrompt(memory, matchedSkills)

      // 4. 构建消息历史
      const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
        { role: 'system', content: systemPrompt },
        ...memory.recentContext
          .slice(-10)
          .map((c) => ({ role: c.role as 'user' | 'assistant', content: c.content })),
        { role: 'user', content: message },
      ]

      // 5. 调用技能（如有匹配）
      let skillResults = ''
      const child = await prisma.child.findUnique({
        where: { id: childId },
        select: { familySpaceId: true },
      })

      for (const skill of matchedSkills.slice(0, 2)) {
        if (child) {
          emitToFamily(child.familySpaceId, 'skill:invoking', {
            skillName: skill.name,
            childId,
          })
        }
        sseWrite(res, { type: 'skill_start', skillName: skill.name })

        const result = await AIBrainService.invokeSkill(skill, childId, message)

        if (child) {
          emitToFamily(child.familySpaceId, 'skill:done', {
            skillName: skill.name,
            childId,
          })
        }

        if (result.success) {
          skillResults += `\n\n[${skill.name}结果]：${result.output}`
          await SkillService.logInvocation(
            skill.id,
            childId,
            message.slice(0, 100),
            message,
            result.output,
            result.durationMs,
            true,
          )
        } else {
          await SkillService.logInvocation(
            skill.id,
            childId,
            message.slice(0, 100),
            message,
            result.output,
            result.durationMs,
            false,
            result.output,
          )
        }
      }

      // 若有技能结果，注入到消息中
      if (skillResults) {
        messages.push({
          role: 'assistant',
          content: `我已查询了相关数据：${skillResults}\n\n请根据以上数据回答用户问题。`,
        })
        messages.push({ role: 'user', content: '请根据以上数据给出回答。' })
      }

      // 6. 尝试提取结构化数据
      const extracted = await ExtractionService.extractFromMessage(message, childId)
      if (extracted.length > 0) {
        sseWrite(res, { type: 'extraction', records: extracted })
      }

      // 7. LLM 流式响应
      let fullResponse = ''
      try {
        const stream = await llm.chat.completions.create({
          model: LLM_MODEL,
          messages,
          stream: true,
          max_tokens: 1000,
        })

        for await (const chunk of stream) {
          const delta = chunk.choices[0]?.delta?.content ?? ''
          if (delta) {
            fullResponse += delta
            sseWrite(res, { type: 'chunk', content: delta })
          }
        }
      } catch {
        sseWrite(res, {
          type: 'error',
          content: 'AI服务暂时不可用，请稍后重试。',
          code: 'AI_SERVICE_UNAVAILABLE',
        })
        sseWrite(res, { type: 'done' })
        res.end()
        return
      }

      sseWrite(res, { type: 'done' })
      res.end()

      // 8. 异步保存对话上下文
      Promise.all([
        MemoryService.saveContext(childId, sessionId, 'user', message),
        MemoryService.saveContext(childId, sessionId, 'assistant', fullResponse),
      ]).catch(() => {/* ignore */})
    } catch (err) {
      sseWrite(res, {
        type: 'error',
        content: '服务异常，请稍后重试。',
        code: 'INTERNAL_ERROR',
      })
      sseWrite(res, { type: 'done' })
      res.end()
    }
  }

  private static buildSystemPrompt(
    memory: { profileSummary: string; parentPreferences: Record<string, unknown> },
    skills: AISkill[],
  ): string {
    const skillDescriptions =
      skills.length > 0
        ? skills.map((s) => `- ${s.name}：${s.description}`).join('\n')
        : '暂无可用技能'

    const prefsText =
      Object.keys(memory.parentPreferences).length > 0
        ? JSON.stringify(memory.parentPreferences)
        : '暂无记录'

    return `你是喜宝的专属育儿AI助手，名字叫"喜宝智脑"。

宝宝信息：${memory.profileSummary || '暂无档案摘要'}

家长偏好：${prefsText}

你有以下技能可以调用：
${skillDescriptions}

请用温暖、口语化的中文回答，区分"基于宝宝实际数据"和"通用育儿知识"。
回答要简洁、实用，避免过于专业的医学术语。
如果涉及医疗问题，请建议家长咨询专业医生。`
  }

  private static async invokeSkill(
    skill: AISkill,
    childId: string,
    message: string,
  ): Promise<{ success: boolean; output: string; durationMs: number }> {
    const name = skill.name.toLowerCase()

    if (name.includes('数据分析') || name.includes('data_analysis')) {
      return SkillService.invokeDataAnalysis(childId, { question: message })
    }
    if (name.includes('报告') || name.includes('report')) {
      return SkillService.invokeReportGeneration(childId, {})
    }
    if (name.includes('里程碑') || name.includes('milestone')) {
      return SkillService.invokeMilestoneEvaluation(childId)
    }
    if (name.includes('情绪') || name.includes('mood')) {
      return SkillService.invokeMoodAnalysis(childId)
    }
    if (name.includes('weekend_trip') || name.includes('出游')) {
      return SkillService.invokeSceneWeekendTrip(childId)
    }
    if (name.includes('car_time') || name.includes('车上')) {
      return SkillService.invokeSceneCarTime(childId)
    }
    if (name.includes('home_play') || name.includes('在家')) {
      return SkillService.invokeSceneHomePlay(childId)
    }
    if (name.includes('bedtime') || name.includes('睡前')) {
      return SkillService.invokeSceneBedtime(childId)
    }

    return { success: false, output: '未知技能', durationMs: 0 }
  }
}

export default AIBrainService
