import { env } from './config/env'
import { createAiClient } from './integrations/ai-client'
import { attachmentRepository } from './repositories/attachment-repository'
import { healthRepository } from './repositories/health-repository'
import { replyRepository } from './repositories/reply-repository'
import { ticketRepository } from './repositories/ticket-repository'
import { userRepository } from './repositories/user-repository'
import { AttachmentService } from './services/attachment-service'
import { AuthService } from './services/auth-service'
import { HealthService } from './services/health-service'
import { StatsService } from './services/stats-service'
import { TicketService } from './services/ticket-service'

const ticketService = new TicketService(ticketRepository, replyRepository)

export const services = {
  aiClient: createAiClient({ mode: env.AI_MODE, apiKey: env.OPENAI_API_KEY }),
  attachmentService: new AttachmentService(attachmentRepository, ticketService, env.UPLOAD_DIR),
  authService: new AuthService(userRepository),
  healthService: new HealthService(healthRepository),
  statsService: new StatsService(ticketRepository),
  ticketService,
}
