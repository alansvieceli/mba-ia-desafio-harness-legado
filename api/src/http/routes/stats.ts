import { Router } from 'express'
import { asyncHandler } from '../errors'
import { Auth, requireRole } from '../middlewares/auth'
import { StatsService } from '../../services/stats-service'

export default function statsRoutes(statsService: StatsService, { requireAuth }: Auth) {
  const router = Router()

  router.get(
    '/',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (_req, res) => {
      res.json(await statsService.summary())
    }),
  )

  return router
}
