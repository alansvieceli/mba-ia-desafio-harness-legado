import { z } from 'zod'

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Sem padrão: um endereço ou caminho fixo faria duas cópias do projeto colidirem.
  PORT: z.coerce.number().int().min(1).max(65535),
  WEB_ORIGIN: z.string().min(1),
  UPLOAD_DIR: z.string().min(1),
  // Ausente ou vazio vale o segredo de desenvolvimento.
  JWT_SECRET: z
    .string()
    .optional()
    .transform((value) => value || 'dev-secret'),
  AI_MODE: z.string().default('fake'),
  OPENAI_API_KEY: z.string().optional(),
  // Pausa do worker entre varreduras; ausente ou vazio vale o padrão.
  TRIAGE_INTERVAL_MS: z
    .string()
    .optional()
    .transform((value) => Number(value || 2000)),
})

export const env = schema.parse(process.env)
