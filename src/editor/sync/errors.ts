import type { SyncDocument } from '../../sync/protocol'

export class SyncError extends Error {
  constructor(public status: number, message: string, public document?: SyncDocument) { super(message) }
}
