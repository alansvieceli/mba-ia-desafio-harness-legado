import { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { CurrentUser, Role } from '../../domain/ticket'

declare module 'express-serve-static-core' {
  interface Request {
    // Preenchido por requireAuth: antes dele na cadeia da rota, o valor não existe.
    user: CurrentUser
  }
}

export type Auth = ReturnType<typeof createAuth>

export function createAuth(secret: string) {
  function signToken(user: { id: string; role: string }) {
    return jwt.sign({ sub: user.id, role: user.role }, secret, { expiresIn: '8h' })
  }

  function requireAuth(req: Request, res: Response, next: NextFunction) {
    const header = req.headers.authorization
    if (!header || !header.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'unauthorized', message: 'Token ausente' })
    }
    try {
      // A assinatura é conferida aqui; o formato é o que signToken assina e não é revalidado.
      const payload = jwt.verify(header.slice(7), secret) as { sub: string; role: Role }
      req.user = { id: payload.sub, role: payload.role }
      next()
    } catch {
      return res.status(401).json({ error: 'unauthorized', message: 'Token inválido' })
    }
  }

  return { signToken, requireAuth }
}

export function requireRole(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = req.user
    if (!user || !roles.includes(user.role)) {
      return res.status(403).json({ error: 'forbidden', message: 'Sem permissão' })
    }
    next()
  }
}
