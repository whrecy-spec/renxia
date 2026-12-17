import type { LintIssue } from '../../core'
import { lintSummary } from '../../core'

interface Props {
  issues: LintIssue[]
  onOpenEvent: (id: string) => void
}

export function LintPanel({ issues, onOpenEvent }: Props) {
  const sum = lintSummary(issues)
  const groups: { level: LintIssue['level']; label: string }[] = [
    { level: 'error', label: '错误（必须先修）' },
    { level: 'warn', label: '警告（建议处理）' },
    { level: 'info', label: '提示' },
  ]

  return (
    <div>
      <div className="note" style={{ marginBottom: 12 }}>
        质检会自动检查：编号重复、指向不存在的事件/属性、事件链打转、正文变量写错、结局条件缺失等。
        <b>红色必须先修，黄色建议修</b>；点任意一条问题，会跳到对应事件。
      </div>

      <div className="row" style={{ gap: 24, marginBottom: 14 }}>
        <span>
          <span className="badge err">错误</span> <b>{sum.error}</b>
        </span>
        <span>
          <span className="badge warn">警告</span> <b>{sum.warn}</b>
        </span>
        <span>
          <span className="badge ok">提示</span> <b>{sum.info}</b>
        </span>
      </div>

      {issues.length === 0 && (
        <div className="empty">没有发现问题。可以导出内容包了（建议先跑 1000 局看覆盖率）。</div>
      )}

      {groups.map((g) => {
        const list = issues.filter((i) => i.level === g.level)
        if (list.length === 0) return null
        return (
          <div key={g.level} className="section">
            <h3>{g.label}</h3>
            {list.map((i, idx) => (
              <div
                key={idx}
                className="row"
                style={{
                  padding: '5px 0',
                  borderBottom: '1px dashed var(--panel-2)',
                  cursor: i.eventId ? 'pointer' : 'default',
                }}
                onClick={() => i.eventId && onOpenEvent(i.eventId)}
                title={i.code ? `技术编号：${i.code}` : undefined}
              >
                <span style={{ flex: 1 }}>{i.message}</span>
                {i.eventId && <span className="mono small muted">跳到事件 →</span>}
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}
