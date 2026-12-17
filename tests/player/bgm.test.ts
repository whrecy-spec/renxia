// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { clampVolume, defaults, getBgmPlaylist, loadBgmSettings, musicKey, saveBgmSettings } from '../../src/player/portable/bgm'

const tracks = [
  { name: '海风', group: ' 海边 ', data: 'data:audio/wav;base64,AA==' },
  { name: '松风', group: '林间', data: 'data:audio/wav;base64,AQ==' },
  { name: '海浪', group: '海边', data: 'data:audio/wav;base64,Ag==' },
]
afterEach(() => localStorage.clear())

describe('由作品提供的配乐', () => {
  it('全部、分组和空列表都保留原曲目索引', () => {
    expect(getBgmPlaylist(tracks, '')).toEqual([0, 1, 2])
    expect(getBgmPlaylist(tracks, '海边')).toEqual([0, 2])
    expect(getBgmPlaylist([], '')).toEqual([])
  })
  it('音量夹取、取整和损坏配置恢复', () => {
    expect([101, -1, 4.5, NaN].map(clampVolume)).toEqual([100, 0, 5, defaults.volume])
    localStorage.setItem(musicKey('a'), '!')
    expect(loadBgmSettings('a', tracks)).toEqual(defaults)
  })
  it('不同作品的配乐开关、连播、分组和音量互不影响', () => {
    const saved = { volume: 19, collection: '海边', trackIndex: 2, enabled: false, autoNext: false }
    saveBgmSettings('a', tracks, saved)
    expect(loadBgmSettings('a', tracks)).toEqual(saved)
    expect(loadBgmSettings('b', tracks)).toEqual(defaults)
    expect(localStorage.getItem(musicKey('a'))).not.toContain('data:audio')
  })
  it('曲目已移除或分组已失效时回退到有效选项', () => {
    saveBgmSettings('old', tracks, { ...defaults, collection: '林间', trackIndex: 2 })
    expect(loadBgmSettings('old', tracks).trackIndex).toBe(1)
    expect(loadBgmSettings('old', [tracks[0]])).toEqual(defaults)
    expect(loadBgmSettings('old', [])).toEqual(defaults)
  })
})
