import { describe, expect, it, vi } from 'vitest'
import { classifyFake, createAiClient, suggestReplyFake } from './ai-client'

const openai = vi.hoisted(() => ({ options: vi.fn(), create: vi.fn() }))

vi.mock('openai', () => ({
  default: class {
    chat = { completions: { create: openai.create } }
    constructor(options: unknown) {
      openai.options(options)
    }
  },
}))

describe('classifyFake', () => {
  it('classifica cobrança como billing', () => {
    const result = classifyFake({ title: 'Cobrança em dobro', description: 'Veio duas vezes na fatura deste mês' })
    expect(result.category).toBe('billing')
  })

  it('classifica problema de senha como account', () => {
    const result = classifyFake({ title: 'Esqueci a senha', description: 'Não recebo o e-mail de recuperação' })
    expect(result.category).toBe('account')
  })

  it('classifica erro como technical', () => {
    const result = classifyFake({ title: 'Tela travou', description: 'O app travou ao abrir o relatório' })
    expect(result.category).toBe('technical')
  })

  it('usa other quando nada bate', () => {
    expect(classifyFake({ title: 'Elogio', description: 'Gostei muito do atendimento de ontem' })).toEqual({
      category: 'other',
      priority: 'medium',
    })
  })

  it('respeita a ordem das regras de categoria', () => {
    const result = classifyFake({ title: 'Erro no boleto', description: 'O boleto veio com erro no valor' })
    expect(result.category).toBe('billing')
  })

  it('ignora acentos e maiúsculas', () => {
    const result = classifyFake({ title: 'NÃO FUNCIONA', description: 'Está tudo PARADO desde cedo' })
    expect(result).toEqual({ category: 'technical', priority: 'urgent' })
  })

  it('marca urgente', () => {
    expect(classifyFake({ title: 'Site fora do ar', description: 'Ninguém consegue entrar no site' }).priority).toBe('urgent')
  })

  it('marca alta para nao consigo e bloqueado', () => {
    expect(classifyFake({ title: 'Não consigo pagar', description: 'O botão de pagar some da tela' }).priority).toBe('high')
    expect(classifyFake({ title: 'Conta bloqueada', description: 'Minha conta foi bloqueada ontem' })).toEqual({
      category: 'account',
      priority: 'high',
    })
  })

  it('marca baixa para dúvida e sugestão', () => {
    expect(classifyFake({ title: 'Dúvida', description: 'Como exporto os dados para planilha?' }).priority).toBe('low')
    expect(classifyFake({ title: 'Sugestão', description: 'Poderiam ter um modo escuro na tela' }).priority).toBe('low')
  })

  it('lança erro com [falha-ia] no título', () => {
    expect(() => classifyFake({ title: 'Teste [falha-ia]', description: 'qualquer descrição aqui' })).toThrow()
  })
})

describe('createAiClient', () => {
  const input = { customerName: 'Maria', title: 'Reembolso', description: 'Quero o reembolso da compra' }

  it('no modo fake não cria o cliente openai', async () => {
    const ai = createAiClient({ mode: 'fake' })
    expect((await ai.classifyTicket(input)).category).toBe('billing')
    expect(await ai.suggestReply(input)).toBe(suggestReplyFake(input))
    expect(openai.options).not.toHaveBeenCalled()
  })

  it('no modo openai usa a chave recebida', async () => {
    openai.create.mockResolvedValueOnce({ choices: [{ message: { content: 'Olá!' } }] })
    const ai = createAiClient({ mode: 'openai', apiKey: 'chave-de-teste' })
    expect(await ai.suggestReply(input)).toBe('Olá!')
    expect(openai.options).toHaveBeenCalledWith({ apiKey: 'chave-de-teste' })
  })
})

describe('suggestReplyFake', () => {
  it('monta a resposta padrão', () => {
    expect(suggestReplyFake({ customerName: 'Maria', title: 'Erro no login' })).toBe(
      'Olá, Maria! Recebemos o seu chamado "Erro no login" e a nossa equipe já está analisando.',
    )
  })
})
