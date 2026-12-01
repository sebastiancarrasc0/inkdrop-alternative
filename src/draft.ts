import { command, type Note, type Saved } from './api'

export type SaveState = 'saved' | 'pending' | 'saving' | 'error'
export class ActiveDraft {
  note: Note | null = null
  state: SaveState = 'saved'
  error = ''
  private generation = 0
  private written = 0
  private timer?: ReturnType<typeof setTimeout>
  private inFlight?: Promise<void>

  constructor(private changed: () => void, private committed: (saved: Saved) => void) {}

  select(note: Note | null) {
    clearTimeout(this.timer)
    this.note = note
    this.generation = this.written = 0
    this.state = 'saved'
    this.error = ''
    this.changed()
  }

  edit(patch: Partial<Pick<Note,'title'|'body'|'tags'>>) {
    if (!this.note || this.note.deleted !== null) return
    this.note = { ...this.note, ...patch }
    this.generation++
    this.state = 'pending'
    this.error = ''
    this.changed()
    clearTimeout(this.timer)
    this.timer = setTimeout(() => { void this.flush().catch(() => {}) }, 500)
  }

  clearError() {
    if (!this.error) return
    this.error = ''
    this.changed()
  }

  async flush(): Promise<void> {
    clearTimeout(this.timer)
    if (this.inFlight) {
      await this.inFlight
      return this.flush()
    }
    if (!this.note || this.written === this.generation) return
    const write = async () => {
      while (this.note && this.written !== this.generation) {
        const generation = this.generation
        const snapshot = this.note
        this.state = 'saving'
        this.error = ''
        this.changed()
        try {
          const saved = await command('save', { draft: snapshot })
          this.note = generation === this.generation ? saved.doc : {
            ...saved.doc, body: this.note.body, title: this.note.title, tags: this.note.tags,
          }
          this.written = generation
          this.committed(saved)
        } catch (e) {
          this.state = 'error'
          this.error = String(e)
          this.changed()
          throw e
        }
      }
      this.state = 'saved'
      this.changed()
    }
    // Register the promise before waiters resume. Clear it inside the shared chain.
    this.inFlight = write().finally(() => { this.inFlight = undefined })
    await this.inFlight
  }
}
