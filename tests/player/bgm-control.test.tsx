// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { BgmControl } from '../../src/player/portable/BgmControl'
import { loadBgmSettings } from '../../src/player/portable/bgm'

const tracks = [
  { name: '一', group: '甲', data: 'data:audio/wav;base64,AA==' },
  { name: '二', group: '乙', data: 'data:audio/wav;base64,AQ==' },
  { name: '三', group: '甲', data: 'data:audio/wav;base64,Ag==', credit: '自录音效' },
]
let audio: HTMLAudioElement
let create: ReturnType<typeof vi.fn>
beforeEach(() => {
  audio = document.createElement('audio')
  let paused = true
  Object.defineProperty(audio, 'paused', { get: () => paused })
  audio.play = vi.fn(async () => { paused = false; audio.dispatchEvent(new Event('playing')) })
  audio.pause = vi.fn(() => { paused = true; audio.dispatchEvent(new Event('pause')) })
  create = vi.fn(function () { return audio })
  vi.stubGlobal('Audio', create)
})
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals() })

describe('通用曲目面板', () => {
  it('没有音乐就不创建音频或按钮', () => {
    const { container } = render(<BgmControl packId="none" tracks={[]} />)
    expect(container.innerHTML).toBe('')
    expect(create).not.toHaveBeenCalled()
  })
  it('首次交互后播放，可调整音量、开关和署名', () => {
    render(<BgmControl packId="a" tracks={tracks} />)
    expect(audio.play).not.toHaveBeenCalled()
    fireEvent.click(screen.getByLabelText('背景音乐'))
    expect(audio.play).toHaveBeenCalledOnce()
    fireEvent.change(screen.getByLabelText('音量'), { target: { value: '28' } })
    expect(audio.volume).toBeCloseTo(0.28)
    fireEvent.click(screen.getByText('三'))
    expect(screen.getByText('自录音效')).toBeTruthy()
    expect(audio.getAttribute('src')).toBe(tracks[2].data)
    fireEvent.click(screen.getByLabelText('开启背景音乐'))
    expect(audio.pause).toHaveBeenCalledOnce()
    expect(loadBgmSettings('a', tracks)).toMatchObject({ enabled: false, volume: 28, trackIndex: 2 })
  })
  it('只在分组内连播，单曲和禁用连播时循环', () => {
    render(<BgmControl packId="b" tracks={tracks} />)
    fireEvent.click(screen.getByLabelText('背景音乐'))
    fireEvent.click(screen.getByText('甲'))
    expect(screen.queryByText('二')).toBeNull()
    act(() => { audio.dispatchEvent(new Event('ended')) })
    expect(audio.getAttribute('src')).toBe(tracks[2].data)
    act(() => { audio.dispatchEvent(new Event('ended')) })
    expect(audio.getAttribute('src')).toBe(tracks[0].data)
    fireEvent.click(screen.getByLabelText(/合集连播/))
    expect(audio.loop).toBe(true)
    fireEvent.click(screen.getByLabelText(/合集连播/))
    expect(audio.loop).toBe(false)
    fireEvent.click(screen.getByText('乙'))
    expect(audio.loop).toBe(true)
    expect(audio.getAttribute('src')).toBe(tracks[1].data)
  })
})
