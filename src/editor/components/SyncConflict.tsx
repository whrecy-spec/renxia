import { useMemo } from 'react'
import type { ContentPack } from '../../core/types'
import type { SyncDocument } from '../../sync/protocol'
import { downloadJson } from '../store'
import { draftDifferences } from '../sync/differences'

export function SyncConflict({ pack, remote, busy, resolve }: { pack: ContentPack; remote: SyncDocument; busy: boolean; resolve: (use: 'local' | 'remote') => void }) {
  const differences = useMemo(() => remote.pack ? draftDifferences(pack, remote.pack) : [], [pack, remote])
  return <section className="sync-conflict">
    <h3>两份都保留，再决定用哪一份</h3><p>下面的选择会替换整个作品。系统先保存本机稿与同步稿备份，不会自动拼接正文。</p>
    <div className="sync-draft-summary"><div><small>本机正在编辑</small><b>{pack.title}</b><span>{pack.events.length} 篇事件 · {pack.characters?.length ?? 0} 位人物</span><button onClick={() => downloadJson('本机稿-冲突备份.json', pack)}>下载本机稿</button></div><div><small>另一端的同步稿 · 第 {remote.revision} 版</small><b>{remote.pack?.title ?? '尚无稿件'}</b><span>{remote.deviceName} · {remote.updatedAt ? new Date(remote.updatedAt).toLocaleString() : ''}</span><button disabled={!remote.pack} onClick={() => downloadJson('同步稿-冲突备份.json', remote.pack)}>下载同步稿</button></div></div>
    <details className="sync-differences" open><summary>{differences.length} 处差异 · 展开比较</summary><div className="sync-diff-list">{differences.slice(0, 60).map((d, i) => <article key={i}><h4>{d.label}</h4><div><pre><small>本机稿</small>{d.local}</pre><pre><small>同步稿</small>{d.remote}</pre></div></article>)}{differences.length > 60 && <p className="small muted">还有 {differences.length - 60} 处差异，可下载两份完整稿件查看。</p>}</div></details>
    <div className="row"><button className="primary" disabled={busy} onClick={() => resolve('local')}>备份两份，继续用本机稿</button><button disabled={busy || !remote.pack} onClick={() => resolve('remote')}>备份两份，改用同步稿</button></div>
  </section>
}
