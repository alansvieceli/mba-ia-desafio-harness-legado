import { mkdtempSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { AttachmentService } from './attachment-service'
import { TicketService } from './ticket-service'

function fakeTicketService(ticket: any) {
  return {
    getById: async (user: any, id: string) => {
      if (id !== ticket.id || (user.role === 'customer' && user.id !== ticket.customerId)) {
        const { HttpError } = await import('../http/errors')
        throw new HttpError(404, 'not_found', 'Chamado não encontrado')
      }
      return ticket
    },
  } as unknown as TicketService
}

const fakeAttachments = {
  create: async (data: any) => ({ id: 'att1', createdAt: new Date(), ...data }),
  findById: async () => null,
}

const ticket = { id: 't1', customerId: 'c1' }

describe('AttachmentService', () => {
  const service = new AttachmentService(fakeAttachments, fakeTicketService(ticket), tmpdir())

  it('grava o anexo na pasta recebida', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'anexos-'))
    const req = {
      user: { id: 'c1', role: 'customer' },
      file: { size: 2, mimetype: 'text/plain', originalname: 'a.txt', buffer: Buffer.from('oi') },
    } as unknown as Parameters<AttachmentService['upload']>[0]
    try {
      const { storedName } = await new AttachmentService(fakeAttachments, fakeTicketService(ticket), pasta).upload(req, 't1')
      expect(readFileSync(join(pasta, storedName), 'utf8')).toBe('oi')
    } finally {
      rmSync(pasta, { recursive: true, force: true })
    }
  })

  it('exige arquivo', async () => {
    const req: any = { user: { id: 'c1', role: 'customer' } }
    await expect(service.upload(req, 't1')).rejects.toMatchObject({ status: 422 })
  })

  it('recusa arquivo maior que 5 MB', async () => {
    const req: any = {
      user: { id: 'c1', role: 'customer' },
      file: { size: 5 * 1024 * 1024 + 1, mimetype: 'text/plain', originalname: 'a.txt', buffer: Buffer.from('') },
    }
    await expect(service.upload(req, 't1')).rejects.toMatchObject({ status: 413, code: 'file_too_large' })
  })

  it('recusa tipo não suportado', async () => {
    const req: any = {
      user: { id: 'c1', role: 'customer' },
      file: { size: 10, mimetype: 'image/gif', originalname: 'a.gif', buffer: Buffer.from('') },
    }
    await expect(service.upload(req, 't1')).rejects.toMatchObject({ status: 415, code: 'unsupported_type' })
  })

  it('não deixa outro cliente enviar', async () => {
    const req: any = { user: { id: 'c2', role: 'customer' } }
    await expect(service.upload(req, 't1')).rejects.toMatchObject({ status: 404 })
  })
})
