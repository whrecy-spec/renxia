import { useEffect, useRef, useState } from 'react'
import type { CharacterDef } from '../../core'
import { Encounter, portraitFor } from '../../player/Encounter'

import { readImage } from '../media'
import { portraits } from '../../instance/portraits'

export function PortraitEditor({ person, patch }: { person: CharacterDef; patch: (p: Partial<CharacterDef>) => void }) {
  const [preview, setPreview] = useState(false)
  const [status, setStatus] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const latest = useRef(patch)
  latest.current = patch
  const pending = useRef(0)
  useEffect(() => () => { pending.current++ }, [])
  const picture = portraitFor(person)
  const upload = async (file: File) => {
    const ticket = ++pending.current
    setStatus('正在处理立绘…')
    try {
      const portrait = await readImage(file)
      if (ticket !== pending.current) return
      latest.current({ portrait })
      setStatus('')
    } catch (e) {
      if (ticket === pending.current) setStatus(e instanceof DOMException ? '无法读取这张图片，请换一张。' : String((e as Error).message))
    }
  }
  return <section className="portrait-settings" aria-label="初识出场">
    {picture && <img src={picture} alt={person.name + '立绘'} />}
    <div>
      <strong>初识出场 · {person.portrait ? '自定义立绘' : picture ? '本机预览图' : '姓名印'}</strong>
      <p><label><input type="checkbox" checked={person.entrance !== false} onChange={e => patch({ entrance: e.target.checked })} /> 首次结识时播放动效</label></p>
      <div className="row entrance-options">
        <label>出场方式<select aria-label="出场方式" value={person.entranceStyle ?? 'petals'} onChange={e => patch({ entranceStyle: e.target.value as CharacterDef['entranceStyle'] })}>
          <option value="petals">落花入画</option><option value="fade">淡入</option><option value="still">静态姓名卡</option>
        </select></label>
        <label>停留时间<select aria-label="出场停留时间" value={person.entranceMs ?? 4200} onChange={e => patch({ entranceMs: Number(e.target.value) })}>
          {[...new Set([2000, 4200, 6500, 9000, person.entranceMs ?? 4200])].sort((a, b) => a-b).map(ms => <option key={ms} value={ms}>{ms/1000} 秒</option>)}
        </select></label>
      </div>
      <div className="row">
        <button className="primary" onClick={() => setPreview(true)}>预览出场</button>
        <button onClick={() => input.current?.click()}>{picture ? '更换立绘' : '上传立绘'}</button>
        <input ref={input} hidden type="file" aria-label="选择立绘文件" accept="image/webp,image/png,image/jpeg" onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void upload(file)
        }} />
        {person.portrait && <button onClick={() => { pending.current++; setStatus(''); patch({ portrait: undefined }) }}>移除立绘</button>}
      </div>
      {!person.portrait && portraits.has(person.name.trim()) && <label className="field">
        <input type="checkbox" checked={!!person.preferMonogram} onChange={e => patch({ preferMonogram: e.target.checked })} /> 仅显示姓名印，不使用本机预览图
      </label>}
      <p className="small muted">{picture && !person.portrait ? '当前默认图仅供本机预览，不会随作品导出。如需分享，请上传有权使用的图片。' : '立绘可选，建议使用透明底竖图。未上传时显示姓名印；关闭出场后仍会记录相识。'}</p>
      {status && <div role="status">{status}</div>}
    </div>
    {preview && <Encounter person={person} onDismiss={() => setPreview(false)} />}
  </section>
}
