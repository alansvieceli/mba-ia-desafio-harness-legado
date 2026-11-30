import { env } from './config/env'
import { attachmentRepository } from './repositories/attachment-repository'
import { replyRepository } from './repositories/reply-repository'
import { ticketRepository } from './repositories/ticket-repository'
import { AttachmentService } from './services/attachment-service'
import { TicketService } from './services/ticket-service'

export const attachmentService = new AttachmentService(
  attachmentRepository,
  new TicketService(ticketRepository, replyRepository),
  env.UPLOAD_DIR,
)
