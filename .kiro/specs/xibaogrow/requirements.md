# 需求文档：喜宝成长（xibaogrow）

## 简介

"喜宝成长"是一款面向家庭的 AI 驱动育儿管理 Web 应用，以 **AI 育儿智脑**为核心，贯穿所有功能模块。系统不仅支持成长数据记录与 WHO 标准对比、日常喂食/睡眠/排便/心情记录、健康管理（疫苗、就医、过敏）、发育里程碑追踪、家庭多成员协作和智能提醒，更通过 AI 智脑实现长期记忆、主动洞察、自然语言对话和个性化育儿建议。AI 智脑能够记住宝宝的完整成长历史与家长的育儿偏好，主动发现异常（如体重增长停滞、睡眠质量下降），并定期生成个性化成长报告。目标用户为有 0-6 岁子女的家庭，初始场景为两岁半女童的日常育儿管理。

---

## 词汇表

- **System**：喜宝成长 Web 应用整体系统
- **AI_Brain**：AI 育儿智脑，系统核心模块，负责长期记忆、主动洞察、自然语言对话和技能调用
- **User**：已注册并登录的家庭成员用户
- **Admin**：家庭空间的创建者，拥有最高管理权限
- **Member**：被邀请加入家庭空间的协作成员
- **Child**：被追踪成长的儿童档案
- **GrowthRecord**：包含身高、体重、头围的单次测量记录
- **DailyLog**：单次日常活动记录（喂食、睡眠、排便、心情之一）
- **Vaccine**：疫苗接种计划条目
- **MedicalRecord**：就医记录条目
- **AllergyProfile**：儿童过敏档案
- **Milestone**：发育里程碑条目（运动/语言/社交/认知）
- **Reminder**：系统或用户自定义的提醒事项
- **FamilySpace**：家庭协作空间，包含一个或多个 Child 档案
- **WHO_Standard**：世界卫生组织儿童生长标准数据集
- **Percentile**：百分位数，用于与 WHO 标准对比的统计指标
- **LongTermMemory**：AI_Brain 的长期记忆存储，包含对话记忆、宝宝档案记忆和家长偏好记忆三个子模块
- **ConversationContext**：AI_Brain 维护的对话上下文，记录历史对话轮次和关键信息摘要
- **AISkill**：AI_Brain 可调用的独立功能单元，具有名称、描述、触发条件、输入参数和输出格式，可动态管理；包括数据分析、报告生成、里程碑评估、情绪分析等
- **ProactiveInsight**：AI_Brain 主动发现并推送的数据异常或关键节点洞察
- **GrowthReport**：AI_Brain 定期自动生成的成长报告，包含数据洞察和个性化建议
- **AnomalyAlert**：AI_Brain 检测到异常数据模式时生成的预警信息
- **SkillRegistry**：系统维护的技能注册表，记录所有已安装 AISkill 的元数据、状态和配置
- **BuiltinSkill**：系统预置的核心技能，可禁用但不可删除
- **CustomSkill**：Admin 通过配置方式添加的自定义技能，可修改和删除
- **SkillInvocationLog**：记录每次 AISkill 调用的日志，包含调用时间、触发原因、输入输出摘要
- **ExtractedRecord**：AI_Brain 从对话中自动识别并提取的结构化数据，待用户确认后写入数据库
- **ExtractionConfirmation**：AI_Brain 向用户展示的提取结果确认卡片，包含提取内容摘要和确认/取消操作
- **RecordCard**：对话界面中展示已保存记录的视觉卡片组件，附着在触发保存的对话气泡旁
- **SceneAssistant**：场景助手模块，提供情境化即时建议的功能单元，基于 AISkill 体系实现
- **SceneCard**：首页展示的场景入口卡片，点击进入对应场景助手页面

---

## 需求

### 需求 1：用户认证与账户管理

**用户故事：** 作为家长，我希望能够注册和登录账户，以便安全地管理我的育儿数据。

#### 验收标准

1. WHEN 用户提交包含有效邮箱和至少 8 位密码的注册表单，THE System SHALL 创建新用户账户并发送邮箱验证邮件
2. WHEN 用户提交已注册邮箱的注册请求，THE System SHALL 返回"邮箱已被注册"的错误提示
3. WHEN 用户提交正确的邮箱和密码，THE System SHALL 生成 JWT 访问令牌和刷新令牌并返回给客户端
4. WHEN 用户提交错误的邮箱或密码，THE System SHALL 返回"邮箱或密码错误"的提示，且不透露具体哪项错误
5. WHEN 访问令牌过期，THE System SHALL 使用有效的刷新令牌自动续签新的访问令牌
6. WHEN 用户请求登出，THE System SHALL 使当前刷新令牌失效并清除客户端存储的令牌
7. IF 用户连续 5 次登录失败，THEN THE System SHALL 锁定该账户 15 分钟并通知用户

---

### 需求 2：儿童档案管理

**用户故事：** 作为家长，我希望创建和管理儿童档案，以便为每个孩子独立追踪成长数据。

#### 验收标准

1. WHEN Admin 提交包含儿童姓名、性别和出生日期的创建请求，THE System SHALL 在当前 FamilySpace 下创建新的 Child 档案
2. WHEN User 查看 Child 档案，THE System SHALL 根据出生日期实时计算并展示当前年龄（精确到月）
3. WHEN Admin 更新 Child 档案的基本信息，THE System SHALL 保存更新并在所有关联视图中同步显示
4. IF 提交的出生日期晚于当前日期，THEN THE System SHALL 拒绝请求并返回"出生日期不能是未来日期"的错误
5. THE System SHALL 支持单个 FamilySpace 下最多创建 5 个 Child 档案
6. WHEN Admin 删除 Child 档案，THE System SHALL 要求二次确认，并在确认后级联删除该儿童的所有关联数据

---

### 需求 3：成长记录与 WHO 标准对比

**用户故事：** 作为家长，我希望记录孩子的身高、体重和头围，并与 WHO 标准对比，以便了解孩子的生长发育状况。

#### 验收标准

1. WHEN User 提交包含测量日期、身高（cm）、体重（kg）和头围（cm）的成长记录，THE System SHALL 将 GrowthRecord 保存至数据库
2. WHEN GrowthRecord 被保存，THE System SHALL 根据 Child 的性别、年龄和 WHO_Standard 数据计算对应的 Percentile 值
3. WHEN User 查看成长曲线图，THE System SHALL 展示该 Child 的历史 GrowthRecord 折线图，并叠加显示 WHO_Standard 的 P3、P15、P50、P85、P97 参考曲线
4. IF 提交的身高值不在 30cm 至 200cm 范围内，THEN THE System SHALL 拒绝该记录并返回范围错误提示
5. IF 提交的体重值不在 0.5kg 至 100kg 范围内，THEN THE System SHALL 拒绝该记录并返回范围错误提示
6. IF 提交的头围值不在 20cm 至 65cm 范围内，THEN THE System SHALL 拒绝该记录并返回范围错误提示
7. WHEN User 查看最新 GrowthRecord，THE System SHALL 以文字形式展示当前身高、体重、头围各自对应的 Percentile 区间描述（如"高于同龄 75% 的儿童"）
8. WHEN User 删除某条 GrowthRecord，THE System SHALL 从成长曲线中移除该数据点并重新渲染图表
9. WHEN 新的 GrowthRecord 被保存，THE AI_Brain SHALL 自动分析该记录与近 3 次历史记录的趋势，IF 检测到体重增长停滞（连续 4 周增长低于同龄 P10 标准），THEN THE AI_Brain SHALL 生成 AnomalyAlert 并通过站内消息主动推送给 FamilySpace 所有成员
10. WHEN User 查看成长曲线，THE AI_Brain SHALL 在图表旁展示基于当前数据的自然语言解读，说明生长趋势是否正常及需要关注的指标

---

### 需求 4：日常记录

**用户故事：** 作为家长，我希望记录孩子每天的喂食、睡眠、排便和心情，以便追踪日常健康状态。

#### 验收标准

1. WHEN User 提交喂食记录，THE System SHALL 保存包含时间、喂食类型（母乳/配方奶/辅食/水）、数量和备注的 DailyLog
2. WHEN User 提交睡眠记录，THE System SHALL 保存包含入睡时间、醒来时间和睡眠质量评分（1-5）的 DailyLog，并自动计算睡眠时长
3. WHEN User 提交排便记录，THE System SHALL 保存包含时间、次数、性状描述和颜色的 DailyLog
4. WHEN User 提交心情记录，THE System SHALL 保存包含时间、心情等级（1-5）和备注的 DailyLog
5. WHEN User 查看日历视图，THE System SHALL 按日期聚合展示当天所有类型的 DailyLog 条目数量
6. WHEN User 查看某日详情，THE System SHALL 按时间顺序展示该日所有 DailyLog 条目
7. WHEN User 查看周统计，THE System SHALL 展示过去 7 天的喂食次数、总睡眠时长和排便次数的汇总数据
8. IF 睡眠记录的醒来时间早于入睡时间，THEN THE System SHALL 拒绝该记录并返回"醒来时间不能早于入睡时间"的错误
9. WHEN AI_Brain 完成每日数据扫描，IF 检测到连续 3 天睡眠质量评分低于 3 分，THEN THE AI_Brain SHALL 生成 AnomalyAlert，主动推送睡眠质量下降的洞察和改善建议
10. WHEN User 查看周统计，THE AI_Brain SHALL 自动解读本周日常记录趋势，以自然语言说明喂食规律性、睡眠模式变化和情绪状态，并与上周数据对比

---

### 需求 5：健康管理

**用户故事：** 作为家长，我希望管理孩子的疫苗接种计划、就医记录和过敏档案，以便全面掌握孩子的健康状况。

#### 验收标准

1. WHEN Admin 为 Child 创建档案，THE System SHALL 根据 Child 的出生日期和国家标准自动生成疫苗接种计划（Vaccine 列表）
2. WHEN User 标记某个 Vaccine 为已接种，THE System SHALL 记录实际接种日期、接种机构和批次号，并更新接种状态
3. WHEN User 提交就医记录，THE System SHALL 保存包含就诊日期、医院名称、主诉、诊断和处方的 MedicalRecord
4. WHEN User 查看疫苗计划，THE System SHALL 按时间顺序展示所有 Vaccine 条目，并以不同颜色区分"已接种"、"待接种"和"已逾期"状态
5. WHEN User 添加过敏信息，THE System SHALL 保存包含过敏原名称、过敏类型（食物/药物/环境）、反应描述和严重程度的 AllergyProfile 条目
6. IF 某个 Vaccine 的计划接种日期已过且未标记为已接种，THEN THE System SHALL 将该 Vaccine 状态自动更新为"已逾期"
7. WHEN User 查看健康概览，THE System SHALL 展示过敏档案摘要、最近就医记录和下一个待接种疫苗信息

---

### 需求 6：发育里程碑

**用户故事：** 作为家长，我希望追踪孩子在运动、语言、社交和认知方面的发育里程碑，以便了解孩子的发育进度。

#### 验收标准

1. THE System SHALL 为每个 Child 预置基于年龄段的标准 Milestone 列表，涵盖运动、语言、社交、认知四个维度
2. WHEN User 标记某个 Milestone 为已达成，THE System SHALL 记录达成日期和备注，并更新该 Milestone 状态
3. WHEN User 查看里程碑概览，THE System SHALL 按四个维度分组展示 Milestone，并以进度条显示各维度的达成比例
4. WHEN User 查看某个年龄段的里程碑，THE System SHALL 展示该年龄段内所有 Milestone 及其达成状态
5. WHERE User 选择添加自定义里程碑，THE System SHALL 允许 User 创建包含名称、维度、目标年龄段和描述的自定义 Milestone
6. WHEN User 查看里程碑时间线，THE System SHALL 按达成日期顺序展示所有已达成的 Milestone，并标注达成时的实际月龄
7. WHEN AI_Brain 执行里程碑评估技能，THE AI_Brain SHALL 对比 Child 当前月龄与已达成 Milestone，IF 发现某维度存在超过 2 个月龄段的未达成项，THEN THE AI_Brain SHALL 生成 ProactiveInsight，提供该维度的发展建议和亲子互动方案
8. WHEN User 标记新的 Milestone 为已达成，THE AI_Brain SHALL 生成个性化祝贺消息，并结合 Child 的成长历史说明该里程碑的意义

---

### 需求 7：家庭协作与权限管理

**用户故事：** 作为家长，我希望邀请家庭成员共同参与育儿记录，并管理各成员的操作权限。

#### 验收标准

1. WHEN Admin 生成邀请链接，THE System SHALL 创建一个有效期为 7 天的唯一邀请令牌
2. WHEN 被邀请用户通过有效邀请链接注册或登录，THE System SHALL 将该用户以 Member 角色加入对应 FamilySpace
3. WHEN Member 尝试删除 Child 档案，THE System SHALL 拒绝操作并返回"权限不足"的错误提示
4. WHEN Member 尝试删除其他成员创建的记录，THE System SHALL 拒绝操作并返回"权限不足"的错误提示
5. THE System SHALL 允许 Member 查看所有 Child 档案数据并创建新的记录条目
6. WHEN Admin 移除某个 Member，THE System SHALL 撤销该 Member 对 FamilySpace 的所有访问权限
7. WHEN User 查看家庭成员列表，THE System SHALL 展示所有成员的昵称、角色和最后活跃时间
8. IF 邀请令牌已过期或已被使用，THEN THE System SHALL 拒绝加入请求并提示用户联系 Admin 重新发送邀请

---

### 需求 8：提醒系统

**用户故事：** 作为家长，我希望收到疫苗接种、体检和自定义事项的提醒，以便不遗漏重要的育儿事项。

#### 验收标准

1. WHEN 某个 Vaccine 的计划接种日期距今还有 7 天，THE System SHALL 自动创建一条疫苗提醒 Reminder 并通过站内消息通知所有 FamilySpace 成员
2. WHEN User 创建自定义 Reminder，THE System SHALL 保存包含标题、提醒时间、重复规则（单次/每日/每周/每月）和关联 Child 的 Reminder 条目
3. WHEN Reminder 的触发时间到达，THE System SHALL 通过站内消息向关联 FamilySpace 的所有成员发送通知
4. WHEN User 查看提醒列表，THE System SHALL 按触发时间升序展示所有未完成的 Reminder
5. WHEN User 标记某个 Reminder 为已完成，THE System SHALL 更新该 Reminder 状态并从待办列表中移除
6. WHERE 用户已授权浏览器通知权限，THE System SHALL 在 Reminder 触发时同时发送浏览器推送通知
7. IF 重复类型的 Reminder 被标记为已完成，THEN THE System SHALL 自动创建下一个周期的 Reminder 条目
8. WHEN User 删除某个 Reminder，THE System SHALL 同时删除该 Reminder 的所有未来重复条目

---

### 需求 9：数据导出

**用户故事：** 作为家长，我希望能够导出孩子的成长数据，以便在就医时提供给医生或进行本地备份。

#### 验收标准

1. WHEN User 请求导出某个 Child 的成长记录，THE System SHALL 生成包含所有 GrowthRecord 的 PDF 报告，报告中包含成长曲线图和数据表格
2. WHEN User 请求导出原始数据，THE System SHALL 生成包含所有记录类型数据的 JSON 格式文件
3. WHEN 导出任务完成，THE System SHALL 提供下载链接，该链接有效期为 24 小时
4. IF 导出数据量超过 10MB，THEN THE System SHALL 以异步方式处理导出任务，并在完成后通过站内消息通知 User

---

### 需求 10：AI 育儿智脑与长期记忆系统

**用户故事：** 作为家长，我希望 AI 能记住宝宝的完整成长历史和我的育儿偏好，以便每次对话都能获得基于真实数据的个性化回答。

#### 验收标准

1. THE AI_Brain SHALL 为每个 Child 维护独立的 LongTermMemory，包含三个子模块：对话记忆（ConversationContext）、宝宝档案记忆（Child 全量数据摘要）和家长偏好记忆（User 的关注点、提问习惯、偏好建议风格）
2. WHEN User 与 AI_Brain 完成一轮对话，THE AI_Brain SHALL 将本轮对话的关键信息（提及的问题、给出的建议、User 的反馈）提炼并存入 ConversationContext
3. WHEN User 开始新的对话，THE AI_Brain SHALL 自动加载当前 Child 的 LongTermMemory，使对话能够引用历史上下文（如"上次你提到宝宝不爱吃蔬菜，这周有改善吗？"）
4. THE AI_Brain SHALL 保留每个 Child 最近 90 天的完整 ConversationContext，以及全量的宝宝档案记忆摘要
5. WHEN User 明确要求 AI_Brain 记住某个偏好（如"我不喜欢太专业的医学术语"），THE AI_Brain SHALL 将该偏好存入家长偏好记忆，并在后续所有对话中应用
6. IF User 请求清除 AI 记忆，THEN THE AI_Brain SHALL 在 User 二次确认后清除该 FamilySpace 下的所有 LongTermMemory 数据

---

### 需求 11：AI 技能体系与动态技能管理

**用户故事：** 作为家长，我希望能用中文自由提问，AI 能结合宝宝的真实数据给出准确回答，并能主动调用系统数据执行分析任务；作为 Admin，我希望能像管理插件一样动态管理 AI 技能，控制哪些技能可用，并能添加自定义技能扩展 AI 能力。

#### 验收标准

**自然语言对话与技能自动调用**

1. WHEN User 通过对话界面提交中文自然语言问题，THE AI_Brain SHALL 在 5 秒内返回基于当前 Child 实际数据的回答
2. WHEN User 提问涉及成长数据（如"宝宝最近体重增长正常吗？"），THE AI_Brain SHALL 调用数据分析技能，获取最近 GrowthRecord 后再生成回答，而非依赖训练知识
3. WHEN User 提问涉及发育里程碑（如"宝宝现在应该会说几个字了？"），THE AI_Brain SHALL 调用里程碑评估技能，结合 Child 实际月龄和已达成 Milestone 给出个性化评估
4. WHEN User 提问涉及情绪或行为（如"宝宝最近情绪怎么样？"），THE AI_Brain SHALL 调用情绪分析技能，分析近 14 天的心情记录，以自然语言描述情绪趋势并给出亲子互动建议
5. IF AI_Brain 无法从系统数据中找到回答所需信息，THEN THE AI_Brain SHALL 明确告知 User 数据不足，并建议 User 补充相关记录
6. THE AI_Brain SHALL 在回答中区分"基于宝宝实际数据的分析"和"通用育儿知识建议"，避免混淆
7. WHEN AI_Brain 调用某个 AISkill，THE System SHALL 在对话界面展示"正在使用技能：[技能名称]"的状态提示，直至技能调用完成
8. IF 某个 AISkill 的状态为禁用，THEN THE AI_Brain SHALL 不调用该技能，并在相关问题的回答中说明该功能当前不可用

**技能注册表与元数据管理**

9. THE System SHALL 维护 SkillRegistry，每个 AISkill 条目包含以下字段：名称、描述、触发条件（关键词列表或语义描述）、输入参数定义、输出格式定义、技能类型（BuiltinSkill / CustomSkill）、状态（启用/禁用）、创建时间和最后修改时间
10. THE System SHALL 预置以下四个 BuiltinSkill，这些技能可被禁用但不可删除：
    - 数据分析技能：查询并分析 GrowthRecord、DailyLog 历史数据
    - 报告生成技能：生成指定时间范围的 GrowthReport
    - 里程碑评估技能：评估 Child 当前发育进度并给出建议
    - 情绪分析技能：分析 DailyLog 中的心情记录趋势，识别情绪模式
11. WHEN AI_Brain 处理 User 的对话输入，THE AI_Brain SHALL 根据 SkillRegistry 中各技能的触发条件进行语义匹配，自动选择并调用最合适的已启用 AISkill，无需 User 手动指定

**Admin 技能管理操作**

12. WHEN Admin 访问技能管理页面，THE System SHALL 展示 SkillRegistry 中所有 AISkill 的列表，包含每个技能的名称、类型、状态、描述和最后调用时间
13. WHEN Admin 切换某个 AISkill 的启用/禁用状态，THE System SHALL 立即更新 SkillRegistry 中该技能的状态，并在后续 AI_Brain 调用中生效
14. WHEN Admin 尝试删除某个 BuiltinSkill，THE System SHALL 拒绝操作并返回"系统预置技能不可删除"的错误提示
15. WHEN Admin 提交新的 CustomSkill 配置，THE System SHALL 将该技能注册到 SkillRegistry，配置内容包含：技能名称、描述、触发关键词列表、调用的 API 端点或数据查询逻辑、返回格式定义
16. WHEN Admin 修改某个 AISkill 的触发条件或参数配置，THE System SHALL 保存更新后的配置，并在下次 AI_Brain 调用时使用新配置
17. WHEN Admin 删除某个 CustomSkill，THE System SHALL 要求二次确认，确认后从 SkillRegistry 中移除该技能，并在后续 AI_Brain 调用中不再使用
18. IF Admin 提交的 CustomSkill 配置中触发关键词列表为空，THEN THE System SHALL 拒绝保存并返回"触发条件不能为空"的错误提示

**技能调用日志**

19. WHEN AI_Brain 完成一次 AISkill 调用，THE System SHALL 生成一条 SkillInvocationLog，记录：调用时间、技能名称、触发原因摘要（不超过 100 字）、输入参数摘要、输出结果摘要（不超过 200 字）、调用耗时（毫秒）
20. WHEN Admin 查看某个 AISkill 的调用日志，THE System SHALL 按调用时间倒序展示该技能的 SkillInvocationLog 列表，支持按时间范围筛选，默认展示最近 30 天
21. THE System SHALL 保留每个 AISkill 最近 90 天的 SkillInvocationLog，超出时限的日志自动归档

---

### 需求 12：AI 主动洞察与异常预警

**用户故事：** 作为家长，我希望 AI 能主动发现宝宝数据中的异常和关键节点，不需要我每次主动询问。

#### 验收标准

1. THE AI_Brain SHALL 每天凌晨 2 点对所有 FamilySpace 的 Child 数据执行主动扫描，检测以下异常模式：
   - 体重增长停滞：连续 4 周体重增长低于同龄 WHO_Standard P10 标准
   - 睡眠质量下降：连续 3 天睡眠质量评分低于 3 分
   - 情绪异常：连续 5 天心情等级低于 2 分
   - 喂食频率异常：单日喂食次数低于同月龄建议次数的 50%
2. WHEN AI_Brain 检测到上述任一异常模式，THE AI_Brain SHALL 生成 AnomalyAlert，包含异常描述、数据依据、可能原因分析和建议行动，并通过站内消息主动推送给 FamilySpace 所有成员
3. THE AI_Brain SHALL 在 Child 接近重要发育节点时（如月龄满 6 个月、12 个月、18 个月、24 个月）提前 7 天生成 ProactiveInsight，提醒家长关注该阶段的关键发育指标和推荐活动
4. WHEN AI_Brain 检测到 Vaccine 逾期超过 14 天，THE AI_Brain SHALL 生成 ProactiveInsight，说明该疫苗的重要性并建议尽快预约接种
5. THE AI_Brain SHALL 每周生成一条"本周亮点"ProactiveInsight，总结 Child 本周的积极变化（如新达成的 Milestone、睡眠改善等），以正向反馈激励家长持续记录
6. WHEN User 收到 AnomalyAlert 或 ProactiveInsight，THE System SHALL 允许 User 直接在通知中发起与 AI_Brain 的对话，进一步了解详情
7. IF User 对某类 AnomalyAlert 标记为"不再提醒"，THEN THE AI_Brain SHALL 将该偏好存入家长偏好记忆，后续不再推送同类预警

---

### 需求 13：AI 成长报告自动生成

**用户故事：** 作为家长，我希望 AI 能定期自动生成宝宝的成长报告，包含数据洞察和个性化建议，方便我了解宝宝的整体发展状况。

#### 验收标准

1. THE AI_Brain SHALL 在每个自然周结束时（周日 23:59）自动为每个 Child 生成周度 GrowthReport，报告包含：本周喂食/睡眠/排便/心情数据汇总、与上周对比分析、本周达成的 Milestone、AI 洞察摘要和下周育儿建议
2. THE AI_Brain SHALL 在每个自然月结束时自动为每个 Child 生成月度 GrowthReport，报告包含：本月成长数据（身高/体重/头围）与 WHO_Standard 对比、发育里程碑进度、健康事件摘要（就医/疫苗）、情绪趋势分析和下月重点关注事项
3. WHEN GrowthReport 生成完成，THE System SHALL 通过站内消息通知 FamilySpace 所有成员，并提供报告查看链接
4. WHEN User 查看 GrowthReport，THE System SHALL 以图文结合的方式展示报告内容，数据图表与 AI 文字解读并排显示
5. WHEN User 请求生成自定义时间范围的 GrowthReport，THE AI_Brain SHALL 调用报告生成技能，在 30 秒内生成并返回该时间范围的报告
6. THE GrowthReport SHALL 包含"个性化建议"章节，基于 Child 的实际数据和 LongTermMemory 中的家长偏好，给出针对性的育儿建议，而非通用模板内容
7. WHEN User 导出 GrowthReport，THE System SHALL 生成包含完整报告内容的 PDF 文件，文件大小不超过 5MB
8. IF 某个时间段内 Child 数据记录不足（少于 3 条 DailyLog），THEN THE AI_Brain SHALL 在 GrowthReport 中标注数据不足的时间段，并提示 User 补充记录以提升报告准确性

---

### 需求 14：AI 对话数据提取与前端联动

**用户故事：** 作为家长，我希望在和 AI 聊天时随口提到的育儿信息能被自动识别并记录下来，不需要我再手动切换到对应页面填写表单，同时前端各模块能实时反映最新数据。

#### 验收标准

**对话中的结构化数据识别**

1. WHEN User 在对话中提及喂食信息（包含食物名称、数量、时间等要素中的至少一项），THE AI_Brain SHALL 识别该信息并尝试提取结构化 DailyLog（喂食类型）数据
2. WHEN User 在对话中提及睡眠信息（包含入睡时间、醒来时间、睡眠质量等要素中的至少一项），THE AI_Brain SHALL 识别该信息并尝试提取结构化 DailyLog（睡眠类型）数据
3. WHEN User 在对话中提及排便信息（包含时间、次数、性状等要素中的至少一项），THE AI_Brain SHALL 识别该信息并尝试提取结构化 DailyLog（排便类型）数据
4. WHEN User 在对话中提及成长测量信息（包含身高、体重、头围等要素中的至少一项），THE AI_Brain SHALL 识别该信息并尝试提取结构化 GrowthRecord 数据
5. WHEN User 在对话中提及里程碑达成信息（如"宝宝今天会走路了"），THE AI_Brain SHALL 识别该信息并尝试匹配对应的 Milestone 条目

**信息不完整时的追问补全**

6. IF AI_Brain 提取的 ExtractedRecord 缺少必填字段（喂食记录缺少时间、睡眠记录缺少入睡或醒来时间之一、成长记录缺少测量日期），THEN THE AI_Brain SHALL 在当前对话轮次中追问缺失字段，追问语言自然口语化（如"你说宝宝睡了，是几点睡的呢？"）
7. WHEN AI_Brain 完成追问并获得补全信息，THE AI_Brain SHALL 将补全信息合并到 ExtractedRecord 后再进入确认流程
8. IF User 在追问后仍未提供必填字段，THEN THE AI_Brain SHALL 告知 User 信息不足无法保存，并提示可以稍后手动补充

**提取确认流程**

9. WHEN AI_Brain 完成一条 ExtractedRecord 的提取（所有必填字段齐全），THE AI_Brain SHALL 在对话中展示 ExtractionConfirmation，内容包含：提取的数据类型、各字段值的自然语言摘要（如"今天中午 12:00 喂食苹果泥 50 克"）、"保存"和"取消"两个操作按钮
10. WHEN User 在 ExtractionConfirmation 中点击"保存"，THE System SHALL 将 ExtractedRecord 写入对应数据库表（DailyLog 或 GrowthRecord 或 Milestone），并返回写入成功的确认消息
11. WHEN User 在 ExtractionConfirmation 中点击"取消"，THE System SHALL 丢弃该 ExtractedRecord，并在对话中告知 User 已取消保存
12. IF 同一段对话中包含多条可提取信息（如同时提到喂食和睡眠），THEN THE AI_Brain SHALL 分别生成对应的 ExtractionConfirmation，逐条展示供 User 确认

**已记录的视觉反馈**

13. WHEN ExtractedRecord 成功写入数据库，THE System SHALL 在触发该次保存的对话气泡旁展示 RecordCard，RecordCard 显示记录类型图标、关键数据摘要（不超过 2 行）和"已记录"标签
14. WHILE RecordCard 展示在对话界面，THE System SHALL 允许 User 点击 RecordCard 跳转至对应的前端模块页面（如点击喂食 RecordCard 跳转至日常记录页面的当日喂食列表）
15. THE System SHALL 在对话历史中持久化展示 RecordCard，User 重新打开对话时仍可看到历史对话中的 RecordCard

**前端实时刷新**

16. WHEN ExtractedRecord 成功写入数据库，THE System SHALL 通过 WebSocket 或服务端推送事件向当前登录的所有 FamilySpace 成员的前端客户端推送数据更新通知
17. WHEN 前端客户端收到数据更新通知，THE System SHALL 在对应模块页面（DailyLogPage、GrowthPage、MilestonePage）自动刷新相关数据，无需 User 手动刷新页面
18. WHILE User 正在浏览某个模块页面，WHEN 该页面的数据因 AI 提取写入而更新，THE System SHALL 以非打断方式（如页面顶部出现"有新记录，点击刷新"提示条）通知 User，而非强制刷新当前视图

**用户修改与撤销**

19. WHEN User 在对话中明确要求修改已保存的 AI 提取记录（如"刚才那条睡眠记录时间记错了，应该是 10 点睡的"），THE AI_Brain SHALL 识别修改意图，提取修改内容，展示修改前后对比的 ExtractionConfirmation 供 User 确认
20. WHEN User 确认修改操作，THE System SHALL 更新数据库中对应记录的字段值，并在对话界面更新对应 RecordCard 的显示内容
21. WHEN User 在对话中明确要求撤销某条 AI 提取记录（如"刚才那条记录不对，帮我删掉"），THE AI_Brain SHALL 识别撤销意图，展示待删除记录的摘要供 User 二次确认
22. WHEN User 确认撤销操作，THE System SHALL 从数据库中删除对应记录，并在对话界面将对应 RecordCard 更新为"已撤销"状态
23. IF User 的修改或撤销请求无法明确匹配到具体记录（如当日存在多条同类记录），THEN THE AI_Brain SHALL 列出候选记录供 User 选择，而非自动猜测操作目标

---

### 需求 15：场景助手

**用户故事：** 作为家长，我希望在特定生活场景下（出游、车上、在家、睡前）能快速获得适合宝宝当前月龄的个性化建议和内容推荐，不需要自己去搜索查询。

#### 验收标准

**场景入口与框架**

1. THE System SHALL 在首页（DashboardPage）提供"场景助手"快捷入口区，以卡片形式展示以下预置场景：周末出游、车上时光、在家玩什么、睡前陪伴
2. WHEN User 点击某个场景卡片，THE System SHALL 进入该场景的助手页面，AI_Brain 自动加载当前 Child 的月龄、历史偏好记忆和近期记录，在 5 秒内生成本次场景的个性化建议
3. THE System SHALL 支持场景的动态扩展，Admin 可通过技能管理页面添加新的自定义场景，自定义场景与 AISkill 体系集成
4. WHEN User 在 AI 对话界面直接描述场景需求（如"我们要出去玩，推荐一下"），THE AI_Brain SHALL 识别场景意图并调用对应的场景助手技能，效果与点击场景卡片一致

**周末出游场景**

5. WHEN User 进入"周末出游"场景，THE AI_Brain SHALL 询问或自动获取以下信息：所在城市（若已存储则直接使用）、计划出行日期、预计出行时长（半天/全天）
6. WHEN AI_Brain 获得出行信息后，THE AI_Brain SHALL 生成包含以下内容的出游建议：适合当前月龄的目的地类型推荐（公园/自然/博物馆/游乐场等）、该月龄儿童出行注意事项、出行物品清单（根据宝宝的 AllergyProfile 和历史记录个性化调整）
7. WHEN User 查看出游建议，THE System SHALL 允许 User 将物品清单一键保存为 Reminder，设置出行前一天提醒
8. THE AI_Brain SHALL 记录 User 使用过的出游建议，下次推荐时避免重复相同目的地类型，并在 LongTermMemory 中积累宝宝的出游偏好

**车上时光场景**

9. WHEN User 进入"车上时光"场景，THE AI_Brain SHALL 根据 Child 当前月龄生成适合车内使用的活动建议，内容包含：适合月龄的儿歌/故事推荐列表（不需要看屏幕）、亲子口头互动游戏（如猜谜、接龙）、注意事项（如避免晕车的建议）
10. WHEN User 选择某首儿歌或故事，THE System SHALL 提供该内容的外部资源链接（如 YouTube、喜马拉雅等平台的对应内容），在新标签页打开
11. THE AI_Brain SHALL 根据 Child 的月龄动态调整推荐内容的复杂度，2 岁以下侧重简单儿歌和节奏游戏，2 岁以上增加语言互动和简单故事

**在家玩什么场景**

12. WHEN User 进入"在家玩什么"场景，THE AI_Brain SHALL 根据 Child 当前月龄和近期已推荐的活动，生成包含以下内容的建议：适合月龄的益智游戏（附简要玩法说明）、手工/创意活动（附所需材料清单）、绘本推荐（附适读月龄说明）
13. WHEN User 标记某个活动为"已玩过"，THE System SHALL 记录该活动并在后续推荐中降低该活动的推荐权重，同时将活动记录关联到 Child 的发育里程碑追踪
14. THE AI_Brain SHALL 在推荐活动时说明该活动对 Child 当前发育阶段的具体益处（如"这个游戏有助于锻炼精细动作，对应你家宝宝当前的运动里程碑目标"）

**睡前陪伴场景**

15. WHEN User 进入"睡前陪伴"场景，THE AI_Brain SHALL 根据 Child 当前月龄和近期睡眠记录（睡眠质量、入睡时间规律），生成个性化的睡前建议，包含：睡前故事推荐（附故事简介和时长）、睡前音乐/白噪音推荐、睡前安抚流程建议（如洗澡→故事→音乐的顺序）
16. WHEN User 选择某个睡前故事，THE System SHALL 提供故事的外部资源链接，并允许 User 将该故事加入"收藏"列表
17. IF Child 近期睡眠质量评分持续低于 3 分，THEN THE AI_Brain SHALL 在睡前陪伴场景中优先推荐有助于改善睡眠的安抚方法，并在建议顶部展示针对性的睡眠改善提示

**历史记录与个性化积累**

18. THE System SHALL 为每个场景维护使用历史，记录每次使用的时间、生成的建议摘要和 User 的操作（收藏/已玩过/忽略）
19. THE AI_Brain SHALL 将场景使用历史纳入 LongTermMemory，随着使用次数增加，推荐内容的个性化程度持续提升
20. WHEN User 查看某个场景的历史记录，THE System SHALL 展示过去 30 次使用的建议摘要列表，按时间倒序排列
