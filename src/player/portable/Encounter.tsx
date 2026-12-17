import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import type { CharacterDef, ContentPack } from '../../core'
import './encounter.css'

export function portraitFor(person: CharacterDef) {
  if (person.portrait) return person.portrait
}

interface Props {
  person: CharacterDef
  onDismiss: () => void
  automatic?: boolean
  more?: boolean
}

export function Encounter({ person, onDismiss, automatic = false, more }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const finish = useRef(onDismiss)
  finish.current = onDismiss
  const portrait = portraitFor(person)
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const ready = !portrait || failed || loaded
  const name = person.name.trim() || '无名客'

  useEffect(() => {
    const node = dialog.current!
    if (node.showModal) node.showModal()
    else node.setAttribute('open', '')
    return () => node.close?.()
  }, [])
  useEffect(() => {
    if (ready) return
    const timeout = window.setTimeout(() => setFailed(true), 5000)
    return () => window.clearTimeout(timeout)
  }, [ready])
  useEffect(() => {
    if (!automatic || !ready) return
    const timer = window.setTimeout(() => finish.current(), person.entranceMs ?? 4200)
    return () => window.clearTimeout(timer)
  }, [automatic, ready, person.entranceMs])

  return createPortal(<dialog ref={dialog} style={{ '--meet-length': (person.entranceMs ?? 4200) + 'ms' } as CSSProperties} data-style={person.entranceStyle ?? 'petals'} className="first-meeting" aria-label={'初识 · ' + name}
    onCancel={e => { e.preventDefault(); onDismiss() }}>
    <button type="button" data-auto={automatic && ready} className={'meeting-scene' + (ready ? ' is-lit' : '')}
      aria-label={more ? '下一位故人' : automatic ? '跳过出场，继续剧情' : '关闭出场预览'} onClick={onDismiss}>
      <span className="meeting-hills" />
      <span className="meeting-moon" />
      <span className="meeting-mist" />
      {portrait && !failed
        ? <img className="meeting-art" src={portrait} alt={name + '立绘'} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />
        : <span className="meeting-print">{name.slice(0, 1)}</span>}
      <span className="meeting-shade" />
      <span className="meeting-flowers" aria-hidden="true">
        {Array.from({ length: 15 }, (_, i) => <i key={i} style={{
          left: (i * 37 % 105) + '%', top: -(i * 19 % 39) + '%',
          '--delay': (i % 5) * .29 + 's', '--fall': (4.6 + (i % 4) * .83) + 's',
          '--drift': (i % 2 ? -1 : 1) * (32 + i * 7) + 'px', fontSize: (6 + (i * 7 % 10)) + 'px',
        } as CSSProperties}><b /></i>)}
      </span>
      <span className="meeting-inscription">
        <span className="meeting-seal">初识</span>
        <span className="meeting-name" style={{ '--letters': Math.max(3, name.length) } as CSSProperties}>{name}</span>
        {person.subtitle && <span className="meeting-subtitle">{person.subtitle}</span>}
      </span>
      <span className="meeting-hint">{more ? '下一位' : automatic ? '轻触继续' : '轻触收起'}　›</span>
    </button>
  </dialog>, document.body)
}

/** 只在玩家主动结算时入队。恢复存档、渲染历史都不重放。 */
export function useEncounters(pack: ContentPack, resolvePortrait = portraitFor) {
  const [queue, setQueue] = useState<CharacterDef[]>([])
  function introduce(ids?: string[]) {
    const people = (ids ?? []).flatMap(id => {
      const person = pack.characters?.find(c => c.id === id)
      return person && person.entrance !== false ? [person] : []
    })
    setQueue(people)
  }
  const stage = queue.length ? <Encounter key={queue[0].id} person={{ ...queue[0], portrait: resolvePortrait(queue[0]) }} automatic
    more={queue.length > 1} onDismiss={() => setQueue(q => q.slice(1))} /> : null
  return { introduce, stage }
}
