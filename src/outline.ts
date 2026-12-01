export interface Heading {
  level: number
  text: string
  line: number
  offset: number
}

export interface TaskMarker {
  checked: boolean
  markOffset: number
  line: number
}

function scanOutsideFences(body: string, visit: (line: string, lineNumber: number, offset: number) => void) {
  let offset = 0
  let lineNumber = 1
  let fence: { char: '`' | '~'; length: number } | null = null
  while (offset <= body.length) {
    const nextBreak = body.indexOf('\n', offset)
    const rawEnd = nextBreak === -1 ? body.length : nextBreak
    const lineEnd = rawEnd > offset && body[rawEnd - 1] === '\r' ? rawEnd - 1 : rawEnd
    const line = body.slice(offset, lineEnd)
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/)
    if (fence) {
      if (
        fenceMatch &&
        fenceMatch[1][0] === fence.char &&
        fenceMatch[1].length >= fence.length &&
        fenceMatch[2].trim() === ''
      ) {
        fence = null
      }
    } else if (fenceMatch && (fenceMatch[1][0] !== '`' || !fenceMatch[2].includes('`'))) {
      fence = { char: fenceMatch[1][0] as '`' | '~', length: fenceMatch[1].length }
    } else {
      visit(line, lineNumber, offset)
    }
    if (nextBreak === -1) break
    offset = nextBreak + 1
    lineNumber++
  }
}

export function extractHeadings(body: string): Heading[] {
  const headings: Heading[] = []
  scanOutsideFences(body, (line, lineNumber, offset) => {
    const match = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*$/)
    if (!match) return
    const text = match[2].replace(/\s+#+\s*$/, '').trim()
    if (!text) return
    headings.push({
      level: match[1].length,
      text,
      line: lineNumber,
      offset,
    })
  })
  return headings
}

export function extractTasks(body: string): TaskMarker[] {
  const tasks: TaskMarker[] = []
  scanOutsideFences(body, (line, lineNumber, offset) => {
    const match = line.match(/^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\](?:\s|$))/)
    if (!match) return
    tasks.push({
      checked: match[2] !== ' ',
      markOffset: offset + match[1].length,
      line: lineNumber,
    })
  })
  return tasks
}
