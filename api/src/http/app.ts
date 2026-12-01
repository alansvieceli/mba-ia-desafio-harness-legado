import express from 'express'
import cors from 'cors'
import healthRoutes from './routes/health'
import authRoutes from './routes/auth'
import ticketRoutes from './routes/tickets'
import attachmentRoutes from './routes/attachments'
import statsRoutes from './routes/stats'
import { errorHandler, notFoundHandler } from './errors'
import { createAuth } from './middlewares/auth'
import { AiClient } from '../integrations/ai-client'
import { AttachmentService } from '../services/attachment-service'
import { AuthService } from '../services/auth-service'
import { HealthService } from '../services/health-service'
import { StatsService } from '../services/stats-service'
import { TicketService } from '../services/ticket-service'

interface AppDeps {
  webOrigin: string
  jwtSecret: string
  aiClient: AiClient
  attachmentService: AttachmentService
  authService: AuthService
  healthService: HealthService
  statsService: StatsService
  ticketService: TicketService
}

export function createApp(deps: AppDeps) {
  const app = express()
  const auth = createAuth(deps.jwtSecret)

  app.use(cors({ origin: deps.webOrigin }))
  app.use(express.json())

  app.use('/api/health', healthRoutes(deps.healthService))
  app.use('/api/auth', authRoutes(deps.authService, auth))
  app.use(
    '/api/tickets',
    ticketRoutes(deps.ticketService, deps.attachmentService, deps.authService, deps.aiClient, auth),
  )
  app.use('/api/attachments', attachmentRoutes(deps.attachmentService, auth))
  app.use('/api/stats', statsRoutes(deps.statsService, auth))

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
