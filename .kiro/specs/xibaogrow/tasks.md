# 实现计划：喜宝成长（xibaogrow）

## 概述

本计划将喜宝成长育儿管理 Web 应用的技术设计转化为可执行的编码任务序列。实现语言为 TypeScript（后端 Node.js/Express + 前端 React），数据库使用 PostgreSQL + Prisma ORM，AI 集成使用 OpenAI Function Calling 协议。任务按依赖顺序排列，每个任务均可独立验证。

## 任务

- [x] 1. 项目基础设施与环境配置
  - 完善 `docker-compose.yml`，确保 postgres、redis、backend、frontend 四个服务正确配置，含健康检查和依赖顺序
  - 完善 `backend/.env.example`，补充所有必要环境变量：`DATABASE_URL`、`REDIS_URL`、`JWT_ACCESS_SECRET`、`JWT_REFRESH_SECRET`、`LLM_API_KEY`、`LLM_BASE_URL`
  - 在 `backend/src/lib/` 下创建 `redis.ts`（ioredis 实例）和 `socket.ts`（Socket.io 实例初始化）
  - 在 `backend/src/` 下创建 `scheduler/index.ts`（node-cron 注册入口，暂为空壳）
  - 安装后端依赖：`ioredis`、`socket.io`、`node-cron`、`helmet`、`express-rate-limit`、`zod`、`bcrypt`、`jsonwebtoken`、`@types/*`
  - 安装前端依赖：`zustand`、`@tanstack/react-query`、`axios`、`recharts`、`framer-motion`、`socket.io-client`、`fast-check`（devDependency）
  - _需求：1.1–1.7（基础设施支撑所有需求）_

- [x] 2. 数据库 Schema 与 Prisma 迁移
  - 将设计文档第 4.1 节的完整 Prisma Schema 写入 `backend/prisma/schema.prisma`，覆盖所有模型：User、FamilySpace、FamilyMember、FamilyInvite、Child、GrowthRecord、DailyLog、VaccineRecord、MedicalRecord、AllergyProfile、Milestone、Reminder、Notification、ChildMemory、ConversationContext、AISkill、SkillInvocationLog、ProactiveInsight、GrowthReport、SceneHistory、ExportTask、UserPreference
  - 运行 `npx prisma migrate dev --name init` 生成初始迁移文件
  - 运行 `npx prisma generate` 生成 Prisma Client
  - 创建 `backend/prisma/seed.ts`，预置四个 BuiltinSkill（数据分析、报告生成、里程碑评估、情绪分析）和标准疫苗计划模板数据
  - _需求：2.1、3.1、4.1–4.4、5.1、6.1、11.10_

- [x] 3. 后端认证系统
  - [x] 3.1 实现认证中间件与工具函数
    - 完善 `backend/src/middleware/auth.ts`：验证 Authorization Bearer JWT，将 `userId` 和 `userFamilySpaceId` 注入 `req`
    - 创建 `backend/src/middleware/rateLimit.ts`：使用 `express-rate-limit` 对 `/api/auth/login` 限流（每 IP 每 15 分钟最多 20 次）
    - 创建 JWT 工具函数：`generateAccessToken(userId)`（15 分钟）、`generateRefreshToken(userId)`（30 天，存入 Redis）
    - _需求：1.3、1.5、1.6_
  - [x] 3.2 实现注册与登录路由
    - 在 `backend/src/routes/auth.ts` 中实现 `POST /api/auth/register`：zod 校验邮箱格式和密码长度（≥8位），bcrypt（cost=12）哈希密码，检查邮箱唯一性（409 EMAIL_EXISTS），创建 User 和 FamilySpace，返回双令牌
    - 实现 `POST /api/auth/login`：检查账户锁定状态（423 ACCOUNT_LOCKED），验证密码，失败计数存 Redis，连续 5 次失败写入 `User.lockedUntil`（+15分钟），成功后清零计数，返回双令牌
    - 实现 `POST /api/auth/refresh`：从 Redis 验证 Refresh Token，签发新 Access Token
    - 实现 `POST /api/auth/logout`：从 Redis 删除 Refresh Token
    - _需求：1.1、1.2、1.3、1.4、1.5、1.6、1.7_
  - [ ] 3.3 编写认证路由单元测试
    - 测试注册重复邮箱返回 409
    - 测试登录失败 5 次后账户锁定返回 423
    - 测试 Refresh Token 刷新流程
    - _需求：1.2、1.7_

- [x] 4. 家庭空间与儿童档案管理
  - [x] 4.1 实现权限中间件
    - 创建 `backend/src/middleware/permission.ts`：`requireAdmin` 中间件（检查 FamilyMember.role === ADMIN），`requireChildAccess` 中间件（验证 Child 属于当前 FamilySpace）
    - _需求：7.3、7.4、7.5_
  - [x] 4.2 实现家庭空间路由
    - 创建 `backend/src/routes/family.ts`：`GET /api/family`（获取当前用户的 FamilySpace 信息及成员列表，含最后活跃时间）
    - 实现 `POST /api/family/invite`（Admin 专属）：生成 7 天有效期的唯一邀请令牌，写入 FamilyInvite
    - 实现 `POST /api/family/join`：验证邀请令牌有效性（未过期、未使用），将用户以 MEMBER 角色加入 FamilySpace，标记令牌已使用
    - 实现 `DELETE /api/family/members/:userId`（Admin 专属）：移除成员，删除 FamilyMember 记录
    - _需求：7.1、7.2、7.6、7.7、7.8_
  - [x] 4.3 实现儿童档案路由
    - 创建 `backend/src/routes/children.ts`：`GET /api/children`（列出当前 FamilySpace 所有 Child）
    - 实现 `POST /api/children`（Admin 专属）：zod 校验（出生日期不能晚于今天，返回 422），检查 FamilySpace 下 Child 数量上限 5（400 LIMIT_EXCEEDED），创建 Child，根据出生日期自动生成疫苗计划（调用 VaccineService）
    - 实现 `GET /api/children/:id`：返回 Child 信息，含实时计算的月龄
    - 实现 `PUT /api/children/:id`（Admin 专属）：更新 Child 基本信息
    - 实现 `DELETE /api/children/:id`（Admin 专属）：二次确认标志位校验，级联删除所有关联数据（Prisma onDelete: Cascade）
    - _需求：2.1、2.2、2.3、2.4、2.5、2.6_

- [-] 5. WHO 标准百分位计算服务
  - [x] 5.1 实现 WHOService
    - 创建 `backend/src/services/WHOService.ts`：内嵌 WHO 儿童生长标准 LMS 参数表（身高/体重/头围，按性别和月龄分组）
    - 实现 `calculatePercentile(value, ageMonths, gender, metric)` 方法：使用 LMS 公式计算百分位数，返回 [0, 100] 范围内的浮点数
    - 实现 `getPercentileDescription(percentile)` 方法：返回自然语言描述（如"高于同龄 75% 的儿童"）
    - 实现 `getWHOCurveData(gender, metric)` 方法：返回 P3/P15/P50/P85/P97 参考曲线数据点（供前端图表使用）
    - _需求：3.2、3.3、3.7_
  - [ ] 5.2 编写 WHOService 属性测试
    - **Property 1：成长记录输入范围验证** — 使用 fast-check 生成超出范围的身高/体重/头围值，验证 zod schema 拒绝；生成合法值，验证接受
    - **Validates: 需求 3.4、3.5、3.6**
  - [ ] 5.3 编写 WHOService 百分位属性测试
    - **Property 2：百分位数计算合法性** — 使用 fast-check 生成合法范围内的身高/体重/头围值、月龄（0-72）和性别，验证 `calculatePercentile` 返回值始终在 [0, 100] 区间内
    - **Validates: 需求 3.2**

- [-] 6. 成长记录路由
  - [x] 6.1 实现成长记录 CRUD
    - 创建 `backend/src/routes/growth.ts`：`GET /api/children/:id/growth`（返回该 Child 所有 GrowthRecord，含 WHO 曲线数据）
    - 实现 `POST /api/children/:id/growth`：zod 校验身高 [30,200]、体重 [0.5,100]、头围 [20,65]（422 VALIDATION_ERROR），调用 WHOService 计算并存储百分位数，返回含百分位描述的记录
    - 实现 `DELETE /api/children/:id/growth/:recordId`：验证记录归属（创建者或 Admin 可删除），删除记录
    - _需求：3.1、3.2、3.4、3.5、3.6、3.7、3.8_
  - [ ] 6.2 编写月龄计算属性测试
    - **Property 5：月龄计算正确性** — 使用 fast-check 生成不晚于今天的出生日期，验证月龄计算结果为非负整数，且等于完整月数差
    - **Validates: 需求 2.2**

- [ ] 7. 日常记录路由
  - [x] 7.1 实现日常记录 CRUD
    - 创建 `backend/src/routes/logs.ts`：`GET /api/children/:id/logs`（支持按日期范围和类型过滤）
    - 实现 `POST /api/children/:id/logs`：zod 校验各类型必填字段（喂食：feedType 必填；睡眠：startTime < endTime，否则 422；排便：count 必填；心情：level 1-5），写入 DailyLog
    - 实现 `DELETE /api/children/:id/logs/:logId`：验证归属后删除
    - _需求：4.1、4.2、4.3、4.4、4.5、4.6、4.7、4.8_
  - [ ] 7.2 编写睡眠时长属性测试
    - **Property 3：睡眠时长计算正确性** — 使用 fast-check 生成 startTime < endTime 的时间对，验证计算的睡眠时长（分钟）等于 `(endTime - startTime) / 60000`
    - **Validates: 需求 4.2**
  - [ ] 7.3 编写睡眠时间顺序属性测试
    - **Property 4：睡眠时间顺序验证** — 使用 fast-check 生成 endTime ≤ startTime 的时间对，验证 zod schema 拒绝该记录并返回 422
    - **Validates: 需求 4.8**

- [x] 8. 健康管理路由
  - [x] 8.1 实现疫苗路由
    - 创建 `backend/src/routes/vaccines.ts`：`GET /api/children/:id/vaccines`（按时间顺序返回，含状态颜色标记）
    - 实现 `PUT /api/children/:id/vaccines/:vaccineId`：标记已接种（记录 completedAt、hospital、batchNo，更新 status 为 COMPLETED）
    - _需求：5.1、5.2、5.4、5.6_
  - [x] 8.2 实现就医记录与过敏档案路由
    - 创建 `backend/src/routes/health.ts`：`GET/POST /api/children/:id/medical`（就医记录 CRUD）
    - 实现 `GET/POST /api/children/:id/allergies`（过敏档案 CRUD，含过敏类型和严重程度）
    - _需求：5.3、5.5、5.7_

- [x] 9. 发育里程碑路由
  - 创建 `backend/src/routes/milestones.ts`：`GET /api/children/:id/milestones`（按维度分组返回，含达成比例）
  - 实现 `POST /api/children/:id/milestones`：创建自定义里程碑（isCustom=true）
  - 实现 `PUT /api/children/:id/milestones/:milestoneId`：标记达成（记录 achievedAt、achievedNote，计算 achievedAge 月龄）
  - 实现 `DELETE /api/children/:id/milestones/:milestoneId`：仅允许删除自定义里程碑（isCustom=true）
  - _需求：6.1、6.2、6.3、6.4、6.5、6.6_

- [-] 10. 提醒系统与定时任务
  - [x] 10.1 实现提醒路由
    - 创建 `backend/src/routes/reminders.ts`：`GET /api/children/:id/reminders`（按 triggerAt 升序，仅返回未完成项）
    - 实现 `POST /api/children/:id/reminders`：创建自定义提醒（含重复规则）
    - 实现 `PUT /api/children/:id/reminders/:reminderId`：标记完成，若 repeatRule ≠ ONCE 则自动创建下一周期条目
    - 实现 `DELETE /api/children/:id/reminders/:reminderId`：删除该提醒及所有未来重复条目
    - _需求：8.2、8.4、8.5、8.7、8.8_
  - [x] 10.2 实现 ReminderService 与定时任务
    - 创建 `backend/src/services/ReminderService.ts`：`processRepeating(reminder)` 计算下一周期触发时间（DAILY/WEEKLY/MONTHLY），`checkOverdueVaccines()` 扫描逾期疫苗并更新状态
    - 在 `backend/src/scheduler/index.ts` 注册 cron 任务：每日检查逾期疫苗（更新 status 为 OVERDUE），每日检查 7 天内到期疫苗（创建系统提醒），每日检查到期 Reminder（触发通知）
    - _需求：5.6、8.1、8.3、8.6_
  - [ ] 10.3 编写 ReminderService 单元测试
    - 测试 DAILY/WEEKLY/MONTHLY 各重复规则的下一周期计算正确性
    - 测试逾期疫苗状态更新逻辑
    - _需求：8.7、5.6_

- [x] 11. 通知系统与 WebSocket 实时通信
  - [x] 11.1 实现 NotificationService 与通知路由
    - 创建 `backend/src/services/NotificationService.ts`：`createNotification(userId, type, title, body, data?)` 写入 Notification 表，并通过 Socket.io 向对应用户推送 `notification:new` 事件
    - 创建 `backend/src/routes/notifications.ts`（需认证）：`GET /api/notifications`（返回当前用户通知列表，支持 isRead 过滤），`PUT /api/notifications/:id/read`（标记已读）
    - _需求：8.3、9.3、12.2、13.3_
  - [x] 11.2 实现 Socket.io 房间管理
    - 完善 `backend/src/lib/socket.ts`：用户连接时通过 JWT 验证身份，自动加入其所属 FamilySpace 的房间（`room:${familySpaceId}`）
    - 处理客户端事件：`room:join`、`room:leave`、`notification:read`
    - 实现服务端推送工具函数：`emitToFamily(familySpaceId, event, data)`
    - _需求：14.16、14.17_

- [ ] 12. 检查点 — 确保所有测试通过
  - 确保所有测试通过，如有问题请向用户说明。


- [-] 13. AI 智脑核心 — LLM 集成与长期记忆
  - [x] 13.1 实现 MemoryService
    - 创建 `backend/src/services/MemoryService.ts`：`loadMemory(childId)` 加载 ChildMemory（profileSummary + parentPreferences）和最近 20 轮 ConversationContext
    - 实现 `saveContext(childId, sessionId, role, content)` 写入 ConversationContext，异步提炼关键信息摘要（调用 LLM）
    - 实现 `updateProfileSummary(childId)` 基于全量业务数据重新生成 profileSummary（供每日 cron 调用）
    - 实现 `updateParentPreference(childId, key, value)` 实时更新 parentPreferences JSON
    - 实现 `cleanupOldContext()` 删除超过 90 天的 ConversationContext 记录
    - _需求：10.1、10.2、10.3、10.4、10.5_
  - [ ] 13.2 编写对话记忆持久化属性测试
    - **Property 6：对话记忆持久化** — 使用 fast-check 生成任意对话轮次数据，调用 `saveContext` 后查询 ConversationContext，验证记录存在且 childId 一致
    - **Validates: 需求 10.2**
  - [ ] 13.3 编写记忆保留窗口属性测试
    - **Property 7：记忆保留窗口** — 使用 fast-check 生成 90 天内和 90 天外的 ConversationContext 记录，执行 `cleanupOldContext` 后，验证 90 天内记录保留，超出记录不存在
    - **Validates: 需求 10.4**
  - [x] 13.4 实现 SkillService
    - 创建 `backend/src/services/SkillService.ts`：`loadSkillRegistry()` 从数据库加载所有 ENABLED 状态的 AISkill
    - 实现 `matchSkills(message, skills)` 基于关键词和语义描述匹配触发技能
    - 实现四个内置技能执行方法：`invokeDataAnalysis(childId, params)`、`invokeReportGeneration(childId, params)`、`invokeMilestoneEvaluation(childId)`、`invokeMoodAnalysis(childId)`
    - 实现 `logInvocation(skillId, childId, triggerReason, input, output, durationMs, success)` 写入 SkillInvocationLog
    - _需求：11.1–11.8、11.10、11.11、11.19_
  - [ ] 13.5 编写技能配置完整性属性测试
    - **Property 9：技能配置完整性** — 使用 fast-check 生成含非空触发关键词的 AISkill 配置，保存后查询 SkillRegistry，验证所有字段可读取且关键词列表长度一致
    - **Validates: 需求 11.9、11.15**
  - [ ] 13.6 编写空触发关键词拒绝属性测试
    - **Property 10：空触发关键词拒绝** — 使用 fast-check 生成触发关键词列表为空的 CustomSkill 配置，验证 zod schema 拒绝保存，SkillRegistry 中不新增该技能
    - **Validates: 需求 11.18**

- [ ] 14. AI 智脑核心 — AIBrainService 与对话接口
  - [x] 14.1 实现 AIBrainService 主流程
    - 创建 `backend/src/services/AIBrainService.ts`：`processMessage(childId, sessionId, message)` 主方法
    - 集成 MemoryService（加载记忆）、SkillService（匹配并调用技能）、LLM API（构建 prompt，支持 Function Calling）
    - 实现流式响应（SSE）：将 LLM 流式输出通过 Express Response 逐块发送给前端
    - 技能调用时通过 Socket.io 推送 `skill:invoking` 和 `skill:done` 事件
    - 对话结束后异步调用 `MemoryService.saveContext`
    - LLM 不可用时返回 503 AI_SERVICE_UNAVAILABLE，并将任务推入 Redis 队列重试（最多 3 次）
    - _需求：11.1、11.2、11.3、11.4、11.5、11.6、11.7、11.8_
  - [x] 14.2 实现 AI 对话路由
    - 创建 `backend/src/routes/ai.ts`：`POST /api/ai/chat`（流式 SSE 响应，调用 AIBrainService.processMessage）
    - 实现 `POST /api/ai/extract/confirm`：接收 ExtractedRecord 确认请求，写入对应数据库表，触发 WebSocket `data:updated` 事件，返回写入结果
    - _需求：14.9、14.10、14.16_

- [ ] 15. AI 对话数据提取服务
  - [x] 15.1 实现 ExtractionService
    - 创建 `backend/src/services/ExtractionService.ts`：`extractFromMessage(message, childId)` 调用 LLM（JSON Schema 约束输出）识别并提取结构化数据（DailyLog/GrowthRecord/Milestone）
    - 实现 `validateExtraction(extracted)` 校验必填字段完整性，返回缺失字段列表
    - 实现 `buildConfirmationCard(extracted)` 生成 ExtractionConfirmation 数据结构（含自然语言摘要）
    - 实现 `writeExtractedRecord(extracted, childId)` 写入对应 Prisma 模型，触发 WebSocket 推送
    - 实现 `buildModifyConfirmation(original, modified)` 生成修改前后对比的确认卡片
    - 将 ExtractionService 集成到 AIBrainService 的消息处理流程中
    - _需求：14.1–14.5、14.6、14.7、14.8、14.9、14.10、14.11、14.12、14.19、14.20、14.21、14.22、14.23_
  - [ ] 15.2 编写 AI 提取记录写入一致性属性测试
    - **Property 8：AI 提取记录写入一致性** — 使用 fast-check 生成各类型的 ExtractedRecord，调用 `writeExtractedRecord` 后通过对应查询接口检索，验证所有字段值与提取内容一致（round-trip）
    - **Validates: 需求 14.10**

- [ ] 16. AI 主动洞察与异常预警
  - [x] 16.1 实现 InsightService
    - 创建 `backend/src/services/InsightService.ts`：`detectAnomalies(childId)` 实现四项异常检测：体重停滞（连续4周 < P10）、睡眠下降（连续3天 < 3分）、情绪异常（连续5天 < 2分）、喂食频率异常（单日 < 建议50%）
    - 实现 `generateWeeklyHighlight(childId)` 生成本周亮点 ProactiveInsight
    - 实现 `checkDevelopmentNodes(childId)` 检查重要月龄节点（6/12/18/24个月），提前7天生成提醒
    - 实现 `checkOverdueVaccineInsight(childId)` 检查逾期超14天的疫苗，生成 ProactiveInsight
    - 检测到异常时调用 NotificationService 推送站内消息，并通过 Socket.io 推送 `insight:new` 事件
    - _需求：12.1、12.2、12.3、12.4、12.5、12.7_
  - [x] 16.2 注册主动洞察定时任务
    - 在 `backend/src/scheduler/index.ts` 注册：每日凌晨 2:00 遍历所有 FamilySpace 执行 `detectAnomalies`，每周日 23:59 触发周度报告生成，每月末触发月度报告生成，每日检查发育节点和疫苗逾期
    - _需求：12.1、13.1、13.2_
  - [ ] 16.3 编写 InsightService 单元测试
    - 测试体重停滞检测的触发条件（恰好4周 vs 3周）
    - 测试睡眠下降检测的边界条件（连续3天 vs 2天）
    - 测试情绪异常检测（连续5天 < 2分）
    - _需求：12.1_

- [ ] 17. AI 成长报告生成
  - [x] 17.1 实现 ReportService
    - 创建 `backend/src/services/ReportService.ts`：`generateWeeklyReport(childId, weekStart, weekEnd)` 聚合本周 DailyLog 数据，调用 LLM 生成 AI 叙述，写入 GrowthReport（status: GENERATING → READY）
    - 实现 `generateMonthlyReport(childId, month)` 聚合月度成长数据（含 WHO 对比、里程碑、健康事件），调用 LLM 生成报告
    - 实现 `generateCustomReport(childId, periodStart, periodEnd)` 供用户按需生成，30秒内完成
    - 报告生成完成后调用 NotificationService 推送 `report:ready` 事件
    - 数据不足时（< 3条 DailyLog）在报告中标注数据不足时间段
    - _需求：13.1、13.2、13.3、13.5、13.6、13.8_
  - [x] 17.2 实现报告路由
    - 创建 `backend/src/routes/reports.ts`：`GET /api/children/:id/reports`（报告列表）
    - 实现 `GET /api/children/:id/reports/:reportId`（报告详情，含结构化 content 和 aiNarrative）
    - 实现 `POST /api/children/:id/reports/generate`（触发自定义报告生成，异步处理）
    - _需求：13.3、13.4、13.5、13.7_

- [x] 18. AI 技能管理路由
  - 创建 `backend/src/routes/skills.ts`：`GET /api/skills`（Admin 查看 SkillRegistry 列表，含最后调用时间）
  - 实现 `POST /api/skills`（Admin 专属）：zod 校验 triggerKeywords 非空（422），注册 CustomSkill
  - 实现 `PUT /api/skills/:id`（Admin 专属）：更新技能配置（含启用/禁用切换）
  - 实现 `DELETE /api/skills/:id`（Admin 专属）：BuiltinSkill 拒绝删除（400），CustomSkill 二次确认后删除
  - 实现 `GET /api/skills/:id/logs`（Admin 专属）：按调用时间倒序返回 SkillInvocationLog，支持时间范围筛选，默认最近30天
  - _需求：11.9、11.12、11.13、11.14、11.15、11.16、11.17、11.18、11.20、11.21_

- [ ] 19. 场景助手
  - [x] 19.1 实现场景助手技能
    - 在 SkillService 中实现四个场景技能执行方法：`invokeSceneWeekendTrip`、`invokeSceneCarTime`、`invokeSceneHomePlay`、`invokeSceneBedtime`
    - 每个场景技能加载 Child 月龄、AllergyProfile、近期 DailyLog 和 SceneHistory（过去30次，用于去重）
    - 调用 LLM 生成结构化建议（JSON），保存 SceneHistory（含 suggestionSummary）
    - _需求：15.2、15.5、15.6、15.9、15.12、15.15、15.18、15.19_
  - [x] 19.2 实现场景历史路由
    - 在 `backend/src/routes/ai.ts` 中添加：`GET /api/children/:id/scenes/:sceneType/history`（返回过去30次使用记录，按时间倒序）
    - 实现 `POST /api/children/:id/scenes/:sceneType/action`：记录用户操作（收藏/已玩过/忽略），更新 SceneHistory.userActions
    - _需求：15.7、15.13、15.16、15.20_

- [ ] 20. 数据导出服务
  - [ ] 20.1 实现 ExportService
    - 创建 `backend/src/services/ExportService.ts`：`exportJSON(childId)` 聚合所有记录类型数据，序列化为 JSON 文件
    - 实现 `exportPDF(childId)` 使用 `pdfkit` 或 `puppeteer` 生成含成长曲线图和数据表格的 PDF（≤5MB）
    - 实现异步导出流程：创建 ExportTask（status: PENDING），推入 Redis 队列，Worker 处理完成后更新 fileUrl 和 expiresAt（24小时），推送 `export:ready` WebSocket 事件
    - _需求：9.1、9.2、9.3、9.4_
  - [ ] 20.2 实现导出路由
    - 创建 `backend/src/routes/export.ts`：`POST /api/children/:id/export`（创建导出任务，数据量 > 10MB 时异步处理，返回 202）
    - 实现 `GET /api/children/:id/export/:taskId`（查询导出任务状态和下载链接）
    - _需求：9.1、9.2、9.3、9.4_

- [ ] 21. 检查点 — 确保所有后端测试通过
  - 确保所有后端单元测试和属性测试通过，如有问题请向用户说明。


- [x] 22. 前端基础架构
  - [x] 22.1 配置路由与状态管理
    - 在 `frontend/src/App.tsx` 中配置 React Router v6 路由表，覆盖设计文档 2.1 节所有页面路径，受保护路由需验证 Zustand auth store 中的 token
    - 完善 `frontend/src/store/auth.ts`（Zustand）：存储 accessToken、refreshToken、user 信息，实现 `login`、`logout`、`refreshToken` actions，持久化到 localStorage
    - 创建 `frontend/src/store/child.ts`：存储当前选中 childId，实现 `setCurrentChild` action
    - 创建 `frontend/src/store/chat.ts`：存储对话消息列表、sessionId、提取确认卡片状态
    - 创建 `frontend/src/store/notifications.ts`：存储未读通知列表
    - _需求：1.3、1.5、1.6_
  - [x] 22.2 配置 Axios 与 React Query
    - 完善 `frontend/src/lib/api.ts`：Axios 实例配置 baseURL，请求拦截器注入 Authorization header，响应拦截器处理 401（自动调用 refresh 接口，失败则跳转登录）
    - 创建 `frontend/src/lib/queryClient.ts`：React Query Client 配置（staleTime、retry 策略）
    - _需求：1.5_
  - [x] 22.3 配置 shadcn/ui 与 Framer Motion
    - 初始化 shadcn/ui（`npx shadcn-ui@latest init`），配置 Tailwind CSS 主题色（暖色调，适合育儿应用）
    - 安装并配置 Framer Motion，创建页面切换动画 wrapper 组件
    - _需求：（前端 UI 基础）_
  - [x] 22.4 实现 WebSocket Hook
    - 创建 `frontend/src/hooks/useWebSocket.ts`：连接 Socket.io，认证后加入 FamilySpace 房间，监听 `data:updated`（调用 `queryClient.invalidateQueries`）、`notification:new`（更新 notifications store）、`insight:new`、`report:ready`、`export:ready`
    - _需求：14.16、14.17、14.18_

- [x] 23. 前端认证与布局页面
  - [x] 23.1 实现登录与注册页面
    - 完善 `frontend/src/pages/LoginPage.tsx`：表单含邮箱和密码字段，提交调用 `POST /api/auth/login`，处理 401（显示错误）和 423（显示锁定提示及剩余时间），成功后存储双令牌并跳转首页
    - 完善 `frontend/src/pages/RegisterPage.tsx`：表单含邮箱、密码（≥8位）和姓名字段，提交调用 `POST /api/auth/register`，处理 409（邮箱已注册提示）
    - _需求：1.1、1.2、1.3、1.4、1.7_
  - [x] 23.2 完善主布局组件
    - 完善 `frontend/src/components/Layout.tsx`：侧边栏导航（含所有页面入口）、顶栏（含 ChildSelector 和通知铃铛图标）、未读通知角标
    - 创建 `frontend/src/components/ChildSelector.tsx`：下拉选择当前 Child，切换时更新 child store 并触发相关 React Query 失效
    - _需求：2.2、7.7_

- [ ] 24. 前端核心功能页面
  - [ ] 24.1 实现首页（DashboardPage）
    - 完善 `frontend/src/pages/DashboardPage.tsx`：展示当前 Child 基本信息（月龄、最新成长数据）、场景助手卡片区（四个预置场景 SceneCard）、最近 DailyLog 摘要、未读洞察横幅（InsightBanner）
    - 创建 `frontend/src/components/scene/SceneCard.tsx`：场景入口卡片，点击跳转场景助手页面
    - 创建 `frontend/src/components/notifications/InsightBanner.tsx`：展示最新未读 ProactiveInsight，支持点击发起 AI 对话
    - _需求：15.1、12.6_
  - [ ] 24.2 实现成长曲线页面
    - 完善 `frontend/src/pages/GrowthPage.tsx`：使用 Recharts 渲染成长曲线图（身高/体重/头围三个图表），叠加 WHO P3/P15/P50/P85/P97 参考曲线，图表旁展示 AI 自然语言解读
    - 创建 `frontend/src/components/growth/GrowthChart.tsx`：封装 Recharts LineChart，支持 WHO 参考线叠加
    - 创建 `frontend/src/components/growth/PercentileLabel.tsx`：展示百分位区间描述文字
    - 实现成长记录表单（添加/删除），含输入范围校验提示
    - _需求：3.1、3.3、3.4、3.5、3.6、3.7、3.8、3.10_
  - [ ] 24.3 实现日常记录页面
    - 完善 `frontend/src/pages/DailyLogPage.tsx`：日历视图（按日期聚合显示各类型记录数量）、点击日期展示当日详情（按时间顺序）、周统计面板（喂食次数/总睡眠时长/排便次数）、AI 周趋势解读
    - 实现四种记录类型的添加表单（喂食/睡眠/排便/心情），含睡眠时间顺序校验
    - _需求：4.1–4.8、4.10_
  - [ ] 24.4 实现健康管理页面
    - 创建 `frontend/src/pages/HealthPage.tsx`：标签页切换（疫苗计划/就医记录/过敏档案）
    - 完善 `frontend/src/pages/VaccinePage.tsx`：按时间顺序展示疫苗列表，已接种/待接种/已逾期三色区分，标记已接种表单（含医院和批次号）
    - 实现就医记录和过敏档案的增删查表单
    - _需求：5.1–5.7_
  - [ ] 24.5 实现发育里程碑页面
    - 完善 `frontend/src/pages/MilestonePage.tsx`：四维度分组展示（运动/语言/社交/认知），各维度进度条，里程碑时间线（按达成日期排序），标记达成表单，添加自定义里程碑表单
    - _需求：6.1–6.6_
  - [ ] 24.6 实现提醒管理页面
    - 创建 `frontend/src/pages/RemindersPage.tsx`：按 triggerAt 升序展示未完成提醒列表，创建提醒表单（含重复规则选择），标记完成和删除操作
    - _需求：8.2、8.4、8.5、8.7、8.8_
  - [ ] 24.7 实现家庭成员管理页面
    - 创建 `frontend/src/pages/FamilyPage.tsx`：成员列表（含角色和最后活跃时间），Admin 可生成邀请链接（复制到剪贴板）和移除成员
    - _需求：7.1、7.6、7.7_
  - [ ] 24.8 实现成长报告页面
    - 创建 `frontend/src/pages/ReportsPage.tsx`：报告列表（周度/月度/自定义），点击查看报告详情（图文并排展示），自定义时间范围生成报告，导出 PDF 按钮
    - _需求：13.3、13.4、13.5、13.7_
  - [ ] 24.9 实现 AI 技能管理页面（Admin）
    - 创建 `frontend/src/pages/SkillsPage.tsx`：技能列表（含类型/状态/最后调用时间），启用/禁用切换开关，添加 CustomSkill 表单（含触发关键词标签输入），查看调用日志（时间范围筛选）
    - _需求：11.12、11.13、11.14、11.15、11.16、11.17、11.18、11.20_

- [-] 25. 前端 AI 对话界面
  - [x] 25.1 实现 AI 对话主界面
    - 创建 `frontend/src/pages/AIBrainPage.tsx`：对话窗口容器，消息列表（含历史 RecordCard 持久化展示），输入框，流式响应渲染（SSE 逐字显示）
    - 创建 `frontend/src/components/chat/ChatWindow.tsx`：消息列表容器，自动滚动到底部
    - 创建 `frontend/src/components/chat/MessageBubble.tsx`：用户/AI 消息气泡，AI 消息支持 Markdown 渲染
    - 创建 `frontend/src/components/chat/RecordCard.tsx`：已记录卡片（类型图标 + 数据摘要 + "已记录"标签 + 点击跳转），已撤销状态展示
    - 创建 `frontend/src/components/chat/ExtractionConfirmation.tsx`：提取确认卡片（数据摘要 + 保存/取消按钮），修改确认时展示前后对比
    - 实现技能调用状态提示（"正在使用技能：[技能名称]"）
    - _需求：11.7、14.9、14.10、14.11、14.13、14.14、14.15、14.19、14.20、14.21、14.22_
  - [x] 25.2 实现场景助手页面
    - 创建 `frontend/src/pages/SceneAssistantPage.tsx`：根据 sceneType 参数展示对应场景，AI 建议流式加载，操作按钮（收藏/已玩过/忽略），历史记录列表（过去30次）
    - 创建 `frontend/src/components/scene/SceneSuggestion.tsx`：单条建议展示组件，含操作按钮
    - 实现"保存为提醒"功能（出游场景物品清单）
    - _需求：15.2、15.7、15.8、15.10、15.13、15.16、15.17、15.20_
  - [ ] 25.3 实现账户设置页面
    - 创建 `frontend/src/pages/SettingsPage.tsx`：修改用户名，浏览器推送通知授权开关，清除 AI 记忆（二次确认），登出按钮
    - _需求：1.6、10.6_

- [ ] 26. 前端数据刷新与非打断通知
  - 在 `frontend/src/hooks/useWebSocket.ts` 中完善 `data:updated` 事件处理：根据 `resourceType` 调用对应的 `queryClient.invalidateQueries`（如 `['dailyLogs', childId]`、`['growth', childId]`、`['milestones', childId]`）
  - 实现非打断刷新提示：当用户正在浏览某页面时，收到该页面的 `data:updated` 事件，在页面顶部显示"有新记录，点击刷新"提示条（Toast 或 Banner），而非强制刷新
  - _需求：14.16、14.17、14.18_

- [ ] 27. 检查点 — 确保所有测试通过
  - 确保所有前后端测试通过，如有问题请向用户说明。


- [ ] 28. 安全加固与性能优化
  - [ ] 28.1 安全加固
    - 在 `backend/src/index.ts` 中集成 `helmet`（设置安全 HTTP 头）和全局 `express-rate-limit`（通用 API 限流）
    - 审查所有路由，确保每个业务路由均通过 `authenticate` 中间件，`/api/auth/*` 路由除外
    - 审查所有涉及 Child 数据的路由，确保均通过 `requireChildAccess` 中间件验证 FamilySpace 归属
    - 审查所有 Admin 专属操作，确保均通过 `requireAdmin` 中间件
    - 确保所有用户输入均通过 zod schema 校验，防止注入攻击
    - _需求：7.3、7.4、8.5（安全设计 8.1–8.5）_
  - [ ] 28.2 性能优化
    - 为高频查询添加数据库索引：`ConversationContext(childId, createdAt)`、`SkillInvocationLog(skillId, createdAt)`、`SceneHistory(childId, sceneType, createdAt)`（已在 Schema 中定义，验证迁移已生效）
    - 实现 Redis 缓存：SkillRegistry 缓存（TTL 5分钟，技能更新时主动失效），WHO 曲线数据缓存（TTL 24小时）
    - 前端 React Query 配置合理的 staleTime（成长记录 5分钟，日常记录 1分钟，报告 10分钟）
    - _需求：（性能设计）_
  - [ ] 28.3 编写集成测试
    - 使用 Jest + Supertest 对核心 API 端点编写集成测试（使用测试数据库）：认证流程、成长记录 CRUD、日常记录 CRUD、权限隔离验证
    - _需求：1.1–1.7、3.1–3.8、4.1–4.8、7.3–7.5_

- [ ] 29. 最终检查点 — 确保所有测试通过
  - 确保所有测试通过（属性测试、单元测试、集成测试），如有问题请向用户说明。

## 备注

- 标有 `*` 的子任务为可选任务，可在 MVP 阶段跳过以加快交付速度
- 每个任务均引用了具体需求条款，确保可追溯性
- 检查点任务确保增量验证，避免问题积累
- 属性测试（fast-check）验证普遍性正确性属性，单元测试验证具体示例和边界条件
- 所有属性测试均对应设计文档第 9 节定义的 10 个正确性属性
