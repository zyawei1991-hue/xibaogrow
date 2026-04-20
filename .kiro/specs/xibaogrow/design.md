# 技术设计文档：喜宝成长（xibaogrow）

## 1. 系统架构概览

### 1.1 整体架构

喜宝成长采用前后端分离的单体后端架构，以 AI 育儿智脑为核心服务，通过 WebSocket 实现实时推送，Redis 承担缓存与消息队列职责。

```mermaid
graph TB
    subgraph 客户端
        FE[React + TypeScript<br/>Vite + TailwindCSS]
    end

    subgraph 后端服务
        API[Express REST API<br/>Node.js + TypeScript]
        WS[Socket.io<br/>WebSocket 服务]
        AI[AI 育儿智脑<br/>AIBrainService]
        SCHED[定时任务调度器<br/>node-cron]
        EXPORT[导出服务<br/>PDF / JSON]
    end

    subgraph 数据层
        PG[(PostgreSQL<br/>主数据库)]
        REDIS[(Redis<br/>缓存 + 队列)]
        VEC[(向量数据库<br/>长期记忆存储)]
    end

    subgraph 外部服务
        LLM[LLM API<br/>OpenAI / 国内大模型]
        PUSH[浏览器推送<br/>Web Push API]
    end

    FE <-->|HTTP REST| API
    FE <-->|WebSocket| WS
    API --> AI
    API --> PG
    API --> REDIS
    AI --> LLM
    AI --> VEC
    AI --> PG
    SCHED --> AI
    SCHED --> PG
    WS --> REDIS
    EXPORT --> PG
```

### 1.2 部署架构

```mermaid
graph LR
    subgraph Docker Compose
        FE_C[frontend:3000<br/>Nginx + React]
        BE_C[backend:4000<br/>Node.js]
        PG_C[postgres:5432]
        REDIS_C[redis:6379]
    end
    FE_C -->|proxy /api| BE_C
    BE_C --> PG_C
    BE_C --> REDIS_C
```

---

## 2. 前端架构设计

### 2.1 页面结构

```
src/
├── pages/
│   ├── LoginPage.tsx          # 登录
│   ├── RegisterPage.tsx       # 注册
│   ├── DashboardPage.tsx      # 首页（场景助手入口 + 快捷概览）
│   ├── DailyLogPage.tsx       # 日常记录（日历视图 + 详情）
│   ├── GrowthPage.tsx         # 成长曲线（图表 + 记录列表）
│   ├── MilestonePage.tsx      # 发育里程碑
│   ├── VaccinePage.tsx        # 疫苗计划
│   ├── HealthPage.tsx         # 健康管理（就医 + 过敏）
│   ├── AIBrainPage.tsx        # AI 对话主界面
│   ├── SceneAssistantPage.tsx # 场景助手详情页
│   ├── ReportsPage.tsx        # 成长报告列表与详情
│   ├── RemindersPage.tsx      # 提醒管理
│   ├── FamilyPage.tsx         # 家庭成员管理
│   ├── SkillsPage.tsx         # 技能管理（Admin）
│   └── SettingsPage.tsx       # 账户设置
├── components/
│   ├── Layout.tsx             # 主布局（侧边栏 + 顶栏）
│   ├── ChildSelector.tsx      # 儿童档案切换器
│   ├── chat/
│   │   ├── ChatWindow.tsx     # 对话窗口容器
│   │   ├── MessageBubble.tsx  # 消息气泡
│   │   ├── RecordCard.tsx     # 已记录卡片
│   │   └── ExtractionConfirmation.tsx  # 提取确认卡片
│   ├── growth/
│   │   ├── GrowthChart.tsx    # WHO 标准曲线图（Recharts）
│   │   └── PercentileLabel.tsx
│   ├── scene/
│   │   ├── SceneCard.tsx      # 场景入口卡片
│   │   └── SceneSuggestion.tsx
│   └── notifications/
│       └── InsightBanner.tsx  # 主动洞察横幅
├── store/
│   ├── auth.ts                # 认证状态（Zustand）
│   ├── child.ts               # 当前选中儿童
│   ├── chat.ts                # 对话状态
│   └── notifications.ts       # 通知状态
├── hooks/
│   ├── useWebSocket.ts        # WebSocket 连接管理
│   ├── useChildData.ts        # 儿童数据 React Query hooks
│   └── useAIBrain.ts          # AI 对话 hooks
└── lib/
    ├── api.ts                 # Axios 实例 + 拦截器
    └── queryClient.ts         # React Query 配置
```

### 2.2 状态管理策略

- **Zustand**：全局持久化状态（认证信息、当前选中 Child、WebSocket 连接状态）
- **React Query**：服务端数据缓存（成长记录、日常记录、里程碑等），自动失效与重新获取
- **本地组件状态**：表单、UI 交互状态

```mermaid
graph LR
    WS[WebSocket 事件] -->|invalidateQueries| RQ[React Query Cache]
    RQ -->|自动重新获取| API[REST API]
    ZS[Zustand Store] -->|auth token| API
```

### 2.3 实时数据刷新策略

当 WebSocket 收到 `data:updated` 事件时，根据事件中的 `resourceType` 字段调用 `queryClient.invalidateQueries`，触发对应页面数据的后台刷新，以非打断方式通知用户。

---

## 3. 后端架构设计

### 3.1 目录结构

```
src/
├── routes/
│   ├── auth.ts
│   ├── children.ts
│   ├── growth.ts
│   ├── logs.ts
│   ├── vaccines.ts
│   ├── milestones.ts
│   ├── health.ts          # 就医记录 + 过敏档案
│   ├── reminders.ts
│   ├── family.ts
│   ├── ai.ts              # AI 对话接口
│   ├── skills.ts          # 技能管理
│   ├── reports.ts         # 成长报告
│   └── export.ts          # 数据导出
├── services/
│   ├── AIBrainService.ts  # AI 智脑核心
│   ├── MemoryService.ts   # 长期记忆管理
│   ├── SkillService.ts    # 技能注册与调用
│   ├── InsightService.ts  # 主动洞察调度
│   ├── ExtractionService.ts # 对话数据提取
│   ├── ReportService.ts   # 报告生成
│   ├── ExportService.ts   # 数据导出
│   ├── ReminderService.ts # 提醒调度
│   ├── WHOService.ts      # WHO 标准数据与百分位计算
│   └── NotificationService.ts # 站内消息推送
├── middleware/
│   ├── auth.ts            # JWT 验证
│   ├── permission.ts      # 角色权限检查
│   └── rateLimit.ts       # 登录频率限制
├── lib/
│   ├── prisma.ts
│   ├── redis.ts
│   └── socket.ts          # Socket.io 实例
└── scheduler/
    └── index.ts           # node-cron 定时任务注册
```

### 3.2 REST API 设计

| 方法 | 路径 | 描述 |
|------|------|------|
| POST | /api/auth/register | 注册 |
| POST | /api/auth/login | 登录 |
| POST | /api/auth/refresh | 刷新令牌 |
| POST | /api/auth/logout | 登出 |
| GET/POST | /api/family | 家庭空间管理 |
| POST | /api/family/invite | 生成邀请链接 |
| POST | /api/family/join | 通过邀请加入 |
| GET/POST | /api/children | 儿童档案 |
| GET/PUT/DELETE | /api/children/:id | 儿童档案操作 |
| GET/POST | /api/children/:id/growth | 成长记录 |
| GET/POST | /api/children/:id/logs | 日常记录 |
| GET/POST | /api/children/:id/vaccines | 疫苗记录 |
| GET/POST | /api/children/:id/milestones | 里程碑 |
| GET/POST | /api/children/:id/medical | 就医记录 |
| GET/POST | /api/children/:id/allergies | 过敏档案 |
| GET/POST | /api/children/:id/reminders | 提醒 |
| POST | /api/ai/chat | AI 对话（流式） |
| POST | /api/ai/extract/confirm | 确认提取记录 |
| GET/POST | /api/skills | 技能列表与创建 |
| PUT/DELETE | /api/skills/:id | 技能更新与删除 |
| GET | /api/skills/:id/logs | 技能调用日志 |
| GET | /api/children/:id/reports | 成长报告列表 |
| POST | /api/children/:id/reports/generate | 生成自定义报告 |
| POST | /api/children/:id/export | 数据导出 |
| GET | /api/notifications | 站内消息列表 |

### 3.3 权限中间件

```typescript
// 角色层级：admin > member
// admin：创建/删除 Child、管理成员、管理技能
// member：查看所有数据、创建记录、不可删除他人记录
```

---

## 4. 数据库设计

### 4.1 完整 Prisma Schema

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ─── 用户与家庭 ───────────────────────────────────────────────

model User {
  id                String          @id @default(cuid())
  email             String          @unique
  password          String
  name              String
  emailVerified     Boolean         @default(false)
  loginFailCount    Int             @default(0)
  lockedUntil       DateTime?
  createdAt         DateTime        @default(now())
  updatedAt         DateTime        @updatedAt
  familyMemberships FamilyMember[]
  notifications     Notification[]
  preferences       UserPreference?
}

model FamilySpace {
  id        String         @id @default(cuid())
  name      String
  createdAt DateTime       @default(now())
  members   FamilyMember[]
  children  Child[]
  invites   FamilyInvite[]
}

model FamilyMember {
  id            String      @id @default(cuid())
  userId        String
  familySpaceId String
  role          FamilyRole  @default(MEMBER)
  lastActiveAt  DateTime    @default(now())
  user          User        @relation(fields: [userId], references: [id])
  familySpace   FamilySpace @relation(fields: [familySpaceId], references: [id])

  @@unique([userId, familySpaceId])
}

enum FamilyRole {
  ADMIN
  MEMBER
}

model FamilyInvite {
  id            String      @id @default(cuid())
  familySpaceId String
  token         String      @unique @default(cuid())
  expiresAt     DateTime
  usedAt        DateTime?
  createdAt     DateTime    @default(now())
  familySpace   FamilySpace @relation(fields: [familySpaceId], references: [id])
}

// ─── 儿童档案 ─────────────────────────────────────────────────

model Child {
  id              String          @id @default(cuid())
  familySpaceId   String
  name            String
  birthDate       DateTime
  gender          Gender
  avatar          String?
  createdAt       DateTime        @default(now())
  updatedAt       DateTime        @updatedAt
  familySpace     FamilySpace     @relation(fields: [familySpaceId], references: [id])
  growthRecords   GrowthRecord[]
  dailyLogs       DailyLog[]
  vaccines        VaccineRecord[]
  milestones      Milestone[]
  medicalRecords  MedicalRecord[]
  allergies       AllergyProfile[]
  reminders       Reminder[]
  reports         GrowthReport[]
  insights        ProactiveInsight[]
  memory          ChildMemory?
  sceneHistories  SceneHistory[]
}

enum Gender {
  MALE
  FEMALE
}

// ─── 成长记录 ─────────────────────────────────────────────────

model GrowthRecord {
  id             String   @id @default(cuid())
  childId        String
  date           DateTime
  height         Float?   // cm, 30-200
  weight         Float?   // kg, 0.5-100
  headCirc       Float?   // cm, 20-65
  heightPct      Float?   // 百分位数
  weightPct      Float?   // 百分位数
  headCircPct    Float?   // 百分位数
  note           String?
  createdAt      DateTime @default(now())
  createdBy      String
  child          Child    @relation(fields: [childId], references: [id], onDelete: Cascade)
}

// ─── 日常记录 ─────────────────────────────────────────────────

model DailyLog {
  id        String      @id @default(cuid())
  childId   String
  type      LogType
  startTime DateTime
  endTime   DateTime?
  data      Json        // 各类型的结构化数据
  note      String?
  createdAt DateTime    @default(now())
  createdBy String
  child     Child       @relation(fields: [childId], references: [id], onDelete: Cascade)
}

enum LogType {
  FEED
  SLEEP
  DIAPER
  MOOD
}

// data 字段 JSON 结构示例：
// FEED:   { feedType: "breast|formula|solid|water", amount: number, unit: "ml|g" }
// SLEEP:  { quality: 1-5, duration: number }  (duration 由 endTime-startTime 计算)
// DIAPER: { count: number, consistency: string, color: string }
// MOOD:   { level: 1-5 }

// ─── 健康管理 ─────────────────────────────────────────────────

model VaccineRecord {
  id          String         @id @default(cuid())
  childId     String
  name        String
  scheduledAt DateTime
  completedAt DateTime?
  hospital    String?
  batchNo     String?
  status      VaccineStatus  @default(PENDING)
  note        String?
  child       Child          @relation(fields: [childId], references: [id], onDelete: Cascade)
}

enum VaccineStatus {
  PENDING
  COMPLETED
  OVERDUE
}

model MedicalRecord {
  id          String   @id @default(cuid())
  childId     String
  visitDate   DateTime
  hospital    String
  chiefComplaint String
  diagnosis   String?
  prescription String?
  note        String?
  createdAt   DateTime @default(now())
  createdBy   String
  child       Child    @relation(fields: [childId], references: [id], onDelete: Cascade)
}

model AllergyProfile {
  id           String        @id @default(cuid())
  childId      String
  allergen     String
  allergyType  AllergyType
  reaction     String
  severity     AllergySeverity
  createdAt    DateTime      @default(now())
  child        Child         @relation(fields: [childId], references: [id], onDelete: Cascade)
}

enum AllergyType {
  FOOD
  DRUG
  ENVIRONMENT
}

enum AllergySeverity {
  MILD
  MODERATE
  SEVERE
}

// ─── 发育里程碑 ───────────────────────────────────────────────

model Milestone {
  id            String          @id @default(cuid())
  childId       String
  title         String
  description   String?
  category      MilestoneCategory
  targetAgeMin  Int             // 目标月龄下限
  targetAgeMax  Int             // 目标月龄上限
  isCustom      Boolean         @default(false)
  isPreset      Boolean         @default(true)
  achievedAt    DateTime?
  achievedNote  String?
  achievedAge   Int?            // 达成时月龄
  createdAt     DateTime        @default(now())
  child         Child           @relation(fields: [childId], references: [id], onDelete: Cascade)
}

enum MilestoneCategory {
  MOTOR
  LANGUAGE
  SOCIAL
  COGNITIVE
}

// ─── 提醒系统 ─────────────────────────────────────────────────

model Reminder {
  id           String         @id @default(cuid())
  childId      String?
  familySpaceId String
  title        String
  triggerAt    DateTime
  repeatRule   RepeatRule     @default(ONCE)
  isCompleted  Boolean        @default(false)
  completedAt  DateTime?
  isSystem     Boolean        @default(false)  // 系统自动创建
  createdBy    String
  createdAt    DateTime       @default(now())
  child        Child?         @relation(fields: [childId], references: [id], onDelete: SetNull)
}

enum RepeatRule {
  ONCE
  DAILY
  WEEKLY
  MONTHLY
}

// ─── 通知系统 ─────────────────────────────────────────────────

model Notification {
  id        String           @id @default(cuid())
  userId    String
  type      NotificationType
  title     String
  body      String
  data      Json?            // 关联资源信息（如 reportId、insightId）
  isRead    Boolean          @default(false)
  createdAt DateTime         @default(now())
  user      User             @relation(fields: [userId], references: [id])
}

enum NotificationType {
  ANOMALY_ALERT
  PROACTIVE_INSIGHT
  REPORT_READY
  VACCINE_REMINDER
  CUSTOM_REMINDER
  SYSTEM
}

// ─── AI 智脑 ──────────────────────────────────────────────────

model ChildMemory {
  id                  String   @id @default(cuid())
  childId             String   @unique
  profileSummary      String   // 宝宝档案记忆摘要（全量）
  parentPreferences   Json     @default("{}") // 家长偏好记忆
  updatedAt           DateTime @updatedAt
  child               Child    @relation(fields: [childId], references: [id], onDelete: Cascade)
}

model ConversationContext {
  id          String   @id @default(cuid())
  childId     String
  sessionId   String
  role        String   // user | assistant
  content     String
  summary     String?  // AI 提炼的关键信息摘要
  createdAt   DateTime @default(now())

  @@index([childId, createdAt])
}

model AISkill {
  id              String        @id @default(cuid())
  name            String        @unique
  description     String
  triggerKeywords String[]      // 触发关键词列表
  triggerSemantic String?       // 语义触发描述
  inputSchema     Json          // 输入参数定义
  outputFormat    Json          // 输出格式定义
  skillType       SkillType     @default(CUSTOM)
  status          SkillStatus   @default(ENABLED)
  apiEndpoint     String?       // CustomSkill 调用端点
  queryLogic      String?       // 数据查询逻辑描述
  lastInvokedAt   DateTime?
  createdAt       DateTime      @default(now())
  updatedAt       DateTime      @updatedAt
  invocationLogs  SkillInvocationLog[]
}

enum SkillType {
  BUILTIN
  CUSTOM
}

enum SkillStatus {
  ENABLED
  DISABLED
}

model SkillInvocationLog {
  id              String   @id @default(cuid())
  skillId         String
  childId         String?
  triggerReason   String   @db.VarChar(100)
  inputSummary    String?
  outputSummary   String?  @db.VarChar(200)
  durationMs      Int
  success         Boolean  @default(true)
  errorMessage    String?
  createdAt       DateTime @default(now())
  skill           AISkill  @relation(fields: [skillId], references: [id])

  @@index([skillId, createdAt])
}

model ProactiveInsight {
  id          String      @id @default(cuid())
  childId     String
  type        InsightType
  title       String
  body        String
  dataEvidence Json?      // 数据依据
  isRead      Boolean     @default(false)
  createdAt   DateTime    @default(now())
  child       Child       @relation(fields: [childId], references: [id], onDelete: Cascade)
}

enum InsightType {
  ANOMALY_WEIGHT
  ANOMALY_SLEEP
  ANOMALY_MOOD
  ANOMALY_FEED
  MILESTONE_REMINDER
  VACCINE_OVERDUE
  WEEKLY_HIGHLIGHT
  DEVELOPMENT_NODE
}

model GrowthReport {
  id          String       @id @default(cuid())
  childId     String
  type        ReportType
  periodStart DateTime
  periodEnd   DateTime
  content     Json         // 报告结构化内容
  aiNarrative String       // AI 文字叙述
  status      ReportStatus @default(GENERATING)
  pdfUrl      String?
  createdAt   DateTime     @default(now())
  child       Child        @relation(fields: [childId], references: [id], onDelete: Cascade)
}

enum ReportType {
  WEEKLY
  MONTHLY
  CUSTOM
}

enum ReportStatus {
  GENERATING
  READY
  FAILED
}

// ─── 场景助手 ─────────────────────────────────────────────────

model SceneHistory {
  id              String    @id @default(cuid())
  childId         String
  sceneType       String    // weekend_trip | car_time | home_play | bedtime | custom
  suggestionSummary String
  userActions     Json      @default("{}") // { saved: [], played: [], ignored: [] }
  createdAt       DateTime  @default(now())
  child           Child     @relation(fields: [childId], references: [id], onDelete: Cascade)

  @@index([childId, sceneType, createdAt])
}

// ─── 数据导出 ─────────────────────────────────────────────────

model ExportTask {
  id          String       @id @default(cuid())
  childId     String
  requestedBy String
  format      ExportFormat
  status      ExportStatus @default(PENDING)
  fileUrl     String?
  expiresAt   DateTime?
  createdAt   DateTime     @default(now())
}

enum ExportFormat {
  PDF
  JSON
}

enum ExportStatus {
  PENDING
  PROCESSING
  READY
  FAILED
}

// ─── 用户偏好 ─────────────────────────────────────────────────

model UserPreference {
  id                    String  @id @default(cuid())
  userId                String  @unique
  pushNotificationToken String?
  browserPushEnabled    Boolean @default(false)
  suppressedAlertTypes  String[] // 用户标记"不再提醒"的预警类型
  user                  User    @relation(fields: [userId], references: [id])
}
```

---

## 5. AI 智脑架构

### 5.1 整体流程

```mermaid
sequenceDiagram
    participant U as 用户
    participant FE as 前端
    participant API as REST API
    participant ABS as AIBrainService
    participant MEM as MemoryService
    participant SKL as SkillService
    participant LLM as LLM API
    participant DB as PostgreSQL
    participant VEC as 向量数据库

    U->>FE: 发送对话消息
    FE->>API: POST /api/ai/chat
    API->>ABS: processMessage(childId, message)
    ABS->>MEM: loadMemory(childId)
    MEM->>VEC: 检索相关记忆片段
    MEM->>DB: 加载 ConversationContext（近 90 天）
    ABS->>SKL: matchSkills(message, skillRegistry)
    SKL-->>ABS: 匹配到的技能列表
    ABS->>LLM: 构建 prompt（系统提示 + 记忆 + 技能描述 + 用户消息）
    LLM-->>ABS: 流式响应（含技能调用指令）
    ABS->>SKL: invokeSkill(skillId, params)
    SKL->>DB: 查询业务数据
    SKL-->>ABS: 技能执行结果
    ABS->>LLM: 将技能结果注入，继续生成回答
    LLM-->>ABS: 最终回答
    ABS->>MEM: saveContext(childId, conversation)
    ABS->>DB: 保存 SkillInvocationLog
    ABS-->>FE: 流式返回回答（SSE）
```

### 5.2 长期记忆系统

长期记忆分为三个子模块，存储在不同介质：

| 子模块 | 存储介质 | 内容 | 保留策略 |
|--------|----------|------|----------|
| 对话记忆（ConversationContext） | PostgreSQL + 向量数据库 | 历史对话轮次、关键信息摘要 | 90 天滚动窗口 |
| 宝宝档案记忆（profileSummary） | PostgreSQL（ChildMemory） | 全量数据摘要，每日更新 | 永久保留 |
| 家长偏好记忆（parentPreferences） | PostgreSQL（ChildMemory.parentPreferences JSON） | 偏好风格、关注点、不再提醒项 | 永久保留 |

**记忆检索策略**：
- 每次对话开始时，从向量数据库检索与当前问题语义相关的历史对话片段（Top-K = 5）
- 加载最近 20 轮完整对话作为短期上下文
- 将 profileSummary 和 parentPreferences 注入系统提示

**记忆更新策略**：
- 每轮对话结束后，异步提炼关键信息存入 ConversationContext
- 每日凌晨 3 点重新生成 profileSummary（基于全量业务数据）
- 用户明确表达偏好时，实时更新 parentPreferences

### 5.3 动态技能系统

```mermaid
graph LR
    MSG[用户消息] --> MATCH[语义匹配引擎]
    MATCH --> REG[SkillRegistry]
    REG --> ENABLED{技能已启用?}
    ENABLED -->|是| INVOKE[调用技能]
    ENABLED -->|否| SKIP[跳过，告知用户]
    INVOKE --> LOG[记录 SkillInvocationLog]
    INVOKE --> RESULT[技能结果注入 LLM]
```

**四个内置技能（BuiltinSkill）**：

| 技能名称 | 触发关键词示例 | 数据查询范围 |
|----------|--------------|-------------|
| 数据分析技能 | 体重、身高、增长、趋势 | GrowthRecord（近 3 个月） |
| 报告生成技能 | 报告、总结、本周、本月 | 全量业务数据 |
| 里程碑评估技能 | 发育、会走、会说、里程碑 | Milestone + Child.birthDate |
| 情绪分析技能 | 情绪、心情、开心、哭闹 | DailyLog（MOOD，近 14 天） |

**技能调用协议**：LLM 通过 Function Calling（OpenAI）或等效机制触发技能，`AIBrainService` 拦截调用指令，执行对应的 `SkillService` 方法，将结果作为 tool message 注入对话继续生成。

### 5.4 对话数据提取

```mermaid
stateDiagram-v2
    [*] --> 识别意图
    识别意图 --> 提取字段: 含育儿信息
    识别意图 --> 正常回答: 无育儿信息
    提取字段 --> 字段完整?: 
    字段完整? --> 展示确认卡片: 是
    字段完整? --> 追问缺失字段: 否
    追问缺失字段 --> 提取字段: 用户补充
    追问缺失字段 --> 告知无法保存: 仍不完整
    展示确认卡片 --> 写入数据库: 用户确认
    展示确认卡片 --> 丢弃: 用户取消
    写入数据库 --> 展示RecordCard
    写入数据库 --> WebSocket推送
```

`ExtractionService` 负责：
1. 调用 LLM 对用户消息进行结构化提取（JSON Schema 约束输出）
2. 校验必填字段完整性
3. 生成 `ExtractionConfirmation` 数据结构返回前端
4. 用户确认后调用对应 Prisma 模型写入数据库
5. 触发 WebSocket 事件通知其他客户端

### 5.5 主动洞察调度

```mermaid
graph TD
    CRON[每日凌晨 2:00 cron] --> SCAN[遍历所有 FamilySpace]
    SCAN --> W[体重停滞检测<br/>连续4周 < P10]
    SCAN --> S[睡眠下降检测<br/>连续3天 < 3分]
    SCAN --> M[情绪异常检测<br/>连续5天 < 2分]
    SCAN --> F[喂食频率检测<br/>单日 < 建议50%]
    W & S & M & F --> ALERT{检测到异常?}
    ALERT -->|是| GEN[生成 AnomalyAlert]
    GEN --> NOTIFY[站内消息推送]
    NOTIFY --> WS[WebSocket 实时推送]

    CRON2[每周日 23:59 cron] --> WEEKLY[生成周度报告]
    CRON3[每月末 cron] --> MONTHLY[生成月度报告]
    CRON4[每日检查 cron] --> DEVNODE[发育节点提前7天提醒]
    CRON4 --> VACCINE[疫苗逾期14天提醒]
    CRON4 --> HIGHLIGHT[每周亮点生成]
```

---

## 6. 实时通信设计

### 6.1 WebSocket 事件定义

所有 WebSocket 消息均携带 `familySpaceId` 用于房间隔离。

**服务端 → 客户端事件**：

| 事件名 | 数据结构 | 触发时机 |
|--------|----------|----------|
| `data:updated` | `{ resourceType, childId, recordId }` | AI 提取写入数据库后 |
| `notification:new` | `{ notification: Notification }` | 新站内消息创建 |
| `insight:new` | `{ insight: ProactiveInsight }` | 主动洞察生成 |
| `report:ready` | `{ reportId, childId }` | 成长报告生成完成 |
| `skill:invoking` | `{ skillName, childId }` | 技能调用开始 |
| `skill:done` | `{ skillName, childId }` | 技能调用完成 |
| `export:ready` | `{ exportTaskId, downloadUrl }` | 导出任务完成 |

**客户端 → 服务端事件**：

| 事件名 | 数据结构 | 说明 |
|--------|----------|------|
| `room:join` | `{ familySpaceId }` | 加入家庭空间房间 |
| `room:leave` | `{ familySpaceId }` | 离开房间 |
| `notification:read` | `{ notificationId }` | 标记通知已读 |

### 6.2 Socket.io 房间策略

每个 `FamilySpace` 对应一个 Socket.io 房间（`room:${familySpaceId}`），用户连接后自动加入其所属的所有家庭空间房间，确保数据推送的隔离性。

```typescript
// 服务端推送示例
io.to(`room:${familySpaceId}`).emit('data:updated', {
  resourceType: 'DailyLog',
  childId,
  recordId
})
```

---

## 7. 场景助手技术实现方案

### 7.1 架构设计

场景助手基于 AISkill 体系实现，每个预置场景对应一个 BuiltinSkill：

| 场景 | 技能名称 | 触发关键词 |
|------|----------|-----------|
| 周末出游 | scene_weekend_trip | 出游、出行、周末去哪、带娃出去 |
| 车上时光 | scene_car_time | 车上、开车、路上、堵车 |
| 在家玩什么 | scene_home_play | 在家、玩什么、无聊、游戏 |
| 睡前陪伴 | scene_bedtime | 睡前、哄睡、睡觉、讲故事 |

### 7.2 场景建议生成流程

```mermaid
sequenceDiagram
    participant U as 用户
    participant FE as 前端
    participant ABS as AIBrainService
    participant SKL as SceneSkill
    participant DB as 数据库

    U->>FE: 点击场景卡片
    FE->>ABS: POST /api/ai/chat { sceneType }
    ABS->>DB: 加载 Child 月龄、AllergyProfile、近期 DailyLog
    ABS->>DB: 加载 SceneHistory（过去30次，去重用）
    ABS->>SKL: invokeSceneSkill(sceneType, childContext, history)
    SKL->>ABS: 结构化建议（JSON）
    ABS->>DB: 保存 SceneHistory
    ABS-->>FE: 流式返回建议内容
```

### 7.3 个性化积累机制

- `SceneHistory.userActions` 记录用户对每条建议的操作（收藏/已玩过/忽略）
- 生成新建议时，将历史操作作为负样本注入 prompt，避免重复推荐
- 随使用次数增加，prompt 中的个性化上下文逐渐丰富，推荐精准度提升

---

## 8. 安全设计

### 8.1 认证机制

- **JWT 双令牌**：Access Token（15 分钟有效期）+ Refresh Token（30 天有效期，存储于 Redis）
- **令牌刷新**：Access Token 过期时，前端 Axios 拦截器自动调用 `/api/auth/refresh`，无感续签
- **登出**：将 Refresh Token 从 Redis 中删除，实现服务端令牌失效

### 8.2 账户安全

- 密码使用 `bcrypt`（cost factor = 12）哈希存储
- 连续 5 次登录失败后，账户锁定 15 分钟（`User.lockedUntil` 字段控制）
- 登录失败计数存储于 Redis，锁定期满自动清零

### 8.3 数据隔离

所有业务数据查询均通过以下两层隔离：

1. **FamilySpace 隔离**：每个 API 请求通过 JWT 中的 `userId` 查找其所属 `FamilySpace`，所有数据查询均附加 `familySpaceId` 过滤条件
2. **Child 归属验证**：操作 Child 数据前，验证该 Child 属于当前用户的 FamilySpace

```typescript
// permission.ts 中间件示例
async function requireChildAccess(req, res, next) {
  const child = await prisma.child.findFirst({
    where: { id: req.params.childId, familySpaceId: req.userFamilySpaceId }
  })
  if (!child) return res.status(403).json({ error: '无权访问' })
  next()
}
```

### 8.4 权限矩阵

| 操作 | ADMIN | MEMBER |
|------|-------|--------|
| 查看所有数据 | ✅ | ✅ |
| 创建记录 | ✅ | ✅ |
| 删除自己创建的记录 | ✅ | ✅ |
| 删除他人创建的记录 | ✅ | ❌ |
| 删除 Child 档案 | ✅ | ❌ |
| 管理家庭成员 | ✅ | ❌ |
| 管理 AI 技能 | ✅ | ❌ |
| 生成邀请链接 | ✅ | ❌ |

### 8.5 API 安全

- 所有 API 路由（除 `/api/auth/*`）均需通过 `authenticate` 中间件
- 使用 `helmet` 设置安全 HTTP 头
- 使用 `express-rate-limit` 对登录接口限流（每 IP 每 15 分钟最多 20 次）
- 输入验证使用 `zod` schema 校验，防止注入攻击

---

## 9. 正确性属性

*属性（Property）是在系统所有有效执行中都应成立的特征或行为——本质上是对系统应该做什么的形式化陈述。属性是人类可读规范与机器可验证正确性保证之间的桥梁。*

### Property 1：成长记录输入范围验证

*对于任意*提交的成长记录，若身高不在 [30, 200] cm、体重不在 [0.5, 100] kg、头围不在 [20, 65] cm 范围内，系统应拒绝该记录；若所有值均在范围内，系统应接受该记录。

**Validates: Requirements 3.4, 3.5, 3.6**

### Property 2：百分位数计算合法性

*对于任意*有效的成长记录（身高/体重/头围在合法范围内），系统计算出的 Percentile 值应始终在 [0, 100] 区间内。

**Validates: Requirements 3.2**

### Property 3：睡眠时长计算正确性

*对于任意*入睡时间早于醒来时间的睡眠记录，系统自动计算的睡眠时长应等于醒来时间与入睡时间的差值（分钟数）。

**Validates: Requirements 4.2**

### Property 4：睡眠时间顺序验证

*对于任意*醒来时间早于或等于入睡时间的睡眠记录，系统应拒绝该记录并返回错误。

**Validates: Requirements 4.8**

### Property 5：月龄计算正确性

*对于任意*有效出生日期（不晚于当前日期），系统计算的月龄应等于当前日期与出生日期之差的完整月数，且结果为非负整数。

**Validates: Requirements 2.2**

### Property 6：对话记忆持久化

*对于任意*完成的对话轮次，对话结束后查询 ConversationContext 应能找到该轮次的记录，且记录的 childId 与对话关联的 childId 一致。

**Validates: Requirements 10.2**

### Property 7：记忆保留窗口

*对于任意* ConversationContext 记录，创建时间在 90 天内的记录应被保留，超出 90 天的记录在清理任务执行后不应出现在查询结果中。

**Validates: Requirements 10.4**

### Property 8：AI 提取记录写入一致性

*对于任意*用户确认的 ExtractedRecord，写入数据库后通过对应查询接口应能检索到该记录，且所有字段值与提取内容一致（round-trip 验证）。

**Validates: Requirements 14.10**

### Property 9：技能配置完整性

*对于任意*提交的 AISkill 配置（触发关键词非空），保存后通过 SkillRegistry 查询应能读取到所有已提交的字段，且触发关键词列表长度与提交时一致。

**Validates: Requirements 11.9, 11.15**

### Property 10：空触发关键词拒绝

*对于任意*触发关键词列表为空的 CustomSkill 提交请求，系统应拒绝保存并返回错误，SkillRegistry 中不应新增该技能。

**Validates: Requirements 11.18**

---

## 10. 错误处理

### 10.1 错误响应格式

所有 API 错误统一返回以下格式：

```json
{
  "error": "错误描述",
  "code": "ERROR_CODE",
  "details": {}
}
```

### 10.2 关键错误场景

| 场景 | HTTP 状态码 | 错误码 |
|------|------------|--------|
| 邮箱已注册 | 409 | EMAIL_EXISTS |
| 邮箱或密码错误 | 401 | INVALID_CREDENTIALS |
| 账户已锁定 | 423 | ACCOUNT_LOCKED |
| 令牌无效/过期 | 401 | INVALID_TOKEN |
| 权限不足 | 403 | FORBIDDEN |
| 资源不存在 | 404 | NOT_FOUND |
| 输入验证失败 | 422 | VALIDATION_ERROR |
| 超出数量限制（如 Child 上限 5 个） | 400 | LIMIT_EXCEEDED |
| LLM API 调用失败 | 503 | AI_SERVICE_UNAVAILABLE |
| 导出任务超时 | 202 | EXPORT_ASYNC（异步处理） |

### 10.3 AI 服务降级

当 LLM API 不可用时：
- 对话接口返回 503，前端展示"AI 服务暂时不可用，请稍后重试"
- 定时任务（主动洞察、报告生成）进入 Redis 队列，待服务恢复后重试（最多 3 次）
- 技能调用失败时，`SkillInvocationLog.success = false`，记录错误信息

---

## 11. 测试策略

### 11.1 双轨测试方法

- **单元测试（Jest）**：验证具体示例、边界条件和错误场景
- **属性测试（fast-check）**：验证普遍性属性，每个属性测试运行最少 100 次迭代

### 11.2 属性测试配置

使用 `fast-check` 库，每个属性测试通过注释标注对应的设计属性：

```typescript
// Feature: xibaogrow, Property 2: 百分位数计算合法性
it('百分位数始终在 [0, 100] 范围内', () => {
  fc.assert(
    fc.property(
      fc.float({ min: 30, max: 200 }),  // 身高
      fc.float({ min: 0.5, max: 100 }), // 体重
      fc.integer({ min: 0, max: 72 }),  // 月龄
      fc.constantFrom('MALE', 'FEMALE'),
      (height, weight, ageMonths, gender) => {
        const pct = calculatePercentile({ height, weight, ageMonths, gender })
        return pct >= 0 && pct <= 100
      }
    ),
    { numRuns: 100 }
  )
})
```

### 11.3 测试覆盖范围

| 测试类型 | 覆盖模块 | 工具 |
|----------|----------|------|
| 属性测试 | WHOService（百分位计算）、输入验证、记忆保留、提取写入 | fast-check |
| 单元测试 | 所有 Service 层、中间件、工具函数 | Jest |
| 集成测试 | REST API 端点（使用测试数据库） | Jest + Supertest |
| E2E 测试（可选） | 核心用户流程 | Playwright |

### 11.4 单元测试重点

- `WHOService.calculatePercentile`：覆盖各性别、各月龄段的边界值
- `AIBrainService.extractRecord`：覆盖各类型记录的提取场景和缺失字段追问
- `InsightService.detectAnomalies`：覆盖各异常检测规则的触发条件
- `ReminderService.processRepeating`：覆盖各重复规则的下一周期计算
- 权限中间件：覆盖 ADMIN/MEMBER 各操作的允许/拒绝场景

