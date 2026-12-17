import { featured } from './featured'
import { routes, isOffline } from './routes'
import { validatePackShape } from '../content/validation'
import { brand } from '../instance/settings'
import './home.css'

function Arrow() {
  return <svg aria-hidden="true" viewBox="0 0 32 16" width="32" height="16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M0 8h30M23 1l7 7-7 7" /></svg>
}

export function Home() {
  const work = featured && validatePackShape(featured.pack) && featured.pack.events.some(e => e.enabled !== false) ? featured : null
  return <main className="landing">
    <header><span className="landing-seal" aria-hidden="true"
      style={brand.sealTail ? undefined : { display: 'grid', placeItems: 'center', padding: 0 }}>
        {brand.mark}{brand.sealTail && <><br />{brand.sealTail}</>}
      </span>
      <b>{brand.title}</b><span className="landing-tag">人生模拟器创作工具</span>
      <span className="landing-local">{isOffline ? '离线版' : '本地保存'}</span>
    </header>
    <section className="landscape" aria-label="主打作品">
      <div className="landing-copy">
        <div className="landing-kicker">原创故事</div>
        <h1>{work?.title ?? brand.title}</h1>
        <p>{work?.description ?? '一念落处，便是另一种人生。'}</p>
        {work ? <a className="landing-play" href={routes.featured}>开始游玩 <Arrow /></a>
          : <span className="landing-wait"><i />暂未上线</span>}
      </div>
    </section>
    <nav className="landing-actions" aria-label="开始使用">
      <a href={routes.player}>
        <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M5 10q11-3 19 3 7-6 19-3v28q-10-3-19 2-9-5-19-2ZM24 13v27M10 16l8 1M10 22l8 1M10 28l6 1"/><path d="m30 18 8 6-8 6Z"/></svg>
        <div><strong>导入游玩</strong><p>打开别人分享的 JSON 作品</p></div><Arrow />
      </a>
      <a href={routes.editor}>
        <svg viewBox="0 0 48 48" aria-hidden="true"><path d="m20 27 18-23q7 0 6 6L24 31ZM33 11l5 5M20 27C10 26 16 36 4 39c15 3 20-1 20-8M30 40h14"/></svg>
        <div><strong>自己创作</strong><p>打开编辑器，新建或接着写</p></div><Arrow />
      </a>
    </nav>
    <footer><span>{brand.wordmark}</span><i /><span>备份作品请在编辑器中导出 JSON</span></footer>
  </main>
}
