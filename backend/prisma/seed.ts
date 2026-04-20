import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

// 标准中国儿童疫苗计划模板（供创建 Child 时使用）
export const CHINA_VACCINE_SCHEDULE: { name: string; scheduledMonths: number }[] = [
  { name: '乙型肝炎疫苗（HepB）第1剂', scheduledMonths: 0 },
  { name: '卡介苗（BCG）', scheduledMonths: 0 },
  { name: '乙型肝炎疫苗（HepB）第2剂', scheduledMonths: 1 },
  { name: '脊髓灰质炎灭活疫苗（IPV）第1剂', scheduledMonths: 2 },
  { name: '百白破疫苗（DTaP）第1剂', scheduledMonths: 3 },
  { name: '脊髓灰质炎减毒活疫苗（OPV）第2剂', scheduledMonths: 3 },
  { name: '百白破疫苗（DTaP）第2剂', scheduledMonths: 4 },
  { name: '脊髓灰质炎减毒活疫苗（OPV）第3剂', scheduledMonths: 4 },
  { name: '乙型肝炎疫苗（HepB）第3剂', scheduledMonths: 6 },
  { name: '百白破疫苗（DTaP）第3剂', scheduledMonths: 6 },
  { name: '乙型脑炎减毒活疫苗（JE-L）第1剂', scheduledMonths: 8 },
  { name: 'A群流脑多糖疫苗（MPSV-A）第1剂', scheduledMonths: 6 },
  { name: 'A群流脑多糖疫苗（MPSV-A）第2剂', scheduledMonths: 9 },
  { name: '麻腮风联合减毒活疫苗（MMR）第1剂', scheduledMonths: 8 },
  { name: '甲型肝炎减毒活疫苗（HepA-L）第1剂', scheduledMonths: 18 },
  { name: '百白破疫苗（DTaP）第4剂', scheduledMonths: 18 },
  { name: '麻腮风联合减毒活疫苗（MMR）第2剂', scheduledMonths: 18 },
  { name: '乙型脑炎减毒活疫苗（JE-L）第2剂', scheduledMonths: 24 },
  { name: 'A群C群流脑多糖疫苗（MPSV-AC）第1剂', scheduledMonths: 36 },
  { name: '甲型肝炎减毒活疫苗（HepA-L）第2剂', scheduledMonths: 24 },
  { name: 'A群C群流脑多糖疫苗（MPSV-AC）第2剂', scheduledMonths: 72 },
  { name: '白破疫苗（DT）加强剂', scheduledMonths: 72 },
  { name: '乙型脑炎减毒活疫苗（JE-L）第3剂', scheduledMonths: 72 },
]

async function main() {
  console.log('开始预置数据...')

  // 预置四个内置 AI 技能
  const builtinSkills = [
    {
      name: 'data_analysis',
      description: '分析儿童成长数据，识别异常趋势，生成数据洞察报告',
      triggerKeywords: ['分析', '数据', '趋势', '异常', '统计'],
      triggerSemantic: '当用户询问数据分析、成长趋势或异常检测时触发',
      inputSchema: {
        type: 'object',
        properties: {
          childId: { type: 'string', description: '儿童ID' },
          dataTypes: {
            type: 'array',
            items: { type: 'string', enum: ['growth', 'sleep', 'feed', 'mood'] },
            description: '需要分析的数据类型',
          },
          periodDays: { type: 'number', description: '分析周期（天数）', default: 30 },
        },
        required: ['childId'],
      },
      outputFormat: {
        type: 'object',
        properties: {
          summary: { type: 'string', description: '分析摘要' },
          anomalies: { type: 'array', description: '检测到的异常列表' },
          trends: { type: 'object', description: '各指标趋势' },
          recommendations: { type: 'array', description: '建议列表' },
        },
      },
      skillType: 'BUILTIN' as const,
      status: 'ENABLED' as const,
    },
    {
      name: 'report_generation',
      description: '根据儿童成长数据生成周报、月报等成长报告，包含 AI 叙述性文字',
      triggerKeywords: ['报告', '周报', '月报', '总结', '生成报告'],
      triggerSemantic: '当用户请求生成成长报告或总结时触发',
      inputSchema: {
        type: 'object',
        properties: {
          childId: { type: 'string', description: '儿童ID' },
          reportType: {
            type: 'string',
            enum: ['WEEKLY', 'MONTHLY', 'CUSTOM'],
            description: '报告类型',
          },
          periodStart: { type: 'string', format: 'date-time', description: '报告开始时间' },
          periodEnd: { type: 'string', format: 'date-time', description: '报告结束时间' },
          includeCharts: { type: 'boolean', description: '是否包含图表', default: true },
        },
        required: ['childId', 'reportType', 'periodStart', 'periodEnd'],
      },
      outputFormat: {
        type: 'object',
        properties: {
          reportId: { type: 'string', description: '生成的报告ID' },
          title: { type: 'string', description: '报告标题' },
          aiNarrative: { type: 'string', description: 'AI 生成的叙述性文字' },
          sections: { type: 'array', description: '报告各章节内容' },
          pdfUrl: { type: 'string', description: 'PDF 下载链接（异步生成后填充）' },
        },
      },
      skillType: 'BUILTIN' as const,
      status: 'ENABLED' as const,
    },
    {
      name: 'milestone_assessment',
      description: '评估儿童发育里程碑完成情况，对比同龄标准，给出发育建议',
      triggerKeywords: ['里程碑', '发育', '评估', '达标', '发展'],
      triggerSemantic: '当用户询问儿童发育情况、里程碑达成或发育评估时触发',
      inputSchema: {
        type: 'object',
        properties: {
          childId: { type: 'string', description: '儿童ID' },
          categories: {
            type: 'array',
            items: { type: 'string', enum: ['MOTOR', 'LANGUAGE', 'SOCIAL', 'COGNITIVE'] },
            description: '评估的里程碑类别',
          },
          ageMonths: { type: 'number', description: '评估时儿童月龄（不填则自动计算）' },
        },
        required: ['childId'],
      },
      outputFormat: {
        type: 'object',
        properties: {
          ageMonths: { type: 'number', description: '当前月龄' },
          overallStatus: {
            type: 'string',
            enum: ['ON_TRACK', 'AHEAD', 'DELAYED', 'NEEDS_ATTENTION'],
            description: '整体发育状态',
          },
          categoryResults: { type: 'object', description: '各类别评估结果' },
          achievedMilestones: { type: 'array', description: '已达成里程碑' },
          pendingMilestones: { type: 'array', description: '待达成里程碑' },
          suggestions: { type: 'array', description: '促进发育的建议' },
        },
      },
      skillType: 'BUILTIN' as const,
      status: 'ENABLED' as const,
    },
    {
      name: 'emotion_analysis',
      description: '分析儿童情绪记录和家长对话，识别情绪模式，提供情绪健康建议',
      triggerKeywords: ['情绪', '心情', '哭闹', '焦虑', '开心', '情感'],
      triggerSemantic: '当用户询问儿童情绪状态、情绪变化规律或情绪健康时触发',
      inputSchema: {
        type: 'object',
        properties: {
          childId: { type: 'string', description: '儿童ID' },
          periodDays: { type: 'number', description: '分析周期（天数）', default: 14 },
          includeConversation: {
            type: 'boolean',
            description: '是否结合对话记录分析',
            default: true,
          },
        },
        required: ['childId'],
      },
      outputFormat: {
        type: 'object',
        properties: {
          dominantMood: { type: 'string', description: '主要情绪状态' },
          moodDistribution: { type: 'object', description: '情绪分布统计' },
          moodTrend: {
            type: 'string',
            enum: ['IMPROVING', 'STABLE', 'DECLINING'],
            description: '情绪趋势',
          },
          triggers: { type: 'array', description: '可能的情绪触发因素' },
          suggestions: { type: 'array', description: '情绪健康建议' },
          alertLevel: {
            type: 'string',
            enum: ['NORMAL', 'ATTENTION', 'CONCERN'],
            description: '关注级别',
          },
        },
      },
      skillType: 'BUILTIN' as const,
      status: 'ENABLED' as const,
    },
  ]

  for (const skill of builtinSkills) {
    await prisma.aISkill.upsert({
      where: { name: skill.name },
      update: skill,
      create: skill,
    })
    console.log(`✓ 技能已预置: ${skill.name}`)
  }

  console.log('\n✅ 数据预置完成！')
  console.log(`   - ${builtinSkills.length} 个内置 AI 技能`)
  console.log(`   - ${CHINA_VACCINE_SCHEDULE.length} 条疫苗计划模板（作为常量导出，供创建 Child 时使用）`)
}

main()
  .catch((e) => {
    console.error('预置数据失败:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
