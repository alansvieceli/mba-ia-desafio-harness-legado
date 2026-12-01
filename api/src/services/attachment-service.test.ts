import { mkdtempSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { AppError } from '../domain/errors'
import { CurrentUser } from '../domain/ticket'
import { NewAttachment } from '../repositories/attachment-repository'
import { AttachmentService } from './attachment-service'
import { TicketService } from './ticket-service'

function fakeTicketService(ticket: { id: string; customerId: string }) {
  return {
    getById: async (user: CurrentUser, id: string) => {
      if (id !== ticket.id || (user.role === 'customer' && user.id !== ticket.customerId)) {
        throw new AppError(404, 'not_found', 'Chamado não encontrado')
      }
      return ticket
    },
  } as unknown as TicketService
}

const fakeAttachments = {
  create: async (data: NewAttachment) => ({ id: 'att1', createdAt: new Date(), ...data }),
  findById: async () => null,
}

const ticket = { id: 't1', customerId: 'c1' }
const customer: CurrentUser = { id: 'c1', role: 'customer' }
const file = { size: 2, mimetype: 'text/plain', originalname: 'a.txt', buffer: Buffer.from('oi') }

describe('AttachmentService', () => {
  const service = new AttachmentService(fakeAttachments, fakeTicketService(ticket), tmpdir())

  it('grava o anexo na pasta recebida', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'anexos-'))
    try {
      const { storedName } = await new AttachmentService(fakeAttachments, fakeTicketService(ticket), pasta).upload(customer, 't1', file)
      expect(readFileSync(join(pasta, storedName), 'utf8')).toBe('oi')
    } finally {
      rmSync(pasta, { recursive: true, force: true })
    }
  })

  it('exige arquivo', async () => {
    await expect(service.upload(customer, 't1', undefined)).rejects.toMatchObject({ status: 422 })
  })

  it('recusa arquivo maior que 5 MB', async () => {
    const big = { ...file, size: 5 * 1024 * 1024 + 1 }
    await expect(service.upload(customer, 't1', big)).rejects.toMatchObject({ status: 413, code: 'file_too_large' })
  })

  it('recusa tipo não suportado', async () => {
    const gif = { ...file, mimetype: 'image/gif', originalname: 'a.gif' }
    await expect(service.upload(customer, 't1', gif)).rejects.toMatchObject({ status: 415, code: 'unsupported_type' })
  })

  it('não deixa outro cliente enviar', async () => {
    const other: CurrentUser = { id: 'c2', role: 'customer' }
    await expect(service.upload(other, 't1', undefined)).rejects.toMatchObject({ status: 404 })
  })
})
