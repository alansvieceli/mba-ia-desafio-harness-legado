import { env } from './config/env'
import { createApp } from './http/app'

createApp({ webOrigin: env.WEB_ORIGIN }).listen(env.PORT, () => {
  console.log(`API rodando em http://localhost:${env.PORT}`)
})
