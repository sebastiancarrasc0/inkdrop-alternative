import { describe, expect, it } from 'vitest'
import { extractHeadings, extractTasks } from './outline'

describe('escáner de encabezados y tareas Markdown', () => {
  it('extrae encabezados ATX fuera de bloques de código con niveles y desplazamientos exactos', () => {
    const body = [
      '# Título principal ###',
      '',
      '#etiqueta-no-encabezado',
      '```md',
      '# Encabezado ignorado',
      '```',
      '~~~',
      '## Otro ignorado',
      '~~~',
      '  ## Subtítulo',
      '###### Nivel seis',
    ].join('\r\n')

    const headings = extractHeadings(body)
    expect(headings).toEqual([
      { level: 1, text: 'Título principal', line: 1, offset: 0 },
      { level: 2, text: 'Subtítulo', line: 10, offset: body.indexOf('  ## Subtítulo') },
      { level: 6, text: 'Nivel seis', line: 11, offset: body.indexOf('###### Nivel seis') },
    ])
  })

  it('extrae tareas en listas, subtareas y citas ignorando bloques de código', () => {
    const body = [
      '- [ ] Pendiente',
      '  * [x] Completada anidada',
      '1. [X] Numerada en mayúscula',
      '> - [ ] Dentro de cita',
      '```markdown',
      '- [ ] No es tarea real',
      '```',
      '+ [ ] Con signo más',
    ].join('\r\n')

    const tasks = extractTasks(body)
    expect(tasks).toHaveLength(5)
    expect(tasks.map(t => t.checked)).toEqual([false, true, true, false, false])
    expect(tasks.map(t => t.line)).toEqual([1, 2, 3, 4, 8])
    for (const task of tasks) {
      expect([' ', 'x', 'X']).toContain(body[task.markOffset])
    }
  })
})
