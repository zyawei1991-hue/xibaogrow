# 希宝成长 - 育儿管理应用

## 快速开始

### 本地开发

**后端**
```bash
cd backend
cp .env.example .env
npm install
npx prisma migrate dev
npm run dev
```

**前端**
```bash
cd frontend
npm install
npm run dev
```

### Docker 一键启动
```bash
docker-compose up -d
```

访问 http://localhost:5173

## 功能模块
- 成长记录（身高/体重/头围曲线）
- 日常记录（喂食/睡眠/排便/心情）
- 疫苗计划
- 成长里程碑
- 多家庭成员协作
