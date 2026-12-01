import { services } from './composition'
import { env } from './config/env'
import { createApp } from './http/app'

createApp({ webOrigin: env.WEB_ORIGIN, jwtSecret: env.JWT_SECRET, ...services }).listen(env.PORT, () => {
  console.log(`API rodando em http://localhost:${env.PORT}`)
})
