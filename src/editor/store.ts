import type { ContentPack } from '../core'
import { draftFailure, draftSlot, migrateDraft, readDraft, writeDraft, type DraftRecord } from '../content/draftDb'
import { checkedAuthorPack } from './canvas/backup'
import { emptyPack } from '../content/empty'
import { workshop } from '../instance/settings'
import { template } from '../instance/template'
import { validatePackShape } from '../instance/validation'

export { validatePackShape }
const STORAGE_KEY = workshop.project
const PREV_KEY = STORAGE_KEY + ':prev'
const RECOVERY_KEY = workshop.recovery

function initialPack(id?: string): ContentPack {
  return template ? clonePack(template.pack) : emptyPack(id ?? newId('work'))
}

export interface LoadResult {
  snapshotRevision?: number
  storageRaw?: string | null
  pack: ContentPack
  hasSavedProject?: boolean
  /** 读取失败时保留的原始字符串（可下载/尝试恢复） */
  recoveryRaw?: string
  loadError?: string
}

export function clonePack(pack: ContentPack): ContentPack {
  return JSON.parse(JSON.stringify(pack)) as ContentPack
}

/**
 * 读取项目。
 * 关键原则：读取失败时绝不静默覆盖原数据 —— 原始字符串会备份到 RECOVERY_KEY，
 * 调用方应暂停自动保存，直到用户确认。
 */
export function loadProject(): LoadResult {
  let raw: string | null
  try {
    raw = localStorage.getItem(STORAGE_KEY)
  } catch {
    return { pack: emptyPack(newId('work')), loadError: '浏览器禁止读取本地存储，请及时导出备份。' }
  }
  if (raw === null) return { storageRaw: null, pack: initialPack() }
  try {
    const parsed = JSON.parse(raw)
    if (!validatePackShape(parsed)) throw new Error('项目数据结构不完整')
    const pack = template?.upgrade?.(parsed) ?? parsed
    // 自动保存会落盘初始模板或空白作品。只有内容确实改过，首次同步才把它视为待比较的本机稿。
    return { storageRaw: raw, pack, hasSavedProject: JSON.stringify(pack) !== JSON.stringify(initialPack(parsed.packId)) }
  } catch (err) {
    // 配额已满时仍必须返回原文，不能让恢复界面也一起崩溃。
    try { localStorage.setItem(RECOVERY_KEY, raw) } catch { /* 原稿仍留在主存储和返回值中 */ }
    return { pack: emptyPack(newId('work')), storageRaw: raw, recoveryRaw: raw, loadError: `JSON 解析失败：${String(err)}` }
  }
}

function isValidPrevious(raw: string) {
  try { return validatePackShape(JSON.parse(raw)) } catch { return false }
}

const blocked = '无法使用浏览器存储。请先导出备份，再换到允许本地存储的浏览器导入。'
export type SaveResult = { ok: true; raw: string } | { ok: false; message: string }

/** 每个编辑器实例只写入自己读过的版本。读取失败时，不能把空白稿写回一个未知的工作区。 */
export function projectWriter(initial: LoadResult) {
  let expected = initial.storageRaw
  return (pack: ContentPack, recovery = false): SaveResult => {
    if (expected === undefined) return { ok: false, message: blocked }
    const result = writeProject(pack, recovery, expected)
    if (result.ok) expected = result.raw
    return result
  }
}

function writeProject(pack: ContentPack, recovery: boolean, expected?: string | null): SaveResult {
  try {
    const raw = JSON.stringify(pack)
    const prev = localStorage.getItem(STORAGE_KEY)
    if (prev === raw) return { ok: true, raw }
    if (expected !== undefined && prev !== expected) {
      return { ok: false, message: '本地稿件已在别处更改。请先导出当前备份，再刷新查看本地版本。' }
    }
    if (prev && !recovery && isValidPrevious(prev)) {
      const older = localStorage.getItem(PREV_KEY)
      localStorage.setItem(PREV_KEY, prev)
      try {
        localStorage.setItem(STORAGE_KEY, raw)
      } catch (err) {
        // 主稿写入超额时，恢复这次保存之前的上一版，而不是留下主稿的重复副本。
        if (older === null) localStorage.removeItem(PREV_KEY)
        else localStorage.setItem(PREV_KEY, older)
        throw err
      }
    } else {
      localStorage.setItem(STORAGE_KEY, raw)
    }
    return { ok: true, raw }
  } catch (err) {
    const full = err instanceof DOMException && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED')
    return { ok: false, message: full
      ? '本地空间不足，当前修改未保存。请先导出完整备份，再压缩或移除部分素材，按 Ctrl+S 重试。'
      : blocked }
  }
}

export function saveProject(pack: ContentPack, isRecovery = false): boolean {
  return writeProject(pack, isRecovery).ok
}

/** 读取原始损坏数据（用于「下载原始数据」） */
export function loadRecoveryRaw(): string | null {
  try { return localStorage.getItem(RECOVERY_KEY) } catch { return null }
}

/** 尝试读取上一版备份（强调：可能是旧内容） */
export function loadPrevBackup(): ContentPack | null {
  try {
    const raw = localStorage.getItem(PREV_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return validatePackShape(parsed) ? parsed : null
  } catch {
    return null
  }
}

/** 确认放弃恢复，清除恢复数据 */
export function clearRecovery(): void {
  try { localStorage.removeItem(RECOVERY_KEY) } catch { /* unchanged */ }
}

export interface ProjectSession {
  initial: LoadResult
  write: (pack: ContentPack, recovery?: boolean) => SaveResult | Promise<SaveResult>
  previous: () => ContentPack | null
}

function decode(raw: string): ContentPack {
  const value = JSON.parse(raw)
  if (!validatePackShape(value)) throw new Error('项目数据结构不完整')
  return value
}
function legacyWithCanvas(raw: string | null) {
  if (raw === null) return null
  // Preserve a corrupt original byte-for-byte for normal recovery.
  try {
    const pack = decode(raw)
    const enriched = checkedAuthorPack(pack, true)
    return Object.keys(enriched.editorCanvasV1 ?? {}).length ? JSON.stringify(enriched) : raw
  } catch { return raw }
}
function resultFrom(raw: string | null): LoadResult {
  if (raw === null) return { storageRaw: null, pack: initialPack() }
  try {
    const parsed = decode(raw)
    const pack = checkedAuthorPack(template?.upgrade?.(parsed) ?? parsed)
    return { storageRaw: raw, pack, hasSavedProject: JSON.stringify(pack) !== JSON.stringify(initialPack(pack.packId)) }
  } catch (error) {
    return { storageRaw: raw, recoveryRaw: raw, pack: emptyPack(newId('work')), loadError: String(error) }
  }
}

/** Production editor. Preserve legacy keys without writing to them again. */
export async function openProjectSession(): Promise<ProjectSession> {
  const key = draftSlot(STORAGE_KEY)
  try {
    let entry = await readDraft(key)
    if (!entry) {
      const legacy: DraftRecord = { revision: 0, raw: legacyWithCanvas(localStorage.getItem(STORAGE_KEY)),
        previous: legacyWithCanvas(localStorage.getItem(PREV_KEY)), recovery: localStorage.getItem(RECOVERY_KEY) }
      entry = await migrateDraft(key, legacy)
      const verified = await readDraft(key)
      if (!verified || verified.revision < entry.revision ||
        (verified.revision === entry.revision && (verified.raw !== entry.raw || verified.previous !== entry.previous || verified.recovery !== entry.recovery))) {
        throw new Error('迁移读回核对失败')
      }
      entry = verified
    }
    let current = entry
    let queue = Promise.resolve<SaveResult>({ ok: true, raw: '' })
    return {
      initial: resultFrom(entry.raw),
      previous: () => {
        try { return current.previous === null ? null : checkedAuthorPack(decode(current.previous)) } catch { return null }
      },
      write: (pack, recovering = false) => {
        queue = queue.then(async (): Promise<SaveResult> => {
          try {
            const raw = JSON.stringify(pack)
            current = await writeDraft(key, current.revision, raw, recovering)
            return { ok: true, raw }
          } catch (error) { return { ok: false, message: draftFailure(error) } }
        })
        return queue
      },
    }
  } catch (error) {
    let old: LoadResult
    try {
      old = resultFrom(legacyWithCanvas(localStorage.getItem(STORAGE_KEY)))
    } catch { old = resultFrom(null) }
    const warning = draftFailure(error) + (old.storageRaw != null ? '下方是可读取的旧版稿，未必是最新稿。' : '无法确认是否存在已保存的新版稿件。')
    const initial = { ...old, storageRaw: undefined, loadError: warning }
    return { initial, write: () => ({ ok: false, message: warning }), previous: loadPrevBackup }
  }
}

/** Read-only entry for the author player; do not initialize or import anything here. */
export async function readProjectForPlayer(): Promise<LoadResult> {
  const entry = await readDraft(draftSlot(STORAGE_KEY))
  return resultFrom(entry ? entry.raw : localStorage.getItem(STORAGE_KEY))
}

export function resetProject(): ContentPack {
  // Do not remove persisted copies before the guarded writer can save.
  return initialPack()
}

let seq = 0
export function newId(prefix: string): string {
  seq += 1
  // HTTP 局域网页面也可用 getRandomValues；防止手机和电脑同毫秒创建同名编号。
  const bytes = new Uint32Array(2)
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes)
  else { bytes[0] = Math.floor(Math.random() * 0xffffffff); bytes[1] = Math.floor(Math.random() * 0xffffffff) }
  return `${prefix}_${Date.now().toString(36)}${seq.toString(36)}_${bytes[0].toString(36)}${bytes[1].toString(36)}`
}

/** 生成一个在 existing 中不存在的 id */
export function uniqueId(prefix: string, existing: Iterable<string>): string {
  const set = new Set(existing)
  let i = 1
  while (set.has(`${prefix}_${i}`)) i++
  return `${prefix}_${i}`
}

export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

export function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

export function pickJsonFile(): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.oncancel = () => reject(new DOMException('已取消', 'AbortError'))
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) return reject(new Error('没有选择文件'))
      try {
        resolve(JSON.parse((await file.text()).replace(/^\uFEFF/, '')))
      } catch (e) {
        reject(e)
      }
    }
    input.click()
  })
}
