export type ErrorCode =
  | 'invalid-pack-ref'
  | 'invalid-args'
  | 'repo-not-found'
  | 'pack-not-found'
  | 'manifest-missing'
  | 'manifest-invalid'
  | 'state-invalid'
  | 'variable-missing'
  | 'wrong-kind'
  | 'already-initialized'
  | 'not-initialized'
  | 'update-detached'
  | 'write-failed'
  | 'network'
  | 'auth'
  | 'ref-not-found'
  | 'rate-limited'

export class StarterpackError extends Error {
  code: ErrorCode
  hint?: string

  constructor(code: ErrorCode, message: string, hint?: string) {
    super(message)
    this.name = 'StarterpackError'
    this.code = code
    if (hint !== undefined) this.hint = hint
  }

  toDisplay(): string {
    if (this.hint !== undefined) return `${this.message}\nHint: ${this.hint}`
    return this.message
  }
}
