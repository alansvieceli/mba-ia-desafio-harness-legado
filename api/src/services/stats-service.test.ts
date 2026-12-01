import { describe, expect, it } from 'vitest'
import { StatsService } from './stats-service'

describe('StatsService', () => {
  it('preenche com zero o que não veio do banco e conta os sem triagem', async () => {
    const service = new StatsService({
      countByGroup: async () => ({
        status: [{ value: 'open', count: 3 }],
        category: [
          { value: null, count: 2 },
          { value: 'billing', count: 1 },
        ],
        priority: [{ value: null, count: 3 }],
      }),
    })

    expect(await service.summary()).toEqual({
      byStatus: { open: 3, in_progress: 0, resolved: 0 },
      byCategory: { billing: 1, technical: 0, account: 0, other: 0, untriaged: 2 },
      byPriority: { low: 0, medium: 0, high: 0, urgent: 0, untriaged: 3 },
    })
  })
})
