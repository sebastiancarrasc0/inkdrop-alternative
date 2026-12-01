import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ActiveDraft } from './draft'
import { type Draft, type Note } from './api'

const { save } = vi.hoisted(() => ({ save: vi.fn() }))
vi.mock('./api', () => ({ command: save }))
const initial: Note = {
  id:'original',revision:'r0',title:'Nota',body:'',tags:[],created:'',modified:'',notebook:'inbox',deleted:null,
}
function saved(draft: Draft, revision: string) {
  return { doc:{...initial,...draft,revision},conflict:false,warning:null }
}

describe('guardado del documento activo', () => {
  let active: ActiveDraft
  beforeEach(() => {
    vi.useFakeTimers()
    save.mockReset()
    active = new ActiveDraft(() => {}, () => {})
    active.select(initial)
  })
  afterEach(() => { vi.useRealTimers() })

  it('guarda tras 500 ms de inactividad y conserva el último cambio', async () => {
    save.mockImplementation(async (_op, {draft}) => saved(draft, 'r1'))
    active.edit({body:'a'})
    await vi.advanceTimersByTimeAsync(490)
    active.edit({body:'ab'})
    await vi.advanceTimersByTimeAsync(499)
    expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(save).toHaveBeenCalledTimes(1)
    expect(active.note?.body).toBe('ab')
    expect(active.state).toBe('saved')
  })

  it('serializa las escrituras mientras navegación y cierre esperan la revisión más reciente', async () => {
    let release!: () => void
    save.mockImplementationOnce((_op, {draft}) => new Promise(resolve => {
      release = () => resolve(saved(draft, 'r1'))
    }))
    save.mockImplementationOnce(async (_op, {draft}) => saved(draft, 'r2'))
    active.edit({body:'uno'})
    const first = active.flush()
    active.edit({body:'dos'})
    const navigation = active.flush()
    const close = active.flush()
    expect(save).toHaveBeenCalledTimes(1)
    release()
    await Promise.all([first,navigation,close])
    expect(save).toHaveBeenCalledTimes(2)
    expect(save.mock.calls[1][1].draft).toMatchObject({body:'dos', revision:'r1'})
    expect(active.note?.revision).toBe('r2')
  })

  it('retiene el borrador y permite reintentar después de un fallo', async () => {
    save.mockRejectedValueOnce(Error('Sin espacio'))
    active.edit({body:'pendiente'})
    await expect(active.flush()).rejects.toThrow('Sin espacio')
    expect(active.state).toBe('error')
    expect(active.error).toContain('Sin espacio')
    expect(active.note).toMatchObject({revision:'r0',body:'pendiente'})
    save.mockImplementationOnce(async (_op,{draft}) => saved(draft,'r1'))
    await active.flush()
    expect(active.state).toBe('saved')
    expect(active.error).toBe('')
  })

  it('permite descartar el mensaje de error sin perder el borrador pendiente', async () => {
    save.mockRejectedValueOnce(Error('Sin espacio'))
    active.edit({body:'pendiente'})
    await expect(active.flush()).rejects.toThrow('Sin espacio')
    active.clearError()
    expect(active.error).toBe('')
    expect(active.state).toBe('error')
    expect(active.note?.body).toBe('pendiente')
    save.mockImplementationOnce(async (_op,{draft}) => saved(draft,'r1'))
    await active.flush()
    expect(active.state).toBe('saved')
    expect(active.error).toBe('')
  })

  it('continúa editando la copia de conflicto con su nuevo identificador', async () => {
    save.mockImplementationOnce(async (_op,{draft}) => ({...saved({...draft,id:'copia'},'c1'),conflict:true}))
    active.edit({body:'local'})
    await active.flush()
    save.mockImplementationOnce(async (_op,{draft}) => saved(draft,'c2'))
    active.edit({body:'local nueva'})
    await active.flush()
    expect(save.mock.calls[1][1].draft).toMatchObject({id:'copia',revision:'c1'})
  })
})
