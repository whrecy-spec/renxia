import { ShareButton } from './components/ShareButton'
import { FirstSteps } from './components/FirstSteps'
import { emptyPack } from '../content/empty'
import './workspace.css'
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import type { ContentPack, EventDef, LintIssue } from '../core'
import { lint, lintSummary } from '../core'
import {
  clearRecovery,
  downloadJson,
  downloadText,
  loadProject,
  loadPrevBackup,
  newId,
  pickJsonFile,
  resetProject,
  projectWriter,
  openProjectSession,
  type SaveResult,
  type ProjectSession,
  validatePackShape,
} from './store'
import { EventTable } from './components/EventTable'
import { EventForm } from './components/EventForm'
import { WorldEditor, type WorldSection } from './components/WorldEditor'
import { StartEditor, type StartSection } from './components/StartEditor'
import { Playtest } from './components/Playtest'
import { LintPanel } from './components/LintPanel'
import { findEventReferences } from './references'
import { StoryWorkbench } from './components/StoryWorkbench'
import { CharacterEditor } from './components/CharacterEditor'
import { DirectedPlaytest } from './components/DirectedPlaytest'
import { SyncPanel } from './components/SyncPanel'
import { CloudSyncPanel } from './components/CloudSyncPanel'
import { AppUpdate, shell } from '../instance/shell'
import { template } from '../instance/template'
import { brand, workshop } from '../instance/settings'
import { provider, cloudNote } from '../instance/service'
import { useProjectSync } from './sync/useProjectSync'
import { checkedAuthorPack, withoutCanvas } from './canvas/backup'
import type { Places } from './canvas/layout'
import type { SyncCheckpoint } from '../sync/protocol'
import { openCheckpoint } from './sync/client'
import '../style.css'
import './editor-extra.css'
import './workbench.css'
import './authoring.css'
import './sync.css'
import './cloud.css'

const { hosted, fileMode, offline } = shell

type Tab = 'events' | 'stories' | 'characters' | 'world' | 'start' | 'play' | 'lint'
type SortBy = 'default' | 'age' | 'weight' | 'title'

const TAB_LABEL: Record<Tab, string> = {
  events: '事件库',
  stories: '剧情线',
  characters: '人物档案',
  world: '世界设定',
  start: '开局',
  play: '试跑',
  lint: '质检',
}

const WORLD_SECTIONS: { key: WorldSection; label: string }[] = [
  { key: 'basic', label: '基础' },
  { key: 'appearance', label: '封面与配乐' },
  { key: 'attrs', label: '属性' },
  { key: 'tags', label: '状态标签' },
  { key: 'martialArts', label: '武学' },
  { key: 'endings', label: '结局' },
  { key: 'achievements', label: '成就' },
]

const START_SECTIONS: { key: StartSection; label: string }[] = [
  { key: 'config', label: '开局参数' },
  { key: 'origins', label: '出身库' },
  { key: 'talents', label: '天赋库' },
]

export default function App() {
  const [ready, setReady] = useState<{ session: ProjectSession; checkpoint?: SyncCheckpoint | null; checkpointError?: string }>()
  useEffect(() => {
    let mounted = true
    void openProjectSession().then(async session => {
      let checkpoint: SyncCheckpoint | null = null
      let checkpointError: string | undefined
      if (!offline) {
        try { checkpoint = await openCheckpoint() }
        catch { checkpointError = '同步记录读取失败，未自动连接。请先保留备份，再检查本机存储。' }
      }
      if (mounted) setReady({ session, checkpoint, checkpointError })
    })
    return () => { mounted = false }
  }, [])
  return ready ? <Editor {...ready} /> : <p role="status">正在读取本机稿件…</p>
}

function settle<T, U>(value: T | Promise<T>, handle: (result: T) => U): U | Promise<U> {
  return value instanceof Promise ? value.then(handle) : handle(value)
}

/** The synchronous old-store adapter is only used by pre-migration unit fixtures. */
export function LegacyEditor() {
  const [session] = useState<ProjectSession>(() => {
    const initial = loadProject()
    return { initial, write: projectWriter(initial), previous: loadPrevBackup }
  })
  return <Editor session={session} />
}

function keepLayout(story: ContentPack, from: ContentPack) {
  return story.packId !== from.packId ? story : (from.editorCanvasV1
    ? { ...story, editorCanvasV1: from.editorCanvasV1 } : withoutCanvas(story))
}

export function Editor({ session, checkpoint, checkpointError }: {
  session: ProjectSession; checkpoint?: SyncCheckpoint | null; checkpointError?: string
}) {
  const initial = useMemo(() => shell.prepare ? shell.prepare(session.initial) : session.initial, [session])
  const [layoutEpoch, setLayoutEpoch] = useState(0)
  const [pack, setPack] = useState<ContentPack>(initial.pack)
  const [recoveryRaw, setRecoveryRaw] = useState<string | null>(initial.recoveryRaw ?? null)
  const [loadError, setLoadError] = useState<string | null>(initial.loadError ?? null)
  const [tab, setTab] = useState<Tab>('events')
  const [storyVisited, setStoryVisited] = useState(false)
  const [characterVisited, setCharacterVisited] = useState(false)
  const [playMode, setPlayMode] = useState<'life' | 'target'>('life')
  const [trialRequest, setTrialRequest] = useState<{ id: string; serial: number } | null>(null)
  // 事件库：列表 + 右侧编辑面板同一页（点行右侧出表单；窗口窄时表单变浮层，不挤列表）
  const [worldSection, setWorldSection] = useState<WorldSection>('basic')
  const [startSection, setStartSection] = useState<StartSection>('config')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [kindFilter, setKindFilter] = useState('all')
  const [onlyIssues, setOnlyIssues] = useState(false)
  const [sortBy, setSortBy] = useState<SortBy>('default')
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const [savedPack, setSavedPack] = useState(() => initial.snapshotRevision ? session.initial.pack : initial.pack)
  const [saveError, setSaveError] = useState('')
  const saveFailed = !!saveError
  const dirty = savedPack !== pack
  const committed = useRef(savedPack)
  const completedWrite = useRef(0)
  const requestedWrite = useRef(0)
  const persist = useCallback((next: ContentPack, recovery = false) => {
    if (!recovery && committed.current === next && requestedWrite.current === completedWrite.current) return true
    const order = ++requestedWrite.current
    return settle<SaveResult, boolean>(session.write(next, recovery), result => {
      completedWrite.current = Math.max(completedWrite.current, order)
      if (result.ok) {
        committed.current = next
        setSavedPack(next)
        setSavedAt(new Date())
      }
      setSaveError(result.ok ? '' : result.message)
      return result.ok
    })
  }, [session])
  type History = { value: ContentPack; replaceLayout?: boolean }
  const [past, setPast] = useState<History[]>([])
  const [future, setFuture] = useState<History[]>([])
  const [showHelp, setShowHelp] = useState(false)
  const [pairCode] = useState(() => offline ? '' : new URLSearchParams(window.location.hash.slice(1)).get('pair') ?? '')
  useEffect(() => {
    if (pairCode) window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }, [pairCode])
  const [showSync, setShowSync] = useState(!!pairCode)
  const [syncMode, setSyncMode] = useState<'cloud' | 'lan'>(!pairCode && shell.preferCloud ? 'cloud' : 'lan')
  const [mobileFilters, setMobileFilters] = useState(false)
  // 批量选择：只表示「勾选参加批量操作」，和「启用」开关无关
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const latestProject = useRef({ pack, recoveryRaw })
  latestProject.current = { pack, recoveryRaw }
  const flushProject = useCallback(() => {
    const latest = latestProject.current
    if (latest.recoveryRaw !== null) return true
    return persist(latest.pack)
  }, [persist])
  const openPlayer = (event: MouseEvent<HTMLAnchorElement>) => {
    if (recoveryRaw !== null) { event.preventDefault(); return }
    const result = flushProject()
    if (result === true) return
    event.preventDefault()
    if (result === false) return
    const href = event.currentTarget.href
    const extraTab = event.currentTarget.target === '_blank' || event.ctrlKey || event.metaKey
    const target = extraTab ? window.open('about:blank', '_blank') : null
    if (target) target.opener = null
    void result.then(ok => {
      if (!ok) { target?.close(); return }
      if (target) target.location.href = href
      else window.location.href = href
    })
  }
  const receiveRemote = useCallback(async (remote: ContentPack) => {
    const before = latestProject.current.pack
    if (latestProject.current.recoveryRaw !== null || committed.current !== before) return false
    const next = { ...withoutCanvas(remote), ...(before.packId === remote.packId && before.editorCanvasV1
      ? { editorCanvasV1: before.editorCanvasV1 } : {}) }
    if (!await persist(next)) return false
    // Async storage must not replace input that arrived while the transaction ran.
    if (latestProject.current.pack !== before) {
      await persist(latestProject.current.pack)
      return false
    }
    setPast((p) => [...p.slice(-49), { value: before, replaceLayout: before.packId !== next.packId }]); setFuture([])
    latestProject.current = { ...latestProject.current, pack: next }
    setPack(next)
    return true
  }, [persist])
  const syncPack = useMemo(() => withoutCanvas(pack), [pack])
  const sync = useProjectSync(syncPack, !!initial.hasSavedProject, saveFailed || dirty || recoveryRaw !== null || initial.storageRaw === undefined || !!checkpointError, receiveRemote, checkpoint, () => withoutCanvas(latestProject.current.pack))
  const useCloud = !!provider && (sync.view.session ? sync.view.session.mode === 'cloud' : shell.preferCloud)
  const openSync = () => { setSyncMode(useCloud ? 'cloud' : 'lan'); setShowSync(true) }

  const issues = useMemo(() => lint(pack), [pack])
  const issueMap = useMemo(() => {
    const map = new Map<string, LintIssue[]>()
    for (const i of issues) {
      if (!i.eventId) continue
      const arr = map.get(i.eventId) ?? []
      arr.push(i)
      map.set(i.eventId, arr)
    }
    return map
  }, [issues])
  const sum = useMemo(() => lintSummary(issues), [issues])
  const editing = useMemo(() => pack.events.find((e) => e.id === editingId) ?? null, [pack.events, editingId])
  const editingIssues = editing ? (issueMap.get(editing.id) ?? []) : []

  // ---- 撤销 / 重做（基于 immutable 快照，最多 50 步）----
  const commit = useCallback(
    (next: ContentPack, replaceLayout = false) => {
      const before = latestProject.current.pack
      setPast((p) => [...p.slice(-49), { value: before, replaceLayout }])
      setFuture([])
      latestProject.current = { ...latestProject.current, pack: next }
      setPack(next)
    },
    [],
  )

  const patchLayout = useCallback((key: string, places: Places) => {
    const current = latestProject.current.pack
    const maps = { ...current.editorCanvasV1 }
    if (Object.keys(places).length) maps[key] = places
    else delete maps[key]
    const next = Object.keys(maps).length ? { ...current, editorCanvasV1: maps } : withoutCanvas(current)
    latestProject.current = { ...latestProject.current, pack: next }
    setPack(next)
  }, [])

  const undo = useCallback(() => {
    if (past.length === 0) return
    const { value, replaceLayout } = past[past.length - 1]
    const prev = replaceLayout ? value : keepLayout(value, pack)
    setPast((p) => p.slice(0, -1))
    setFuture((f) => [{ value: pack, replaceLayout }, ...f].slice(0, 50))
    latestProject.current = { ...latestProject.current, pack: prev }
    if (replaceLayout) setLayoutEpoch(n => n + 1)
    setPack(prev)
  }, [past, pack])

  const redo = useCallback(() => {
    if (future.length === 0) return
    const { value, replaceLayout } = future[0]
    const next = replaceLayout ? value : keepLayout(value, pack)
    setFuture((f) => f.slice(1))
    setPast((p) => [...p.slice(-49), { value: pack, replaceLayout }])
    latestProject.current = { ...latestProject.current, pack: next }
    if (replaceLayout) setLayoutEpoch(n => n + 1)
    setPack(next)
  }, [future, pack])

  // 批量选择自动清理：事件被删除 / 导入 / 重置后，不留下已经不存在的编号
  // （筛选条件变化不清理选择，方便跨筛选连续操作）
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev
      const alive = new Set(pack.events.map((e) => e.id))
      let changed = false
      const next = new Set<string>()
      for (const id of prev) {
        if (alive.has(id)) next.add(id)
        else changed = true
      }
      return changed ? next : prev
    })
  }, [pack.events])

  // 自动保存：恢复模式下暂停，避免覆盖原数据
  useEffect(() => {
    if (recoveryRaw !== null || committed.current === pack || initial.storageRaw === undefined) return
    const t = setTimeout(() => {
      if (latestProject.current.pack !== pack || latestProject.current.recoveryRaw !== null) return
      void persist(pack)
    }, 300)
    return () => clearTimeout(t)
  }, [pack, recoveryRaw, persist, initial.storageRaw])

  // 退到后台时尽力保存；浏览器不能保证关页时异步事务完成。
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (flushProject() !== true || (latestProject.current.recoveryRaw !== null && latestProject.current.pack !== initial.pack)) {
        event.preventDefault(); event.returnValue = ''
      }
    }
    const onVisibility = () => { if (document.visibilityState === 'hidden') void flushProject() }
    const onSaveKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        flushProject()
      }
    }
    window.addEventListener('beforeunload', beforeUnload)
    window.addEventListener('pagehide', flushProject)
    window.addEventListener('keydown', onSaveKey)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('beforeunload', beforeUnload)
      window.removeEventListener('pagehide', flushProject)
      window.removeEventListener('keydown', onSaveKey)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [flushProject, initial.pack])

  // 快捷键：Ctrl+Z / Ctrl+Shift+Z（或 Ctrl+Y）
  // 注意：焦点在输入框/文本域/下拉/可编辑区域里时，把撤销交给浏览器自己处理，
  // 否则作者在「批量权重」输入框里按 Ctrl+Z，会误撤销整个项目的上一步（评审 QA 5-3）。
  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null): boolean => {
      const el = target as HTMLElement | null
      if (!el || !el.tagName) return false
      const tag = el.tagName
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true
    }
    const onKey = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return
      const meta = e.ctrlKey || e.metaKey
      if (!meta) return
      const key = e.key.toLowerCase()
      if (key === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if (key === 'y') {
        e.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo])

  const patchPack = useCallback((patch: Partial<ContentPack>) => commit({ ...pack, ...patch }), [pack, commit])
  const patchEvent = (id: string, patch: Partial<EventDef>) =>
    commit({ ...pack, events: pack.events.map((e) => (e.id === id ? { ...e, ...patch } : e)) })

  const addEvent = (kind: EventDef['kind'] = 'random', story?: EventDef['story']) => {
    const id = newId('evt')
    const ev: EventDef = {
      id,
      kind,
      title: kind === 'chapter' ? '新章节事件' : kind === 'chain' ? '新后续事件' : '新事件',
      text: '在这里写事件描述。',
      tags: [],
      // 章节/链式默认 weight 0：章节靠 priority 强制触发，链式只被其他事件引出
      weight: kind === 'random' ? 10 : 0,
      priority: kind === 'chapter' ? 100 : 0,
      once: kind === 'chapter' || kind === 'random',
      minAge: pack.startAge,
      maxAge: pack.maxAge,
      choices: [{ id: 'c1', text: '选项一', effects: [] }],
      note: '',
      story,
      ...(kind === 'chain' ? { checkChainRequires: true } : {}),
    }
    commit({ ...pack, events: [...pack.events, ev] })
    setEditingId(id)
    if (tab !== 'stories') setTab('events')
    return id
  }

  /** 列表里点一行 / 从质检跳转：在右侧打开这件事的编辑面板（不换页） */
  const openEventEditor = useCallback((id: string) => {
    setEditingId(id)
  }, [])
  const openTrial = useCallback((id: string) => {
    setTrialRequest((old) => ({ id, serial: (old?.serial ?? 0) + 1 }))
    setPlayMode('target')
    setTab('play')
  }, [])

  // 常驻挂载的页签用 useMemo 缓存元素引用：勾选/批量操作等状态更新时，
  // 内容没变的页签可以通过「相同元素」直接跳过整棵子树的重渲染。
  const lintOpenEvent = useCallback(
    (id: string) => {
      setTab('events')
      openEventEditor(id)
    },
    [openEventEditor],
  )
  const worldPane = useMemo(
    () => <WorldEditor pack={pack} onChange={patchPack} section={worldSection} onOpenEvent={lintOpenEvent} />,
    [pack, patchPack, worldSection, lintOpenEvent],
  )
  const startPane = useMemo(
    () => <StartEditor pack={pack} onChange={patchPack} section={startSection} />,
    [pack, patchPack, startSection],
  )
  const playPane = useMemo(() => <Playtest pack={pack} />, [pack])
  const lintPane = useMemo(() => <LintPanel issues={issues} onOpenEvent={lintOpenEvent} />, [issues, lintOpenEvent])

  /**
   * 统计这些事件被多少处「别的」地方引用了——删除前提示用。
   * 覆盖：后续事件（children）、效果、选项（条件+效果）、事件触发条件、
   * 成就达成条件、结局达成条件。条件里的「经历过某选项」记成 "事件编号:选项编号"，
   * 所以字符串要按冒号拆一下再比。
   */
  const countEventRefs = useCallback(
    (ids: string[]) => findEventReferences(pack, ids).length,
    [pack],
  )

  const deleteEvent = (id: string) => {
    const refs = countEventRefs([id])
    const tip =
      refs > 0
        ? `\n注意：有 ${refs} 处引用了它（事件条件/效果/成就/结局），删除后会变成错误。`
        : '\n可以按 Ctrl+Z 撤销。'
    if (!confirm(`确定删除事件「${pack.events.find((e) => e.id === id)?.title ?? id}」？${tip}`)) return
    commit({ ...pack, events: pack.events.filter((e) => e.id !== id) })
    setEditingId(null)
  }

  const duplicateEvent = (id: string) => {
    const src = pack.events.find((e) => e.id === id)
    if (!src) return
    const copy: EventDef = {
      ...(JSON.parse(JSON.stringify(src)) as EventDef),
      id: newId('evt'),
      title: src.title + '（副本）',
    }
    commit({ ...pack, events: [...pack.events, copy] })
    setEditingId(copy.id)
  }

  const toggleEventEnabled = (id: string, enabled: boolean) => {
    commit({ ...pack, events: pack.events.map((e) => (e.id === id ? { ...e, enabled } : e)) })
  }
  const setEventsEnabled = (enabled: boolean, ids: string[]) => {
    const idSet = new Set(ids)
    commit({ ...pack, events: pack.events.map((e) => (idSet.has(e.id) ? { ...e, enabled } : e)) })
  }

  // ---- 批量操作：全部走 commit()，所以 Ctrl+Z 都能撤销 ----
  const batchPatchEvents = (ids: string[], patch: Partial<EventDef>) => {
    if (ids.length === 0 || Object.keys(patch).length === 0) return
    const idSet = new Set(ids)
    commit({ ...pack, events: pack.events.map((e) => (idSet.has(e.id) ? { ...e, ...patch } : e)) })
  }

  const batchAddTags = (ids: string[], tags: string[]) => {
    const idSet = new Set(ids)
    const clean = tags.map((t) => t.trim()).filter(Boolean)
    if (idSet.size === 0 || clean.length === 0) return
    let changed = false
    const events = pack.events.map((e) => {
      if (!idSet.has(e.id)) return e
      const next = [...(e.tags ?? [])]
      let touched = false
      for (const t of clean) {
        if (!next.includes(t)) {
          next.push(t)
          touched = true
          changed = true
        }
      }
      return touched ? { ...e, tags: next } : e
    })
    if (!changed) return // 都已有这些标签：不产生空的撤销步骤
    commit({ ...pack, events })
  }

  const batchRemoveTags = (ids: string[], tags: string[]) => {
    const idSet = new Set(ids)
    const clean = tags.map((t) => t.trim()).filter(Boolean)
    if (idSet.size === 0 || clean.length === 0) return
    let changed = false
    const events = pack.events.map((e) => {
      if (!idSet.has(e.id)) return e
      const before = e.tags ?? []
      const next = before.filter((t) => !clean.includes(t))
      if (next.length === before.length) return e
      changed = true
      return { ...e, tags: next }
    })
    if (!changed) return
    commit({ ...pack, events })
  }

  const batchDeleteEvents = (ids: string[]) => {
    if (ids.length === 0) return
    const idSet = new Set(ids)
    const remain = pack.events.filter((e) => !idSet.has(e.id))
    if (remain.length === pack.events.length) return
    commit({ ...pack, events: remain })
    setSelectedIds(new Set())
    if (editingId && idSet.has(editingId)) setEditingId(null)
  }

  // ---- 「选择」列的勾选状态（和启用开关完全无关）----
  const toggleSelectEvent = (id: string, selected: boolean) => {
    setSelectedIds((prev) => {
      if (prev.has(id) === selected) return prev
      const next = new Set(prev)
      if (selected) next.add(id)
      else next.delete(id)
      return next
    })
  }
  const selectFilteredEvents = (ids: string[]) => {
    if (ids.length === 0) return
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const id of ids) next.add(id)
      return next
    })
  }
  const unselectFilteredEvents = (ids: string[]) => {
    if (ids.length === 0) return
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const id of ids) next.delete(id)
      return next.size === prev.size ? prev : next
    })
  }
  const clearSelection = () => {
    setSelectedIds((prev) => (prev.size === 0 ? prev : new Set()))
  }

  const importPack = async () => {
    try {
      const data = await pickJsonFile()
      if (!validatePackShape(data)) {
        alert('不是有效的内容包：需要 attrs / events / endings / startAge / maxAge，且每个事件要有 id/text')
        return
      }
      if (!confirm(`导入会覆盖当前项目，继续？（可以用 Ctrl+Z 撤销，但建议先导出备份）${sync.view.session ? '\n当前已开启跨设备同步，导入内容也会同步到另一端。' : ''}`)) return
      commit(checkedAuthorPack(data), true)
      setLayoutEpoch(n => n + 1)
      setEditingId(null)
      setTab('events')
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) alert('导入失败：' + String(e))
    }
  }

  const reset = (withTemplate = false) => {
    const action = withTemplate && template ? '重置为' + template.label : '新建空白作品'
    if (!confirm(action + '？可以撤销，建议先导出一份备份。' + (sync.view.session ? '\n新作品也会同步到另一端。' : ''))) return
    commit(withTemplate ? resetProject() : emptyPack(newId('work')), true)
    setLayoutEpoch(n => n + 1)
    setEditingId(null)
    setTab('events')
  }

  // ---- 读取失败恢复 ----
  const restorePrev = async () => {
    const prev = session.previous()
    if (!prev) {
      alert('没有找到上一版备份')
      return
    }
    if (!await persist(prev, true)) return
    commit(prev, true)
    setLayoutEpoch(n => n + 1)
    setRecoveryRaw(null)
    setLoadError(null)
    if (checkpoint === undefined) clearRecovery()
  }
  const retryRecovery = async () => {
    if (recoveryRaw === null) return
    try {
      const parsed = JSON.parse(recoveryRaw)
      if (!validatePackShape(parsed)) {
        alert('原始数据仍不符合内容包结构，建议下载后手动修复，或恢复上一版备份')
        return
      }
      const restored = checkedAuthorPack(parsed)
      if (!await persist(restored, true)) return
      commit(restored, true)
      setLayoutEpoch(n => n + 1)
      setRecoveryRaw(null)
      setLoadError(null)
      if (checkpoint === undefined) clearRecovery()
    } catch {
      alert('原始数据仍无法解析')
    }
  }
  const acceptRecovery = async () => {
    if (!confirm('确定放弃恢复并保留当前工作区？建议先下载原始数据。')) return
    if (!await persist(pack, true)) return
    setRecoveryRaw(null)
    setLoadError(null)
    if (checkpoint === undefined) clearRecovery()
  }

  return (
    <div className="app">
      <header className={`topbar${hosted ? ' has-cloud-player' : ''}`}>
        {shell.home ? <a href={shell.home} className="home-mark" aria-label="返回首页" title="返回首页" onClick={openPlayer}>{brand.mark}</a> : <span className="seal" style={{ width: 30, height: 30, fontSize: 13, letterSpacing: 1, transform: 'rotate(-5deg)' }}>
          江湖
        </span>}
        <span className="title">编辑器</span>
        <span className="work-title">《{pack.title}》</span>
        {hosted && <a href={shell.preview} className="cloud-player-link" onClick={openPlayer}>打开播放器</a>}
        <span className="spacer" />
        <button onClick={undo} disabled={past.length === 0} title="撤销 (Ctrl+Z)">
          撤销{past.length > 0 ? ` ${past.length}` : ''}
        </button>
        <button onClick={redo} disabled={future.length === 0} title="重做 (Ctrl+Shift+Z)">
          重做
        </button>
        <span className={`small save-status${saveFailed ? ' failed' : ''}`} role="status" title="自动保存到当前浏览器；Ctrl+S 可立即保存。请定期导出备份。">
          {saveFailed
            ? '保存失败！请立即导出备份'
            : recoveryRaw !== null
              ? '自动保存已暂停（恢复模式）'
              : dirty
                ? '保存中…'
                : savedAt
                  ? `已自动保存 ${savedAt.toLocaleTimeString()}`
                  : initial.storageRaw != null ? '已存本机' : '未保存'}
        </span>
        <span className="small" style={{ opacity: 0.9 }}>
          {sum.error} 错误 / {sum.warn} 警告
        </span>
        <button onClick={importPack}>导入内容包</button>
        <button onClick={() => downloadJson(`${pack.packId || 'content'}.json`, pack)}>导出备份</button>
        <ShareButton pack={pack} errors={sum.error} />
        <button onClick={() => reset()}>{template ? '新建空白作品' : '新建作品'}</button>
        {!offline && <button className={`sync-open is-${sync.view.status}`} onClick={openSync} title={sync.view.message}>{useCloud ? '云端同步' : '手机同步'}{sync.view.status === 'synced' ? ' · 已同步' : sync.view.status === 'conflict' ? ' · 待处理' : sync.view.status === 'pending' || sync.view.status === 'offline' || sync.view.status === 'error' ? ' · 待同步' : ''}</button>}
        {template && <button onClick={() => reset(true)}>重置</button>}
        <button onClick={() => setShowHelp(true)}>? 帮助</button>
        {!hosted && <a className={shell.home ? 'preview-link' : undefined} href={shell.preview} onClick={openPlayer} target="_blank" rel="noreferrer">
          打开播放器 ↗
        </a>}
      </header>
      {(saveError || (loadError && recoveryRaw === null)) && <div role="alert" className="sync-conflict-banner">
        {saveError || loadError}<button onClick={() => downloadJson(workshop.filePrefix + '-backup.json', pack)}>另存当前备份</button>
      </div>}
      {fileMode && <div className="sync-conflict-banner" role="note">
        {sync.view.session?.mode === 'cloud' ? '文件版 · 请确认同步状态后再切换设备。' :
          '文件版 · 当前独立保存，未连接云端。' + (initial.snapshotRevision ? '初始稿来自云端第 ' + initial.snapshotRevision + ' 版。' : '')}
        <a href={shell.desktop}>原电脑书案</a>
      </div>}
      {checkpointError && <p role="alert">{checkpointError}</p>}
      <AppUpdate beforeReload={() => latestProject.current.recoveryRaw === null && flushProject()} />
      {sync.view.status === 'conflict' && <div className="sync-conflict-banner" role="alert">两端稿件不同，自动同步已暂停，两份稿件都保留。<button onClick={openSync}>比较并选择</button></div>}

      {recoveryRaw !== null && (
        <div className="recovery-banner">
          <div>
            <b>读取原项目失败</b>：{loadError ?? '数据损坏'}。<b>自动保存已暂停</b>，不会覆盖原数据。
          </div>
          <div className="row" style={{ marginTop: 6 }}>
            <button onClick={() => downloadText(workshop.filePrefix + '-recovery-raw.json', recoveryRaw)}>下载原始数据</button>
            <button onClick={retryRecovery}>用原始数据重试解析</button>
            <button onClick={restorePrev}>恢复上一版备份</button>
            <button className="primary" onClick={acceptRecovery}>
              放弃恢复，保留当前内容
            </button>
          </div>
        </div>
      )}

      <nav className="tabs">
        {(Object.keys(TAB_LABEL) as Tab[]).map((t) => (
          <button key={t} type="button" className={tab === t ? 'active' : ''} onClick={() => { setTab(t); if (t === 'stories') setStoryVisited(true); if (t === 'characters') setCharacterVisited(true) }}>
            {TAB_LABEL[t]}
          </button>
        ))}
      </nav>

      {/* 二级导航：世界设定 / 开局 内部分区 */}
      {tab === 'world' && (
        <div className="subtabs">
          {WORLD_SECTIONS.map((s) => (
            <button key={s.key} type="button" className={worldSection === s.key ? 'active' : ''} onClick={() => setWorldSection(s.key)}>
              {s.label}
            </button>
          ))}
        </div>
      )}
      {tab === 'start' && (
        <div className="subtabs">
          {START_SECTIONS.map((s) => (
            <button key={s.key} type="button" className={startSection === s.key ? 'active' : ''} onClick={() => setStartSection(s.key)}>
              {s.label}
            </button>
          ))}
        </div>
      )}
      {tab === 'play' && <div className="subtabs"><button className={playMode === 'life' ? 'active' : ''} onClick={() => setPlayMode('life')}>完整人生与统计</button><button className={playMode === 'target' ? 'active' : ''} onClick={() => setPlayMode('target')}>定点试演</button></div>}
      <div className="work">
        {/* 事件库：左侧筛选 + 中间表格 + 右侧编辑面板（同屏，不用来回切页） */}
        <div className="tab-pane events-pane" style={{ display: tab === 'events' || tab === 'stories' ? 'flex' : 'none' }}>
          {tab === 'events' && <button className="mobile-filter-toggle" aria-expanded={mobileFilters} onClick={() => setMobileFilters((v) => !v)}>{mobileFilters ? '收起筛选与新建' : '筛选与新建事件'}</button>}
          <aside className={`sidebar${mobileFilters ? ' mobile-expanded' : ''}`} style={{ display: tab === 'events' ? undefined : 'none' }}>
            <div className="col">
              <button className="primary" onClick={() => addEvent('random')}>
                + 新建随机事件
              </button>
              <button onClick={() => addEvent('chapter')}>+ 新建章节事件</button>
              <button onClick={() => addEvent('chain')}>+ 新建链式事件</button>
              <div className="small muted" style={{ lineHeight: 1.7, paddingLeft: 2 }}>
                随机：按权重随机发生
                <br />
                章节：到年龄必发生
                <br />
                链式：由别的故事引出
              </div>
            </div>
            <div className="divider" />
            <div className="col small">
              <div className="muted">筛选</div>
              <button className={kindFilter === 'all' ? 'active' : ''} onClick={() => setKindFilter('all')}>
                全部（{pack.events.length}）
              </button>
              <button onClick={() => setKindFilter('random')}>随机事件</button>
              <button onClick={() => setKindFilter('chapter')}>章节 / 主线</button>
              <button onClick={() => setKindFilter('chain')}>链式事件</button>
              <button onClick={() => setKindFilter('flavor')}>氛围事件</button>
              <label className="row" style={{ marginTop: 4 }}>
                <input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} />
                只看有问题的
              </label>
            </div>
            <div className="divider" />
            <div className="col small">
              <div className="muted">排序</div>
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)}>
                <option value="default">默认</option>
                <option value="age">按最小年龄</option>
                <option value="weight">按权重</option>
                <option value="title">按标题</option>
              </select>
            </div>
            <div className="divider" />
            <div className="col small">
              <div>
                错误：<b style={{ color: 'var(--err)' }}>{sum.error}</b>
              </div>
              <div>
                警告：<b style={{ color: 'var(--warn)' }}>{sum.warn}</b>
              </div>
              <div>提示：{sum.info}</div>
            </div>
            <div className="note" style={{ marginTop: 12 }}>
              撤销：Ctrl+Z ／ 重做：Ctrl+Shift+Z。删除事件后也可以撤销。
            </div>
          </aside>
          <main className="main">
            <div style={{ display: tab === 'events' ? undefined : 'none' }}>
            <div className="workspace-intro">
              <div><div className="workspace-eyebrow">山 海 无 间 / 创 作 书 案</div><h1>{pack.title || '未命名作品'}</h1><p>写下事件，用选项把故事连起来。</p></div>
              <div className="workspace-counts"><span><b>{pack.events.length}</b>篇事件</span><span><b>{pack.endings.length}</b>种结局</span><span><b>{pack.events.filter((event) => event.enabled !== false).length}</b>篇已启用</span></div>
            </div>
            {!pack.events.length && recoveryRaw === null &&
              <FirstSteps onStart={(title, eventTitle, text, choice) => {
                const id = newId('evt')
                commit({ ...pack, title, events: [{ id, title: eventTitle, text, tags: [], kind: 'chapter', weight: 0,
                  priority: 100, once: true, minAge: pack.startAge,
                  choices: choice ? [{ id: 'c1', text: choice, effects: [] }] : [] }] })
                setEditingId(null); setStoryVisited(true); setTab('stories')
              }} onImport={importPack} title={pack.title} />}
            <EventTable
              pack={pack}
              issues={issues}
              issueMap={issueMap}
              activeId={editingId}
              onSelect={openEventEditor}
              onToggleEnabled={toggleEventEnabled}
              onSetAllEnabled={setEventsEnabled}
              kindFilter={kindFilter}
              onlyIssues={onlyIssues}
              sortBy={sortBy}
              onKindFilter={setKindFilter}
              onAdd={() => addEvent('random')}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelectEvent}
              onSelectFiltered={selectFilteredEvents}
              onUnselectFiltered={unselectFilteredEvents}
              onClearSelection={clearSelection}
              onBatchPatch={batchPatchEvents}
              onBatchAddTags={batchAddTags}
              onBatchRemoveTags={batchRemoveTags}
              onBatchDelete={batchDeleteEvents}
              countRefs={countEventRefs}
            />
            <div className="small muted" style={{ marginTop: 12 }}>
              点任意一行，右侧打开编辑面板（点「关闭」收起）；第一列勾选用于批量操作（不会改变启用状态）。
            </div>
            </div>
            {storyVisited && <div style={{ display: tab === 'stories' ? undefined : 'none' }}><StoryWorkbench pack={pack} layoutEpoch={layoutEpoch} onLayout={patchLayout} onChange={patchPack} onOpenEvent={openEventEditor} onTrial={openTrial} onAdd={(story, kind) => addEvent(kind, story)} activeId={editingId} /></div>}
          </main>
          {editing && (
            <aside className="detail">
              <div className="event-editor-form">
                <EventForm
                  key={editing.id}
                  pack={pack}
                  event={editing}
                  issues={editingIssues}
                  onChange={(patch) => patchEvent(editing.id, patch)}
                  onDelete={() => deleteEvent(editing.id)}
                  onDuplicate={() => duplicateEvent(editing.id)}
                  onClose={() => setEditingId(null)}
                  onOpenEvent={openEventEditor}
                  onTrial={() => openTrial(editing.id)}
                  syncMessage={sync.view.session ? sync.view.message : undefined}
                  onSync={openSync}
                />
              </div>
            </aside>
          )}
        </div>

        <div className="tab-pane" style={{ display: tab === 'characters' ? 'block' : 'none' }}><main className="main">{characterVisited && <CharacterEditor pack={pack} onChange={patchPack} onOpenEvent={lintOpenEvent} />}</main></div>

        {/* 世界设定 */}
        <div className="tab-pane" style={{ display: tab === 'world' ? 'block' : 'none' }}>
          <main className="main">{worldPane}</main>
        </div>

        {/* 开局（背景 / 天赋） */}
        <div className="tab-pane" style={{ display: tab === 'start' ? 'block' : 'none' }}>
          <main className="main">{startPane}</main>
        </div>

        {/* 试跑（常驻挂载，切页签不丢进度） */}
        <div className="tab-pane" style={{ display: tab === 'play' ? 'block' : 'none' }}>
          <main className="main"><div style={{ display: playMode === 'life' ? undefined : 'none' }}>{playPane}</div>{playMode === 'target' && <DirectedPlaytest key={pack.packId} pack={pack} request={trialRequest} onOpenEvent={lintOpenEvent} />}</main>
        </div>

        {/* 质检 */}
        <div className="tab-pane" style={{ display: tab === 'lint' ? 'block' : 'none' }}>
          <main className="main">{lintPane}</main>
        </div>
      </div>

      {showHelp && (
        <div className="modal-mask" onClick={() => setShowHelp(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>五分钟上手 & 术语速查</h3>
              <button onClick={() => setShowHelp(false)}>关闭</button>
            </div>

            <div className="section" style={{ marginTop: 12 }}>
              <h3>推荐的配置顺序</h3>
              <div style={{ lineHeight: 2 }}>
                ① <b>世界设定</b>：先定属性（武功/银两…）、状态标签（门派/受伤…）、结局（含保底结局）
                <br />② <b>事件库</b>：写事件、配选项和条件
                <br />③ <b>开局</b>：配出身库和天赋库
                <br />④ <b>试跑</b>：跑几局看内容；⑤ <b>质检</b>：清零错误；⑥ 导出备份
              </div>
            </div>

            <div className="section">
              <h3>关键规则</h3>
              <div style={{ lineHeight: 2 }}>
                <b>事件类型</b>　随机事件按权重抽取，章节事件满足条件时按优先级出场，链式事件只由上文引出。
                <br />
                <b>剧情去向</b>　在选项或胜负分支下点「添加后续」，只让选中这条路的玩家进入。所有人都要经历的事件放在「共同后续」。同次结算中相同的目标只安排一次。
                <br />
                <b>链式事件</b>　沿用上文年龄，不受年度年龄范围、冷却和排除状态限制。「只发生一次」仍生效。其他门槛在「引出时检查触发条件」中设置。
                <br />
                <b>权重</b>：被随机抽中的相对概率，10 比 5 常见一倍；0 = 不会随机发生。
                <br />
                <b>优先级</b>　非链式事件达到 100 后，满足条件时每年都会入选，可通过冷却或「只发生一次」限制重演。
                <br />
                <b>冷却</b>：触发后几年内不再出现；0 = 不限。
                <br />
                <b>结局</b>：每年检查一次，检查顺序数字越大越先判，第一个满足条件的生效。记得留一个保底结局（如寿元 ≤ 0）。
                <br />
                <b>触发条件可用</b>：属性 / 年龄 / 状态标签 / 经历过事件 / 经历过某个选项 / 获得成就 / 出身是 / 拥有天赋 / 拥有物品 / 与某人的关系 / 剧情开关 / 概率。
              </div>
            </div>

            <div className="section">
              <h3>正文变量</h3>
              <div style={{ lineHeight: 2 }}>
                <code>{'{age}'}</code> 当前年龄 · <code>{'{attr:wugong}'}</code> 属性数值 ·{' '}
                <code>{'{attrName:wuxing}'}</code> 属性名 · <code>{'{tag:qingyun}'}</code> 标签名
                <br />
                花括号里要填<b>编号</b>（世界设定里「编号」那一列），不是「武功」这种显示名。写错会原样显示或显示 0。
              </div>
            </div>

            <div className="section">
              <h3>保存与同步</h3>
              <p>{offline ? '离线文件只保存在当前浏览器。跨设备请导出备份，或使用站点版。' : cloudNote}</p>
            </div>
            <div className="section">
              <h3>分享给朋友（只发玩家版）</h3>
              <div style={{ lineHeight: 2 }}>
                顶栏「导出玩家版」可生成双击就能游玩的 HTML，或供播放器「导入游玩」的 JSON。两种文件都可以查看，分享前请核对公开内容与音乐授权。
                <br />
                「导出备份」用于自己继续写，包含作者备注、停用事件及编排，请勿当成玩家版发送。
              </div>
            </div>

            <div className="section">
              <h3>术语速查</h3>
              <div style={{ lineHeight: 2 }}>
                <b>编号</b>：程序用来指认这个东西，一般不用改。 <b>状态标签</b>：贴在玩家身上的词（门派、受伤）。
                <br />
                <b>分类标签</b>：只用于整理事件，不影响运行。 <b>剧情开关</b>（内部叫 flag）：给故事记一个「是否救过她」这种开/关，出身/天赋/事件效果里可以设置，事件条件里可以检查。
                <br />
                <b>随机种子</b>：同一个数字 = 同一局人生，用来复现问题。 <b>检查顺序</b>：结局的判定先后。
                <br />
                <b>编年史</b>：这一生做过的事的清单，结局页可以展开看。
              </div>
            </div>

            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
              <button className="primary" onClick={() => setShowHelp(false)}>
                知道了
              </button>
            </div>
          </div>
        </div>
      )}
      {showSync && !offline && (syncMode === 'cloud' && provider ? <CloudSyncPanel pack={pack} view={sync.view} controller={sync.controller} onClose={() => setShowSync(false)} onLan={() => setSyncMode('lan')} /> : <SyncPanel pack={pack} view={sync.view} controller={sync.controller} pairCode={pairCode} onClose={() => setShowSync(false)} onCloud={provider ? () => setSyncMode('cloud') : undefined} />)}
    </div>
  )
}
