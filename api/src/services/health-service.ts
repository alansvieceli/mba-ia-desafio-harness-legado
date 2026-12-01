import { HealthRepository } from '../repositories/health-repository'

export class HealthService {
  constructor(private database: HealthRepository) {}

  // Rejeita quando o banco não responde.
  async check() {
    await this.database.ping()
  }
}
