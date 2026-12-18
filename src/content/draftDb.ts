/** One store per browser origin, disjoint keys for the active author profiles.
 * A write only counts as saved after its entire transaction commits. */
export const DRAFT_DB = 'renxia-author-storage-v1'
const STORE = 'records'
/** File origins vary by browser; keep the same file's editor/player together, not different copies. */
export function draftSlot(key: string) {
  return typeof location !== 'undefined' && location.protocol === 'file:'
    ? key + ':file:' + location.host + location.pathname : key
}
const blocked = '浏览器无法使用新的本地存稿空间。当前修改未保存，请先导出完整备份。'
export const draftConflict = '本地稿件已在别处更改。请先导出当前备份，再刷新查看本地版本。'
export interface DraftRecord { revision: number; raw: string | null; previous: string | null; recovery: string | null }

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DRAFT_DB, 1)
    let expired = false
    const timeout = setTimeout(() => { expired = true; reject(new Error(blocked)) }, 6000)
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE) }
    request.onsuccess = () => {
      clearTimeout(timeout)
      if (expired) { request.result.close(); return }
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
    request.onerror = () => { clearTimeout(timeout); reject(request.error) }
    request.onblocked = () => { clearTimeout(timeout); expired = true; reject(new Error(blocked)) }
  })
}

type Decision<T> = { value: T; put?: unknown }
async function transact<T>(key: string, mode: IDBTransactionMode, decide: (current: unknown) => Decision<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const entries = tx.objectStore(STORE)
      let value: T
      let error: unknown
      tx.oncomplete = () => resolve(value)
      tx.onabort = () => reject(error ?? tx.error ?? new Error(blocked))
      const get = entries.get(key)
      get.onsuccess = () => {
        try {
          const result = decide(get.result)
          value = result.value
          if (Object.hasOwn(result, 'put')) entries.put(result.put, key)
        } catch (e) { error = e; tx.abort() }
      }
    })
  } finally { db.close() }
}

export function readDraft(key: string): Promise<DraftRecord | undefined> {
  return transact(key, 'readonly', current => ({ value: checkRecord(current) }))
}

function checkRecord(current: unknown): DraftRecord | undefined {
  if (current === undefined) return
  const entry = current as DraftRecord
  if (!entry || !Number.isSafeInteger(entry.revision) || entry.revision < 0 ||
    ![entry.raw, entry.previous, entry.recovery].every(x => x === null || typeof x === 'string')) throw new Error(blocked)
  return entry
}

/** Initialization is itself compare-and-set: a second starting tab must see the same revision. */
export function migrateDraft(key: string, legacy: DraftRecord): Promise<DraftRecord> {
  return transact(key, 'readwrite', current => {
    const existing = checkRecord(current)
    return existing ? { value: existing } : { value: legacy, put: legacy }
  })
}

export function writeDraft(key: string, revision: number, raw: string, recovering: boolean): Promise<DraftRecord> {
  return transact(key, 'readwrite', current => {
    const record = checkRecord(current)
    if (!record || record.revision !== revision) throw new Error(draftConflict)
    if (record.raw === raw && !recovering) return { value: record }
    const next: DraftRecord = { revision: revision + 1, raw,
      previous: recovering ? record.previous : record.raw ?? record.previous,
      recovery: recovering ? null : record.recovery }
    return { value: next, put: next }
  })
}

export async function migrateStoredValue<T>(key: string, legacy: () => T): Promise<T> {
  return transact(key, 'readwrite', current => {
    if (current !== undefined) return { value: current as T }
    const value = legacy()
    return { value, put: value }
  })
}

export async function saveStoredValue<T>(key: string, value: T): Promise<void> {
  return transact(key, 'readwrite', () => ({ value: undefined, put: value }))
}

export function draftFailure(error: unknown) {
  if (error instanceof Error && error.message === draftConflict) return draftConflict
  if (error instanceof DOMException && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')) {
    return '本地空间不足，当前修改未保存。请先导出完整备份，再压缩或移除部分素材，按 Ctrl+S 重试。'
  }
  return blocked
}
