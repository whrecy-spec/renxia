import { Component, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}
interface State {
  error: Error | null
}

/** 播放器兜底：内容包损坏/运行时异常时不要白屏 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error): void {
    console.error('播放器渲染失败', error)
  }

  render() {
    if (this.state.error) {
      return (
        <main className="player-stage">
          <div className="player-content player-paper player-error">
              <h1 className="end-title">故事暂时无法打开</h1>
              <pre className="mono small" style={{ whiteSpace: 'pre-wrap', color: 'var(--err)' }}>
                {this.state.error.message}
              </pre>
              <div className="row" style={{ marginTop: 18 }}>
                <button className="primary" onClick={() => window.location.reload()}>
                  重新加载
                </button>
              </div>
          </div>
        </main>
      )
    }
    return this.props.children
  }
}
