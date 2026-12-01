import type { PrismaTicketRepository } from '../repositories/ticket-repository'

export class StatsService {
  constructor(private tickets: Pick<PrismaTicketRepository, 'countByGroup'>) {}

  async summary() {
    const rows = await this.tickets.countByGroup()

    const byStatus: Record<string, number> = { open: 0, in_progress: 0, resolved: 0 }
    rows.status.forEach((row) => {
      byStatus[row.value] = row.count
    })

    const byCategory: Record<string, number> = { billing: 0, technical: 0, account: 0, other: 0, untriaged: 0 }
    rows.category.forEach((row) => {
      byCategory[row.value || 'untriaged'] = row.count
    })

    const byPriority: Record<string, number> = { low: 0, medium: 0, high: 0, urgent: 0, untriaged: 0 }
    rows.priority.forEach((row) => {
      byPriority[row.value || 'untriaged'] = row.count
    })

    return { byStatus, byCategory, byPriority }
  }
}
