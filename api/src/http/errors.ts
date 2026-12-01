import { NextFunction, Request, Response } from 'express'
import { AppError } from '../domain/errors'

export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next)
  }
}

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: 'not_found', message: 'Rota não encontrada' })
}

export function errorHandler(err: unknown, _req: Request, res: Response, next: NextFunction) {
  // O Express só reconhece um tratador de erro com quatro parâmetros: `next` precisa ficar, mesmo sem ser chamado.
  void next

  if (err instanceof AppError) {
    return res.status(err.status).json({ error: err.code, message: err.message })
  }
  // Erros de bibliotecas (multer, leitor de JSON do Express) são reconhecidos pelos campos.
  const { name, type, message } = err as { name?: string; type?: string; message?: string }
  if (name === 'MulterError') {
    return res.status(422).json({ error: 'validation_error', message })
  }
  if (type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'bad_request', message: 'JSON inválido' })
  }
  console.log('erro inesperado', err)
  res.status(500).json({ error: 'internal_error', message: 'Erro interno' })
}
