import { prisma } from './prisma'

export interface HealthRepository {
  ping(): Promise<unknown>
}

class PrismaHealthRepository implements HealthRepository {
  ping() {
    return prisma.$queryRaw`SELECT 1`
  }
}

export const healthRepository = new PrismaHealthRepository()
