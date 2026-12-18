import { shell } from '../../instance/shell'
import { useEffect, useRef, useState } from 'react'
import type { ContentPack } from '../../core/types'
import type { SyncCheckpoint } from '../../sync/protocol'
import { loadCheckpoint, SyncController, SYNC_KEY, storeCheckpoint } from './client'
import { samePack } from '../../sync/protocol'

export function useProjectSync(pack: ContentPack, initialDraft: boolean, paused: boolean, onRemote: (pack: ContentPack) => boolean | Promise<boolean>, checkpoint?: SyncCheckpoint | null, getLatest: () => ContentPack = () => pack) {
  const current = useRef({ paused, onRemote, getLatest }); current.current = { paused, onRemote, getLatest }
  const first = useRef(pack)
  const writes = useRef(Promise.resolve())
  const [controller] = useState(() => new SyncController({
    initial: shell.offline ? null : checkpoint === undefined ? loadCheckpoint() : checkpoint, getLocal: () => current.current.getLatest(),
    hasDraft: () => initialDraft || !samePack(current.current.getLatest(), first.current),
    paused: () => current.current.paused, applyRemote: (next) => current.current.onRemote(next),
    canReceive: () => !document.activeElement?.matches('input, textarea, select, [contenteditable="true"]'),
    save: (next) => {
      if (checkpoint === undefined) {
        if (next) localStorage.setItem(SYNC_KEY, JSON.stringify(next))
        else localStorage.removeItem(SYNC_KEY)
        return
      }
      const operation = writes.current.then(() => storeCheckpoint(next))
      writes.current = operation.catch(() => {})
      return operation
    },
  }))
  const [view, setView] = useState(controller.view)
  useEffect(() => controller.subscribe(setView), [controller])
  useEffect(() => {
    if (shell.offline) return
    controller.changed()
    const timer = setTimeout(() => { void controller.tick() }, 1200)
    return () => clearTimeout(timer)
  }, [pack, paused, controller])
  useEffect(() => {
    if (shell.offline) return
    let lastCheck = 0
    const check = (force = false) => {
      if (document.visibilityState === 'hidden') return
      const interval = controller.view.session?.mode === 'cloud' ? 15000 : 3000
      if (force || Date.now() - lastCheck >= interval) { lastCheck = Date.now(); void controller.tick() }
    }
    const timer = setInterval(() => check(), 3000)
    const online = () => check(true)
    window.addEventListener('online', online)
    const visible = () => { if (document.visibilityState === 'visible') check(true) }
    document.addEventListener('visibilitychange', visible)
    return () => { clearInterval(timer); window.removeEventListener('online', online); document.removeEventListener('visibilitychange', visible) }
  }, [controller])
  return { controller, view }
}
