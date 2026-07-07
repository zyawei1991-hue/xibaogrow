import http from 'http'
import express from 'express'
import cors from 'cors'
import { initSocket } from './lib/socket'
import { initScheduler } from './scheduler'
import authRoutes from './routes/auth'
import familyRoutes from './routes/family'
import childrenRoutes from './routes/children'
import growthRoutes from './routes/growth'
import logsRoutes from './routes/logs'
import vaccinesRoutes from './routes/vaccines'
import milestonesRoutes from './routes/milestones'
import healthRoutes from './routes/health'
import remindersRoutes from './routes/reminders'
import notificationsRoutes from './routes/notifications'
import aiRoutes, { sceneRouter as aiSceneRoutes } from './routes/ai'
import reportsRoutes from './routes/reports'
import skillsRoutes from './routes/skills'
import eventsRoutes from './routes/events'

const app = express()
const PORT = process.env.PORT || 4000

app.use(cors())
app.use(express.json())

// 请求日志
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`)
  next()
})

app.use('/api/auth', authRoutes)
app.use('/api/family', familyRoutes)
app.use('/api/children', childrenRoutes)
app.use('/api/children', growthRoutes)
app.use('/api/children', logsRoutes)
app.use('/api/children', vaccinesRoutes)
app.use('/api/children', milestonesRoutes)
app.use('/api/children', healthRoutes)
app.use('/api/children', remindersRoutes)
app.use('/api/notifications', notificationsRoutes)
app.use('/api/ai', aiRoutes)
app.use('/api/events', eventsRoutes)
app.use('/api/children', reportsRoutes)
app.use('/api/children', aiSceneRoutes)
app.use('/api/skills', skillsRoutes)

app.get('/api/health', (_, res) => res.json({ status: 'ok' }))

const httpServer = http.createServer(app)

initSocket(httpServer)
initScheduler()

httpServer.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`)
})
