// Erro de regra de negócio: a camada HTTP responde com o status e o corpo { error: code, message }.
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}
