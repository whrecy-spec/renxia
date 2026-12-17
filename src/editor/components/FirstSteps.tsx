import { useState } from 'react'

interface Props {
  title: string
  onStart: (title: string, event: string, text: string, choice: string) => void
  onImport: () => void
}

export function FirstSteps({ title, onStart, onImport }: Props) {
  const [writing, setWriting] = useState(false)
  const [first, setFirst] = useState('')
  const [text, setText] = useState('')
  const [choice, setChoice] = useState('')
  return <section className="first-steps" aria-label="创作起步">
    <div><h2>从第一幕开始</h2>
      <p>先写一个开场，再到画布上为它添加分支。人物、属性和结局可以稍后补充。</p>
    </div>
    {!writing ? <div className="row">
      <button className="primary" onClick={() => setWriting(true)}>写第一幕</button>
      <button onClick={onImport}>继续已有作品</button>
    </div> : <form onSubmit={e => {
      e.preventDefault()
      const name = String(new FormData(e.currentTarget).get('title') ?? '').trim()
      if (first.trim() && text.trim()) onStart(name || title || '未命名作品', first.trim(), text.trim(), choice.trim())
    }}>
      <div className="grid2">
        <label className="field">给作品取名<input name="title" defaultValue={title === '未命名作品' ? '' : title} placeholder="未命名作品" /></label>
        <label className="field">开场标题<input autoFocus required value={first} onChange={e => setFirst(e.target.value)} /></label>
      </div>
      <label className="field">第一幕正文<textarea required value={text} onChange={e => setText(e.target.value)} rows={3} placeholder="玩家第一眼看到什么？" /></label>
      <label className="field">第一个选项（可选）<input value={choice} onChange={e => setChoice(e.target.value)} placeholder="留空则点击「继续」推进" /></label>
      <div className="row"><button disabled={!first.trim() || !text.trim()} className="primary">写入并打开画布</button>
        <button type="button" onClick={() => setWriting(false)}>收起</button></div>
    </form>}
  </section>
}
