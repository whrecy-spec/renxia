import { useState } from 'react'
import type { AudioTrack } from '../../core'
import { useBgm } from './useBgm'
import './bgm.css'

/**
 * 播放器右下角的背景音乐控制：
 * 一个 ♪ 按钮 → 展开面板（开关 / 音量 / 选曲 / 自动下一首）。
 * 设置会记住，下次打开沿用。没有可播放曲目时不显示。
 */
export function BgmControl({ packId, tracks: playlistTracks }: { packId: string; tracks: AudioTrack[] }) {
  const bgm = useBgm(packId, playlistTracks)
  const collections = Array.from(new Set(playlistTracks.map(t => t.group?.trim()).filter(Boolean))) as string[]
  const [open, setOpen] = useState(false)
  const { tracks, playlist, settings, playing, needsGesture } = bgm

  if (tracks.length === 0) return null

  const current = tracks[settings.trackIndex] ?? tracks[0]
  const status = !settings.enabled
    ? '音乐已关闭'
    : playing
      ? `正在播放：${current?.name ?? ''}`
      : needsGesture
        ? '浏览器限制：点一下页面任意处即可开始播放。'
        : '音乐已暂停：点一下页面任意处继续播放。'

  return (
    <div className={`bgm-dock${open ? ' open' : ''}${settings.enabled ? '' : ' off'}`}>
      {open && (
        <div className="bgm-panel" role="dialog" aria-label="背景音乐设置">
          <div className="bgm-head">
            <span className="bgm-title">背景音乐</span>
            <button type="button" className="bgm-close" onClick={() => setOpen(false)} aria-label="收起背景音乐设置">
              ✕
            </button>
          </div>

          <label className="bgm-row bgm-switch">
            <input type="checkbox" checked={settings.enabled} onChange={(e) => bgm.setEnabled(e.target.checked)} />
            <span>开启背景音乐</span>
          </label>

          <div className="bgm-row">
            <span className="bgm-label">音量</span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={settings.volume}
              onChange={(e) => bgm.setVolume(Number(e.target.value))}
              aria-label="音量"
            />
            <span className="bgm-value">{settings.volume}%</span>
          </div>

          {collections.length > 0 && (
            <div className="bgm-collections" role="group" aria-label="音乐合集">
              {['', ...collections].map(id => (
                <button type="button" key={id} aria-pressed={settings.collection === id} onClick={() => bgm.selectCollection(id)}>
                  {id || '全部曲目'}
                </button>
              ))}
            </div>
          )}
          <div className="bgm-label">{playlist.length > 1 ? '选曲' : '曲目'}</div>
          <div className="bgm-tracks">
            {playlist.map((i) => {
              const t = tracks[i]
              return (
                <button
                  type="button"
                  key={i}
                  className={`bgm-track${i === settings.trackIndex ? ' active' : ''}`}
                  onClick={() => bgm.selectTrack(i)}
                  aria-pressed={i === settings.trackIndex}
                >
                  <span className="bgm-track-name">{t.name}</span>
                </button>
              )
            })}
          </div>

          {playlist.length > 1 && (
            <label className="bgm-row bgm-switch">
              <input type="checkbox" checked={settings.autoNext} onChange={(e) => bgm.setAutoNext(e.target.checked)} />
              <span>合集连播（关闭则单曲循环）</span>
            </label>
          )}

          <div className="bgm-status">{status}</div>
          {current.credit && <details className="bgm-credit"><summary>曲目来源与授权</summary><p>{current.credit}</p></details>}
        </div>
      )}

      <button
        type="button"
        className="bgm-toggle"
        onClick={() => setOpen((v) => !v)}
        title="背景音乐（开关 / 音量 / 选曲）"
        aria-label="背景音乐"
        aria-expanded={open}
      >
        <span className="bgm-note">♪</span>
        <span className="bgm-toggle-text">{settings.enabled ? '配乐' : '静音'}</span>
      </button>
    </div>
  )
}
